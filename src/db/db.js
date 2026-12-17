import Dexie from 'dexie'
import { planSampleRemoval } from '../lib/sampleRemoval.js'
import { unpairedFields } from '../lib/transfers.js'
import { generateUid } from '../lib/identity.js'
import { isLiability, accountBalance } from '../lib/ledger.js'
import { runV6Gate, runV7Gate } from './migrationGate.js'

// Balance logic lives in lib/ledger.js — the one place balances and totals are computed. Re-exported here so
// existing `import { accountBalance } from '../db/db.js'` call sites and tests keep working.
export { isLiability, accountBalance }

// PesoLens local database. Everything lives in the browser's IndexedDB on the
// user's own device. No data ever leaves the device unless the user explicitly
// exports or backs it up.
//
// Money convention: `amount` is signed integer centavos.
//   positive  = money IN  (income / transfer-in)
//   negative  = money OUT (expense / transfer-out)
// `type` is one of 'income' | 'expense' | 'transfer'.

/**
 * Declares every schema version (and the hooks that depend on them) on a given
 * Dexie instance, and returns it. Pulled out of top-level module code so the
 * migration test can run the REAL version chain — including the v2→v3 upgrade
 * — against its own isolated, disposable database name instead of duplicating
 * the schema and risking it drifting from what ships.
 */
export function applySchema(instance, options = {}) {
  instance.version(1).stores({
    // ++id = auto-increment primary key.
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

  // v2 adds insurance policies (Life, Health, Car, Other) — see src/lib/insurance.js.
  // Dexie only needs the NEW/changed store declared here; every v1 table keeps
  // its existing schema and data untouched on upgrade.
  instance.version(2).stores({
    insurancePolicies: '++id, type, isSample',
  })

  // v3 adds a globally-unique `uid` to accounts and transactions, plus
  // provenance fields, so a record created on one device can be recognized,
  // deduped, and merged correctly after it's transferred to another device —
  // the auto-increment `++id` above is only unique within a single device's
  // IndexedDB (see "Why no server" in docs/ARCHITECTURE.md). `sourceDeviceId` /
  // `sourceUid` / `exportBatchId` are populated only on records that arrived via
  // a two-device transfer; a locally-created record leaves them undefined.
  //
  // Additive only — existing v1/v2 fields and data are untouched. The upgrade
  // callback backfills `uid` on every pre-existing row. This is safe to run
  // before the new `&uid` unique index is "live" for those rows: IndexedDB
  // never indexes a record under a field the record doesn't yet have, so there
  // is no transient collision as the backfill proceeds row by row.
  instance.version(3).stores({
    accounts: '++id, name, institution, type, isSample, archived, &uid',
    transactions:
      '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash, &uid, sourceDeviceId, exportBatchId',
    importBatches: '++id, importedAt, accountId, exportBatchId',
  }).upgrade(async (trans) => {
    await trans.table('accounts').toCollection().modify((a) => { if (!a.uid) a.uid = generateUid() })
    await trans.table('transactions').toCollection().modify((t) => { if (!t.uid) t.uid = generateUid() })
  })

  // v4 adds loans (fixed-installment debts) — see src/lib/loans.js.
  instance.version(4).stores({
    loans: '++id, isSample',
  })

  // v5 adds receipt and screenshot images waiting to be read or kept as proof —
  // see src/db/receipts.js. Additive only. `txnUid` points at the transaction a
  // photo belongs to; the image itself is stored as a Blob, never base64.
  instance.version(5).stores({
    receipts: '++id, &uid, status, txnUid, imageHash, createdAt',
  })

  // v6 adds receivables — money the user EXPECTS (loans lent out, expected bonuses) — see src/lib/receivables.js.
  // Additive only: one new table and one new index (`receivableId`, linking a transaction to the receivable it
  // belongs to). No existing row is rewritten, and runV6Gate (src/db/migrationGate.js) proves it: it snapshots
  // every balance before and after, and aborts the whole upgrade if anything differs.
  instance.version(6).stores({
    receivables: '++id, &uid, kind, expectedDate, isSample',
    transactions:
      '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash, &uid, sourceDeviceId, exportBatchId, receivableId',
  }).upgrade((trans) => runV6Gate(trans, options.onV6Upgrade))

  // v7 changes no table or index. A loan's installments paid stops being a stored counter that three places bumped
  // and becomes the payments recorded against it plus ONE frozen number, `paidBeforeTracking`. The upgrade writes
  // that number onto every loan and runV7Gate proves every loan figure (remaining, next due date, installment,
  // months left, paid-off, status) is exactly what it was — or cancels the upgrade. The old counter stays on the
  // row, untouched and unread, so nothing is lost and the safety copy is not the only way back.
  instance.version(7).stores({}).upgrade((trans) => runV7Gate(trans, options.onV7Upgrade))

  // Every NEW account/transaction gets a uid automatically, from any insertion
  // path (add, bulkAdd, inside a db.transaction(...) block) — so individual
  // call sites (import commit, manual entry, transfer legs, sample-data seed)
  // never have to remember to set one themselves.
  instance.receivables.hook('creating', (_primKey, obj) => { if (!obj.uid) obj.uid = generateUid() })
  instance.accounts.hook('creating', (_primKey, obj) => { if (!obj.uid) obj.uid = generateUid() })
  instance.transactions.hook('creating', (_primKey, obj) => { if (!obj.uid) obj.uid = generateUid() })

  return instance
}

export const db = applySchema(new Dexie('pesolens'))

// ---- Device identity --------------------------------------------------------

const DEVICE_ID_KEY = 'deviceId'

/** This device's own stable identifier — generated once, persisted in `meta`. */
export async function getDeviceId() {
  let id = await getMeta(DEVICE_ID_KEY)
  if (!id) {
    id = generateUid()
    await setMeta(DEVICE_ID_KEY, id)
  }
  return id
}

// ---- Account helpers -------------------------------------------------------

export const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Cash', group: 'asset' },
  { value: 'ewallet', label: 'E-Wallet (GCash, Maya)', group: 'asset' },
  { value: 'savings', label: 'Savings', group: 'asset' },
  { value: 'checking', label: 'Checking / Current', group: 'asset' },
  { value: 'credit', label: 'Credit Card', group: 'liability' },
  { value: 'loan', label: 'Loan / Debt', group: 'liability' },
  { value: 'other', label: 'Other', group: 'asset' },
]

export async function createAccount(data) {
  return db.accounts.add({
    name: data.name,
    institution: data.institution || '',
    type: data.type || 'cash',
    openingBalance: data.openingBalance || 0, // centavos
    currency: data.currency || 'PHP',
    notes: data.notes || '',
    dueDay: data.dueDay || null, // a credit card's recurring monthly due day (1-31), if set
    isSample: data.isSample ? 1 : 0,
    archived: 0,
    createdAt: Date.now(),
  })
}

// ---- Meta (settings) key/value store --------------------------------------

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key)
  return row ? row.value : fallback
}

