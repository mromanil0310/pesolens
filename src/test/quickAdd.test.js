// quickAdd.test.js — Mobile Mode: Quick Add, day totals and the daily summary.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { saveQuickEntry, saveQuickTransfer, ensureCashWallet } from '../db/quickAdd.js'
import { buildQuickEntry, summarizeDay, QUICK_CATEGORIES } from '../lib/quickAdd.js'
import { EXPENSE_CATEGORIES } from '../lib/categories.js'

const date = '2026-12-12'
const fare = (extra = {}) => ({ amount: '13', category: 'Transportation', label: 'Fare', accountId: 1, date, ...extra })

afterEach(async () => {
  await deleteAllData()
})

describe('Quick Add — building a record', () => {
  it('stores an expense as negative integer centavos with only an amount given', () => {
    const { record } = buildQuickEntry(fare({ amount: '1,234.56' }))
    expect(record.amount).toBe(-123456)
    expect(record.type).toBe('expense')
    expect(record.description).toBe('Fare')
  })

  it('stores income as positive', () => {
    expect(buildQuickEntry(fare({ type: 'income' })).record.amount).toBe(1300)
  })

  it('rejects a missing or zero amount', () => {
    expect(Boolean(buildQuickEntry(fare({ amount: '' })).error)).toBe(true)
    expect(Boolean(buildQuickEntry(fare({ amount: '0' })).error)).toBe(true)
  })

  it('maps every shortcut to a category that exists', () => {
    expect(QUICK_CATEGORIES.every((c) => EXPENSE_CATEGORIES.includes(c.category))).toBe(true)
  })
})

describe('Quick Add — saving', () => {
  it('keeps separate records unless a day total is asked for', async () => {
    await saveQuickEntry(fare())
    await saveQuickEntry(fare())
    expect(await db.transactions.count()).toBe(2)
  })

  it('adds into the day total when asked', async () => {
    await saveQuickEntry(fare({ addToDayTotal: true }))
    const second = await saveQuickEntry(fare({ addToDayTotal: true }))
    expect(second.merged).toBe(true)
    const rows = await db.transactions.toArray()
    expect(rows.length).toBe(1)
    expect(rows[0].amount).toBe(-2600)
  })

  it('starts a new day total once the earlier one was sent to another device', async () => {
    const first = await saveQuickEntry(fare({ addToDayTotal: true }))
    await db.transactions.update(first.id, { exportedAt: Date.now() })
    await saveQuickEntry(fare({ addToDayTotal: true }))
    expect(await db.transactions.count()).toBe(2)
  })

  it('creates one Cash Wallet, once', async () => {
    const a = await ensureCashWallet()
    const b = await ensureCashWallet()
    expect(a).toBe(b)
    expect(await db.accounts.count()).toBe(1)
  })

  it('records a transfer as two linked legs that are not spending', async () => {
    await saveQuickTransfer({ amountCentavos: 50000, fromAccountId: 1, toAccountId: 2, date })
    const rows = await db.transactions.toArray()
    expect(rows.map((r) => r.amount).sort((a, b) => a - b)).toEqual([-50000, 50000])
    expect(summarizeDay(rows, date).total).toBe(0)
  })
})

describe('daily summary', () => {
  it('totals only that day\'s expenses, by category, leaving out income and transfers', () => {
    const row = (amount, category, extra = {}) => ({ date, amount, category, type: amount < 0 ? 'expense' : 'income', ...extra })
    const summary = summarizeDay([
      row(-1300, 'Transportation'), row(-1300, 'Transportation'), row(-15000, 'Food and Dining'),
      row(100000, 'Salary'), row(-9900, 'Internal Transfer', { type: 'transfer' }),
      { ...row(-500, 'Groceries'), date: '2026-12-11' },
    ], date)
    expect(summary.total).toBe(17600)
    expect(summary.count).toBe(3)
    expect(summary.categories[0]).toEqual({ name: 'Food and Dining', amount: 15000 })
  })
})
