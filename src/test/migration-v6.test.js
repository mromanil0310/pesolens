// migration-v6.test.js — adding receivables must not touch existing money, and the migration gate must
// abort the whole upgrade (leaving the database at v5, untouched) if any balance would change.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect } from '../testkit/expect.js'
import { applySchema } from '../db/db.js'
import { ledgerSnapshot, compareSnapshots } from '../lib/ledger.js'
import { MigrationGateError, backupBeforeUpgrade, restorePreMigrationBackup, readPreMigrationBackup } from '../db/migrationGate.js'

// The v5 schema exactly as it shipped; deliberately static history.
function openV5Fixture(name) {
  const instance = new Dexie(name)
  instance.version(1).stores({
    accounts: '++id, name, institution, type, isSample, archived',
    transactions: '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash',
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
  instance.version(5).stores({ receipts: '++id, &uid, status, txnUid, imageHash, createdAt' })
  return instance
}

const uniqueName = (tag) => `pesolens-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}`

// A realistic book: assets, a credit card and a loan account, expenses, income and a card-payment transfer.
async function seedBooks(d) {
  const cash = await d.accounts.add({ name: 'Cash', type: 'cash', openingBalance: 500000, uid: 'a-cash', isSample: 0, archived: 0 })
  const bank = await d.accounts.add({ name: 'BDO', type: 'savings', openingBalance: 12000000, uid: 'a-bdo', isSample: 0, archived: 0 })
  const card = await d.accounts.add({ name: 'BPI Card', type: 'credit', openingBalance: 150000, uid: 'a-card', isSample: 0, archived: 0 })
  const loanAcc = await d.accounts.add({ name: 'Car loan', type: 'loan', openingBalance: 30000000, uid: 'a-loan', isSample: 0, archived: 0 })
  const rows = [
    { accountId: cash, date: '2026-10-02', amount: -12345, type: 'expense', category: 'Food and Dining' },
    { accountId: bank, date: '2026-10-15', amount: 5000000, type: 'income', category: 'Salary' },
    { accountId: bank, date: '2026-10-20', amount: -800000, type: 'expense', category: 'Rent' },
    { accountId: card, date: '2026-11-03', amount: -45000, type: 'expense', category: 'Shopping' },
    { accountId: bank, date: '2026-11-10', amount: -60000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1' },
    { accountId: card, date: '2026-11-10', amount: 60000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1' },
    { accountId: loanAcc, date: '2026-12-01', amount: 833333, type: 'transfer', category: 'Debt Payments' },
  ]
  let n = 0
  for (const r of rows) await d.transactions.add({ ...r, uid: `t-${n++}`, isSample: 0, reviewed: 1, description: `row ${n}` })
  await d.meta.put({ key: 'installedAt', value: '2026-09-01' })
}

const snap = async (d) => ledgerSnapshot(await d.accounts.toArray(), await d.transactions.toArray())

describe('db v5 → v6 migration (receivables)', () => {
  it('keeps every account, transaction and balance exactly, and adds an empty receivables table', async () => {
    const name = uniqueName('v6')
    const old = openV5Fixture(name)
    await seedBooks(old)
    const before = await snap(old)
    old.close()

    const migrated = applySchema(new Dexie(name))
    const after = await snap(migrated)
    expect(compareSnapshots(before, after)).toEqual({ ok: true, differences: [] })
    expect(after.txnCount).toBe(7)
    expect(await migrated.receivables.count()).toBe(0)
    expect((await migrated.accounts.toArray()).map((a) => a.uid).sort()).toEqual(['a-bdo', 'a-card', 'a-cash', 'a-loan'])
    await migrated.delete()
  })

  it('leaves existing rows without any new field filled in (nothing is rewritten)', async () => {
    const name = uniqueName('v6-untouched')
    const old = openV5Fixture(name)
    await seedBooks(old)
    const rowsBefore = JSON.stringify(await old.transactions.toArray())
    old.close()
    const migrated = applySchema(new Dexie(name))
    expect(JSON.stringify(await migrated.transactions.toArray())).toBe(rowsBefore)
    await migrated.delete()
  })

  it('records the upgrade in a migration log, with the figures that were verified', async () => {
    const name = uniqueName('v6-log')
    const old = openV5Fixture(name)
    await seedBooks(old)
    const expected = await snap(old)
    old.close()
    const migrated = applySchema(new Dexie(name))
    const log = (await migrated.meta.get('migrationLog')).value
    // A v5 database now goes on to v7 in the same open, so the log holds both steps; v6 is the first.
    expect(log.map((e) => e.to)).toEqual([6, 7])
    expect(log[0].from).toBe(5)
    expect(log[0].to).toBe(6)
    expect(log[0].ok).toBe(true)
    expect(log[0].netWorth).toBe(expected.netWorth)
    expect(log[0].txnCount).toBe(7)
    expect(log[0].accounts).toBe(4)
    await migrated.delete()
  })

  it('is idempotent: reopening a migrated database does not re-run or re-log the upgrade', async () => {
    const name = uniqueName('v6-idem')
    const old = openV5Fixture(name)
    await seedBooks(old)
    old.close()
    const first = applySchema(new Dexie(name))
    await first.open()
    const before = await snap(first)
    first.close()
    const second = applySchema(new Dexie(name))
    expect((await second.meta.get('migrationLog')).value.length).toBe(2) // v6 and v7, once each
    expect(compareSnapshots(before, await snap(second)).ok).toBe(true)
    await second.delete()
  })

  it('a brand-new install has the receivables table and no migration log', async () => {
    const fresh = applySchema(new Dexie(uniqueName('v6-fresh')))
    expect(await fresh.receivables.count()).toBe(0)
    expect(await fresh.meta.get('migrationLog')).toBeUndefined()
    await fresh.delete()
  })

  it('transactions can be looked up by the receivable they belong to', async () => {
    const d = applySchema(new Dexie(uniqueName('v6-index')))
    const aid = await d.accounts.add({ name: 'Cash', type: 'cash', openingBalance: 0, isSample: 0, archived: 0 })
    await d.transactions.bulkAdd([
      { accountId: aid, date: '2026-12-01', amount: -100, receivableId: 7, isSample: 0 },
      { accountId: aid, date: '2026-12-02', amount: 40, receivableId: 7, isSample: 0 },
      { accountId: aid, date: '2026-12-03', amount: -5, isSample: 0 },
    ])
    expect((await d.transactions.where('receivableId').equals(7).toArray()).length).toBe(2)
    await d.delete()
  })
})

describe('db v5 → v6 migration gate', () => {
  it('aborts the whole upgrade if a balance would change, leaving the database at v5 exactly as it was', async () => {
    const name = uniqueName('v6-abort')
    const old = openV5Fixture(name)
    await seedBooks(old)
    const before = await snap(old)
    const rowsBefore = JSON.stringify(await old.transactions.toArray())
    old.close()

    // Failure injection: something inside the upgrade quietly changes one amount.
    const corrupt = applySchema(new Dexie(name), {
      onV6Upgrade: async (trans) => { await trans.table('transactions').toCollection().modify((t) => { if (t.uid === 't-1') t.amount += 1 }) },
    })
    let error = null
    try { await corrupt.open() } catch (e) { error = e }
    expect(error).toBeTruthy()
    expect(error instanceof MigrationGateError || /migration gate/i.test(String(error?.message || error))).toBe(true)
    corrupt.close()

    // The database is still v5: same rows, same figures, and no receivables table.
    const still = openV5Fixture(name)
    await still.open()
    expect(still.verno).toBe(5)
    expect(JSON.stringify(await still.transactions.toArray())).toBe(rowsBefore)
    expect(compareSnapshots(before, await snap(still))).toEqual({ ok: true, differences: [] })
    expect(still.tables.some((t) => t.name === 'receivables')).toBe(false)
    await still.delete()
  })

  it('a failed gate names the account that moved and both values', async () => {
    const name = uniqueName('v6-abort-detail')
    const old = openV5Fixture(name)
    await seedBooks(old)
    old.close()
    const corrupt = applySchema(new Dexie(name), {
      onV6Upgrade: async (trans) => { await trans.table('transactions').toCollection().modify((t) => { if (t.uid === 't-1') t.amount += 1 }) },
    })
    let error = null
    try { await corrupt.open() } catch (e) { error = e }
    const detail = error?.differences || error?.inner?.differences || []
    expect(detail.some((d) => d.what === 'balance' && d.after === d.before + 1)).toBe(true)
    corrupt.close()
    await Dexie.delete(name)
  })
})

describe('safety copy before the upgrade', () => {
  it('copies every table except receipt images into a separate store, and says what it holds', async () => {
    const name = uniqueName('v6-backup')
    const old = openV5Fixture(name)
    await seedBooks(old)
    await old.receipts.add({ uid: 'r1', status: 'queued', createdAt: Date.now(), imageHash: 'x' })
    old.close()

    const result = await backupBeforeUpgrade(name)
    expect(result.fromVersion).toBe(5)
    expect(result.counts.accounts).toBe(4)
    expect(result.counts.transactions).toBe(7)
    expect(result.tables.includes('receipts')).toBe(false)

    const stored = await readPreMigrationBackup(name)
    expect(stored.fromVersion).toBe(5)
    expect(stored.data.transactions.length).toBe(7)
    expect(stored.data.receipts).toBeUndefined()
    await Dexie.delete(name)
    await Dexie.delete(`${name}-premigration`)
  })

  it('does nothing when there is no database yet, or it is already at v6', async () => {
    expect(await backupBeforeUpgrade(uniqueName('nothing-here'))).toBeNull()
    const name = uniqueName('v6-current')
    const d = applySchema(new Dexie(name))
    await d.open()
    d.close()
    expect(await backupBeforeUpgrade(name)).toBeNull()
    await Dexie.delete(name)
  })

  it('can put the books back exactly as they were, after they have been damaged', async () => {
    const name = uniqueName('v6-restore')
    const old = openV5Fixture(name)
    await seedBooks(old)
    const before = await snap(old)
    old.close()
    await backupBeforeUpgrade(name)

    const migrated = applySchema(new Dexie(name))
    await migrated.transactions.where('uid').equals('t-2').delete()          // damage
    await migrated.accounts.update(1, { openingBalance: 1 })                 // more damage
    expect(compareSnapshots(before, await snap(migrated)).ok).toBe(false)

    const restored = await restorePreMigrationBackup(migrated, name)
    expect(restored.restoredTables.includes('transactions')).toBe(true)
    expect(compareSnapshots(before, await snap(migrated))).toEqual({ ok: true, differences: [] })
    await migrated.delete()
    await Dexie.delete(`${name}-premigration`)
  })
})
