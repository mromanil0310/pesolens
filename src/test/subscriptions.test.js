import { describe, it, expect } from '../testkit/expect.js'
import { detectSubscriptions, annualizedCost, merchantKey, estimateNext } from '../lib/subscriptions.js'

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
