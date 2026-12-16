// transferFormat.js — the .peso two-device transfer package format.
//
// Moves a device's EXPORTED records (an incremental slice, not the whole
// database) to another device — see transferExport.js / transferImport.js.
// Deliberately separate from backup.js: a backup restore CLEARS every table,
// but a transfer must be append-only and idempotent, and must never touch a
// record it didn't bring. The two formats share only the crypto primitives
// (crypto.js), never the wrapper or restore-by-clearing logic.
//
// AAD binding: the plaintext header (batchId, sourceDeviceId, createdAt,
// recordCount, kdf, cipher) is passed to crypto.js's encrypt()/decrypt() as
// AES-GCM "additional authenticated data". It travels unencrypted — an
// importer must be able to read it before trying a password — but it is
// still covered by the GCM authentication tag. Without this, an attacker
// could swap the header (e.g. claim a different batchId or recordCount)
// while keeping a valid ciphertext/salt/iv from a legitimate package, and
// decryption would still succeed; with it, any header edit makes decryption
// fail outright. See crypto.js's own encrypt()/decrypt() doc comments.

import { encrypt, decrypt } from './crypto.js'

export const MAGIC = 'PESOLENS-TRANSFER'
export const FORMAT_VERSION = 1
// Version 2 is written only when a package carries pictures, so an older app
// refuses it with a clear message instead of silently dropping them.
export const ATTACHMENT_VERSION = 2
const READABLE_VERSIONS = [FORMAT_VERSION, ATTACHMENT_VERSION]
export const KDF_LABEL = 'PBKDF2-250000-SHA256'
export const CIPHER_LABEL = 'AES-GCM-256'
export const FILE_EXT = 'peso'

/**
 * `pesolens-transfer-<YYYYMMDD-HHMMSS>.peso`, in the device's local time. The
 * timestamp keeps each send's name unique, so a second file never collides with
 * (and gets renamed after) an earlier one. A split send adds `-<part>of<total>`.
 */
export function transferFileName(when = new Date(), { part = 1, of = 1 } = {}) {
  const two = (n) => String(n).padStart(2, '0')
  const stamp = `${when.getFullYear()}${two(when.getMonth() + 1)}${two(when.getDate())}-${two(when.getHours())}${two(when.getMinutes())}${two(when.getSeconds())}`
  return `pesolens-transfer-${stamp}${of > 1 ? `-${part}of${of}` : ''}.${FILE_EXT}`
}

/**
 * Deterministic JSON: the same logical object always serializes to the same
 * bytes regardless of how its properties were assembled, so the sender's and
 * receiver's AAD computation can never disagree over key order.
 */
function canonicalJSON(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort())
}

function headerBytes(header) {
  return new TextEncoder().encode(canonicalJSON(header))
}

/**
 * Encrypt `payload` (the plain JS records being transferred) into a .peso
 * package. `meta` supplies the fields that become the package's authenticated
 * header: { batchId, sourceDeviceId, recordCount }.
 */
export async function createTransferPackage(payload, password, meta) {
  const header = {
    magic: MAGIC,
    formatVersion: payload.receipts?.length ? ATTACHMENT_VERSION : FORMAT_VERSION,
    batchId: meta.batchId,
    sourceDeviceId: meta.sourceDeviceId,
    createdAt: new Date().toISOString(),
    recordCount: meta.recordCount,
    kdf: KDF_LABEL,
    cipher: CIPHER_LABEL,
  }
  const enc = await encrypt(JSON.stringify(payload), password, { aad: headerBytes(header) })
  return { header, salt: enc.salt, iv: enc.iv, ciphertext: enc.ciphertext }
}

/**
 * Parse and decrypt a .peso package's raw text. Returns `{ header, payload }`
 * on success. Throws an Error with a `code` on any failure — a wrong
 * password, a tampered header or ciphertext (including a flipped byte), or a
 * malformed/truncated file — and NEVER returns partial data: a package either
 * verifies completely or the caller gets nothing to act on.
 *
 * `code` values: 'malformed' | 'version' | 'password' | 'badpassword'.
 */
export async function readTransferPackage(text, password) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw Object.assign(new Error('This file is not a valid PesoLens transfer package.'), { code: 'malformed' })
  }
  const header = parsed && parsed.header
  if (!header || header.magic !== MAGIC) {
    throw Object.assign(new Error('This file is not a PesoLens transfer package.'), { code: 'malformed' })
  }
  if (!READABLE_VERSIONS.includes(header.formatVersion)) {
    throw Object.assign(
      new Error(`Unsupported transfer package version. Update PesoLens on this device and try again.`),
      { code: 'version' }
    )
  }
  const { salt, iv, ciphertext } = parsed
  if (!salt || !iv || !ciphertext) {
    throw Object.assign(new Error('This transfer package is incomplete and cannot be read.'), { code: 'malformed' })
  }
  if (!password) {
    throw Object.assign(new Error('This transfer package is encrypted. Please enter its password.'), { code: 'password' })
  }

  let json
  try {
    json = await decrypt({ salt, iv, ciphertext }, password, { aad: headerBytes(header) })
  } catch {
    throw Object.assign(
      new Error('Wrong password, or the file is damaged or was tampered with.'),
      { code: 'badpassword' }
    )
  }

  let payload
  try {
    payload = JSON.parse(json)
  } catch {
    throw Object.assign(new Error('This transfer package is corrupted and cannot be read.'), { code: 'malformed' })
  }
  return { header, payload }
}
