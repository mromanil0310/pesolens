// backup.js — export and restore the full local database. Backups can be saved
// as plain JSON or encrypted with a password the user chooses. Encryption uses
// the browser's built-in Web Crypto: AES-256-GCM with a key derived from the
// password via PBKDF2 (SHA-256, 250k iterations). We never store the password
// and never send anything to a server.
//
// The crypto primitives live in crypto.js, shared with the two-device
// transfer format (transferFormat.js) — but NOT the restore-by-clearing logic
// below, which stays specific to a full-database backup. `encrypt`/`decrypt`/
// `checksum` are re-exported here unchanged so existing imports of this file
// keep working.

import { db } from '../db/db.js'
import { encrypt, decrypt, checksum } from './crypto.js'
import { freezeMissingPaidBeforeTracking } from '../db/loanFreeze.js'

export { encrypt, decrypt, checksum }

const MAGIC = 'PESOLENS-BACKUP'
const FORMAT_VERSION = 1
const TABLES = ['accounts', 'transactions', 'categories', 'rules', 'budgets', 'subscriptions', 'importBatches', 'meta', 'insurancePolicies', 'loans', 'receivables']
// Tables added after FORMAT_VERSION 1 shipped. A backup written before they
// were included won't have them. It stays restorable (QA-DEF-0005 principle),
// and restoring it leaves those tables as they are on this device.
const OPTIONAL_TABLES = new Set(['insurancePolicies', 'loans', 'receivables'])
// Unlike the tables above, a backup WITHOUT one of these means "there were none": restoring it empties the table.
// Receivables are derived from the transactions linked to them, so leaving today's receivables beside
// older transactions would make loans read as if nothing had ever been collected.
const ABSENT_MEANS_EMPTY = new Set(['receivables'])
/** Deliberately not backed up: photos would make the file too large to open. */
export const EXCLUDED_TABLES = ['receipts']
/** `meta` keys that describe THIS device, so a restore never overwrites them. */
const DEVICE_LOCAL_META = ['deviceMode', 'deviceId', 'keepReceiptImages', 'backupNudgeSnoozedUntil', 'installPromptSnoozedUntil']

/** Read every table into a plain object. */
export async function dumpDatabase() {
  const data = {}
  for (const t of TABLES) {
    data[t] = await db[t].toArray()
  }
  const counts = Object.fromEntries(TABLES.map((t) => [t, data[t].length]))
  return {
    magic: MAGIC,
    formatVersion: FORMAT_VERSION,
    app: 'PesoLens',
    createdAt: new Date().toISOString(),
    counts,
    checksum: checksum(JSON.stringify(data)),
    data,
  }
}

/** Create a backup Blob. If `password` is given, the payload is encrypted. */
export async function createBackup(password) {
  const payload = await dumpDatabase()
  let result
  if (!password) {
    result = {
      blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      encrypted: false,
      ext: 'json',
    }
  } else {
    const enc = await encrypt(JSON.stringify(payload), password)
    const wrapper = { magic: MAGIC, encrypted: true, app: 'PesoLens', formatVersion: FORMAT_VERSION, ...enc }
    result = {
      blob: new Blob([JSON.stringify(wrapper)], { type: 'application/octet-stream' }),
      encrypted: true,
      ext: 'pesobak',
    }
  }
  await markBackedUp()
  return result
}

/**
 * Note that the data is now in a backup file: when, and how many real records
 * it held. The backup reminder reads these two values (lib/backupNudge.js).
 */
export async function markBackedUp() {
  const count = await db.transactions.filter((t) => !t.isSample).count()
  await db.meta.bulkPut([{ key: 'lastBackupAt', value: Date.now() }, { key: 'lastBackupTxnCount', value: count }])
}

/** Read and validate a backup file's text. Returns the inner payload. */
export async function readBackup(text, password) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not a valid PesoLens backup.')
  }
  if (parsed.magic !== MAGIC) throw new Error('This file is not a PesoLens backup.')

  let payload = parsed
  if (parsed.encrypted) {
    if (!password) {
      const e = new Error('This backup is encrypted. Please enter its password.')
      e.code = 'password'
      throw e
    }
    let json
    try {
      json = await decrypt(parsed, password)
    } catch {
      const e = new Error('Wrong password, or the backup file is damaged.')
      e.code = 'badpassword'
      throw e
    }
    payload = JSON.parse(json)
  }

  if (payload.magic !== MAGIC) throw new Error('Backup contents are not recognized.')

  // Validate structure BEFORE the caller is allowed to run a destructive restore.
  // A file with the right magic value but a missing checksum or incomplete tables
  // must be rejected, never partially applied (it would clear existing tables).
  if (payload.formatVersion !== FORMAT_VERSION) {
    throw new Error(`Unsupported backup version. This app reads version ${FORMAT_VERSION}.`)
  }
  if (!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
    throw new Error('This backup is missing its data and cannot be restored.')
  }
  for (const t of TABLES) {
    if (OPTIONAL_TABLES.has(t) && payload.data[t] === undefined) continue
    if (!Array.isArray(payload.data[t])) {
      throw new Error('This backup is incomplete or corrupted and cannot be restored.')
    }
  }
  // Integrity: a checksum is now REQUIRED (every backup this app writes has one).
  const expected = payload.checksum
  if (!expected) {
    throw new Error('This backup has no integrity checksum and cannot be verified.')
  }
  const actual = checksum(JSON.stringify(payload.data))
  if (expected !== actual) {
    throw new Error('Backup failed its integrity check — it may be corrupted.')
  }
  return payload
}

/**
 * Replace current data with the backup's contents. Caller confirms first.
 * A table the backup doesn't carry at all is left untouched, never cleared.
 */
export async function restoreBackup(payload) {
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    const mine = await db.meta.bulkGet(DEVICE_LOCAL_META)
    for (const t of TABLES) {
      const rows = payload.data[t]
      if (rows === undefined && !ABSENT_MEANS_EMPTY.has(t)) continue
      await db[t].clear()
      if (rows === undefined) continue
      if (rows.length) await db[t].bulkAdd(rows)
    }
    // A backup written before installments were derived brings loan rows back without their frozen number; freeze
    // it now so no loan loses the installments it showed (see src/lib/loans.js).
    if (payload.data.loans !== undefined) await freezeMissingPaidBeforeTracking(db.loans, db.transactions)
    for (const [i, key] of DEVICE_LOCAL_META.entries()) {
      if (mine[i]) await db.meta.put(mine[i])
      else await db.meta.delete(key)
    }
  })
  await markBackedUp() // what is on the device now is exactly what the backup held
  return payload.counts
}
