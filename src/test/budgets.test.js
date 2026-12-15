import { describe, it, expect } from '../testkit/expect.js'
import {
  AUTO_BUDGET_CATEGORIES, LOCKED_BUDGET_CATEGORIES,
  isAutoBudgetCategory, isLockedBudgetCategory, isLimitLocked, effectiveLimit, totalCreditCardDebt,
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

  it('Insurance ignores the stored limit and counts only the premiums due in the month', () => {
    const budget = { category: 'Insurance', limit: 1 }
    const policies = [
      { startDate: '2026-05-10', premiumAmount: 120000, frequency: 'monthly' },
      { startDate: '2026-03-15', premiumAmount: 1800000, frequency: 'annual' },
      { startDate: '2026-12-26', premiumAmount: 1250000, frequency: 'quarterly' },
    ]
    const limit = (month) => effectiveLimit(budget, [], policies, [], [], [], month)
    expect(limit('2027-01')).toBe(120000)                     // monthly only
    expect(limit('2027-02')).toBe(120000)
    expect(limit('2027-03')).toBe(120000 + 1800000 + 1250000) // annual and quarterly both fall due
    expect(limit('2027-04')).toBe(120000)
  })

  it('Debt Payments ignores the stored limit and sums not-yet-paid-off loans\' monthly due live', () => {
    const budget = { category: 'Debt Payments', limit: 1 }
    const loans = [
      { originalAmount: 1000000, monthlyDue: 50000, installmentsPaid: 0 },
      { originalAmount: 100000, monthlyDue: 20000, installmentsPaid: 5 }, // paid off — excluded
    ]
    expect(effectiveLimit(budget, [], [], loans)).toBe(50000)
  })

  it('Debt Payments adds credit cards\' current amount owed on top of loan dues', () => {
    const budget = { category: 'Debt Payments', limit: 1 }
    const loans = [{ originalAmount: 1000000, monthlyDue: 50000, installmentsPaid: 0 }]
    const accounts = [
      { id: 1, type: 'credit', openingBalance: 300000 },
      { id: 2, type: 'savings', openingBalance: 999999 }, // not a credit card — excluded
    ]
    const txns = [{ accountId: 1, amount: -5000 }] // a purchase increases what's owed
    expect(effectiveLimit(budget, [], [], loans, accounts, txns)).toBe(50000 + 305000)
  })

  it('Debt Payments with no loans and no credit cards is 0', () => {
    expect(effectiveLimit({ category: 'Debt Payments', limit: 1 }, [], [], [], [], [])).toBe(0)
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

describe('totalCreditCardDebt', () => {
  it('sums only credit-card accounts\' current amount owed', () => {
    const accounts = [
      { id: 1, type: 'credit', openingBalance: 100000 },
      { id: 2, type: 'credit', openingBalance: 50000 },
      { id: 3, type: 'loan', openingBalance: 999999 }, // not a credit card
      { id: 4, type: 'savings', openingBalance: 999999 },
    ]
    const txns = [
      { accountId: 1, amount: -10000 }, // a purchase increases debt owed
      { accountId: 2, amount: 20000 }, // a payment reduces debt owed
    ]
    expect(totalCreditCardDebt(accounts, txns)).toBe(110000 + 30000)
  })

  it('never goes negative for a card paid down below its opening balance', () => {
    const accounts = [{ id: 1, type: 'credit', openingBalance: 10000 }]
    const txns = [{ accountId: 1, amount: 50000 }]
    expect(totalCreditCardDebt(accounts, txns)).toBe(0)
  })

  it('handles empty or missing input', () => {
    expect(totalCreditCardDebt([], [])).toBe(0)
    expect(totalCreditCardDebt(undefined, undefined)).toBe(0)
  })
})
