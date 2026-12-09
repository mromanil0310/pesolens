// budgets.js — which budget categories are "mandatory and fixed" rather than a
// number the user tweaks.
//
// Subscriptions, Insurance and Debt Payments (loans) already have their own
// trackers (the Subscriptions, Insurance and Loans pages) with real monthly
// totals, so their budget limit is always computed live from that data — the
// stored `limit` on the budget row is never the source of truth, and the
// user can't type a different number here; change the amount on the owning
// page instead. Rent has no such tracker, so it works differently: the user
// sets it once when the budget is created, then it's locked — a real lease
// amount shouldn't silently drift from an accidental edit.

import { totalMonthlyCost } from './subscriptions.js'
import { monthlyCost as insuranceMonthlyCost } from './insurance.js'
import { totalMonthlyDue as loansMonthlyDue } from './loans.js'

/** Categories whose limit is always computed from live data, never typed in. */
export const AUTO_BUDGET_CATEGORIES = ['Subscriptions', 'Insurance', 'Debt Payments']

/** Categories whose limit can't be edited once the budget exists. */
export const LOCKED_BUDGET_CATEGORIES = ['Rent', ...AUTO_BUDGET_CATEGORIES]

/** The page that owns each auto category's amount, for UI hints. */
export const AUTO_BUDGET_PAGE_NAME = { Subscriptions: 'Subscriptions', Insurance: 'Insurance', 'Debt Payments': 'Loans' }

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
 * insurance/loans data; any other category (including a locked-but-manual
 * one like Rent) just uses what's stored.
 */
export function effectiveLimit(budget, subscriptions, insurancePolicies, loans) {
  if (budget.category === 'Subscriptions') {
    const confirmed = (subscriptions || []).filter((s) => s.status === 'confirmed')
    return Math.round(totalMonthlyCost(confirmed))
  }
  if (budget.category === 'Insurance') {
    return Math.round(
      (insurancePolicies || []).reduce((a, p) => a + insuranceMonthlyCost(p.premiumAmount, p.frequency), 0)
    )
  }
  if (budget.category === 'Debt Payments') {
    return Math.round(loansMonthlyDue(loans))
  }
  return budget.limit
}
