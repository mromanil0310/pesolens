// sampleRemoval.test.js — "Remove sample data" must leave nothing of the demo behind. Payments and entries recorded
// while exploring are not flagged isSample, so they used to survive with their demo account gone. Anything recorded on
// a demo account or toward a demo bill now goes too, and the confirm dialog says how many of those were the user's.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, clearSampleData, createAccount, previewSampleRemoval } from '../db/db.js'
import { loadSampleData } from '../db/seed.js'
import { recordDuePayment } from '../db/dueService.js'
import { sampleRemovalMessage } from '../lib/sampleRemoval.js'
import { KIND_INSURANCE, KIND_CARD } from '../lib/dues.js'

afterEach(async () => { await deleteAllData() })

const byName = async (table, name) => (await db[table].toArray()).find((r) => r.name === name)
const entry = (accountId, extra = {}) => ({ accountId, date: '2026-12-10', amount: -1300, type: 'expense', category: 'Transportation', description: 'MY FARE', transferGroupId: null, isSample: 0, ...extra })

async function setup() {
  await loadSampleData()
  const mine = await createAccount({ name: 'My Wallet', institution: '', type: 'cash', openingBalance: 100000 })
  return { mine, demoCash: (await byName('accounts', 'Cash')).id }
}

describe('removing sample data', () => {
  it('takes entries the user typed on a demo account, and keeps entries on their own account', async () => {
    const { mine, demoCash } = await setup()
    await db.transactions.add(entry(demoCash))
    const kept = await db.transactions.add(entry(mine))
    await clearSampleData()
    expect((await db.transactions.toArray()).map((t) => t.id)).toEqual([kept])
  })

  it('takes a payment toward a demo bill, even from the user’s own account', async () => {
    const { mine } = await setup()
    const policy = await byName('insurancePolicies', 'Sun Life Term Life')
    await recordDuePayment({ kind: KIND_INSURANCE, sourceId: policy.id, dueDate: '2026-12-10', amount: 120000, date: '2026-12-10', accountId: mine })
    await clearSampleData()
    expect(await db.transactions.count()).toBe(0)
  })

  it('takes both sides of a payment to the demo card', async () => {
    const { mine } = await setup()
    const card = await byName('accounts', 'BPI Credit Card')
    await recordDuePayment({ kind: KIND_CARD, sourceId: card.id, dueDate: '2026-12-28', amount: 50000, date: '2026-12-10', accountId: mine })
    await clearSampleData()
    expect(await db.transactions.count()).toBe(0)
  })

  it('keeps an imported row that was only matched with a demo row, and unmatches it', async () => {
    const { mine, demoCash } = await setup()
    const real = await db.transactions.add(entry(mine, { amount: -5000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'TG-found-1' }))
    await db.transactions.add(entry(demoCash, { amount: 5000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'TG-found-1' }))
    await clearSampleData()
    const rows = await db.transactions.toArray()
    expect(rows.map((t) => t.id)).toEqual([real])
    expect(rows[0].transferGroupId).toBe(null)
    expect(rows[0].type).toBe('expense')
  })

  it('keeps the user’s own bill that pointed at a demo account, without the account', async () => {
    const { demoCash } = await setup()
    const id = await db.insurancePolicies.add({ name: 'My HMO', type: 'health', premiumAmount: 50000, frequency: 'monthly', startDate: '2026-12-01', accountId: demoCash, isSample: 0 })
    await clearSampleData()
    expect((await db.insurancePolicies.get(id)).accountId).toBe(null)
  })

  it('counts only what the user added, for the confirm dialog', async () => {
    const { demoCash } = await setup()
    expect((await previewSampleRemoval()).userEntries).toBe(0)
    await db.transactions.add(entry(demoCash))
    expect((await previewSampleRemoval()).userEntries).toBe(1)
  })
})

describe('what the confirm dialog says', () => {
  it('with nothing of the user’s at stake', () => {
    expect(sampleRemovalMessage({ userEntries: 0, loanPayments: 0 })).toBe('This removes the demo accounts, bills and transactions. Your own records stay.')
  })
  it('names how many of the user’s entries go', () => {
    expect(sampleRemovalMessage({ userEntries: 1, loanPayments: 0 })).toContain('It also removes 1 entry you added on a demo account or paid toward a demo bill.')
    expect(sampleRemovalMessage({ userEntries: 3, loanPayments: 0 })).toContain('3 entries')
  })
  it('warns when one of the user’s own loans loses payments', () => {
    expect(sampleRemovalMessage({ userEntries: 2, loanPayments: 2 })).toContain('2 of them are payments on your own loan, so it will show fewer installments paid.')
  })
})
