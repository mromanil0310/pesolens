// budgets.js — which budget categories are "mandatory and fixed" rather than a
// number the user tweaks.
//
// Subscriptions, Insurance and Debt Payments already have their own trackers
// (the Subscriptions, Insurance, Loans and Accounts pages) with real monthly
// totals, so their budget limit is always computed live from that data — the
// stored `limit` on the budget row is never the source of truth, and the
// user can't type a different number here; change the amount on the owning
// page instead. Rent has no such tracker, so it works differently: the user
// sets it once when the budget is created, then it's locked — a real lease
// amount shouldn't silently drift from an accidental edit.
//
// Debt Payments specifically covers two sources: fixed-installment loans
// (the Loans page) AND credit cards (amount currently owed, from Accounts) —
// a credit card has no separate "monthly due" field of its own, so its full
// outstanding balance is what's budgeted to pay down.

import { totalMonthlyCost } from './subscriptions.js'
import { totalDueInMonth as insuranceDueInMonth } from './insurance.js'
import { currentMonthKey } from './format.js'
import { totalMonthlyDue as loansMonthlyDue } from './loans.js'
import { accountBalance } from '../db/db.js'

/** Categories whose limit is always computed from live data, never typed in. */
export const AUTO_BUDGET_CATEGORIES = ['Subscriptions', 'Insurance', 'Debt Payments']

/** Categories whose limit can't be edited once the budget exists. */
export const LOCKED_BUDGET_CATEGORIES = ['Rent', ...AUTO_BUDGET_CATEGORIES]

/** The page that owns each auto category's amount, for UI hints. */
export const AUTO_BUDGET_PAGE_NAME = { Subscriptions: 'Subscriptions', Insurance: 'Insurance', 'Debt Payments': 'Loans' }

/** Credit cards with something owed: how many, and the total in centavos. */
export function creditCardsOwing(accounts, txns) {
  const byAccount = new Map()
  for (const t of txns || []) {
    if (!byAccount.has(t.accountId)) byAccount.set(t.accountId, [])
    byAccount.get(t.accountId).push(t)
  }
  let count = 0
  let total = 0
  for (const a of (accounts || []).filter((x) => x.type === 'credit')) {
    const owed = Math.max(0, accountBalance(a, byAccount.get(a.id) || []))
    if (owed > 0) { count++; total += owed }
  }
  return { count, total }
}

/** Total currently owed across credit-card accounts, in centavos. */
export function totalCreditCardDebt(accounts, txns) {
  return creditCardsOwing(accounts, txns).total
}

export function isAutoBudgetCategory(category) {
  return AUTO_BUDGET_CATEGORIES.includes(category)
}

export function isLockedBudgetCategory(category) {
  return LOCKED_BUDGET_CATEGORIES.includes(category)
}

/**
 * True when this budget's limit field should be disabled in the UI.
 * `isExisting` is false for a brand-new budget not yet saved (Rent can still
 * be typed in once, at creation).
 */
export function isLimitLocked(category, isExisting) {
  if (isAutoBudgetCategory(category)) return true
  if (category === 'Rent') return !!isExisting
  return false
}

/**
 * The limit actually used for a budget row. For an auto category this
 * ignores the stored value and computes it fresh from the live subscriptions/
 * insurance/loans/accounts data (insurance: only the premiums due in `month`); any other category (including a
 * locked-but-manual one like Rent) just uses what's stored.
 */
export function effectiveLimit(budget, subscriptions, insurancePolicies, loans, accounts, txns, month = currentMonthKey()) {
  if (budget.category === 'Subscriptions') {
    const confirmed = (subscriptions || []).filter((s) => s.status === 'confirmed')
    return Math.round(totalMonthlyCost(confirmed))
  }
  if (budget.category === 'Insurance') {
    // Only what is billed in this month — a quarterly premium counts in its
    // due month and is 0 in the two between.
    return Math.round(insuranceDueInMonth(insurancePolicies, month))
  }
  if (budget.category === 'Debt Payments') {
    return Math.round(loansMonthlyDue(loans) + totalCreditCardDebt(accounts, txns))
  }
  return budget.limit
}
