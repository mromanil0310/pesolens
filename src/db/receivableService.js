// receivableService.js — the only code that creates receivables and posts the transactions behind them.
//
// Every operation is ONE Dexie transaction: either the receivable and its transaction both exist afterwards, or
// neither does. Nothing here edits or deletes a posted transaction — a lend, a collection or a receipt is added,
// and what is owed is always derived from them (see src/lib/receivables.js).
//
// How the rows are stored (decision logged in PROGRESS.md):
//   lend     amount −, kind 'receivable_disbursement', type 'transfer'   (cash → receivable; not an expense)
//   collect  amount +, kind 'receivable_collection',   type 'transfer'   (receivable → cash; not income)
//   receive  amount +, kind 'income',                  type 'income'     (a bonus IS income)
// 'transfer' is the legacy type every income / expense / budget / chart calculation already excludes, so the
// principal movements can never leak into those totals. `kind` carries the precise meaning.

import { db, dedupeHash } from './db.js'
import { isLiability } from '../lib/ledger.js'
import {
  KIND_LOAN, KIND_INCOME, KIND_DISBURSEMENT, KIND_COLLECTION, DISBURSEMENT_CATEGORY, COLLECTION_CATEGORY,
  outstanding, collectionError, receiptError,
} from '../lib/receivables.js'

