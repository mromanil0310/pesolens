// transfer.test.js — end-to-end tests for the two-device transfer data layer
// (src/db/transferExport.js, src/db/transferImport.js): incremental export,
// idempotent import, account-uid mapping, and atomic rollback on failure.
//
// Exercises the REAL `db` singleton (src/db/db.js) against fake-indexeddb —
// this is deliberately a higher-fidelity test than mocking Dexie, since the
// thing being proven (idempotency, atomicity) is a property of how these
// functions actually use Dexie transactions, not of their own code alone.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { createExport, pendingExportCount } from '../db/transferExport.js'
import { importTransfer, previewTransfer } from '../db/transferImport.js'

afterEach(async () => {
  await deleteAllData()
})

async function textOf(blob) {
  return blob.text()
}

describe('transfer export — incremental, excludes sample/foreign data', () => {
  it('exports only locally-created, non-sample transactions, and advances the watermark', async () => {
    const acctId = await db.accounts.add({ name: 'GCash', institution: '', type: 'ewallet', isSample: 0, archived: 0, openingBalance: 0 })
    await db.transactions.add({ accountId: acctId, date: '2026-12-01', amount: -1000, type: 'expense', category: 'Food and Dining', isSample: 0, reviewed: 0 })
    await db.transactions.add({ accountId: acctId, date: '2026-12-02', amount: -2000, type: 'expense', category: 'Groceries', isSample: 1, reviewed: 0 }) // sample — excluded
    await db.transactions.add({ accountId: acctId, date: '2026-12-03', amount: -3000, type: 'expense', category: 'Shopping', isSample: 0, reviewed: 0, sourceDeviceId: 'some-other-device' }) // already transferred in — excluded

    expect(await pendingExportCount()).toBe(1)
    const result = await createExport('pw')
    expect(result.recordCount).toBe(1)
    const pkg = JSON.parse(await textOf(result.blob))
    expect(pkg.header.recordCount).toBe(1)

    // Nothing left after a successful export advances the watermark.
    expect(await pendingExportCount()).toBe(0)
    await expect(createExport('pw')).rejects.toMatchObject({ code: 'empty' })

    // `full: true` resends everything eligible regardless of the watermark.
    expect(await pendingExportCount({ full: true })).toBe(1)
  })
})

