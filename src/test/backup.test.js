// backup.test.js — full backup/restore round trip through the REAL `db`
// singleton against fake-indexeddb.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { dumpDatabase, readBackup, restoreBackup, checksum } from '../lib/backup.js'

afterEach(async () => {
  await deleteAllData()
})

const loan = { name: 'Car loan', monthlyAmount: 1500000, isSample: 0 }

describe('backup — every table is included', () => {
  it('covers every table in the database schema', async () => {
    const payload = await dumpDatabase()
    expect(Object.keys(payload.data).sort()).toEqual(db.tables.map((t) => t.name).sort())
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