/** A problem the user can fix; its message is plain language, safe to show as-is. */
export class ReceivableError extends Error {
  constructor(message) { super(message); this.name = 'ReceivableError' }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
function requireDate(value, label) {
  const ok = ISO_DATE.test(value || '') && !Number.isNaN(new Date(`${value}T00:00:00`).getTime())
  if (!ok) throw new ReceivableError(`Enter a valid ${label} date.`)
}
const isWholeCentavos = (n) => Number.isInteger(n) && n > 0

/** The account must exist, be active, and hold money you HAVE (not a card or loan). */
async function requireAssetAccount(accountId) {
  const account = await db.accounts.get(accountId)
  if (!account || account.archived) throw new ReceivableError('Choose one of your accounts.')
  if (isLiability(account.type)) throw new ReceivableError('Choose a cash or bank account, not a credit card or loan.')
  return account
}

/**
 * The account a receivable's money goes into: the one it is assigned to — where a loan was lent from, or where
 * expected income will arrive. A repayment or receipt is always linked to it. `requestedId` is only a check: leave
 * it out, or pass the same account; naming a different one is refused, so nothing can post somewhere else.
 */
async function assignedAccount(receivable, requestedId) {
  const account = receivable.accountId == null ? null : await db.accounts.get(receivable.accountId)
  if (!account || account.archived || isLiability(account.type)) {
    throw new ReceivableError('The account this is assigned to is no longer available. Restore it, then record the payment.')
  }
  if (requestedId != null && requestedId !== account.id) {
    throw new ReceivableError(`This goes into ${account.name}, the account it is assigned to.`)
  }
  return account
}

async function ensureCategory(name, kind) {
  if (!(await db.categories.where('name').equals(name).first())) {
    await db.categories.add({ name, kind, system: 0, createdAt: Date.now() })
  }
}

function transactionRow({ date, amount, description, category, type, kind, receivableId, accountId, notes, isSample }) {
  return {
    date, postingDate: date, description, originalDescription: description, originalAmount: amount, amount,
    category, type, notes: notes || '', accountId, merchant: '', currency: 'PHP', reference: '',
    importSource: 'Manual', importBatchId: null, transferGroupId: null,
    dedupeHash: dedupeHash({ accountId, date, amount, description }),
    reviewed: 1, isSample: isSample ? 1 : 0, createdAt: Date.now(), kind, receivableId,
  }
}

async function loadReceivable(id, kind) {
  const r = await db.receivables.get(id)
  if (!r) throw new ReceivableError('Could not find that item.')
  if (kind && r.kind !== kind) {
    throw new ReceivableError(kind === KIND_LOAN ? 'Only a loan you lent can be collected.' : 'Only expected income can be received this way.')
  }
  return r
}

const rowsFor = (id) => db.transactions.where('receivableId').equals(id).toArray()

// ---- Loans you lent -------------------------------------------------------------

/** Lend money: records the receivable and takes the amount out of `accountId`, together. */
export async function createLoanReceivable({ borrower, amount, dateLent, expectedDate = null, accountId, notes = '', isSample = false }) {
  const name = String(borrower || '').trim()
  if (!name) throw new ReceivableError('Enter who you lent to.')
  if (!isWholeCentavos(amount)) throw new ReceivableError('Enter an amount greater than zero.')
  requireDate(dateLent, 'date lent')
  if (expectedDate) requireDate(expectedDate, 'expected repayment')

  return db.transaction('rw', db.receivables, db.transactions, db.categories, db.accounts, async () => {
    await requireAssetAccount(accountId)
    await ensureCategory(DISBURSEMENT_CATEGORY, 'transfer')
    const receivableId = await db.receivables.add({
      kind: KIND_LOAN, borrower: name, amount, dateLent, expectedDate: expectedDate || null,
      accountId, notes, isSample: isSample ? 1 : 0, createdAt: Date.now(),
    })
    const transactionId = await db.transactions.add(transactionRow({
      date: dateLent, amount: -amount, description: `Lent to ${name}`, category: DISBURSEMENT_CATEGORY,
      type: 'transfer', kind: KIND_DISBURSEMENT, receivableId, accountId, notes, isSample,
    }))
    return { receivableId, transactionId }
  })
}

/**
 * Record money coming back from a borrower: raises the account the loan is assigned to and lowers what is owed.
 * Not income. (`accountId` may be left out; see assignedAccount.)
 */
export async function collectLoan(receivableId, { amount, date, accountId, notes = '' }) {
  return db.transaction('rw', db.receivables, db.transactions, db.categories, db.accounts, async () => {
    const r = await loadReceivable(receivableId, KIND_LOAN)
    const problem = collectionError(r, await rowsFor(receivableId), amount)
    if (problem) throw new ReceivableError(problem)
    requireDate(date, 'collection')
    const account = await assignedAccount(r, accountId)
    await ensureCategory(COLLECTION_CATEGORY, 'transfer')
    const transactionId = await db.transactions.add(transactionRow({
      date, amount, description: `Collected from ${r.borrower}`, category: COLLECTION_CATEGORY,
      type: 'transfer', kind: KIND_COLLECTION, receivableId, accountId: account.id, notes, isSample: r.isSample,
    }))
    return { transactionId }
  })
}

// ---- Expected income ------------------------------------------------------------

/** Note something you expect to receive (13th Month Pay, a bonus). Changes no balance. */
export async function createExpectedIncome({ title, category, expectedAmount, expectedDate, accountId, notes = '', isSample = false }) {
  const name = String(title || '').trim()
  if (!name) throw new ReceivableError('Enter what you are expecting, like 13th Month Pay.')
  if (!isWholeCentavos(expectedAmount)) throw new ReceivableError('Enter an amount greater than zero.')
  requireDate(expectedDate, 'expected')

  return db.transaction('rw', db.receivables, db.accounts, async () => {
    await requireAssetAccount(accountId)
    const receivableId = await db.receivables.add({
      kind: KIND_INCOME, title: name, category: category || name, expectedAmount, expectedDate,
      accountId, notes, isSample: isSample ? 1 : 0, createdAt: Date.now(),
    })
    return { receivableId }
  })
}

/**
 * Record money that has actually arrived. It raises the account it is assigned to and IS income (`accountId` may
 * be left out; see assignedAccount). `final` says "that is
 * everything I'll get" (the default when the amount covers what was still expected); it settles the item
 * even if the actual amount differs from the expected one.
 */
export async function receiveIncome(receivableId, { amount, date, accountId, notes = '', final }) {
  return db.transaction('rw', db.receivables, db.transactions, db.categories, db.accounts, async () => {
    const r = await loadReceivable(receivableId, KIND_INCOME)
    const problem = receiptError(r, amount)
    if (problem) throw new ReceivableError(problem)
    const owed = outstanding(r, await rowsFor(receivableId))
    if (r.closedAt || owed <= 0) throw new ReceivableError('This has already been received.')
    requireDate(date, 'received')
    const account = await assignedAccount(r, accountId)
    await ensureCategory(r.category, 'income')
    const transactionId = await db.transactions.add(transactionRow({
      date, amount, description: `${r.title} received`, category: r.category, type: 'income',
      kind: 'income', receivableId, accountId: account.id, notes, isSample: r.isSample,
    }))
    const closes = final === undefined ? amount >= owed : !!final
    if (closes) await db.receivables.update(receivableId, { closedAt: date })
    return { transactionId, settled: closes }
  })
}

/** Stop expecting it. Anything already received stays posted. */
export async function cancelExpectedIncome(receivableId, date) {
  const r = await loadReceivable(receivableId, KIND_INCOME)
  if (r.cancelledAt) throw new ReceivableError('This was already cancelled.')
  requireDate(date, 'cancellation')
  await db.receivables.update(receivableId, { cancelledAt: date })
}
