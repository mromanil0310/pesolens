// migration-v7.test.js — a loan's installments paid used to be a stored counter that three places bumped. v7
// freezes it once into `paidBeforeTracking` and derives the rest from the payments. The upgrade must not move a
// single loan figure (remaining, next due date, installment, months left, paid-off, status) or any balance; if
// it would, the gate aborts the whole upgrade and the database stays at v6, byte for byte.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect } from '../testkit/expect.js'
import { applySchema } from '../db/db.js'
import { ledgerSnapshot, compareSnapshots } from '../lib/ledger.js'
import { MigrationGateError, backupBeforeUpgrade, restorePreMigrationBackup } from '../db/migrationGate.js'
import { deriveLoans, loanFigures } from '../lib/loans.js'

// The schema exactly as it shipped at v5 and v6; deliberately static history.
function openFixture(name, upTo) {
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
  if (upTo >= 6) {
    instance.version(6).stores({
      receivables: '++id, &uid, kind, expectedDate, isSample',
      transactions:
        '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash, &uid, sourceDeviceId, exportBatchId, receivableId',
    })
  }
  return instance
}

const uniqueName = (tag) => `pesolens-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}`
const base = { originalAmount: 1200000, monthlyDue: 100000, startDate: '2026-10-05', endDate: '2027-10-05', isSample: 0 }

// Ten loans, each a different way a stored counter can have come to be (see loanDerive.test.js).
async function seedBooks(d) {
  const bank = await d.accounts.add({ name: 'BDO', type: 'savings', openingBalance: 50000000, uid: 'a-bdo', isSample: 0, archived: 0 })
  const ids = {}
  const add = async (key, loan) => { ids[key] = await d.loans.add({ name: key, ...loan }) }
  await add('legacy', { ...base, monthsPaid: 1 })
  await add('part', { ...base, monthsPaid: 2 })
  await add('completed', { ...base, monthsPaid: 3 })
  await add('unscheduled', { originalAmount: 600000, monthlyDue: 100000, monthsPaid: 3, isSample: 0 })
  await add('above', { ...base, monthsPaid: 5 })
  await add('below', { ...base, monthsPaid: 1 })
  await add('adjusted', { ...base, monthsPaid: 3, adjustments: { '2026-12-05': 60000 } })
  await add('paidoff', { ...base, monthsPaid: 12 })
  await add('ended', { ...base, startDate: '2025-01-05', endDate: '2025-06-05', monthsPaid: 5 })
  await add('sample', { originalAmount: 3600000, monthlyDue: 300000, monthsPaid: 4, startDate: '2026-08-28', endDate: '2027-07-28', isSample: 1 })

  const rows = [
    { loanId: ids.legacy, amount: -100000, date: '2026-11-01' },
    { loanId: ids.part, amount: -40000, date: '2026-12-06', dueFor: '2026-12-05' },
    { loanId: ids.completed, amount: -100000, date: '2026-12-06', dueFor: '2026-12-05' },
    { loanId: ids.unscheduled, amount: -100000, date: '2026-12-06', dueFor: '#3' },
    { loanId: ids.above, amount: -100000, date: '2026-12-06', dueFor: '2026-12-05' },
    { loanId: ids.below, amount: -100000, date: '2026-10-06' },
    { loanId: ids.below, amount: -100000, date: '2026-11-06' },
    { loanId: ids.adjusted, amount: -60000, date: '2026-12-06', dueFor: '2026-12-05' },
  ]
  let n = 0
  for (const r of rows) await d.transactions.add({ accountId: bank, type: 'expense', category: 'Debt Payments', uid: `t-${n++}`, isSample: 0, reviewed: 1, description: `row ${n}`, ...r })
  await d.meta.put({ key: 'installedAt', value: '2026-09-01' })
  return ids
}

const snap = async (d) => ledgerSnapshot(await d.accounts.toArray(), await d.transactions.toArray())
const legacyFigures = (loan) => loanFigures({ ...loan, installmentsPaid: loan.monthsPaid || 0 })

