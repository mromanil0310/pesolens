import { describe, it, expect } from '../testkit/expect.js'
import { detectSubscriptions, annualizedCost, merchantKey, estimateNext, monthlyCost, totalMonthlyCost, subscriptionDue } from '../lib/subscriptions.js'

describe('estimateNext — next payment date (QA-DEF-0004)', () => {
  it('weekly/biweekly add exact days (no Asia/Manila off-by-one)', () => {
    expect(estimateNext('2026-12-01', { frequency: 'weekly', period: 7 })).toBe('2026-12-08')
    expect(estimateNext('2026-12-01', { frequency: 'biweekly', period: 14 })).toBe('2026-12-15')
  })
  it('monthly clamps to the last valid day, never Feb 31', () => {
    expect(estimateNext('2026-01-31', { frequency: 'monthly', period: 30 })).toBe('2026-02-28')
    expect(estimateNext('2024-01-31', { frequency: 'monthly', period: 30 })).toBe('2024-02-29')
    expect(estimateNext('2026-03-15', { frequency: 'monthly', period: 30 })).toBe('2026-04-15')
  })
  it('annual clamps leap day in non-leap years', () => {
    expect(estimateNext('2024-02-29', { frequency: 'annual', period: 365 })).toBe('2025-02-28')
    expect(estimateNext('2026-07-01', { frequency: 'annual', period: 365 })).toBe('2027-07-01')
  })
})

describe('subscriptions — recurring detection', () => {
  it('detects a monthly charge seen 3+ times at a steady amount', () => {
    const txns = [
      { accountId: 1, date: '2026-01-06', amount: -54900, description: 'NETFLIX.COM', merchant: 'Netflix', type: 'expense', category: 'Subscriptions' },
      { accountId: 1, date: '2026-02-06', amount: -54900, description: 'NETFLIX.COM', merchant: 'Netflix', type: 'expense', category: 'Subscriptions' },
      { accountId: 1, date: '2026-03-06', amount: -54900, description: 'NETFLIX.COM', merchant: 'Netflix', type: 'expense', category: 'Subscriptions' },
    ]
    const subs = detectSubscriptions(txns)
    expect(subs).toHaveLength(1)
    expect(subs[0].frequency).toBe('monthly')
    expect(subs[0].amount).toBe(54900)
    expect(subs[0].count).toBe(3)
  })

  it('does NOT flag irregular variable spending at the same merchant', () => {
    const txns = [
      { accountId: 1, date: '2026-01-02', amount: -12000, description: 'GRABFOOD', type: 'expense' },
      { accountId: 1, date: '2026-01-05', amount: -38000, description: 'GRABFOOD', type: 'expense' },
      { accountId: 1, date: '2026-01-19', amount: -51000, description: 'GRABFOOD', type: 'expense' },
    ]
    // Varying amounts and irregular gaps should not be called a subscription.
    expect(detectSubscriptions(txns)).toHaveLength(0)
  })

  it('needs at least 3 occurrences', () => {
    const txns = [
      { accountId: 1, date: '2026-01-06', amount: -19400, description: 'SPOTIFY', type: 'expense' },
      { accountId: 1, date: '2026-02-06', amount: -19400, description: 'SPOTIFY', type: 'expense' },
    ]
    expect(detectSubscriptions(txns)).toHaveLength(0)
  })

  it('annualized cost by frequency', () => {
    expect(annualizedCost(54900, 'monthly')).toBe(54900 * 12)
    expect(annualizedCost(10000, 'weekly')).toBe(10000 * 52)
    expect(annualizedCost(120000, 'annual')).toBe(120000)
  })

  it('merchant key strips numbers and ref codes', () => {
    expect(merchantKey('SPOTIFY P12345 REF 998')).toBe('spotify')
    expect(merchantKey('NETFLIX.COM')).toContain('netflix')
  })
})

describe('monthlyCost / totalMonthlyCost', () => {
  it('monthly is itself; annual divided by 12', () => {
    expect(monthlyCost(54900, 'monthly')).toBe(54900)
    expect(monthlyCost(120000, 'annual')).toBe(10000)
  })
  it('weekly ×4.33, biweekly ×2.17 (average weeks/fortnights per month)', () => {
    expect(monthlyCost(10000, 'weekly')).toBeCloseTo(43300, 0)
    expect(monthlyCost(10000, 'biweekly')).toBeCloseTo(21700, 0)
  })
  it('sums only what it is given — the caller filters to confirmed subscriptions', () => {
    const subs = [
      { amount: 54900, frequency: 'monthly' },
      { amount: 19400, frequency: 'monthly' },
      { amount: 120000, frequency: 'annual' },
    ]
    expect(totalMonthlyCost(subs)).toBe(54900 + 19400 + 10000)
  })
  it('handles an empty or missing list', () => {
    expect(totalMonthlyCost([])).toBe(0)
    expect(totalMonthlyCost(undefined)).toBe(0)
  })
})

