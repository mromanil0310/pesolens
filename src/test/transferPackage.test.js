// transferPackage.test.js — choosing what to send, pictures, account matching.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, createAccount } from '../db/db.js'
import { createExport, planExport, pendingExportCount } from '../db/transferExport.js'
import { previewTransfer, importTransfer } from '../db/transferImport.js'
import { addImages } from '../db/receipts.js'

const txn = (accountId, amount, extra = {}) => ({
  accountId, date: '2026-12-11', amount, type: 'expense', category: 'Groceries', description: 'Store', isSample: 0, ...extra,
})
const text = (pkg) => pkg.blob.text()

async function phoneWithTwoEntries() {
  const accountId = await createAccount({ name: 'Cash Wallet', type: 'cash' })
  const a = await db.transactions.add(txn(accountId, -1000))
  const b = await db.transactions.add(txn(accountId, -2000))
  return { accountId, a, b }
}

/** Wipe the "phone" and set up a "computer". */
async function asComputer() {
  await deleteAllData()
}

afterEach(async () => {
  await deleteAllData()
})

describe('choosing what to send', () => {
  it('sends only the chosen records and offers the rest next time', async () => {
    const { a, b } = await phoneWithTwoEntries()
    const sent = await createExport('pw', { ids: [a] })
    expect(sent.recordCount).toBe(1)
    expect(await pendingExportCount()).toBe(1)
    expect((await createExport('pw')).recordCount).toBe(1)
    expect((await db.transactions.get(b)).exportedAt > 0).toBe(true)
  })

  it('splits pictures across packages without losing any record', async () => {
    const { a } = await phoneWithTwoEntries()
    await addImages([new File(['x'.repeat(60)], '1.png'), new File(['y'.repeat(60)], '2.png')])
    const parts = await planExport({ includeUnread: true, limit: 100 })
    expect(parts.length).toBe(2)
    expect(parts.flatMap((p) => p.receiptIds).length).toBe(2)
    expect(parts.flatMap((p) => p.ids).includes(a)).toBe(true)
  })
})

describe('pictures in a package', () => {
  it('leaves pictures out unless asked, and marks the package version when they are in', async () => {
    await phoneWithTwoEntries()
    await addImages([new File(['abc'], 'r.png', { type: 'image/png' })])
    const plain = JSON.parse(await text(await createExport('pw')))
    expect(plain.header.formatVersion).toBe(1)

    const [part] = await planExport({ includeUnread: true })
    const withImages = JSON.parse(await text(await createExport('pw', part)))
    expect(withImages.header.formatVersion).toBe(2)
    expect((await db.receipts.toArray())[0].status).toBe('sent') // kept until removed
  })

  it('arrives unread, byte for byte, once however often it is imported', async () => {
    await addImages([new File(['abc'], 'r.png', { type: 'image/png' })])
    const [part] = await planExport({ includeUnread: true })
    const file = await text(await createExport('pw', part))
    await asComputer()

    expect((await importTransfer(file, 'pw')).insertedReceipts).toBe(1)
    expect((await importTransfer(file, 'pw')).insertedReceipts).toBe(0)
    const rows = await db.receipts.toArray()
    expect(rows.length).toBe(1)
    expect(rows[0].status).toBe('queued')
    expect(await rows[0].image.text()).toBe('abc')
  })
})

describe('matching accounts and duplicates on the receiving device', () => {
  it('suggests the account with the same name and remembers the choice', async () => {
    await phoneWithTwoEntries()
    const file = await text(await createExport('pw'))
    await asComputer()
    const mine = await createAccount({ name: 'cash wallet', type: 'cash' })

    const preview = await previewTransfer(file, 'pw')
    expect(preview.accounts[0].target).toBe(mine)
    const uid = preview.accounts[0].uid
    const result = await importTransfer(file, 'pw', { accountMap: { [uid]: mine } })
    expect(result.insertedAccounts).toBe(0)
    expect((await db.transactions.toArray()).every((t) => t.accountId === mine)).toBe(true)
    // The next file from the same phone lands in the same account unasked.
    expect((await db.meta.get('transferAccountMap')).value[uid]).toBe((await db.accounts.get(mine)).uid)
  })

  it('flags a likely duplicate, and leaves out what the user unticks without touching theirs', async () => {
    await phoneWithTwoEntries()
    const file = await text(await createExport('pw'))
    await asComputer()
    const mine = await createAccount({ name: 'Cash Wallet', type: 'cash' })
    await db.transactions.add(txn(mine, -1000, { description: 'From bank statement' }))

    const preview = await previewTransfer(file, 'pw')
    const flagged = preview.transactions.filter((t) => t.possibleDuplicate)
    expect(flagged.map((t) => t.amount)).toEqual([-1000])

    const result = await importTransfer(file, 'pw', { skipUids: [flagged[0].uid] })
    expect(result.skippedByChoice).toBe(1)
    const rows = await db.transactions.toArray()
    expect(rows.length).toBe(2)
    expect(rows.some((r) => r.description === 'From bank statement')).toBe(true)
  })

  it('writes nothing when the password is wrong', async () => {
    await phoneWithTwoEntries()
    const file = await text(await createExport('pw'))
    await asComputer()
    await expect(importTransfer(file, 'nope')).rejects.toMatchObject({ code: 'badpassword' })
    expect(await db.transactions.count()).toBe(0)
    expect(await db.accounts.count()).toBe(0)
  })
})