describe('db v6 → v7 migration (loans derive their installments paid)', () => {
  it('keeps every loan figure and every balance exactly, for every shape of loan', async () => {
    const name = uniqueName('v7')
    const old = openFixture(name, 6)
    await seedBooks(old)
    const loansBefore = await old.loans.toArray()
    const figuresBefore = loansBefore.map(legacyFigures)
    const ledgerBefore = await snap(old)
    old.close()

    const migrated = applySchema(new Dexie(name))
    const loans = await migrated.loans.toArray()
    const txns = await migrated.transactions.toArray()
    const derived = deriveLoans(loans, txns)
    expect(derived.length).toBe(10)
    derived.forEach((l, i) => {
      expect(l.installmentsPaid).toBe(loansBefore[i].monthsPaid)
      expect(loanFigures(l)).toEqual(figuresBefore[i])
    })
    expect(compareSnapshots(ledgerBefore, await snap(migrated))).toEqual({ ok: true, differences: [] })
    await migrated.delete()
  })

  it('freezes the number on every loan, and may freeze it below zero where the user had typed months paid under their payments', async () => {
    const name = uniqueName('v7-frozen')
    const old = openFixture(name, 6)
    const ids = await seedBooks(old)
    old.close()
    const migrated = applySchema(new Dexie(name))
    const byId = Object.fromEntries((await migrated.loans.toArray()).map((l) => [l.id, l]))
    expect(byId[ids.legacy].paidBeforeTracking).toBe(0)     // 1 stored − 1 legacy payment
    expect(byId[ids.part].paidBeforeTracking).toBe(2)       // part paid counts nothing yet
    expect(byId[ids.completed].paidBeforeTracking).toBe(2)  // 3 stored − 1 completed
    expect(byId[ids.unscheduled].paidBeforeTracking).toBe(2)
    expect(byId[ids.above].paidBeforeTracking).toBe(4)
    expect(byId[ids.below].paidBeforeTracking).toBe(-1)     // 1 stored − 2 legacy payments
    expect(byId[ids.adjusted].paidBeforeTracking).toBe(2)
    expect(byId[ids.paidoff].paidBeforeTracking).toBe(12)
    expect(byId[ids.sample].paidBeforeTracking).toBe(4)
    await migrated.delete()
  })

  it('keeps the old counter on the row exactly as it was (it is user data) and rewrites no transaction', async () => {
    const name = uniqueName('v7-untouched')
    const old = openFixture(name, 6)
    await seedBooks(old)
    const countersBefore = (await old.loans.toArray()).map((l) => l.monthsPaid)
    const txnsBefore = JSON.stringify(await old.transactions.toArray())
    old.close()
    const migrated = applySchema(new Dexie(name))
    expect((await migrated.loans.toArray()).map((l) => l.monthsPaid)).toEqual(countersBefore)
    expect(JSON.stringify(await migrated.transactions.toArray())).toBe(txnsBefore)
    await migrated.delete()
  })

  it('records the upgrade in the migration log, with how many loans were verified', async () => {
    const name = uniqueName('v7-log')
    const old = openFixture(name, 6)
    await seedBooks(old)
    const expected = await snap(old)
    old.close()
    const migrated = applySchema(new Dexie(name))
    const log = (await migrated.meta.get('migrationLog')).value
    expect(log.length).toBe(1)
    expect(log[0].from).toBe(6)
    expect(log[0].to).toBe(7)
    expect(log[0].ok).toBe(true)
    expect(log[0].loans).toBe(10)
    expect(log[0].netWorth).toBe(expected.netWorth)
    await migrated.delete()
  })

  it('goes straight from v5 to v7 as well, logging both steps', async () => {
    const name = uniqueName('v7-from5')
    const old = openFixture(name, 5)
    await seedBooks(old)
    const loansBefore = await old.loans.toArray()
    old.close()
    const migrated = applySchema(new Dexie(name))
    const derived = deriveLoans(await migrated.loans.toArray(), await migrated.transactions.toArray())
    expect(derived.map((l) => l.installmentsPaid)).toEqual(loansBefore.map((l) => l.monthsPaid))
    expect((await migrated.meta.get('migrationLog')).value.map((e) => e.to)).toEqual([6, 7])
    await migrated.delete()
  })

  it('is idempotent: reopening a migrated database does not run it again or change any number', async () => {
    const name = uniqueName('v7-idem')
    const old = openFixture(name, 6)
    await seedBooks(old)
    old.close()
    const first = applySchema(new Dexie(name))
    await first.open()
    const loans = JSON.stringify(await first.loans.toArray())
    first.close()
    const second = applySchema(new Dexie(name))
    expect(JSON.stringify(await second.loans.toArray())).toBe(loans)
    expect((await second.meta.get('migrationLog')).value.length).toBe(1)
    await second.delete()
  })

  it('a brand-new install has no loans to migrate and no migration log', async () => {
    const fresh = applySchema(new Dexie(uniqueName('v7-fresh')))
    expect(await fresh.loans.count()).toBe(0)
    expect(await fresh.meta.get('migrationLog')).toBeUndefined()
    await fresh.delete()
  })
})