export async function setMeta(key, value) {
  return db.meta.put({ key, value })
}

/**
 * Add one id to a dismissed-duplicates list stored under `metaKey`, so a
 * group the user already confirmed is "not a duplicate" (Review duplicates /
 * Merge duplicates → "keep all") stays dismissed: across reopening the
 * review modal, and reflected in the page's own "N duplicates" count, not
 * just hidden for the rest of that one modal session. Safe to call more
 * than once with the same id.
 */
export async function addDismissedGroup(metaKey, groupId) {
  const current = await getMeta(metaKey, [])
  if (!current.includes(groupId)) await setMeta(metaKey, [...current, groupId])
}

// ---- Dedupe hash -----------------------------------------------------------

/** Stable hash used to detect duplicate transactions within the same account. */
export function dedupeHash({ accountId, date, amount, description }) {
  const norm = String(description || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return `${accountId}|${date}|${amount}|${norm}`
}

// ---- Danger zone -----------------------------------------------------------

/** Remove only sample/demo data, leaving the user's real records intact. */
async function sampleRemovalPlan() {
  const [accounts, transactions, subscriptions, policies, loans, receivables] = await Promise.all(
    [db.accounts, db.transactions, db.subscriptions, db.insurancePolicies, db.loans, db.receivables].map((t) => t.toArray()))
  return planSampleRemoval({ accounts, transactions, subscriptions, policies, loans, receivables })
}

/** What "Remove sample data" would take, so the dialog can say so before the user agrees. */
export function previewSampleRemoval() { return sampleRemovalPlan() }

export async function clearSampleData() {
  await db.transaction('rw', db.accounts, db.transactions, db.subscriptions, db.insurancePolicies, db.loans, db.receivables, async () => {
    const plan = await sampleRemovalPlan()
    await db.transactions.bulkDelete(plan.deleteIds)
    for (const t of plan.unpair) await db.transactions.update(t.id, unpairedFields(t))
    for (const [table, ids] of Object.entries(plan.unlink)) {
      for (const id of ids) await db[table].update(id, { accountId: null })
    }
    await db.receivables.where('isSample').equals(1).delete()
    await db.subscriptions.where('isSample').equals(1).delete()
    await db.insurancePolicies.where('isSample').equals(1).delete()
    await db.loans.where('isSample').equals(1).delete()
    await db.accounts.where('isSample').equals(1).delete()
  })
  await setMeta('sampleLoaded', false)
}

/** Erase every table. Irreversible — the UI always confirms before calling this. */
export async function deleteAllData() {
  await db.transaction(
    'rw',
    [db.accounts, db.transactions, db.categories, db.rules, db.budgets, db.subscriptions, db.insurancePolicies, db.loans, db.importBatches, db.meta, db.receipts, db.receivables],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.transactions.clear(),
        db.categories.clear(),
        db.rules.clear(),
        db.budgets.clear(),
        db.subscriptions.clear(),
        db.insurancePolicies.clear(),
        db.loans.clear(),
        db.importBatches.clear(),
        db.meta.clear(),
        db.receipts.clear(),
        db.receivables.clear(),
      ])
    }
  )
}
