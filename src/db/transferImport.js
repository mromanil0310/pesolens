// transferImport.js — append a .peso transfer package's records into this
// device's database. Always append-only and idempotent: importing the same
// package twice (or three times) leaves the database in exactly the state it
// was in after the FIRST import — every record is matched by its
// globally-unique `uid`, never by position, count, or local id. The whole
// commit runs in ONE Dexie transaction, so a failure partway through (a
// corrupt row, a thrown error) leaves zero partial rows — never a half
// -applied batch.

import { db, getDeviceId, dedupeHash } from './db.js'
import { readTransferPackage } from '../lib/transferFormat.js'

/**
 * Decrypt and validate a .peso file's text WITHOUT writing anything, so the
 * UI can show a confirmation (who it's from, how many records) before the
 * user commits to importing it.
 */
export async function previewTransfer(text, password) {
  const { header, payload } = await readTransferPackage(text, password)
  return {
    header,
    accountCount: (payload.accounts || []).length,
    transactionCount: (payload.transactions || []).length,
  }
}

/**
 * Commit a .peso package's records into the database. Safe to call more than
 * once with the same package: already-present transactions (matched by
 * `uid`) are skipped, never duplicated or overwritten; an account already
 * known by `uid` is left exactly as the user has it locally.
 */
export async function importTransfer(text, password) {
  const { header, payload } = await readTransferPackage(text, password)
  const accountsIn = payload.accounts || []
  const txnsIn = payload.transactions || []

  const result = { header, insertedAccounts: 0, insertedTransactions: 0, skippedDuplicate: 0, skippedInvalid: 0, batchId: null }

  await db.transaction('rw', db.accounts, db.transactions, db.importBatches, async () => {
    // --- Map incoming account uids to LOCAL account ids, creating any that
    // don't exist locally yet. Never touch a local account that already has
    // this uid — the user may have renamed or retyped it since.
    const uidToLocalId = new Map()
    for (const a of accountsIn) {
      const existing = await db.accounts.where('uid').equals(a.uid).first()
      if (existing) {
        uidToLocalId.set(a.uid, existing.id)
        continue
      }
      const newId = await db.accounts.add({
        name: a.name, institution: a.institution || '', type: a.type || 'other',
        openingBalance: 0, currency: a.currency || 'PHP', notes: '', isSample: 0, archived: 0,
        createdAt: Date.now(), uid: a.uid, sourceDeviceId: header.sourceDeviceId,
      })
      uidToLocalId.set(a.uid, newId)
      result.insertedAccounts++
    }

    // --- Insert transactions, skipping any whose uid already exists locally
    // (idempotency) or whose account can't be mapped (a corrupt/adversarial
    // package — flagged via skippedInvalid, never silently vanished).
    const incomingUids = txnsIn.map((t) => t.uid)
    const existingUids = new Set(
      incomingUids.length ? (await db.transactions.where('uid').anyOf(incomingUids).toArray()).map((r) => r.uid) : []
    )
    const importedAt = Date.now()
    const toInsert = []
    for (const t of txnsIn) {
      if (existingUids.has(t.uid)) { result.skippedDuplicate++; continue }
      const accountId = uidToLocalId.get(t.accountUid)
      if (!accountId) { result.skippedInvalid++; continue }
      toInsert.push({
        accountId, date: t.date, amount: t.amount, type: t.type, category: t.category,
        merchant: t.merchant || '', description: t.description || '',
        originalDescription: t.originalDescription || t.description || '', originalAmount: t.amount,
        currency: 'PHP', reference: t.reference || '', notes: t.notes || '',
        transferGroupId: t.transferGroupId || null,
        dedupeHash: dedupeHash({ accountId, date: t.date, amount: t.amount, description: t.description || t.merchant || '' }),
        importSource: 'transfer', reviewed: t.reviewed ? 1 : 0, isSample: 0, createdAt: importedAt,
        uid: t.uid, sourceDeviceId: header.sourceDeviceId, sourceUid: t.uid, exportBatchId: header.batchId,
      })
      existingUids.add(t.uid) // guards against a duplicate uid WITHIN the same package
    }

    if (toInsert.length > 0 || result.insertedAccounts > 0) {
      result.batchId = await db.importBatches.add({
        source: 'transfer', fileName: '', accountId: null, count: toInsert.length,
        importedAt, mapping: null, exportBatchId: header.batchId, sourceDeviceId: header.sourceDeviceId,
      })
      if (toInsert.length > 0) {
        await db.transactions.bulkAdd(toInsert.map((r) => ({ ...r, importBatchId: result.batchId })))
      }
    }
    result.insertedTransactions = toInsert.length
  })

  return result
}
