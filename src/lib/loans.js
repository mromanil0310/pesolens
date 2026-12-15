// loans.js — track fixed-installment loans (personal loans, auto loans, etc.)
// A loan's remaining balance is always derived from how many monthly installments have been paid — never stored.
// And so is the number of installments paid: it is `paidBeforeTracking` (frozen once, for what was paid before
// PesoLens recorded payments) plus what the payments recorded against the loan account for. Nothing bumps a
// counter, so deleting a payment takes its installment back with no extra code. Every page reads the derived
// figure as `installmentsPaid` (see deriveLoans); the old stored `monthsPaid` counter is kept on old rows only so
// the upgrade can freeze it, and is never read for a figure.

import { addMonthsISO, monthKey, todayISO } from './format.js'
import { dueStatus, sumPaid } from './dueStatus.js'

/** Amount still owed, in centavos. Never negative even if over-paid. */
export function remainingAmount(loan) {
  const paid = (loan.monthlyDue || 0) * (loan.installmentsPaid || 0)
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
  const due = addMonthsISO(loan.startDate, loan.installmentsPaid || 0)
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

/**
 * What has been paid toward one installment, in centavos: the payments recorded against that due date (`dueFor`).
 * A payment recorded before installments were tracked by date has no `dueFor` and already counted a whole month
 * when it was saved, so it is not counted toward any installment here.
 */
export function installmentPaid(loan, txns, dueFor) {
  return sumPaid((txns || []).filter((t) => t.loanId === loan.id && t.dueFor && t.dueFor === dueFor))
}

/** True once the payments toward an installment reach its amount — the moment it counts as a month paid. */
export function installmentComplete(loan, txns, dueFor) {
  const need = installmentFor(loan, dueFor)
  return need > 0 && installmentPaid(loan, txns, dueFor) >= need
}

/**
 * What names the next installment: its due date, or — for a loan with no first due date to count from — its
 * number ('#3' is the third). Payments are recorded against this key, so part payments add up to the right one.
 */
export function loanInstallmentKey(loan) {
  return nextDueDate(loan) ?? `#${(loan.installmentsPaid || 0) + 1}`
}

/**
 * The next installment as a due: its date (null when the loan has no schedule), amount, what is paid toward it and
 * what is left. Null once the loan is paid off, or when the loan has a schedule that has ended. The remaining
 * BALANCE of the loan does not move on a part payment — only when a whole installment is complete does
 * `installmentsPaid` go up.
 */
export function loanDue(loan, txns, { today = todayISO() } = {}) {
  if (isPaidOff(loan)) return null
  const scheduled = nextDueDate(loan)
  if (!scheduled && loan.startDate) return null // has a schedule, and it has run out
  const installmentKey = loanInstallmentKey(loan)
  const amount = installmentFor(loan, installmentKey)
  const payments = (txns || []).filter((t) => t.loanId === loan.id && t.dueFor === installmentKey)
  const s = dueStatus({ dueDate: scheduled, amount, paid: sumPaid(payments) }, today)
  return { dueDate: scheduled, installmentKey, amount, status: s.status, paid: s.paid, remaining: s.remaining, payments }
}

// ---- Installments paid: derived from the payments, never a counter -----------------------------------------------

/**
 * What the payments recorded against a loan account for, in whole installments:
 *   completed — installments (by due date, or '#N' for a loan with no schedule) whose payments reach their amount.
 *               Counted as installments, not pesos, so paying double against one installment is still one.
 *   legacy    — payments recorded before installments were tracked by date (no `dueFor`). Each counted a whole month
 *               when it was saved, and removing one takes that month back, so each counts one — on its own, never
 *               folded into the frozen number.
 */
export function trackedInstallments(loan, txns) {
  const rows = (txns || []).filter((t) => t.loanId === loan.id)
  const keys = new Set(rows.filter((t) => t.dueFor).map((t) => t.dueFor))
  let completed = 0
  for (const key of keys) if (installmentComplete(loan, rows, key)) completed += 1
  const legacy = rows.filter((t) => !t.dueFor).length
  return { completed, legacy, total: completed + legacy }
}

// The frozen number. A row that has not been given one yet (an old backup, a loan saved by the old version) is
// treated as the old counter said: its stored months paid, less what the payments already account for. That keeps
// it showing what it always showed until the number is frozen on its first payment, restore or upgrade.
function offsetOf(loan, tracked) {
  return typeof loan.paidBeforeTracking === 'number' ? loan.paidBeforeTracking : (loan.monthsPaid || 0) - tracked.total
}

/** Installments paid: the frozen number plus what the payments account for. Only the TOTAL is held at zero or more —
 *  a negative frozen number is legitimate (the user set "months paid" below their recorded payments). */
export function installmentsPaidOf(loan, txns) {
  const tracked = trackedInstallments(loan, txns)
  return Math.max(0, offsetOf(loan, tracked) + tracked.total)
}

function groupByLoan(txns) {
  const by = new Map()
  for (const t of txns || []) {
    if (t.loanId == null) continue
    if (!by.has(t.loanId)) by.set(t.loanId, [])
    by.get(t.loanId).push(t)
  }
  return by
}

/** The loans with `installmentsPaid` worked out from `txns`. This is what every page and service reads. */
export function deriveLoans(loans, txns) {
  const by = groupByLoan(txns)
  return (loans || []).map((l) => ({ ...l, installmentsPaid: installmentsPaidOf(l, by.get(l.id) || []) }))
}

/**
 * Patches that freeze `paidBeforeTracking` on every loan that lacks it, so the installments paid it shows does not
 * change: stored months paid, less what the payments already account for. Run once by the upgrade, and after a
 * restore that brings back old loan rows. A loan that already has the number is left alone.
 */
export function backfillPaidBeforeTracking(loans, txns) {
  const by = groupByLoan(txns)
  return (loans || [])
    .filter((l) => typeof l.paidBeforeTracking !== 'number')
    .map((l) => ({ id: l.id, paidBeforeTracking: (l.monthsPaid || 0) - trackedInstallments(l, by.get(l.id) || []).total }))
}

/** The plain figures the migration gate compares before and after: if any of these moved, the upgrade is cancelled. */
export function loanFigures(loan, today = todayISO()) {
  return {
    remaining: remainingAmount(loan),
    nextDue: nextDueDate(loan),
    installmentKey: loanInstallmentKey(loan),
    monthsLeft: monthsRemaining(loan),
    paidOff: isPaidOff(loan),
    status: loanStatus(loan, today),
  }
}

/**
 * What the loan form saves. The form shows the TOTAL installments paid so far (before PesoLens, plus the payments
 * recorded here); what is stored is only the part PesoLens cannot see — `paidBeforeTracking` — because the recorded
 * payments count by themselves. `tracked` is how many installments those payments account for.
 *   · a new loan: the total entered is the frozen number
 *   · total unchanged: the frozen number is left exactly as it was (even negative), so saving a note moves nothing
 *   · total changed: refused if it is below `tracked` (delete a payment to take an installment back); otherwise the
 *     frozen number becomes the total less `tracked`
 */
export function paidBeforeTrackingFromEntry({ loan, entered, tracked }) {
  if (!loan) return { ok: true, value: entered }
  if (entered !== (loan.installmentsPaid || 0)) {
    if (entered < tracked) return { ok: false, tracked }
    return { ok: true, value: entered - tracked }
  }
  if (typeof loan.paidBeforeTracking === 'number') return { ok: true, value: loan.paidBeforeTracking }
  return { ok: true, value: entered - tracked }
}