describe('subscriptionDue', () => {
  const sub = { merchantKey: 'netflix', amount: 54900, frequency: 'monthly', nextDate: '2027-01-06' }

  it('is paid when the most recent matching payment still covers today, even if it is far from the stored nextDate', () => {
    // QA case: nextDate is next month's estimate, but this month's charge (well
    // outside any small day-tolerance window around nextDate) already landed.
    const txns = [{ date: '2026-12-06', amount: -54900, description: 'NETFLIX', type: 'expense' }]
    const due = subscriptionDue(sub, txns, { today: '2026-12-09' })
    expect(due.status).toBe('paid')
    expect(due.transaction.description).toBe('NETFLIX')
    expect(due.dueDate).toBe('2026-12-06') // the actual payment date, not the projected next due
  })

  it('falls back to nextDate once the last payment no longer covers today', () => {
    const txns = [{ date: '2026-10-06', amount: -54900, description: 'NETFLIX', type: 'expense' }]
    const due = subscriptionDue(sub, txns, { today: '2026-12-09' })
    expect(due.status).toBe('upcoming') // nextDate 2027-01-06 hasn't passed either
    expect(due.transaction).toBeNull()
  })

  it('a manually-added subscription (synthetic merchantKey) does not match an unrelated transaction by merchant or category', () => {
    const manual = { merchantKey: 'manual-claude', amount: 150000, frequency: 'monthly', nextDate: '2026-12-26' }
    const txns = [{ date: '2026-11-26', amount: -150000, description: 'ANTHROPIC CLAUDE', type: 'expense' }]
    const due = subscriptionDue(manual, txns, { today: '2026-12-09' })
    expect(due.transaction).toBeNull()
    expect(due.status).toBe('upcoming')
  })

  it('a manually-added subscription is "paid" once a same-category transaction is recorded (Record payment)', () => {
    const manual = { merchantKey: 'manual-claude', amount: 150000, frequency: 'monthly', nextDate: '2026-12-26', category: 'Subscriptions' }
    const txns = [{ date: '2026-12-10', amount: -150000, description: 'Claude payment', category: 'Subscriptions', type: 'expense' }]
    const due = subscriptionDue(manual, txns, { today: '2026-12-10' })
    expect(due.status).toBe('paid')
    expect(due.transaction.description).toBe('Claude payment')
    expect(due.dueDate).toBe('2026-12-10')
  })

  it('the category fallback still respects the amount tolerance', () => {
    const manual = { merchantKey: 'manual-claude', amount: 150000, frequency: 'monthly', nextDate: '2026-12-26', category: 'Subscriptions' }
    const txns = [{ date: '2026-12-10', amount: -300000, description: 'Something else', category: 'Subscriptions', type: 'expense' }]
    const due = subscriptionDue(manual, txns, { today: '2026-12-10' })
    expect(due.status).toBe('upcoming') // amount too far off to count as a match; nextDate hasn't passed
    expect(due.transaction).toBeNull()
  })

  it('the category fallback expires once the covered period has passed', () => {
    const manual = { merchantKey: 'manual-claude', amount: 150000, frequency: 'monthly', nextDate: '2026-12-26', category: 'Subscriptions' }
    const txns = [{ date: '2026-10-10', amount: -150000, description: 'Claude payment', category: 'Subscriptions', type: 'expense' }]
    const due = subscriptionDue(manual, txns, { today: '2026-12-10' })
    expect(due.status).toBe('upcoming') // old payment no longer covers today; nextDate 2026-12-26 hasn't passed
    expect(due.transaction).toBeNull()
  })

  it('ignores a transaction from a different merchant even if amount/date match', () => {
    const txns = [{ date: '2026-12-06', amount: -54900, description: 'SPOTIFY', type: 'expense' }]
    const due = subscriptionDue(sub, txns, { today: '2026-12-09' })
    expect(due.transaction).toBeNull()
  })

  it('ignores a transfer even if merchant/amount/date match', () => {
    const txns = [{ date: '2026-12-06', amount: -54900, description: 'NETFLIX', type: 'transfer' }]
    const due = subscriptionDue(sub, txns, { today: '2026-12-09' })
    expect(due.transaction).toBeNull()
  })

  it('rejects an amount more than 15% off', () => {
    const txns = [{ date: '2026-12-06', amount: -70000, description: 'NETFLIX', type: 'expense' }]
    const due = subscriptionDue(sub, txns, { today: '2026-12-09' })
    expect(due.transaction).toBeNull()
  })

  it('an unmatched past due is overdue; an unmatched future due is upcoming', () => {
    expect(subscriptionDue({ ...sub, nextDate: '2026-12-01' }, [], { today: '2026-12-09' }).status).toBe('overdue')
    expect(subscriptionDue(sub, [], { today: '2026-12-09' }).status).toBe('upcoming')
  })

  it('returns null without a next date', () => {
    expect(subscriptionDue({ ...sub, nextDate: null }, [])).toBeNull()
  })
})
