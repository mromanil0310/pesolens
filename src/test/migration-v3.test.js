// migration-v3.test.js — proves the v2 → v3 Dexie upgrade (src/db/db.js,
// applySchema) is safe to run against a real, already-shipped v2 database:
// no rows lost, transfer-pair linkage intact, every row backfilled with a
// `uid`, and liability-balance math unchanged. This is the one test in the
// suite that needs a real IndexedDB, so it uses fake-indexeddb (dev-only,
// never shipped) rather than mocking Dexie itself — the migration under test
// IS Dexie's own upgrade machinery, so a fake-but-spec-faithful IndexedDB is
// what makes this a meaningful test instead of a tautology.
//
// 'fake-indexeddb/auto' must be imported before anything that touches
// `indexedDB`, so it's first in this file, ahead of the Dexie/db.js imports.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect } from '../testkit/expect.js'
import { applySchema, accountBalance } from '../db/db.js'

// A frozen snapshot of the real v1+v2 schema as it already shipped — NOT the
// live applySchema (which now also declares v3). This representes "a user's
// existing database before this update", so it must NOT be kept in sync with
// future schema changes; it is deliberately static history.
function openV2Fixture(name) {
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
  return instance
}

describe('db v2 → v3 migration (stable uid backfill)', () => {
  it('preserves row counts, transfer linkage, and balances; backfills uid on every row', async () => {
    const dbName = `pesolens-migration-test-${Date.now()}-${Math.random().toString(36).slice(2)}`

    // --- Seed a v2-shaped database, exactly as a real user's would look. ---
    const oldDb = openV2Fixture(dbName)
    const savingsId = await oldDb.accounts.add({
      name: 'BDO Savings', institution: 'BDO', type: 'savings', isSample: 0, archived: 0, openingBalance: 100000,
    })
    const creditId = await oldDb.accounts.add({
      name: 'BPI Credit Card', institution: 'BPI', type: 'credit', isSample: 0, archived: 0, openingBalance: 0,
    })
    const outLegId = await oldDb.transactions.add({
      accountId: savingsId, date: '2026-11-01', amount: -50000, type: 'transfer',
      category: 'Transfer', transferGroupId: 'TG-manual-abc123', isSample: 0, reviewed: 1,
    })
    const inLegId = await oldDb.transactions.add({
      accountId: creditId, date: '2026-11-01', amount: 50000, type: 'transfer',
      category: 'Transfer', transferGroupId: 'TG-manual-abc123', isSample: 0, reviewed: 1,
    })
    const purchaseId = await oldDb.transactions.add({
      accountId: creditId, date: '2026-11-05', amount: -20000, type: 'expense',
      category: 'Shopping', isSample: 0, reviewed: 1,
    })
    const creditTxnsBefore = await oldDb.transactions.where('accountId').equals(creditId).toArray()
    const creditAcctBefore = await oldDb.accounts.get(creditId)
    const balanceBefore = accountBalance(creditAcctBefore, creditTxnsBefore)
    oldDb.close()

    // --- Re-open the SAME database with the real, current schema chain. ---
    // This is what happens in production the next time a user opens the app
    // after this update ships: Dexie runs the v2 -> v3 upgrade for real.
    const migratedDb = applySchema(new Dexie(dbName))
    await migratedDb.open()

    const accounts = await migratedDb.accounts.toArray()
    const transactions = await migratedDb.transactions.toArray()

    // Row counts unchanged.
    expect(accounts.length).toBe(2)
    expect(transactions.length).toBe(3)

    // Transfer-pair linkage intact.
    const outLeg = transactions.find((t) => t.id === outLegId)
    const inLeg = transactions.find((t) => t.id === inLegId)
    expect(outLeg.transferGroupId).toBe('TG-manual-abc123')
    expect(inLeg.transferGroupId).toBe('TG-manual-abc123')
    expect(outLeg.amount).toBe(-50000)
    expect(inLeg.amount).toBe(50000)

    // Every pre-existing row got a uid, and they're all distinct.
    const allUids = [...accounts.map((a) => a.uid), ...transactions.map((t) => t.uid)]
    for (const uid of allUids) {
      expect(typeof uid).toBe('string')
      expect(uid.length > 0).toBe(true)
    }
    expect(new Set(allUids).size).toBe(allUids.length)

    // Liability balance math is unchanged by the migration.
    const creditAcctAfter = accounts.find((a) => a.id === creditId)
    const creditTxnsAfter = transactions.filter((t) => t.accountId === creditId)
    expect(accountBalance(creditAcctAfter, creditTxnsAfter)).toBe(balanceBefore)
    expect(balanceBefore).toBe(-30000) // 0 opening - (50000 payment - 20000 purchase) net

    // The purchase row survived untouched alongside the backfilled uid.
    const purchase = transactions.find((t) => t.id === purchaseId)
    expect(purchase.amount).toBe(-20000)
    expect(purchase.category).toBe('Shopping')

    // New rows after the migration get a uid too (the 'creating' hook, not
    // just the one-time backfill).
    const newId = await migratedDb.transactions.add({
      accountId: savingsId, date: '2026-12-01', amount: -1000, type: 'expense', category: 'Food and Dining', isSample: 0, reviewed: 0,
    })
    const fresh = await migratedDb.transactions.get(newId)
    expect(typeof fresh.uid).toBe('string')
    expect(fresh.uid.length > 0).toBe(true)
    expect(allUids.includes(fresh.uid)).toBe(false)

    migratedDb.close()
  })
})
