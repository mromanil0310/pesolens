import { describe, it, expect } from '../testkit/expect.js'
import { accountBalance, dedupeHash, isLiability } from '../db/db.js'
import { encrypt, decrypt, readBackup, checksum } from '../lib/backup.js'

// These tests cover the pure, framework-free parts of the data layer. The
// IndexedDB-backed flows (commit import, restore into Dexie, clear sample data)
// are exercised by hand per docs/TESTING.md, since a headless IndexedDB shim is
// not reliable in every environment.

describe('account balances', () => {
  it('asset balance = opening + net of transactions', () => {
    expect(accountBalance({ type: 'savings', openingBalance: 100000 }, [{ amount: 50000 }, { amount: -20000 }])).toBe(130000)
  })

  it('credit card: purchases increase debt, payments reduce it', () => {
    expect(accountBalance({ type: 'credit', openingBalance: 0 }, [{ amount: -299000 }])).toBe(299000)
    expect(accountBalance({ type: 'credit', openingBalance: 0 }, [{ amount: -299000 }, { amount: 299000 }])).toBe(0)
    expect(isLiability('credit')).toBe(true)
    expect(isLiability('savings')).toBe(false)
  })

  it('dedupe hash is stable regardless of description whitespace/case', () => {
    const a = dedupeHash({ accountId: 1, date: '2026-03-01', amount: -500, description: 'GrabFood   Order' })
    const b = dedupeHash({ accountId: 1, date: '2026-03-01', amount: -500, description: 'grabfood order' })
    expect(a).toBe(b)
  })

  it('dedupe hash differs by account, date, amount', () => {
    const base = { accountId: 1, date: '2026-03-01', amount: -500, description: 'x' }
    expect(dedupeHash(base)).not.toBe(dedupeHash({ ...base, accountId: 2 }))
    expect(dedupeHash(base)).not.toBe(dedupeHash({ ...base, amount: -501 }))
    expect(dedupeHash(base)).not.toBe(dedupeHash({ ...base, date: '2026-03-02' }))
  })
})

describe('backup — encryption, integrity & validation', () => {
  const MAGIC = 'PESOLENS-BACKUP'
  // A complete, restorable backup carries an array for EVERY table, like the
  // one dumpDatabase() actually writes.
  const TABLES = ['accounts', 'transactions', 'categories', 'rules', 'budgets', 'subscriptions', 'importBatches', 'meta']
  const samplePayload = () => {
    const data = Object.fromEntries(TABLES.map((t) => [t, []]))
    data.accounts = [{ id: 1, name: 'BDO' }]
    data.transactions = [{ id: 1 }, { id: 2 }]
    return {
      magic: MAGIC,
      formatVersion: 1,
      app: 'PesoLens',
      createdAt: '2026-03-01T00:00:00.000Z',
      counts: { accounts: 1, transactions: 2 },
      data,
    }
  }

  it('AES-GCM round-trips plaintext with the right password', async () => {
    const wrapper = await encrypt('hello peso', 's3cret')
    expect(wrapper.cipher).toBe('AES-GCM-256')
    const back = await decrypt(wrapper, 's3cret')
    expect(back).toBe('hello peso')
  })

  it('decrypt fails with the wrong password', async () => {
    const wrapper = await encrypt('hello', 'right')
    let threw = false
    try { await decrypt(wrapper, 'wrong') } catch { threw = true }
    expect(threw).toBe(true)
  })

  it('reads a plain (unencrypted) backup after verifying its checksum', async () => {
    const p = samplePayload()
    p.checksum = checksum(JSON.stringify(p.data))
    const out = await readBackup(JSON.stringify(p))
    expect(out.counts.transactions).toBe(2)
  })

  it('reads an encrypted backup only with the password', async () => {
    const p = samplePayload()
    p.checksum = checksum(JSON.stringify(p.data))
    const enc = await encrypt(JSON.stringify(p), 'pw123')
    const file = JSON.stringify({ magic: MAGIC, encrypted: true, app: 'PesoLens', formatVersion: 1, ...enc })
    await expect(readBackup(file)).rejects.toMatchObject({ code: 'password' })
    await expect(readBackup(file, 'nope')).rejects.toMatchObject({ code: 'badpassword' })
    const out = await readBackup(file, 'pw123')
    expect(out.counts.accounts).toBe(1)
  })

  it('rejects a tampered backup via checksum mismatch', async () => {
    const p = samplePayload()
    p.checksum = checksum(JSON.stringify(p.data))
    p.data.accounts.push({ id: 999, name: 'INJECTED' }) // tamper after checksum
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/integrity/i)
  })

  it('rejects a file that is not a PesoLens backup', async () => {
    await expect(readBackup(JSON.stringify({ hello: 'world' }))).rejects.toThrow(/not a pesolens backup/i)
  })

  it('rejects a backup with no checksum before it can replace data (QA-DEF-0005)', async () => {
    const p = samplePayload() // note: no checksum set
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/checksum/i)
  })

  it('rejects a backup missing an expected table (QA-DEF-0005)', async () => {
    const p = samplePayload()
    delete p.data.categories // incomplete structure
    p.checksum = checksum(JSON.stringify(p.data))
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/incomplete or corrupted/i)
  })

  it('rejects a backup with a non-array table (QA-DEF-0005)', async () => {
    const p = samplePayload()
    p.data.rules = { not: 'an array' }
    p.checksum = checksum(JSON.stringify(p.data))
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/incomplete or corrupted/i)
  })

  it('rejects a backup with an unsupported version (QA-DEF-0005)', async () => {
    const p = samplePayload()
    p.formatVersion = 999
    p.checksum = checksum(JSON.stringify(p.data))
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/version/i)
  })

  it('rejects a backup with no data object (QA-DEF-0005)', async () => {
    const p = samplePayload()
    delete p.data
    await expect(readBackup(JSON.stringify(p))).rejects.toThrow(/missing its data/i)
  })

  it('reads an older backup that predates insurance tracking (no insurancePolicies table at all)', async () => {
    const p = samplePayload() // samplePayload's TABLES has no insurancePolicies — an old-format file
    p.checksum = checksum(JSON.stringify(p.data))
    const out = await readBackup(JSON.stringify(p))
    expect(out.counts.transactions).toBe(2)
  })

  it('reads a current backup that does include insurancePolicies', async () => {
    const p = samplePayload()
    p.data.insurancePolicies = [{ id: 1, type: 'life', name: 'Term Life' }]
    p.checksum = checksum(JSON.stringify(p.data))
    const out = await readBackup(JSON.stringify(p))
    expect(out.data.insurancePolicies.length).toBe(1)
  })

  it('checksum is deterministic and sensitive to change', () => {
    expect(checksum('hello')).toBe(checksum('hello'))
    expect(checksum('a')).not.toBe(checksum('b'))
  })
})
