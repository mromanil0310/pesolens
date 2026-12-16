// migrationGate.js — makes a database upgrade provably unable to change anybody's money.
//
// Two layers, because a silent balance change is the worst thing this app can do:
//
//   1. THE GATE (runs inside the upgrade itself). It takes a ledger snapshot — every account's balance, net
//      worth, transaction count and total — before and after the upgrade steps. If anything differs it throws,
//      and because the upgrade runs in one IndexedDB version-change transaction, the WHOLE upgrade is aborted:
//      the database stays at its old version, byte for byte. Nothing is half-migrated.
//
//   2. THE SAFETY COPY (runs before the upgrade). backupBeforeUpgrade() copies every table (except receipt
//      photos, which no upgrade touches) into a separate IndexedDB database, so even a bug the gate cannot see
//      can be rolled back with restorePreMigrationBackup().
//
// Both are pure data operations on the user's own device; nothing leaves it.

import Dexie from 'dexie'
import { ledgerSnapshot, compareSnapshots } from '../lib/ledger.js'
import { backfillPaidBeforeTracking, deriveLoans, loanFigures } from '../lib/loans.js'
import { freezeMissingPaidBeforeTracking } from './loanFreeze.js'

export class MigrationGateError extends Error {
  constructor(differences) {
    super(`Migration gate failed: ${differences.length} figure(s) would have changed, so the upgrade was cancelled and your data was left untouched.`)
    this.name = 'MigrationGateError'
    this.differences = differences
  }
}

/** Snapshot of the books as seen from inside an upgrade transaction. */
export async function snapshotFromTrans(trans) {
  const [accounts, txns] = await Promise.all([trans.table('accounts').toArray(), trans.table('transactions').toArray()])
  return ledgerSnapshot(accounts, txns)
}

/**
 * The v5 → v6 gate. v6 is purely additive (a new table and one new index), so no row is rewritten and the
 * snapshots must be identical. `mutate` exists only so a test can prove the gate aborts when something
 * does change; production code never passes it. A successful run is recorded in `meta.migrationLog`.
 */
export async function runV6Gate(trans, mutate) {
  const before = await snapshotFromTrans(trans)
  if (mutate) await mutate(trans)
  const after = await snapshotFromTrans(trans)
  const result = compareSnapshots(before, after)
  if (!result.ok) throw new MigrationGateError(result.differences)

  const meta = trans.table('meta')
  const previous = (await meta.get('migrationLog'))?.value || []
  await meta.put({
    key: 'migrationLog',
    value: [...previous, {
      from: 5, to: 6, at: Date.now(), ok: true,
      accounts: Object.keys(before.balances).length,
      txnCount: before.txnCount, txnTotal: before.txnTotal,
      netWorth: before.netWorth, available: before.available, liabilities: before.liabilities,
    }],
  })
}

/**
 * The v6 → v7 gate. v7 writes one number onto each loan (`paidBeforeTracking`) so installments paid can be derived
 * from payments instead of kept as a counter. For every loan it computes the figures the old way (from the stored
 * `monthsPaid`) and the new way (from the frozen number and the payments), and the ledger snapshot too; if
 * anything differs, it throws and the WHOLE upgrade is cancelled, leaving the database at v6. `mutate` exists only
 * so a test can prove that; production code never passes it.
 */
