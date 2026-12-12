// backup.test.js — full backup/restore round trip through the REAL `db`
// singleton against fake-indexeddb.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { dumpDatabase, readBackup, restoreBackup, createBackup, checksum, EXCLUDED_TABLES, encrypt, decrypt } from '../lib/backup.js'

afterEach(async () => {
  await deleteAllData()
})

const loan = { name: 'Car loan', monthlyAmount: 1500000, isSample: 0 }

describe('backup — every table is included', () => {
  it('covers every table in the database schema, apart from the listed exclusions', async () => {
    const payload = await dumpDatabase()
    const expected = db.tables.map((t) => t.name).filter((n) => !EXCLUDED_TABLES.includes(n))
    expect(Object.keys(payload.data).sort()).toEqual(expected.sort())
  })

  it('brings loans back after a restore onto an empty device', async () => {
    await db.loans.add({ ...loan })
    const text = JSON.stringify(await dumpDatabase())
    await deleteAllData()

    const payload = await readBackup(text)
    expect(payload.counts.loans).toBe(1)
    await restoreBackup(payload)

    const rows = await db.loans.toArray()
    expect(rows.length).toBe(1)
    expect(rows[0].name).toBe('Car loan')
  })

  it('restores a backup made before loans were included without deleting current loans', async () => {
    const old = await dumpDatabase()
    delete old.data.loans
    old.checksum = checksum(JSON.stringify(old.data))
    await db.loans.add({ ...loan })

    await restoreBackup(await readBackup(JSON.stringify(old)))

    expect((await db.loans.toArray()).length).toBe(1)
  })
})

describe('backup — device settings and large files', () => {
  it('keeps this device\'s mode and identity when restoring another device\'s backup', async () => {
    await db.meta.put({ key: 'deviceMode', value: 'desktop' })
    await db.meta.put({ key: 'deviceId', value: 'computer' })
    const fromComputer = await readBackup(JSON.stringify(await dumpDatabase()))

    await deleteAllData()
    await db.meta.put({ key: 'deviceMode', value: 'mobile' })
    await restoreBackup(fromComputer)

    expect((await db.meta.get('deviceMode')).value).toBe('mobile')
    expect(await db.meta.get('deviceId')).toBe(undefined)
  })

  it('encrypts and decrypts a payload of several megabytes', async () => {
    const big = 'peso'.repeat(800_000)
    expect(await decrypt(await encrypt(big, 'pw'), 'pw')).toBe(big)
  })
})

describe('backup — remembers when it was made, for the reminder', () => {
  const txn = (n, isSample = 0) => ({ accountId: 1, date: '2026-12-01', amount: -n, type: 'expense', category: 'Food and Dining', description: `t${n}`, isSample })

  it('creating a backup stamps the time and how many real records it covered', async () => {
    await db.transactions.bulkAdd([txn(100), txn(200), txn(300, 1)]) // one is sample data
    const before = Date.now()
    await createBackup(null)
    const at = (await db.meta.get('lastBackupAt')).value
    expect(at >= before).toBe(true)
    expect((await db.meta.get('lastBackupTxnCount')).value).toBe(2)
  })

  it('restoring counts as a backup point, and keeps a pending reminder snooze', async () => {
    await db.transactions.bulkAdd([txn(100)])
    const text = JSON.stringify(await dumpDatabase())
    await db.meta.put({ key: 'backupNudgeSnoozedUntil', value: 123 })
    await restoreBackup(await readBackup(text))
    expect((await db.meta.get('lastBackupTxnCount')).value).toBe(1)
    expect((await db.meta.get('backupNudgeSnoozedUntil')).value).toBe(123)
  })
})
