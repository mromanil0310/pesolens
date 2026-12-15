// sampleDues.test.js — the demo data now includes a loan the sample user owes and a card with a due day, so the
// Financial Dues page has something real to show. They must be flagged as sample and vanish with "Remove sample data".
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, clearSampleData } from '../db/db.js'
import { loadSampleData } from '../db/seed.js'
import { buildDueItems, summarizeDues, KIND_LOAN, KIND_INSURANCE, KIND_SUBSCRIPTION } from '../lib/dues.js'
import { accountBalance, groupByAccount } from '../lib/ledger.js'
import { remainingAmount, nextDueDate } from '../lib/loans.js'
import { todayISO } from '../lib/format.js'
import { loadDerivedLoans } from '../db/loanService.js'

afterEach(async () => { await deleteAllData() })

async function items() {
  const accounts = await db.accounts.toArray()
  const txns = await db.transactions.toArray()
  const by = groupByAccount(txns)
  return buildDueItems({
    subscriptions: await db.subscriptions.toArray(), policies: await db.insurancePolicies.toArray(), loans: await loadDerivedLoans(),
    cards: accounts.filter((a) => a.type === 'credit').map((a) => ({ account: a, balance: accountBalance(a, by.get(a.id) || []), txns: by.get(a.id) || [] })),
    txns,
  }, { today: todayISO() })
}

describe('sample data with dues', () => {
  it('adds one loan the sample user owes, flagged as sample, with a real schedule', async () => {
    await loadSampleData()
    const loans = await loadDerivedLoans()
    expect(loans.length).toBe(1)
    expect(loans[0].isSample).toBe(1)
    expect(Number.isInteger(loans[0].monthlyDue)).toBe(true)
    expect(typeof nextDueDate(loans[0])).toBe('string')
    // Four installments paid before PesoLens began tracking: a frozen number, with no counter on the row.
    expect(loans[0].paidBeforeTracking).toBe(4)
    expect(loans[0].monthsPaid).toBeUndefined()
    expect(loans[0].installmentsPaid).toBe(4)
    expect(remainingAmount(loans[0])).toBe(loans[0].originalAmount - loans[0].monthlyDue * 4)
  })

  it('the sample card has a due day', async () => {
    await loadSampleData()
    const card = (await db.accounts.toArray()).find((a) => a.type === 'credit')
    expect(card.dueDay).toBe(28)
  })

  it('the Financial Dues list has subscriptions, insurance and the loan to show', async () => {
    await loadSampleData()
    const kinds = new Set((await items()).map((i) => i.kind))
    expect(kinds.has(KIND_SUBSCRIPTION)).toBe(true)
    expect(kinds.has(KIND_INSURANCE)).toBe(true)
    expect(kinds.has(KIND_LOAN)).toBe(true)
  })

  it('the totals are whole centavos and the sample story is not all overdue', async () => {
    await loadSampleData()
    const s = summarizeDues(await items(), todayISO())
    expect(Number.isInteger(s.outstanding)).toBe(true)
    expect(Number.isInteger(s.overdue.amount)).toBe(true)
    expect(s.upcoming.count + s.thisMonth.count).toBeGreaterThan(0)
  })

  it('"Remove sample data" takes the sample loan away with everything else', async () => {
    await loadSampleData()
    await clearSampleData()
    expect(await db.loans.count()).toBe(0)
    expect(await db.accounts.count()).toBe(0)
  })
})
