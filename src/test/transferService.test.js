import { describe, it, expect } from '../testkit/expect.js'
import { unpairedFields, transferLegs, isManualTransferGroup, MANUAL_TRANSFER_PREFIX } from '../db/transferService.js'
import { isTransfer, totalIncome, totalExpenses } from '../lib/analytics.js'
import { accountBalance } from '../db/db.js'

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

// Fund Transfer (Transactions → Add transaction → Transfer): the user names a
// From account and a To account, and the movement must debit one and credit
// the other — not touch only a single account (the bug this remediates).
describe('building a manual transfer pair (transferLegs)', () => {
  it('debits the From account and credits the To account by the same amount', () => {
    const { out, in: inLeg } = transferLegs({
      groupId: 'TG-manual-1', date: '2026-03-01', description: 'China Bank to GCash',
      notes: '', amountCentavos: 500000, fromAccountId: 7, toAccountId: 3,
    })
    expect(out.accountId).toBe(7)
    expect(out.amount).toBe(-500000)
    expect(inLeg.accountId).toBe(3)
    expect(inLeg.amount).toBe(500000)
    // Both legs are linked and excluded from income/expense totals.
    expect(out.transferGroupId).toBe('TG-manual-1')
    expect(inLeg.transferGroupId).toBe('TG-manual-1')
    expect(isTransfer(out)).toBe(true)
    expect(isTransfer(inLeg)).toBe(true)
  })

  it('takes the amount magnitude only — a negative input still produces the right signs', () => {
    const { out, in: inLeg } = transferLegs({
      groupId: 'g', date: '2026-03-01', amountCentavos: -250000, fromAccountId: 1, toAccountId: 2,
    })
    expect(out.amount).toBe(-250000)
    expect(inLeg.amount).toBe(250000)
  })

  it('each account balance reflects only its own leg, and the pair nets to zero', () => {
    const { out, in: inLeg } = transferLegs({
      groupId: 'g', date: '2026-03-01', amountCentavos: 500000, fromAccountId: 1, toAccountId: 2,
    })
    const chinaBank = accountBalance({ type: 'savings', openingBalance: 1000000 }, [out])
    const gcash = accountBalance({ type: 'ewallet', openingBalance: 0 }, [inLeg])
    expect(chinaBank).toBe(500000) // 10,000 − 5,000
    expect(gcash).toBe(500000)     // 0 + 5,000
    expect(out.amount + inLeg.amount).toBe(0)
  })

  it('a manual transfer pair is excluded from income/expense totals', () => {
    const { out, in: inLeg } = transferLegs({
      groupId: 'g', date: '2026-03-01', amountCentavos: 500000, fromAccountId: 1, toAccountId: 2,
    })
    expect(totalIncome([out, inLeg])).toBe(0)
    expect(totalExpenses([out, inLeg])).toBe(0)
  })
})

describe('isManualTransferGroup', () => {
  it('recognizes a manually-created transfer group id', () => {
    expect(isManualTransferGroup(`${MANUAL_TRANSFER_PREFIX}1700000000000`)).toBe(true)
  })

  it('does not mistake a reconciled-import group id (TransferReconcile.jsx) for a manual one', () => {
    expect(isManualTransferGroup('TG-1700000000000-42')).toBe(false)
  })

  it('handles missing/invalid input safely', () => {
    expect(isManualTransferGroup(null)).toBe(false)
    expect(isManualTransferGroup(undefined)).toBe(false)
  })
})
