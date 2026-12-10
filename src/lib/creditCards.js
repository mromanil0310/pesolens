// creditCards.js — credit cards are tracked as liability accounts (db.accounts,
// type: 'credit'), with a balance computed the same way as any other account
// (see accountBalance in db.js). What's missing from that is a "paid for this
// month" concept — unlike a fixed-installment loan, a card has no schedule to
// compare against, so "needs attention" is anchored to the most recent
// payment (a money-in transaction) instead of a due date.

import { monthKey, todayISO } from './format.js'

/** The most recent payment (money-in transaction) date for a card, or null. */
export function lastPaymentDate(txns) {
  const payments = (txns || []).filter((t) => (t.amount || 0) > 0)
  if (payments.length === 0) return null
  return payments.reduce((a, b) => (a.date > b.date ? a : b)).date
}

/** True once a payment has landed in the current month (or later). */
export function paidThisMonth(txns, today = todayISO()) {
  const last = lastPaymentDate(txns)
  return !!last && monthKey(last) >= monthKey(today)
}

/**
 * 'none' (no balance owed) | 'paid' (balance owed, but paid this month) |
 * 'due' (balance owed, not yet paid this month) — plus the last payment date,
 * if any, so the UI can show "Paid <date>".
 */
export function cardStatus(balance, txns, today = todayISO()) {
  const last = lastPaymentDate(txns)
  if (balance <= 0) return { status: 'none', lastPaymentDate: last }
  if (paidThisMonth(txns, today)) return { status: 'paid', lastPaymentDate: last }
  return { status: 'due', lastPaymentDate: last }
}

/** True when a card carries a balance and hasn't been paid for this month yet. */
export function cardNeedsAttention(balance, txns, today = todayISO()) {
  return cardStatus(balance, txns, today).status === 'due'
}
