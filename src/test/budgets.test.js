import { describe, it, expect } from '../testkit/expect.js'
import {
  AUTO_BUDGET_CATEGORIES, LOCKED_BUDGET_CATEGORIES,
  isAutoBudgetCategory, isLockedBudgetCategory, isLimitLocked, effectiveLimit,
} from '../lib/budgets.js'

describe('fixed budget categories', () => {
  it('Subscriptions, Insurance and Debt Payments are auto-computed, and therefore also locked', () => {
    expect(AUTO_BUDGET_CATEGORIES).toContain('Subscriptions')
    expect(AUTO_BUDGET_CATEGORIES).toContain('Insurance')
    expect(AUTO_BUDGET_CATEGORIES).toContain('Debt Payments')
    expect(isAutoBudgetCategory('Subscriptions')).toBe(true)
    expect(isAutoBudgetCategory('Insurance')).toBe(true)
    expect(isAutoBudgetCategory('Debt Payments')).toBe(true)
    expect(isLockedBudgetCategory('Subscriptions')).toBe(true)
    expect(isLockedBudgetCategory('Insurance')).toBe(true)
    expect(isLockedBudgetCategory('Debt Payments')).toBe(true)
  })

  it('Rent is locked but not auto-computed', () => {
    expect(LOCKED_BUDGET_CATEGORIES).toContain('Rent')
    expect(isAutoBudgetCategory('Rent')).toBe(false)
    expect(isLockedBudgetCategory('Rent')).toBe(true)
  })

  it('an ordinary category (e.g. Groceries) is neither auto nor locked', () => {
    expect(isAutoBudgetCategory('Groceries')).toBe(false)
    expect(isLockedBudgetCategory('Groceries')).toBe(false)
  })
})

describe('isLimitLocked', () => {
  it('Subscriptions/Insurance are locked whether the budget is new or existing', () => {
    expect(isLimitLocked('Subscriptions', false)).toBe(true)
    expect(isLimitLocked('Subscriptions', true)).toBe(true)
    expect(isLimitLocked('Insurance', false)).toBe(true)
  })

  it('Rent is editable only while being created, then locks', () => {
    expect(isLimitLocked('Rent', false)).toBe(false)
    expect(isLimitLocked('Rent', true)).toBe(true)
  })

  it('an ordinary category is never locked', () => {
    expect(isLimitLocked('Groceries', false)).toBe(false)
    expect(isLimitLocked('Groceries', true)).toBe(false)
  })
})

describe('effectiveLimit', () => {
  it('Subscriptions ignores the stored limit and sums confirmed subscriptions live', () => {
    const budget = { category: 'Subscriptions', limit: 999999 } // stale/irrelevant stored value
    const subs = [
      { amount: 54900, frequency: 'monthly', status: 'confirmed' },
      { amount: 19400, frequency: 'monthly', status: 'confirmed' },
    ]
    expect(effectiveLimit(budget, subs, [], [])).toBe(54900 + 19400)
  })

  it('Subscriptions excludes ignored (declined) suggestions, not just confirmed ones', () => {
    const budget = { category: 'Subscriptions', limit: 999999 }
    const subs = [
      { amount: 54900, frequency: 'monthly', status: 'confirmed' },
      { amount: 999900, frequency: 'monthly', status: 'ignored' }, // declined suggestion — must not count
    ]
    expect(effectiveLimit(budget, subs, [], [])).toBe(54900)
  })

  it('Insurance ignores the stored limit and sums policies\' monthly-equivalent cost live', () => {
    const budget = { category: 'Insurance', limit: 1 }
    const policies = [
      { premiumAmount: 120000, frequency: 'monthly' },
      { premiumAmount: 1800000, frequency: 'annual' }, // 150000/month
    ]
    expect(effectiveLimit(budget, [], policies, [])).toBe(120000 + 150000)
  })

  it('Debt Payments ignores the stored limit and sums not-yet-paid-off loans\' monthly due live', () => {
    const budget = { category: 'Debt Payments', limit: 1 }
    const loans = [
      { originalAmount: 1000000, monthlyDue: 50000, monthsPaid: 0 },
      { originalAmount: 100000, monthlyDue: 20000, monthsPaid: 5 }, // paid off — excluded
    ]
    expect(effectiveLimit(budget, [], [], loans)).toBe(50000)
  })

  it('Rent and any other category use the stored limit as-is', () => {
    expect(effectiveLimit({ category: 'Rent', limit: 1500000 }, [], [], [])).toBe(1500000)
    expect(effectiveLimit({ category: 'Groceries', limit: 800000 }, [], [], [])).toBe(800000)
  })

  it('an auto category with nothing tracked yet is 0, not the stored limit', () => {
    expect(effectiveLimit({ category: 'Subscriptions', limit: 500000 }, [], [], [])).toBe(0)
    expect(effectiveLimit({ category: 'Debt Payments', limit: 500000 }, [], [], [])).toBe(0)
  })
})
