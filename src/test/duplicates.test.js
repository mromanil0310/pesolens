import { describe, it, expect } from '../testkit/expect.js'
import { findDuplicateGroups, duplicateKey, groupId } from '../lib/duplicates.js'

describe('duplicates — group candidates by account/date/category/description', () => {
  it('groups two matching transactions into one duplicate group', () => {
    const txns = [
      { id: 1, accountId: 1, date: '2026-03-05', category: 'Food and Dining', description: 'Jollibee Katipunan', amount: -25000 },
      { id: 2, accountId: 1, date: '2026-03-05', category: 'Food and Dining', description: 'Jollibee Katipunan', amount: -25000 },
    ]
    const groups = findDuplicateGroups(txns)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(2)
  })

  it('matches even when the amount differs — amount is never part of the key', () => {
    const txns = [
      { id: 1, accountId: 1, date: '2026-03-05', category: 'Food and Dining', description: 'Jollibee Katipunan', amount: -25000 },
      { id: 2, accountId: 1, date: '2026-03-05', category: 'Food and Dining', description: 'Jollibee Katipunan', amount: -24999 },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(1)
  })

  it('is case- and whitespace-insensitive on description', () => {
    const txns = [
      { id: 1, accountId: 1, date: '2026-03-05', category: 'Groceries', description: '  SM   Supermarket  ' },
      { id: 2, accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'sm supermarket' },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(1)
  })

  it('does not group a single, unmatched transaction', () => {
    const txns = [{ id: 1, accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' }]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('does not group across different accounts', () => {
    const txns = [
      { id: 1, accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' },
      { id: 2, accountId: 2, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('does not group different dates, categories, or descriptions', () => {
    const base = { accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' }
    const txns = [
      { id: 1, ...base },
      { id: 2, ...base, date: '2026-03-06' },
      { id: 3, ...base, category: 'Shopping' },
      { id: 4, ...base, description: 'SM North EDSA' },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('excludes sample/demo transactions from duplicate detection', () => {
    const txns = [
      { id: 1, accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket', isSample: 1 },
      { id: 2, accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket', isSample: 1 },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('finds three-way duplicates as a single group of three, not three pairs', () => {
    const base = { accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' }
    const txns = [{ id: 1, ...base }, { id: 2, ...base }, { id: 3, ...base }]
    const groups = findDuplicateGroups(txns)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(3)
  })

  it('returns an empty array for no input', () => {
    expect(findDuplicateGroups([])).toHaveLength(0)
    expect(findDuplicateGroups(undefined)).toHaveLength(0)
  })
})

describe('duplicateKey', () => {
  it('produces the same key for case/whitespace variants, a different key otherwise', () => {
    const a = duplicateKey({ accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM Supermarket' })
    const b = duplicateKey({ accountId: 1, date: '2026-03-05', category: 'Groceries', description: '  sm   supermarket  ' })
    const c = duplicateKey({ accountId: 1, date: '2026-03-05', category: 'Groceries', description: 'SM North EDSA' })
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})

describe('duplicates — transfers are matched by accounts/amount/date, not description', () => {
  // Two manually-entered transfers of the same real movement, worded
  // differently each time — exactly what a user re-entering the same
  // transfer twice (or three times) would produce.
  function transferPair(id, tgId, { amount = 500000, date = '2026-12-08', desc } = {}) {
    return [
      { id: id, accountId: 10, transferGroupId: tgId, type: 'transfer', category: 'Internal Transfer', date, amount: -amount, description: desc },
      { id: id + 1, accountId: 20, transferGroupId: tgId, type: 'transfer', category: 'Internal Transfer', date, amount, description: desc },
    ]
  }

  it('groups the same transfer entered twice with different wording', () => {
    const txns = [
      ...transferPair(1, 'g1', { desc: 'Money transfer from Chinabank to GCash' }),
      ...transferPair(3, 'g2', { desc: 'Fund transfer from Chinabank to GCash' }),
    ]
    const groups = findDuplicateGroups(txns)
    // One group for each leg's account (China Bank side, GCash side) — 2 groups of 2.
    expect(groups).toHaveLength(2)
    expect(groups.every((g) => g.length === 2)).toBe(true)
  })

  it('does not group two transfers of a different amount between the same accounts', () => {
    const txns = [
      ...transferPair(1, 'g1', { amount: 500000 }),
      ...transferPair(3, 'g2', { amount: 300000 }),
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('does not group two transfers on different dates', () => {
    const txns = [
      ...transferPair(1, 'g1', { date: '2026-12-08' }),
      ...transferPair(3, 'g2', { date: '2026-12-09' }),
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('does not group a transfer leg with a regular income/expense row sharing its account', () => {
    const txns = [
      { id: 1, accountId: 10, transferGroupId: 'g1', type: 'transfer', category: 'Internal Transfer', date: '2026-12-08', amount: -5000, description: 'x' },
      { id: 2, accountId: 20, transferGroupId: 'g1', type: 'transfer', category: 'Internal Transfer', date: '2026-12-08', amount: 5000, description: 'x' },
      { id: 3, accountId: 10, type: 'expense', category: 'Internal Transfer', date: '2026-12-08', amount: -5000, description: 'x' },
    ]
    expect(findDuplicateGroups(txns)).toHaveLength(0)
  })

  it('still groups an unpaired legacy transfer leg (no sibling) by account/amount/date', () => {
    const txns = [
      { id: 1, accountId: 10, transferGroupId: 'g1', type: 'transfer', category: 'Internal Transfer', date: '2026-12-08', amount: -5000, description: 'Transfer' },
      { id: 2, accountId: 10, transferGroupId: 'g2', type: 'transfer', category: 'Internal Transfer', date: '2026-12-08', amount: -5000, description: 'Transfer' },
    ]
    const groups = findDuplicateGroups(txns)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(2)
  })

  // A generic, un-customized description ("Account transfer") carries no
  // information that it's THIS specific transfer — unlike "Fund transfer
  // from Chinabank to GCash", which names both ends of the movement. Even
  // sharing the same account/amount/date, the two must not be assumed to
  // be the same real-world transfer just because one of them is generic.
  it('does not group a generic "Account transfer" with a specifically-worded transfer sharing its account/amount/date', () => {
    const txns = [
      ...transferPair(1, 'g1', { desc: 'Account transfer' }),
      ...transferPair(3, 'g2', { desc: 'Fund transfer from Chinabank to GCash' }),
      ...transferPair(5, 'g3', { desc: 'Fund transfer from Chinabank to GCash' }),
      ...transferPair(7, 'g4', { desc: 'Fund transfer from Chinabank to GCash' }),
    ]
    const groups = findDuplicateGroups(txns)
    // One group of 3 per leg's account — the "Fund transfer..." trio —
    // with "Account transfer" excluded from both, not swept into either.
    expect(groups).toHaveLength(2)
    expect(groups.every((g) => g.length === 3)).toBe(true)
    for (const g of groups) {
      expect(g.some((t) => t.description === 'Account transfer')).toBe(false)
    }
  })

  it('still groups two generic "Account transfer" entries with each other', () => {
    const txns = [
      ...transferPair(1, 'g1', { desc: 'Account transfer' }),
      ...transferPair(3, 'g2', { desc: 'Account transfer' }),
    ]
    const groups = findDuplicateGroups(txns)
    expect(groups).toHaveLength(2)
    expect(groups.every((g) => g.length === 2)).toBe(true)
  })
})

describe('groupId', () => {
  it('is stable regardless of array order, and distinct for a different set of ids', () => {
    const a = groupId([{ id: 3 }, { id: 1 }])
    const b = groupId([{ id: 1 }, { id: 3 }])
    const c = groupId([{ id: 1 }, { id: 2 }])
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})
