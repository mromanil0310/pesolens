import { describe, it, expect } from '../testkit/expect.js'
import { findDuplicateGroups, duplicateKey } from '../lib/duplicates.js'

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