export async function runV7Gate(trans, mutate) {
  const loansTable = trans.table('loans')
  const loans = await loansTable.toArray()
  const txns = await trans.table('transactions').filter((t) => t.loanId != null).toArray()
  const ledgerBefore = await snapshotFromTrans(trans)
  // Before: the loan as the old code saw it — its stored counter was the months paid.
  const before = new Map(loans.map((l) => [l.id, loanFigures({ ...l, installmentsPaid: l.monthsPaid || 0 })]))

  for (const patch of backfillPaidBeforeTracking(loans, txns)) await loansTable.update(patch.id, { paidBeforeTracking: patch.paidBeforeTracking })
  if (mutate) await mutate(trans)

  const migrated = await loansTable.toArray()
  const ledgerAfter = await snapshotFromTrans(trans)
  const differences = [...compareSnapshots(ledgerBefore, ledgerAfter).differences]
  for (const l of deriveLoans(migrated, txns)) {
    const was = before.get(l.id)
    const now = loanFigures(l)
    for (const figure of Object.keys(now)) {
      if (was?.[figure] !== now[figure]) differences.push({ what: 'loan', id: l.id, name: l.name, figure, before: was?.[figure], after: now[figure] })
    }
  }
  if (differences.length) throw new MigrationGateError(differences)

  const meta = trans.table('meta')
  const previous = (await meta.get('migrationLog'))?.value || []
  await meta.put({
    key: 'migrationLog',
    value: [...previous, {
      from: 6, to: 7, at: Date.now(), ok: true, loans: loans.length,
      accounts: Object.keys(ledgerBefore.balances).length,
      txnCount: ledgerBefore.txnCount, txnTotal: ledgerBefore.txnTotal,
      netWorth: ledgerBefore.netWorth, available: ledgerBefore.available, liabilities: ledgerBefore.liabilities,
    }],
  })
}

// ---- Safety copy -------------------------------------------------------------

const EXCLUDED_TABLES = new Set(['receipts']) // photo Blobs: large, and never touched by an upgrade
const backupDbName = (name) => `${name}-premigration`

function openBackupStore(name) {
  const store = new Dexie(backupDbName(name))
  store.version(1).stores({ backups: '&fromVersion' })
  return store
}

/**
 * Copy the whole database (minus receipt photos) into a separate store, if it exists and is older than
 * `targetVersion`. Returns { fromVersion, takenAt, tables, counts }, or null when there is nothing to do.
 */
export async function backupBeforeUpgrade(name = 'pesolens', targetVersion = 7) {
  if (!(await Dexie.exists(name))) return null
  const source = new Dexie(name) // no versions declared: opens at whatever is on disk
  try {
    await source.open()
    const fromVersion = Math.round(source.verno)
    if (fromVersion >= targetVersion) return null

    const data = {}
    const counts = {}
    for (const table of source.tables) {
      if (EXCLUDED_TABLES.has(table.name)) continue
      data[table.name] = await table.toArray()
      counts[table.name] = data[table.name].length
    }
    const takenAt = Date.now()
    const store = openBackupStore(name)
    try { await store.backups.put({ fromVersion, takenAt, data }) } finally { store.close() }
    return { fromVersion, takenAt, tables: Object.keys(data), counts }
  } finally {
    source.close()
  }
}

/** The most recent safety copy, or null. */
export async function readPreMigrationBackup(name = 'pesolens') {
  if (!(await Dexie.exists(backupDbName(name)))) return null
  const store = openBackupStore(name)
  try { return (await store.backups.orderBy('fromVersion').last()) || null } finally { store.close() }
}

/**
 * Roll the books back to the safety copy: every table in the copy is cleared and refilled with its saved rows
 * (keeping their ids). Tables that did not exist then (receivables) are emptied too, because the transactions
 * linked to them are gone. The upgrade log is kept, with a note that a restore happened.
 */
export async function restorePreMigrationBackup(db, name = 'pesolens') {
  const saved = await readPreMigrationBackup(name)
  if (!saved) throw new Error('There is no safety copy to restore from.')
  const tables = Object.keys(saved.data).filter((t) => db.tables.some((x) => x.name === t))
  const alsoEmpty = db.tables.some((x) => x.name === 'receivables') ? ['receivables'] : []
  const involved = [...new Set([...tables, ...alsoEmpty, 'meta'])]

  const previousLog = (await db.meta.get('migrationLog'))?.value || []
  await db.transaction('rw', involved.map((t) => db.table(t)), async () => {
    for (const t of involved) await db.table(t).clear()
    for (const t of tables) await db.table(t).bulkAdd(saved.data[t])
    // Loan rows saved before v7 come back without their frozen number; freeze it again so no loan loses installments.
    if (tables.includes('loans')) await freezeMissingPaidBeforeTracking(db.table('loans'), db.table('transactions'))
    await db.table('meta').put({ key: 'migrationLog', value: [...previousLog, { restoredFromVersion: saved.fromVersion, at: Date.now(), ok: true }] })
  })
  return { restoredTables: tables, clearedTables: alsoEmpty, fromVersion: saved.fromVersion }
}
