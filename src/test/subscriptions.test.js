import { describe, it, expect } from '../testkit/expect.js'
import { detectSubscriptions, annualizedCost, merchantKey } from '../lib/subscriptions.js'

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
