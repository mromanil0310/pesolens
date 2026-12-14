// receivableBackup.test.js — a backup must carry receivables, and restoring must never leave receivables that
// no longer match the transactions behind them.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { dumpDatabase, readBackup, restoreBackup, checksum } from '../lib/backup.js'
import { createLoanReceivable, collectLoan, createExpectedIncome } from '../db/receivableService.js'
import { outstanding } from '../lib/receivables.js'

afterEach(async () => { await deleteAllData() })

async function seed() {
  const cash = await db.accounts.add({ name: 'Cash', type: 'cash', openingBalance: 5000000, institution: '', isSample: 0, archived: 0 })
  const { receivableId } = await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', expectedDate: '2026-12-31', accountId: cash })
  await collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: cash })
  await createExpectedIncome({ title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15', accountId: cash })
  return { cash, receivableId }
}
const owed = async (id) => outstanding(await db.receivables.get(id), await db.transactions.where('receivableId').equals(id).toArray())

describe('backup carries receivables', () => {
  it('a backup contains them, with a count, and passes its own integrity check', async () => {
    await seed()
    const dump = await dumpDatabase()
    expect(dump.data.receivables.length).toBe(2)
    expect(dump.counts.receivables).toBe(2)
    const read = await readBackup(JSON.stringify(dump))
    expect(read.data.receivables.length).toBe(2)
  })

  it('wipe, restore: every receivable and what is owed on it comes back exactly', async () => {
    const { receivableId } = await seed()
    const text = JSON.stringify(await dumpDatabase())
    await deleteAllData()
    expect(await db.receivables.count()).toBe(0)
    await restoreBackup(await readBackup(text))
    expect(await db.receivables.count()).toBe(2)
    expect(await owed(receivableId)).toBe(700000)
    expect((await db.receivables.get(receivableId)).borrower).toBe('Ana')
  })

  it('a backup made before receivables existed restores cleanly and leaves NO receivables behind', async () => {
    const { receivableId } = await seed()
    // Build an old-format backup: no receivables table at all, checksum recomputed for what it does hold.
    const dump = await dumpDatabase()
    delete dump.data.receivables
    delete dump.counts.receivables
    dump.data.transactions = []                              // the old books had none of today's rows
    dump.checksum = checksum(JSON.stringify(dump.data))
    await restoreBackup(await readBackup(JSON.stringify(dump)))

    expect(await db.receivables.count()).toBe(0)             // not orphaned: they would read "fully uncollected"
    expect(await db.transactions.count()).toBe(0)
    expect(await db.receivables.get(receivableId)).toBe(undefined)
  })
})
