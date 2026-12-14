// sampleReceivables.test.js — the demo data now includes receivables. They must be posted the way a real user's
// would be, flagged as sample, and vanish completely with "Remove sample data".
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, clearSampleData } from '../db/db.js'
import { loadSampleData } from '../db/seed.js'
import { outstanding, receivableStatus, summarizeReceivables } from '../lib/receivables.js'
import { todayISO } from '../lib/format.js'
import { totalIncome } from '../lib/analytics.js'

afterEach(async () => { await deleteAllData() })

const rowsOf = (all, id) => all.filter((t) => t.receivableId === id)

describe('sample data with receivables', () => {
  it('adds two loans and an expected 13th month pay, every one flagged as sample', async () => {
    await loadSampleData()
    const receivables = await db.receivables.toArray()
    expect(receivables.length).toBe(3)
    expect(receivables.every((r) => r.isSample === 1)).toBe(true)
    expect(receivables.filter((r) => r.kind === 'loan').length).toBe(2)
    expect(receivables.filter((r) => r.kind === 'income').length).toBe(1)
  })

  it('every transaction behind a sample receivable is flagged as sample too', async () => {
    await loadSampleData()
    const linked = (await db.transactions.toArray()).filter((t) => t.receivableId != null)
    expect(linked.length).toBe(3)                       // two lends and one repayment
    expect(linked.every((t) => t.isSample === 1)).toBe(true)
  })

  it('the sample numbers tell a believable story: one loan part-repaid, one overdue, income still expected', async () => {
    await loadSampleData()
    const all = await db.transactions.toArray()
    const today = todayISO()
    const byName = Object.fromEntries((await db.receivables.toArray()).map((r) => [r.borrower || r.title, r]))
    const ana = byName['Ana (sample)'], ben = byName['Ben (sample)'], bonus = byName['13th Month Pay (sample)']
    expect(outstanding(ana, rowsOf(all, ana.id))).toBe(300000)
    expect(receivableStatus(ana, rowsOf(all, ana.id), today)).toBe('partial')
    expect(receivableStatus(ben, rowsOf(all, ben.id), today)).toBe('overdue')
    expect(receivableStatus(bonus, rowsOf(all, bonus.id), today)).toBe('expected')
    const s = summarizeReceivables(await db.receivables.toArray(), all, today)
    expect(s.expectedIncome).toBe(2850000)
    expect(s.overdue).toEqual({ count: 1, amount: 150000 })
    expect(s.totalOutstanding).toBe(300000 + 150000 + 2850000)
  })

  it('the expected bonus has not been counted as income, and lending is not an expense', async () => {
    await loadSampleData()
    const all = await db.transactions.toArray()
    expect(all.some((t) => /13th Month/i.test(t.description) && t.receivableId != null)).toBe(false)
    const lentRows = all.filter((t) => t.kind === 'receivable_disbursement' || t.kind === 'receivable_collection')
    expect(lentRows.every((t) => t.type === 'transfer')).toBe(true)
    // income is exactly what it was before receivables were added to the sample: none of it comes from a receivable
    expect(totalIncome(all.filter((t) => t.receivableId == null))).toBe(totalIncome(all))
  })

  it('"Remove sample data" takes every receivable and its transactions, leaving nothing behind', async () => {
    await loadSampleData()
    await clearSampleData()
    expect(await db.receivables.count()).toBe(0)
    expect(await db.transactions.count()).toBe(0)
    expect(await db.accounts.count()).toBe(0)
  })
})
