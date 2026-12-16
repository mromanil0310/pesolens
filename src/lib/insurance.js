// insurance.js — track insurance policies (Life, Health, Car, and other types)
// and link their actual premium payments to a schedule of expected dues.
//
// A policy's due schedule is computed, never stored: PesoLens walks forward
// from the policy's start date at its billing frequency, and for each due date
// looks for a matching money-out transaction (same account if one is set,
// category "Insurance", amount within tolerance, dated near the due date).
// Nothing is auto-confirmed — this only reports what it finds so the user can
// see, at a glance, which premiums are paid, due, or overdue.

import { addMonthsISO, addYearsISO, daysBetween, todayISO } from './format.js'
import { dueStatus, sumPaid } from './dueStatus.js'

export const INSURANCE_TYPES = [
  { value: 'life', label: 'Life Insurance' },
  { value: 'health', label: 'Health Insurance' },
  { value: 'car', label: 'Car Insurance' },
  { value: 'other', label: 'Other Insurance' },
]

export const INSURANCE_FREQUENCIES = [
  ['monthly', 'Monthly'],
  ['quarterly', 'Every 3 months'],
  ['semiannual', 'Every 6 months'],
  ['annual', 'Yearly'],
]

function advance(dateISO, frequency) {
  switch (frequency) {
    case 'quarterly': return addMonthsISO(dateISO, 3)
    case 'semiannual': return addMonthsISO(dateISO, 6)
    case 'annual': return addYearsISO(dateISO, 1)
    default: return addMonthsISO(dateISO, 1) // monthly, and any unrecognized value
  }
}

/** What one installment costs: its adjusted amount, if the user set one. */
export function premiumFor(policy, dueDate) {
  return policy.adjustments?.[dueDate] ?? policy.premiumAmount
}

/** Equivalent monthly cost in centavos, for comparing policies of different frequencies. */
export function monthlyCost(premiumAmount, frequency) {
  switch (frequency) {
    case 'quarterly': return premiumAmount / 3
    case 'semiannual': return premiumAmount / 6
    case 'annual': return premiumAmount / 12
    default: return premiumAmount
  }
}

/** Total cost per year in centavos. */
export function annualCost(premiumAmount, frequency) {
  switch (frequency) {
    case 'quarterly': return premiumAmount * 4
    case 'semiannual': return premiumAmount * 2
    case 'annual': return premiumAmount
    default: return premiumAmount * 12
  }
}

/**
 * Every due date for a policy between `fromISO` and `toISO` (inclusive),
 * anchored at `policy.startDate` and stepped at `policy.frequency`. Clipped to
 * `policy.endDate` when the policy has one — no dues are generated past it.
 * Bounded so a bad input (e.g. a frequency that never advances) can't loop
 * forever.
 */
export function dueDatesInRange(policy, fromISO, toISO) {
  if (!policy?.startDate || !fromISO || !toISO || fromISO > toISO) return []
  const effectiveTo = policy.endDate && policy.endDate < toISO ? policy.endDate : toISO
  if (fromISO > effectiveTo) return []
  const dates = []
  let d = policy.startDate
  let guard = 0
  while (d < fromISO && guard < 2000) { d = advance(d, policy.frequency); guard++ }
  while (d <= effectiveTo && guard < 4000) { dates.push(d); d = advance(d, policy.frequency); guard++ }
  return dates
}

/**
 * What is actually billed in one calendar month (`YYYY-MM`), in centavos: the
 * premium of every due that falls in it — adjusted amounts included — or 0 when
 * the policy isn't billed that month (e.g. a quarterly policy in its off months).
 */
export function dueInMonth(policy, month) {
  return dueDatesInRange(policy, `${month}-01`, `${month}-31`)
    .reduce((sum, d) => sum + (premiumFor(policy, d) || 0), 0)
}

/** `dueInMonth` summed over every policy. */
export function totalDueInMonth(policies, month) {
  return (policies || []).reduce((sum, p) => sum + dueInMonth(p, month), 0)
}

/**
 * Match each due date to a payment. A payment recorded against this policy's due
 * (`insuranceId` + `insuranceDue`) always counts, whatever its amount or date.
 * Otherwise the best candidate is a money-out, non-transfer, unlinked transaction categorized "Insurance" — restricted to the policy's
 * own account when one is set — within `amountTolerance` of the premium and
 * within `dayTolerance` days of the due date. Each transaction is used for at
 * most one due. Returns one entry per due date:
 *   { dueDate, amount, status: 'paid'|'overdue'|'upcoming', transaction }
 */
export function matchDuesToPayments(policy, dues, txns, { dayTolerance = 10, amountTolerance = 0.1, today = todayISO() } = {}) {
  const candidates = (txns || []).filter((t) =>
    t.amount < 0 &&
    t.type !== 'transfer' &&
    t.insuranceId == null &&
    t.category === 'Insurance' &&
    (!policy.accountId || t.accountId === policy.accountId)
  )
  const used = new Set()
  // Every payment recorded against a due counts, and they add up: two part payments for the same due are not one.
  const linked = new Map()
  for (const t of txns || []) {
    if (t.insuranceId == null || t.insuranceId !== policy.id) continue
    if (!linked.has(t.insuranceDue)) linked.set(t.insuranceDue, [])
    linked.get(t.insuranceDue).push(t)
  }
  const latest = (list) => list.reduce((a, b) => (a.date > b.date ? a : b))
  return dues.map((dueDate) => {
    const amount = premiumFor(policy, dueDate)
    if (linked.has(dueDate)) {
      const payments = linked.get(dueDate)
      const s = dueStatus({ dueDate, amount, paid: sumPaid(payments) }, today)
      return { dueDate, amount, status: s.status, paid: s.paid, remaining: s.remaining, payments, transaction: latest(payments) }
    }
    let best = null
    for (const t of candidates) {
      if (used.has(t.id)) continue
      const amt = Math.abs(t.amount)
      if (amount > 0 && Math.abs(amt - amount) / amount > amountTolerance) continue
      const gap = daysBetween(dueDate, t.date)
      if (gap > dayTolerance) continue
      if (!best || gap < best.gap) best = { txn: t, gap }
    }
    if (best) used.add(best.txn.id)
    // An unlinked payment that matches by account, category, amount and date still counts as the whole premium.
    if (best) return { dueDate, amount, status: 'paid', paid: Math.abs(best.txn.amount), remaining: 0, payments: [best.txn], transaction: best.txn }
    return {
      dueDate,
      amount,
      status: dueDate < today ? 'overdue' : 'upcoming',
      paid: 0,
      remaining: amount > 0 ? amount : 0,
      payments: [],
      transaction: null,
    }
  })
}

/** The full computed due schedule for one policy over a window around today. */
export function policyDueSchedule(policy, txns, { monthsBack = 6, monthsAhead = 2, today = todayISO() } = {}) {
  const from = addMonthsISO(today, -monthsBack)
  const to = addMonthsISO(today, monthsAhead)
  const dues = dueDatesInRange(policy, from, to)
  return matchDuesToPayments(policy, dues, txns, { today })
}

/** The due date in a schedule closest to today — the one worth showing first. */
export function nearestDue(schedule, today = todayISO()) {
  if (!schedule || schedule.length === 0) return null
  return schedule.reduce((best, d) =>
    (!best || daysBetween(d.dueDate, today) < daysBetween(best.dueDate, today)) ? d : best, null)
}