describe('db v6 → v7 migration gate', () => {
  it('aborts the whole upgrade if a loan figure would change, leaving the database at v6 exactly as it was', async () => {
    const name = uniqueName('v7-abort')
    const old = openFixture(name, 6)
    const ids = await seedBooks(old)
    const loansBefore = JSON.stringify(await old.loans.toArray())
    old.close()

    // Failure injection: something inside the upgrade quietly changes one loan's installment amount.
    const corrupt = applySchema(new Dexie(name), {
      onV7Upgrade: async (trans) => { await trans.table('loans').update(ids.completed, { monthlyDue: 99999 }) },
    })
    let error = null
    try { await corrupt.open() } catch (e) { error = e }
    expect(error).toBeTruthy()
    expect(error instanceof MigrationGateError || /migration gate/i.test(String(error?.message || error))).toBe(true)
    corrupt.close()

    const still = openFixture(name, 6)
    await still.open()
    expect(still.verno).toBe(6)
    expect(JSON.stringify(await still.loans.toArray())).toBe(loansBefore)
    expect((await still.loans.toArray()).some((l) => 'paidBeforeTracking' in l)).toBe(false)
    await still.delete()
  })

  it('a failed gate names the loan and the figure that moved', async () => {
    const name = uniqueName('v7-abort-detail')
    const old = openFixture(name, 6)
    const ids = await seedBooks(old)
    old.close()
    const corrupt = applySchema(new Dexie(name), {
      onV7Upgrade: async (trans) => { await trans.table('loans').update(ids.completed, { monthlyDue: 99999 }) },
    })
    let error = null
    try { await corrupt.open() } catch (e) { error = e }
    const detail = error?.differences || error?.inner?.differences || []
    expect(detail.some((d) => d.what === 'loan' && d.id === ids.completed && d.figure === 'remaining')).toBe(true)
    corrupt.close()
    await Dexie.delete(name)
  })
})

describe('safety copy and restore around v7', () => {
  it('takes a safety copy of a v6 database before it is upgraded to v7', async () => {
    const name = uniqueName('v7-backup')
    const old = openFixture(name, 6)
    await seedBooks(old)
    old.close()
    const result = await backupBeforeUpgrade(name)
    expect(result.fromVersion).toBe(6)
    expect(result.counts.loans).toBe(10)
    await Dexie.delete(name)
    await Dexie.delete(`${name}-premigration`)
  })

  it('restoring the safety copy brings the old loan rows back AND gives each its frozen number again, so no figure is lost', async () => {
    const name = uniqueName('v7-restore')
    const old = openFixture(name, 6)
    await seedBooks(old)
    const loansBefore = await old.loans.toArray()
    old.close()
    await backupBeforeUpgrade(name)

    const migrated = applySchema(new Dexie(name))
    await migrated.loans.toCollection().modify({ paidBeforeTracking: 99 })     // damage
    const restored = await restorePreMigrationBackup(migrated, name)
    expect(restored.restoredTables.includes('loans')).toBe(true)
    const derived = deriveLoans(await migrated.loans.toArray(), await migrated.transactions.toArray())
    expect(derived.map((l) => l.installmentsPaid)).toEqual(loansBefore.map((l) => l.monthsPaid))
    expect((await migrated.loans.toArray()).every((l) => typeof l.paidBeforeTracking === 'number')).toBe(true)
    await migrated.delete()
    await Dexie.delete(`${name}-premigration`)
  })
})
