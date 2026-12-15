// dueService.js — the only code that records a payment against a due, so a due is never "paid" without a real
// transaction behind it.
//
// Every payment is ONE Dexie transaction: it either exists afterwards, with everything it touches, or nothing does.
// Nothing here edits or deletes a posted transaction; what is paid and what is left are always derived from the
// rows (see src/lib/dues.js and src/lib/dueStatus.js).
//
// How each payment is stored (decision logged in PROGRESS.md):
//   subscription  money OUT of an account, an expense in the subscription's category   {subscriptionId, dueFor}
//   insurance     money OUT of an account, an expense in "Insurance"                   {insuranceId, insuranceDue}
//   loan          money OUT of an account, an expense in "Debt Payments"               {loanId, dueFor}
//   card          a TRANSFER from an account to the card — not a new expense, because the card's purchases were
//                 already recorded as expenses when they were made (spec §5, rule 6)
// All of them carry kind 'due_payment' (cards: 'card_payment'). `dueFor` names the due a payment is for, so a
// part payment is a payment toward THAT due, and more payments for the same due add up.

import { db, dedupeHash } from './db.js'
import { transferLegs, MANUAL_TRANSFER_PREFIX } from './transferService.js'
import { deriveType } from '../lib/categorize.js'
import { isLiability } from '../lib/ledger.js'
import { installmentComplete, nextDueDate, isPaidOff, loanInstallmentKey, deriveLoans, backfillPaidBeforeTracking } from '../lib/loans.js'
import { KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN } from '../lib/dues.js'

/** A problem the user can fix; its message is plain language, safe to show as-is. */
export class DueError extends Error {
  constructor(message) { super(message); this.name = 'DueError' }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
function requireDate(value, label) {
  // Parsed as UTC so the check never shifts a day with the device's time zone (see format.js).
  const parsed = ISO_DATE.test(value || '') ? new Date(`${value}T00:00:00Z`) : null
  const ok = !!parsed && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  if (!ok) throw new DueError(`Enter a valid ${label} date.`)
}

/** The account must exist, be active, and hold money you HAVE (not a card or loan). */
async function requireAssetAccount(accountId) {
  const account = await db.accounts.get(accountId)
  if (!account || account.archived) throw new DueError('Choose one of your accounts.')
  if (isLiability(account.type)) throw new DueError('Choose a cash or bank account, not a credit card or loan.')
  return account
}

function expenseRow({ description, category, date, amount, accountId, notes, extra }) {
  const signed = -Math.abs(amount)
  return {
    date, postingDate: date, description, originalDescription: description, originalAmount: signed,
    amount: signed, category, type: deriveType({ amount: signed, category, isTransfer: false }),
    notes: (notes || '').trim(), accountId: Number(accountId), merchant: '', currency: 'PHP', reference: '',
    importSource: 'Manual', importBatchId: null, transferGroupId: null,
    dedupeHash: dedupeHash({ accountId: Number(accountId), date, amount: signed, description }),
    reviewed: 1, isSample: 0, createdAt: Date.now(), kind: 'due_payment', ...extra,
  }
}

/**
 * Record a payment toward one due. `amount` is whole positive centavos and may be less than the due (a part
 * payment) or more (a late fee, interest folded in). Returns { transactionIds, completed } — `completed` is only
 * meaningful for a loan: whether this payment finished the installment and so counted one more month paid.
 */
export async function recordDuePayment({ kind, sourceId, dueDate, amount, date, accountId, notes }) {
  if (![KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN].includes(kind)) throw new DueError('That kind of payment is not supported.')
  if (!Number.isInteger(amount) || amount <= 0) throw new DueError('Enter an amount greater than zero, in whole centavos.')
  requireDate(date, 'payment')
  // A loan with no first due date is paid by installment number, so it has no due date to check.
  if (kind !== KIND_LOAN) requireDate(dueDate, 'due')

  return db.transaction('rw', db.transactions, db.accounts, db.subscriptions, db.insurancePolicies, db.loans, async () => {
    await requireAssetAccount(accountId)

    if (kind === KIND_SUBSCRIPTION) {
      const sub = await db.subscriptions.get(sourceId)
      if (!sub) throw new DueError('Could not find that subscription.')
      const id = await db.transactions.add(expenseRow({
        description: `${sub.name} payment`, category: sub.category || 'Subscriptions', date, amount, accountId, notes,
        extra: { subscriptionId: sub.id, dueFor: dueDate },
      }))
      return { transactionIds: [id], completed: undefined }
    }

    if (kind === KIND_INSURANCE) {
      const policy = await db.insurancePolicies.get(sourceId)
      if (!policy) throw new DueError('Could not find that policy.')
      const id = await db.transactions.add(expenseRow({
        description: `${policy.name} premium`, category: 'Insurance', date, amount, accountId, notes,
        extra: { insuranceId: policy.id, insuranceDue: dueDate },
      }))
      return { transactionIds: [id], completed: undefined }
    }

    if (kind === KIND_LOAN) {
      const stored = await db.loans.get(sourceId)
      if (!stored) throw new DueError('Could not find that loan.')
      // A loan's installments paid is derived from the payments recorded against it. Work it out from the rows as
      // they are inside THIS transaction, so the installment it names is the next one even when two payments are
      // saved close together. A row that has no frozen number yet (saved by the old version) gets it now.
      let rows = await db.transactions.filter((t) => t.loanId === stored.id).toArray()
      const [fix] = backfillPaidBeforeTracking([stored], rows)
      if (fix) await db.loans.update(stored.id, { paidBeforeTracking: fix.paidBeforeTracking })
      const [loan] = deriveLoans([fix ? { ...stored, ...fix } : stored], rows)
      if (isPaidOff(loan)) throw new DueError('This loan is already paid off.')
      const key = loanInstallmentKey(loan)
      if (nextDueDate(loan) && dueDate !== key) throw new DueError('That is not the next installment. Pay the earlier one first.')
      const id = await db.transactions.add(expenseRow({
        description: `${loan.name} installment`, category: 'Debt Payments', date, amount, accountId, notes,
        extra: { loanId: loan.id, dueFor: key },
      }))
      // Nothing is counted here: the installment is paid when the payments toward it reach its amount, and
      // `installmentsPaid` follows from the payments themselves. `completed` only tells the caller what happened.
      rows = await db.transactions.filter((t) => t.loanId === loan.id).toArray()
      return { transactionIds: [id], completed: installmentComplete(loan, rows, key) }
    }

    // KIND_CARD — a transfer from the paying account to the card.
    const card = await db.accounts.get(sourceId)
    if (!card || card.type !== 'credit') throw new DueError('That is not a credit card.')
    const groupId = `${MANUAL_TRANSFER_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const description = `${card.name} payment`
    const { out, in: inLeg } = transferLegs({ groupId, date, description, notes: (notes || '').trim(), amountCentavos: amount, fromAccountId: accountId, toAccountId: card.id })
    const asRow = (leg) => ({
      ...leg, originalDescription: leg.description, originalAmount: leg.amount, merchant: '', currency: 'PHP', reference: '',
      importSource: 'Manual', importBatchId: null, isSample: 0, createdAt: Date.now(), kind: 'card_payment',
      dedupeHash: dedupeHash({ accountId: leg.accountId, date, amount: leg.amount, description: leg.description }),
    })
    const outId = await db.transactions.add(asRow(out))
    const inId = await db.transactions.add(asRow(inLeg))
    return { transactionIds: [outId, inId], completed: undefined }
  })
}
