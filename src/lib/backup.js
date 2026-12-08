// backup.js — export and restore the full local database. Backups can be saved
// as plain JSON or encrypted with a password the user chooses. Encryption uses
// the browser's built-in Web Crypto: AES-256-GCM with a key derived from the
// password via PBKDF2 (SHA-256, 250k iterations). We never store the password
// and never send anything to a server.

import { db } from '../db/db.js'

const MAGIC = 'PESOLENS-BACKUP'
const FORMAT_VERSION = 1
const TABLES = ['accounts', 'transactions', 'categories', 'rules', 'budgets', 'subscriptions', 'importBatches', 'meta', 'insurancePolicies']
// Tables added after FORMAT_VERSION 1 shipped. A backup written before they
// existed won't have them — treat missing as empty rather than rejecting the
// whole file, so an older backup stays restorable (QA-DEF-0005 principle).
const OPTIONAL_TABLES = new Set(['insurancePolicies'])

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
  if (!password) {
    return {
      blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      encrypted: false,
      ext: 'json',
    }
  }
  const enc = await encrypt(JSON.stringify(payload), password)
  const wrapper = { magic: MAGIC, encrypted: true, app: 'PesoLens', formatVersion: FORMAT_VERSION, ...enc }
  return {
    blob: new Blob([JSON.stringify(wrapper)], { type: 'application/octet-stream' }),
    encrypted: true,
    ext: 'pesobak',
  }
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

/** Replace all current data with the backup's contents. Caller confirms first. */
export async function restoreBackup(payload) {
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    for (const t of TABLES) {
      await db[t].clear()
      const rows = payload.data[t] || []
      if (rows.length) await db[t].bulkAdd(rows)
    }
  })
  return payload.counts
}

// ---- Crypto helpers --------------------------------------------------------

function buf2b64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
}
function b642buf(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function encrypt(plaintext, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext))
  return { salt: buf2b64(salt), iv: buf2b64(iv), ciphertext: buf2b64(ct), kdf: 'PBKDF2-250000-SHA256', cipher: 'AES-GCM-256' }
}

export async function decrypt(wrapper, password) {
  const salt = b642buf(wrapper.salt)
  const iv = b642buf(wrapper.iv)
  const key = await deriveKey(password, salt)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, b642buf(wrapper.ciphertext))
  return new TextDecoder().decode(pt)
}

/** Small, fast, non-cryptographic checksum (FNV-1a) for integrity verification. */
export function checksum(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}
