// creditCards.js — credit cards are tracked as liability accounts (db.accounts,
// type: 'credit'), with a balance computed the same way as any other account
// (see accountBalance in db.js). What's missing from that is a recurring
// "paid for this month" concept — unlike a fixed-installment loan, a card has
// no end date, just a billing day that repeats every month (account.dueDay).

import { monthKey, lastDayOfMonth, todayISO } from './format.js'

function pad(n) {
  return String(n).padStart(2, '0')
}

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

/** A card's recurring due day, clamped into a given year/month. Null without a due day. */
function dueDateInMonth(dueDay, year, month) {
  if (!dueDay) return null
  const day = Math.min(dueDay, lastDayOfMonth(year, month))
  return `${year}-${pad(month)}-${pad(day)}`
}

/**
 * The next occurrence of a card's recurring due day on or after `today` —
 * this month's if it hasn't passed yet, otherwise next month's. Clamped to
 * the real last day of a shorter month (e.g. a due day of 31 falls on Feb
 * 28/29). Null when no due day is set.
 */
export function nextDueDate(dueDay, today = todayISO()) {
  if (!dueDay) return null
  const [y, m] = today.split('-').map(Number)
  const thisMonth = dueDateInMonth(dueDay, y, m)
  if (thisMonth >= today) return thisMonth
  const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1]
  return dueDateInMonth(dueDay, ny, nm)
}

/**
 * 'none' (no balance owed) | 'paid' (balance owed, but paid this month) |
 * 'overdue' (not paid, and this month's due day has already passed) | 'due'
 * (not paid; either this month's due day hasn't passed yet, or no due day is
 * set) — plus the last payment date and the relevant due date, if known, so
 * the UI can show "Paid <date>" / "Overdue since <date>" / "Due <date>".
 */
export function cardStatus(balance, txns, dueDay, today = todayISO()) {
  const last = lastPaymentDate(txns)
  if (balance <= 0) return { status: 'none', lastPaymentDate: last, dueDate: nextDueDate(dueDay, today) }
  if (paidThisMonth(txns, today)) return { status: 'paid', lastPaymentDate: last, dueDate: nextDueDate(dueDay, today) }
  const [y, m] = today.split('-').map(Number)
  const thisMonthDue = dueDateInMonth(dueDay, y, m)
  if (thisMonthDue && thisMonthDue < today) return { status: 'overdue', lastPaymentDate: last, dueDate: thisMonthDue }
  return { status: 'due', lastPaymentDate: last, dueDate: nextDueDate(dueDay, today) }
}

/** True when a card carries a balance and hasn't been paid for this month yet. */
export function cardNeedsAttention(balance, txns, dueDay, today = todayISO()) {
  const status = cardStatus(balance, txns, dueDay, today).status
  return status === 'due' || status === 'overdue'
}
