import { describe, it, expect } from '../testkit/expect.js'
import { unpairedFields } from '../db/transferService.js'
import { isTransfer, totalIncome, totalExpenses } from '../lib/analytics.js'

// QA-DEF-0002: when one side of a confirmed transfer is edited/deleted or its
// account is removed, the surviving side must stop being treated as a transfer.
describe('unpairing a confirmed transfer member', () => {
  it('restores a money-in member to income and clears the linkage', () => {
    const txn = { id: 2, amount: 500000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1', reviewed: 1 }
    const f = unpairedFields(txn)
    expect(f.transferGroupId).toBeNull()
    expect(f.type).toBe('income')
    expect(f.category).toBe('Uncategorized') // auto label dropped
    expect(f.reviewed).toBe(0)               // flagged for re-categorization

    // Applying the change makes analytics count it again.
    const updated = { ...txn, ...f }
    expect(isTransfer(updated)).toBe(false)
    expect(totalIncome([updated])).toBe(500000)
  })

  it('restores a money-out member to an expense', () => {
    const txn = { id: 1, amount: -500000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1' }
    const f = unpairedFields(txn)
    expect(f.type).toBe('expense')
    const updated = { ...txn, ...f }
    expect(totalExpenses([updated])).toBe(500000)
  })

  it('preserves a user-chosen category (only replaces the auto Internal Transfer label)', () => {
    const txn = { id: 3, amount: -20000, type: 'transfer', category: 'Groceries', transferGroupId: 'g2' }
    const f = unpairedFields(txn)
    expect(f.category).toBe('Groceries')
    expect(f.reviewed).toBeUndefined() // not force-flagged when the user had set a real category
  })
})
