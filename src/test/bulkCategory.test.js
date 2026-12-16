import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { ruleKeyFor, planBulkCategory } from '../lib/bulkCategory.js'
import { applyBulkCategory } from '../db/bulkCategory.js'

afterEach(async () => { await deleteAllData() })

const t = (id, description, amount = -10000, extra = {}) => ({ id, description, amount, category: 'Uncategorized', type: amount < 0 ? 'expense' : 'income', reviewed: 0, ...extra })

describe('ruleKeyFor — the text a "remember this" rule matches on', () => {
  it('takes the merchant part of a description, lower-cased', () => {
    expect(ruleKeyFor('JOLLIBEE   MAKATI BRANCH')).toBe('jollibee')
    expect(ruleKeyFor('Grab-Ride 123')).toBe('grab')
  })
  it('gives nothing for text too short to be a safe rule', () => {
    expect(ruleKeyFor('GO')).toBe('')
    expect(ruleKeyFor('   ')).toBe('')
  })
})

describe('planBulkCategory', () => {
  const txns = [t(1, 'JOLLIBEE   MAKATI'), t(2, 'JOLLIBEE   QC'), t(3, 'Salary', 500000), t(4, 'Transfer to Maya', -20000, { type: 'transfer', transferGroupId: 'g1' })]

  it('sets the category on every selected row and marks it reviewed', () => {
    const plan = planBulkCategory(txns, 'Food and Dining', { remember: false })
    expect(plan.updates.map((u) => u.id)).toEqual([1, 2, 3])
    expect(plan.updates.every((u) => u.category === 'Food and Dining' && u.reviewed === 1)).toBe(true)
  })

  it('keeps each row\'s direction: money in stays income, money out stays an expense', () => {
    const plan = planBulkCategory(txns, 'Food and Dining', { remember: false })
    expect(plan.updates.find((u) => u.id === 3).type).toBe('income')
    expect(plan.updates.find((u) => u.id === 1).type).toBe('expense')
  })

  it('never touches transfers, and says how many it left alone', () => {
    const plan = planBulkCategory(txns, 'Food and Dining', { remember: false })
    expect(plan.updates.some((u) => u.id === 4)).toBe(false)
    expect(plan.skippedTransfers).toBe(1)
  })

  it('remembering makes one rule per distinct merchant', () => {
    const plan = planBulkCategory(txns, 'Food and Dining', { remember: true })
    expect(plan.rules).toEqual([{ match: 'jollibee', category: 'Food and Dining' }, { match: 'salary', category: 'Food and Dining' }])
  })

  it('does not remember anything when asked not to', () => {
    expect(planBulkCategory(txns, 'Food and Dining', { remember: false }).rules).toEqual([])
  })
})

describe('applyBulkCategory — saves the plan', () => {
  it('updates the rows and adds or updates rules in one go', async () => {
    const [a, b] = await db.transactions.bulkAdd([
      { accountId: 1, date: '2026-12-01', amount: -100, type: 'expense', category: 'Uncategorized', description: 'JOLLIBEE   A', reviewed: 0 },
      { accountId: 1, date: '2026-12-02', amount: -200, type: 'expense', category: 'Uncategorized', description: 'GRAB   B', reviewed: 0 },
    ], { allKeys: true })
    await db.rules.add({ match: 'grab', category: 'Other', createdAt: 1 })
    const rows = await db.transactions.toArray()

    await applyBulkCategory(planBulkCategory(rows, 'Food and Dining', { remember: true }))

    const after = await db.transactions.toArray()
    expect(after.map((r) => r.category)).toEqual(['Food and Dining', 'Food and Dining'])
    expect(after.every((r) => r.reviewed === 1)).toBe(true)
    const rules = (await db.rules.toArray()).map((r) => `${r.match}:${r.category}`).sort()
    expect(rules).toEqual(['grab:Food and Dining', 'jollibee:Food and Dining'])
    expect(a < b).toBe(true)
  })
})
