// migration-v5.test.js — adding the receipts store must not touch existing data.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect } from '../testkit/expect.js'
import { applySchema } from '../db/db.js'

// The v4 schema exactly as it shipped; deliberately static history.
function openV4Fixture(name) {
  const instance = new Dexie(name)
  instance.version(1).stores({
    accounts: '++id, name, institution, type, isSample, archived',
    transactions:
      '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash',
    categories: '++id, &name, kind, system',
    rules: '++id, match',
    budgets: '++id, &category',
    subscriptions: '++id, status, isSample',
    importBatches: '++id, importedAt, accountId',
    meta: '&key',
  })
  instance.version(2).stores({ insurancePolicies: '++id, type, isSample' })
  instance.version(3).stores({
    accounts: '++id, name, institution, type, isSample, archived, &uid',
    transactions:
      '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash, &uid, sourceDeviceId, exportBatchId',
    importBatches: '++id, importedAt, accountId, exportBatchId',
  })
  instance.version(4).stores({ loans: '++id, isSample' })
  return instance
}

describe('db v4 → v5 migration (receipt images)', () => {
  it('keeps every existing row and adds an empty receipts store', async () => {
    const name = `pesolens-v5-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const old = openV4Fixture(name)
    const accountId = await old.accounts.add({ name: 'Cash', type: 'cash', uid: 'a1', isSample: 0 })
    await old.transactions.add({ accountId, date: '2026-12-01', amount: -5000, uid: 't1', isSample: 0 })
    await old.loans.add({ name: 'Car', monthlyDue: 100, isSample: 0 })
    old.close()

    const migrated = applySchema(new Dexie(name))
    expect((await migrated.transactions.toArray()).map((t) => [t.uid, t.amount])).toEqual([['t1', -5000]])
    expect(await migrated.accounts.count()).toBe(1)
    expect(await migrated.loans.count()).toBe(1)
    expect(await migrated.receipts.count()).toBe(0)
    await migrated.delete()
  })
})
