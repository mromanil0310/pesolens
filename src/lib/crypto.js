// crypto.js — shared AES-256-GCM + PBKDF2-SHA256 primitives, used by both the
// full-database backup format (backup.js) and the two-device transfer format
// (transferFormat.js). Only these primitives are shared: a backup restore
// CLEARS existing tables, while a transfer must be append-only and never
// clear anything, so the wrapper/restore logic deliberately stays separate —
// see the header comment in transferFormat.js.
//
// Key derivation uses PBKDF2-SHA256 at 250,000 iterations, matching the
// existing backup format for consistency between the two encrypted formats
// this app writes. (2026 OWASP guidance for PBKDF2-HMAC-SHA256 trends higher;
// raising this is a deliberate, owner-level decision — see
// context/2026-12-08_Implementation-Prompt-Refined.md §2.2 — not something
// to change unilaterally here.)

// Converted in slices: spreading a whole large buffer into one call overflows
// the call stack (big backups, transfer files with photos).
const SLICE = 0x8000
export function buf2b64(buf) {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i += SLICE) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + SLICE))
  }
  return btoa(binary)
}
export function b642buf(b64) {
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

/**
 * AES-256-GCM encrypt `plaintext` with a password-derived key — fresh random
 * salt and IV on every call, so encrypting the same text twice never produces
 * the same bytes. `aad` (optional, a BufferSource) is AES-GCM's "additional
 * authenticated data": it is NOT encrypted or included in the ciphertext, but
 * it IS covered by the authentication tag, so a caller can bind plaintext
 * metadata (e.g. a package header) to this ciphertext — swap the metadata for
 * different metadata later, with the ciphertext untouched, and decrypt() below
 * fails instead of silently accepting the mismatched pair.
 */
export async function encrypt(plaintext, password, { aad } = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const algo = { name: 'AES-GCM', iv }
  if (aad) algo.additionalData = aad
  const ct = await crypto.subtle.encrypt(algo, key, new TextEncoder().encode(plaintext))
  return { salt: buf2b64(salt), iv: buf2b64(iv), ciphertext: buf2b64(ct), kdf: 'PBKDF2-250000-SHA256', cipher: 'AES-GCM-256' }
}

/**
 * Decrypt a wrapper produced by encrypt(). Pass the SAME `aad` used to
 * encrypt, or decryption fails — including when the aad is present but its
 * bytes differ (e.g. an attacker edited an authenticated header field).
 */
export async function decrypt(wrapper, password, { aad } = {}) {
  const salt = b642buf(wrapper.salt)
  const iv = b642buf(wrapper.iv)
  const key = await deriveKey(password, salt)
  const algo = { name: 'AES-GCM', iv }
  if (aad) algo.additionalData = aad
  const pt = await crypto.subtle.decrypt(algo, key, b642buf(wrapper.ciphertext))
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
