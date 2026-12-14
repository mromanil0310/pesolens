// receivables.js — money the user EXPECTS to receive. Part of the single calculation layer (with ledger.js).
//
// The principle: a receivable never touches an account balance. Only the real transactions linked to it do:
//   • lending money      → a negative row  (kind 'receivable_disbursement'), cash goes down
//   • collecting a loan  → a positive row  (kind 'receivable_collection'),  cash comes back — NOT income
//   • receiving a bonus  → a positive row  (kind 'income'), counted as income like any other pay
// Those principal rows are stored with the legacy type 'transfer' (see PROGRESS.md), which every income, expense,
// budget and chart calculation already excludes. Everything on a receivable — what is outstanding, what its status
// is — is DERIVED from the rows linked to it by `receivableId`; none of it is stored, so it can't drift.
//
// Money is signed integer centavos. Pure and framework-free: no Dexie, no React.

export const KIND_LOAN = 'loan'
export const KIND_INCOME = 'income'
export const KIND_DISBURSEMENT = 'receivable_disbursement'
export const KIND_COLLECTION = 'receivable_collection'

export const LOAN_CATEGORY = 'Loans you lent'            // how the page groups loans
export const DISBURSEMENT_CATEGORY = 'Money Lent'        // category on the transaction when you lend
export const COLLECTION_CATEGORY = 'Money Collected'     // category on the transaction when you are repaid
export const EXPECTED_INCOME_CATEGORIES = ['13th Month Pay', 'Performance Bonus', 'Other income']

export const STATUS_LABEL = {
  pending: 'Pending',
  partial: 'Partially Collected',
  collected: 'Fully Collected',
  overdue: 'Overdue',
  expected: 'Expected',
  partial_income: 'Partially Received',
  received: 'Received',
  cancelled: 'Cancelled',
}

const linkedRows = (receivable, txns, kind) =>
  (txns || []).filter((t) => t.receivableId === receivable.id && t.kind === kind)

/** Total collected so far against a loan you lent, in centavos. */
export function collectedAmount(receivable, txns) {
  return linkedRows(receivable, txns, KIND_COLLECTION).reduce((s, t) => s + (t.amount || 0), 0)
}

/** Total actually received so far against an expected-income item, in centavos. */
export function receivedAmount(receivable, txns) {
  return linkedRows(receivable, txns, 'income').reduce((s, t) => s + (t.amount || 0), 0)
}

/** What is still to come in. Zero once settled, closed or cancelled; never negative. */
export function outstanding(receivable, txns) {
  if (receivable.kind === KIND_LOAN) {
    return Math.max(0, (receivable.amount || 0) - collectedAmount(receivable, txns))
  }
  if (receivable.cancelledAt || receivable.closedAt) return 0
  return Math.max(0, (receivable.expectedAmount || 0) - receivedAmount(receivable, txns))
}

/** 'pending' | 'partial' | 'collected' | 'overdue' for a loan; 'expected' | 'partial_income' | 'received' | 'cancelled' for income. */
export function receivableStatus(receivable, txns, today) {
  if (receivable.kind === KIND_LOAN) {
    const owed = outstanding(receivable, txns)
    if (owed <= 0) return 'collected'
    if (receivable.expectedDate && receivable.expectedDate < today) return 'overdue'
    return collectedAmount(receivable, txns) > 0 ? 'partial' : 'pending'
  }
  if (receivable.cancelledAt) return 'cancelled'
  const received = receivedAmount(receivable, txns)
  if (receivable.closedAt || received >= (receivable.expectedAmount || 0)) return 'received'
  return received > 0 ? 'partial_income' : 'expected'
}

const isWholeCentavos = (n) => Number.isInteger(n) && n > 0

/** Why a loan collection can't be recorded, or null when it can. */
export function collectionError(receivable, txns, amount) {
  if (!isWholeCentavos(amount)) return 'Enter an amount greater than zero.'
  const owed = outstanding(receivable, txns)
  if (owed <= 0) return 'This loan is already fully collected.'
  if (amount > owed) return 'That is more than is still owed.'
  return null
}

/** Why an income receipt can't be recorded, or null when it can. */
export function receiptError(receivable, amount) {
  if (receivable.cancelledAt) return 'This was cancelled.'
  if (!isWholeCentavos(amount)) return 'Enter an amount greater than zero.'
  return null
}

/** The category a receivable is grouped under on the page. */
export function receivableCategory(receivable) {
  return receivable.kind === KIND_LOAN ? LOAN_CATEGORY : receivable.category || receivable.title || 'Other income'
}

/**
 * Everything the Receivables page and Dashboard show, in one pass:
 *   totalOutstanding — all money still owed to you
 *   loansOutstanding / expectedIncome — the two halves of that
 *   pending / overdue — loan collections not yet due / past due ({ count, amount })
 *   byCategory — outstanding amount per category, largest first
 * Settled, closed and cancelled items contribute nothing.
 */
export function summarizeReceivables(receivables, txns, today) {
  let loansOutstanding = 0
  let expectedIncome = 0
  const pending = { count: 0, amount: 0 }
  const overdue = { count: 0, amount: 0 }
  const byCat = new Map()

  for (const r of receivables || []) {
    const owed = outstanding(r, txns)
    if (owed <= 0) continue
    if (r.kind === KIND_LOAN) {
      loansOutstanding += owed
      const bucket = receivableStatus(r, txns, today) === 'overdue' ? overdue : pending
      bucket.count += 1
      bucket.amount += owed
    } else {
      expectedIncome += owed
    }
    const cat = receivableCategory(r)
    byCat.set(cat, (byCat.get(cat) || 0) + owed)
  }

  return {
    totalOutstanding: loansOutstanding + expectedIncome,
    loansOutstanding,
    expectedIncome,
    pending,
    overdue,
    byCategory: [...byCat.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  }
}

// ---- Labelling the transactions behind a receivable ---------------------------------

/** True when a transaction belongs to a receivable (a lend, a collection or an income receipt). */
export function isReceivableRow(txn) {
  return !!txn && txn.receivableId != null
}

/**
 * The plain-language name for a loan movement, shown in place of the generic "Transfer" badge:
 * 'Lent' or 'Collected'. Anything else (including an income receipt, which is ordinary income) is null.
 */
export function movementLabel(txn) {
  if (!txn) return null
  if (txn.kind === KIND_DISBURSEMENT) return 'Lent'
  if (txn.kind === KIND_COLLECTION) return 'Collected'
  return null
}
