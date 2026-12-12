// loans.js — track fixed-installment loans (personal loans, auto loans, etc.)
// A loan's remaining balance is always derived from how many monthly
// installments have been paid — never stored — so it's automatically correct
// whenever "months paid" changes, per the project's "computed, never stored"
// convention (see insurance.js / subscriptions.js).

import { addMonthsISO, monthKey, todayISO } from './format.js'

/** Amount still owed, in centavos. Never negative even if over-paid. */
export function remainingAmount(loan) {
  const paid = (loan.monthlyDue || 0) * (loan.monthsPaid || 0)
  return Math.max(0, (loan.originalAmount || 0) - paid)
}

export function isPaidOff(loan) {
  return remainingAmount(loan) <= 0
}

/**
 * The due date of the next unpaid installment, anchored at `loan.startDate`
 * and stepped monthly by how many installments are already paid. Null when
 * there's nothing left to anchor from, the loan is paid off, or the next
 * installment would fall after the loan's payment end date.
 */
export function nextDueDate(loan) {
  if (!loan.startDate || isPaidOff(loan)) return null
  const due = addMonthsISO(loan.startDate, loan.monthsPaid || 0)
  if (loan.endDate && due > loan.endDate) return null
  return due
}

/** 'paid-off' | 'overdue' | 'upcoming' */
export function loanStatus(loan, today = todayISO()) {
  if (isPaidOff(loan)) return 'paid-off'
  const due = nextDueDate(loan)
  if (!due) return 'upcoming'
  return due < today ? 'overdue' : 'upcoming'
}

/**
 * True when a loan hasn't been paid for its current installment month yet —
 * overdue from an earlier month, or due this month even if the exact day
 * hasn't arrived. A loan whose next due date falls in a later month is fine
 * for now and doesn't need attention yet.
 */
export function needsAttention(loan, today = todayISO()) {
  if (isPaidOff(loan)) return false
  const due = nextDueDate(loan)
  if (!due) return false
  return monthKey(due) <= monthKey(today)
}

/** Whole installments still owed, rounding up a partial one. */
export function monthsRemaining(loan) {
  if (!loan.monthlyDue) return 0
  return Math.ceil(remainingAmount(loan) / loan.monthlyDue)
}

/** What one installment costs: its adjusted amount, if the user set one. */
export function installmentFor(loan, dueDate) {
  return loan.adjustments?.[dueDate] ?? loan.monthlyDue
}

/** The most recent payment recorded against this loan, or null. */
export function lastLoanPayment(loan, txns) {
  return (txns || []).filter((t) => t.loanId === loan.id)
    .reduce((last, t) => (!last || t.date > last.date ? t : last), null)
}

/** Total monthly due across all not-yet-paid-off loans, in centavos. */
export function totalMonthlyDue(loans) {
  return (loans || []).filter((l) => !isPaidOff(l)).reduce((a, l) => a + (l.monthlyDue || 0), 0)
}