describe('transfer import — idempotent, account-mapping', () => {
  it('imports a real export from another "device" end to end, then is a no-op on a second import', async () => {
    // Build data as DEVICE A.
    const acctId = await db.accounts.add({ name: 'BDO Savings', institution: 'BDO', type: 'savings', isSample: 0, archived: 0, openingBalance: 100000 })
    await db.transactions.add({ accountId: acctId, date: '2026-12-01', amount: -1500, type: 'expense', category: 'Food and Dining', merchant: 'Jollibee', isSample: 0, reviewed: 1 })
    await db.transactions.add({ accountId: acctId, date: '2026-12-02', amount: 28500, type: 'income', category: 'Salary', isSample: 0, reviewed: 1 })
    const packageText = await textOf((await createExport('transfer-pw')).blob)

    // Wipe clean and import as DEVICE B receiving the file.
    await deleteAllData()
    expect(await db.accounts.count()).toBe(0)

    const preview = await previewTransfer(packageText, 'transfer-pw')
    expect(preview.transactionCount).toBe(2)
    expect(preview.accountCount).toBe(1)

    const imported = await importTransfer(packageText, 'transfer-pw')
    expect(imported.insertedAccounts).toBe(1)
    expect(imported.insertedTransactions).toBe(2)
    expect(imported.skippedDuplicate).toBe(0)
    expect(imported.skippedInvalid).toBe(0)

    const accountsAfter = await db.accounts.toArray()
    expect(accountsAfter.length).toBe(1)
    expect(accountsAfter[0].name).toBe('BDO Savings')
    expect(accountsAfter[0].sourceDeviceId).toBeDefined()

    const txnsAfter = await db.transactions.toArray()
    expect(txnsAfter.length).toBe(2)
    for (const t of txnsAfter) {
      expect(t.accountId).toBe(accountsAfter[0].id)
      expect(t.sourceDeviceId).toBeDefined()
      expect(typeof t.uid).toBe('string')
    }

    // --- Idempotency: importing the SAME package again changes nothing. ---
    const secondImport = await importTransfer(packageText, 'transfer-pw')
    expect(secondImport.insertedAccounts).toBe(0)
    expect(secondImport.insertedTransactions).toBe(0)
    expect(secondImport.skippedDuplicate).toBe(2)

    expect(await db.accounts.count()).toBe(1)
    expect(await db.transactions.count()).toBe(2)

    // A third import is still a no-op (idempotent beyond just "the second time").
    const thirdImport = await importTransfer(packageText, 'transfer-pw')
    expect(thirdImport.insertedTransactions).toBe(0)
    expect(await db.transactions.count()).toBe(2)
  })

  it('matches an account that already exists locally by uid instead of duplicating it', async () => {
    const acctId = await db.accounts.add({ name: 'GCash', institution: '', type: 'ewallet', isSample: 0, archived: 0, openingBalance: 0 })
    await db.transactions.add({ accountId: acctId, date: '2026-12-01', amount: -500, type: 'expense', category: 'Transportation', isSample: 0, reviewed: 0 })
    const text = await textOf((await createExport('pw')).blob)

    // Importing the package back into the SAME database (e.g. a device that
    // already has this account from a prior transfer): no second account
    // should be created, and the transaction is skipped as a duplicate.
    const imported = await importTransfer(text, 'pw')
    expect(imported.insertedAccounts).toBe(0)
    expect(imported.skippedDuplicate).toBe(1)
    expect(await db.accounts.count()).toBe(1)
  })

  it('rolls back the whole batch atomically on a mid-commit failure, leaving existing records untouched', async () => {
    // A pre-existing, UNRELATED local record that must survive the failure.
    const unrelatedAcctId = await db.accounts.add({ name: 'Cash', institution: '', type: 'cash', isSample: 0, archived: 0, openingBalance: 50000 })
    await db.transactions.add({ accountId: unrelatedAcctId, date: '2026-11-15', amount: -300, type: 'expense', category: 'Food and Dining', isSample: 0, reviewed: 1 })

    // Build the package to import, as DEVICE A, then switch back to "DEVICE
    // B" state (the pre-existing Cash record stays; this just represents
    // what's already on the receiving device).
    const srcAcctId = await db.accounts.add({ name: 'Maya', institution: '', type: 'ewallet', isSample: 0, archived: 0, openingBalance: 0 })
    await db.transactions.add({ accountId: srcAcctId, date: '2026-12-01', amount: -700, type: 'expense', category: 'Shopping', isSample: 0, reviewed: 0 })
    await db.transactions.add({ accountId: srcAcctId, date: '2026-12-02', amount: -800, type: 'expense', category: 'Groceries', isSample: 0, reviewed: 0 })
    const text = await textOf((await createExport('pw')).blob)
    await db.accounts.delete(srcAcctId)
    await db.transactions.where('accountId').equals(srcAcctId).delete()

    const originalBulkAdd = db.transactions.bulkAdd.bind(db.transactions)
    db.transactions.bulkAdd = async () => { throw new Error('simulated mid-batch failure') }
    try {
      await expect(importTransfer(text, 'pw')).rejects.toThrow('simulated mid-batch failure')
    } finally {
      db.transactions.bulkAdd = originalBulkAdd
    }

    // Nothing from the failed import committed: not the new account, not the
    // importBatches row — Dexie rolled back the whole transaction.
    const accountsAfter = await db.accounts.toArray()
    expect(accountsAfter.length).toBe(1)
    expect(accountsAfter[0].name).toBe('Cash')
    expect(await db.transactions.count()).toBe(1)
    expect(await db.importBatches.count()).toBe(0)

    // And the retry (without the injected failure) succeeds cleanly.
    const retried = await importTransfer(text, 'pw')
    expect(retried.insertedAccounts).toBe(1)
    expect(retried.insertedTransactions).toBe(2)
    expect(await db.transactions.count()).toBe(3) // the 1 unrelated + 2 newly imported
  })
})
