// transferFormat.test.js — known-answer and negative tests for the .peso
// transfer package format (src/lib/transferFormat.js). "Never claim secure if
// integrity fails" (project CLAUDE.md's honesty principle, applied to crypto):
// every tamper scenario below must throw, never silently return wrong or
// partial data.

import { describe, it, expect } from '../testkit/expect.js'
import { createTransferPackage, readTransferPackage, transferFileName, MAGIC, FORMAT_VERSION } from '../lib/transferFormat.js'

const SAMPLE_PAYLOAD = {
  accounts: [{ uid: 'acct-1', name: 'GCash', type: 'ewallet' }],
  transactions: [{ uid: 'txn-1', accountId: 1, date: '2026-12-01', amount: -5000, category: 'Food and Dining' }],
}
const META = { batchId: 'batch-abc', sourceDeviceId: 'device-xyz', recordCount: 2 }

// Flips one character deep inside a base64 string, changing the underlying
// bytes it decodes to — used to simulate bit-level corruption/tampering.
function flipOneChar(b64) {
  const i = Math.floor(b64.length / 2)
  const c = b64[i]
  const replacement = c === 'A' ? 'B' : 'A'
  return b64.slice(0, i) + replacement + b64.slice(i + 1)
}

describe('.peso transfer package — round trip', () => {
  it('encrypts and decrypts back to the exact original payload', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'correct horse battery staple', META)
    expect(pkg.header.magic).toBe(MAGIC)
    expect(pkg.header.formatVersion).toBe(FORMAT_VERSION)
    expect(pkg.header.batchId).toBe('batch-abc')
    expect(pkg.header.sourceDeviceId).toBe('device-xyz')
    expect(pkg.header.recordCount).toBe(2)

    const text = JSON.stringify(pkg)
    const { header, payload } = await readTransferPackage(text, 'correct horse battery staple')
    expect(header.batchId).toBe('batch-abc')
    expect(payload).toEqual(SAMPLE_PAYLOAD)
  })

  it('two packages built from the same payload never share salt/iv/ciphertext', async () => {
    const a = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    const b = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    expect(a.salt === b.salt).toBe(false)
    expect(a.iv === b.iv).toBe(false)
    expect(a.ciphertext === b.ciphertext).toBe(false)
  })
})

describe('.peso transfer package — negative / tamper cases', () => {
  it('wrong password throws a typed "badpassword" error, never partial data', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'right-password', META)
    const text = JSON.stringify(pkg)
    await expect(readTransferPackage(text, 'wrong-password')).rejects.toMatchObject({ code: 'badpassword' })
  })

  it('a flipped ciphertext byte fails authentication, never silently decrypts', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    pkg.ciphertext = flipOneChar(pkg.ciphertext)
    const text = JSON.stringify(pkg)
    await expect(readTransferPackage(text, 'pw')).rejects.toMatchObject({ code: 'badpassword' })
  })

  it('a modified header field fails the AAD authentication check', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    // Ciphertext/salt/iv are untouched and individually still valid — only
    // the authenticated header metadata is swapped, as an attacker could if
    // the header weren't bound in as AAD.
    pkg.header = { ...pkg.header, recordCount: 999, sourceDeviceId: 'someone-elses-device' }
    const text = JSON.stringify(pkg)
    await expect(readTransferPackage(text, 'pw')).rejects.toMatchObject({ code: 'badpassword' })
  })

  it('a truncated/malformed file throws a clean "malformed" error', async () => {
    await expect(readTransferPackage('{"not": "a package"}', 'pw')).rejects.toMatchObject({ code: 'malformed' })
    await expect(readTransferPackage('not even json', 'pw')).rejects.toMatchObject({ code: 'malformed' })
  })

  it('a missing password on an encrypted package throws a typed "password" error', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    const text = JSON.stringify(pkg)
    await expect(readTransferPackage(text, undefined)).rejects.toMatchObject({ code: 'password' })
  })

  it('an unsupported format version is rejected before any decryption is attempted', async () => {
    const pkg = await createTransferPackage(SAMPLE_PAYLOAD, 'pw', META)
    pkg.header = { ...pkg.header, formatVersion: 99 }
    const text = JSON.stringify(pkg)
    await expect(readTransferPackage(text, 'pw')).rejects.toMatchObject({ code: 'version' })
  })
})

describe('transferFileName', () => {
  const at = new Date(2026, 11, 12, 11, 5, 9) // local time: 12 Dec 2026, 11:05:09

  it('is pesolens-transfer-<timestamp>.peso, with no characters a file system dislikes', () => {
    expect(transferFileName(at)).toBe('pesolens-transfer-20261212-110509.peso')
  })

  it('two sends a second apart never share a name', () => {
    expect(transferFileName(at)).not.toBe(transferFileName(new Date(at.getTime() + 1000)))
  })

  it('numbers the files of one split send, keeping the same timestamp', () => {
    expect(transferFileName(at, { part: 2, of: 3 })).toBe('pesolens-transfer-20261212-110509-2of3.peso')
  })
})
