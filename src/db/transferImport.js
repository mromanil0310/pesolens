// transferImport.js — append a .peso transfer package's records into this
// device's database. Always append-only and idempotent: importing the same
// package twice (or three times) leaves the database in exactly the state it
// was in after the FIRST import — every record is matched by its
// globally-unique `uid`, never by position, count, or local id. The whole
// commit runs in ONE Dexie transaction, so a failure partway through (a
// corrupt row, a thrown error) leaves zero partial rows — never a half
// -applied batch.

import { db, dedupeHash } from './db.js'
import { b642buf } from '../lib/crypto.js'
import { readTransferPackage } from '../lib/transferFormat.js'
import { possibleDuplicates } from '../lib/receiptReview.js'

/** meta key: the sending device's account uid → the account uid used here. */
export const ACCOUNT_MAP_KEY = 'transferAccountMap'

const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()

/**
 * Decrypt and validate a .peso file's text WITHOUT writing anything, so the UI
 * can show what would happen: how accounts line up, which records are already
 * here, and which look like something recorded here another way.
 */
export async function previewTransfer(text, password, { accountMap = {} } = {}) {
  const { header, payload } = await readTransferPackage(text, password)
  const accountsIn = payload.accounts || []
  const txnsIn = payload.transactions || []
  const local = await db.accounts.toArray()
  const remembered = (await db.meta.get(ACCOUNT_MAP_KEY))?.value || {}
  const mine = await db.transactions.toArray()
  const myUids = new Set(mine.map((t) => t.uid))

  const accounts = accountsIn.map((a) => {
    const exact = local.find((l) => l.uid === a.uid)
    if (exact) return { ...a, target: exact.id, locked: true }
    const known = local.find((l) => l.uid === remembered[a.uid])
    const named = local.find((l) => !l.isSample && sameText(l.name, a.name))
    return { ...a, target: accountMap[a.uid] ?? ((known || named)?.id || 'new'), locked: false }
  })

  const targets = new Map(accounts.map((a) => [a.uid, a.target]))
  const transactions = txnsIn.map((t) => {
    const alreadyHere = myUids.has(t.uid)
    const accountId = targets.get(t.accountUid)
    const sameAccount = mine.filter((m) => m.accountId === accountId && !m.isSample)
    const match = alreadyHere ? null : possibleDuplicates(t, sameAccount).find((m) => Math.sign(m.amount) === Math.sign(t.amount))
    return { ...t, alreadyHere, possibleDuplicate: match ? { description: match.description, date: match.date } : null }
  })

  return {
    header,
    accounts,
    transactions,
    accountCount: accountsIn.length,
    transactionCount: txnsIn.length,
    receiptCount: (payload.receipts || []).length,
  }
}

/**
 * Commit a .peso package's records into the database. Safe to call more than
 * once with the same package: records already present (matched by `uid`) are
 * skipped, never duplicated or overwritten.
 *
 * @param {{accountMap?:Object, skipUids?:string[]}} options `accountMap` sends
 *   an incoming account uid to a local account id (or 'new'); `skipUids` are
 *   records the user chose not to bring in.
 */
export async function importTransfer(text, password, { accountMap = {}, skipUids = [] } = {}) {
  const { header, payload } = await readTransferPackage(text, password)
  const accountsIn = payload.accounts || []
  const txnsIn = payload.transactions || []
  const receiptsIn = payload.receipts || []
  const skip = new Set(skipUids)

  // Decoded outside the database transaction, which must not wait on other work.
  const pictures = receiptsIn.map((r) => ({ ...r, image: new Blob([b642buf(r.data)], { type: r.mime }) }))

  const result = {
    header, insertedAccounts: 0, insertedTransactions: 0, insertedReceipts: 0,
    skippedDuplicate: 0, skippedInvalid: 0, skippedByChoice: 0, batchId: null,
  }

  await db.transaction('rw', db.accounts, db.transactions, db.importBatches, db.receipts, db.meta, async () => {
    const incomingUids = txnsIn.map((t) => t.uid)
    const existingUids = new Set(
      incomingUids.length ? (await db.transactions.where('uid').anyOf(incomingUids).toArray()).map((r) => r.uid) : []
    )

    // --- Map incoming account uids to LOCAL account ids. Never touch a local
    // account: the user may have renamed or retyped it since.
    const remembered = (await db.meta.get(ACCOUNT_MAP_KEY))?.value || {}
    const uidToLocalId = new Map()
    const needed = new Set(txnsIn.filter((t) => !skip.has(t.uid) && !existingUids.has(t.uid)).map((t) => t.accountUid))
    for (const a of accountsIn) {
      let existing = await db.accounts.where('uid').equals(a.uid).first()
      if (!existing && accountMap[a.uid] !== 'new') {
        if (accountMap[a.uid]) existing = await db.accounts.get(Number(accountMap[a.uid]))
        else if (remembered[a.uid]) existing = await db.accounts.where('uid').equals(remembered[a.uid]).first()
      }
      if (existing) {
        uidToLocalId.set(a.uid, existing.id)
        if (existing.uid !== a.uid) remembered[a.uid] = existing.uid
        continue
      }
      if (!needed.has(a.uid)) continue // nothing to put in it
      const newId = await db.accounts.add({
        name: a.name, institution: a.institution || '', type: a.type || 'other',
        openingBalance: 0, currency: a.currency || 'PHP', notes: '', isSample: 0, archived: 0,
        createdAt: Date.now(), uid: a.uid, sourceDeviceId: header.sourceDeviceId,
      })
      uidToLocalId.set(a.uid, newId)
      result.insertedAccounts++
    }
    await db.meta.put({ key: ACCOUNT_MAP_KEY, value: remembered })

    // --- Insert transactions, skipping any whose uid already exists locally
    // (idempotency) or whose account can't be mapped (a corrupt/adversarial
    // package — flagged via skippedInvalid, never silently vanished).
    const importedAt = Date.now()
    const toInsert = []
    for (const t of txnsIn) {
      if (existingUids.has(t.uid)) { result.skippedDuplicate++; continue }
      if (skip.has(t.uid)) { result.skippedByChoice++; continue }
      const accountId = uidToLocalId.get(t.accountUid)
      if (!accountId || !Number.isSafeInteger(t.amount)) { result.skippedInvalid++; continue }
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

    // --- Pictures: matched by uid. One whose entry did not come across is
    // queued to be read here instead of being lost.
    for (const r of pictures) {
      if (await db.receipts.where('uid').equals(r.uid).count()) continue
      const linked = r.txnUid && existingUids.has(r.txnUid) ? r.txnUid : null
      const repeat = (await db.receipts.where('imageHash').equals(r.imageHash).count()) > 0
      await db.receipts.add({
        uid: r.uid, name: r.name, image: r.image, imageHash: r.imageHash, txnUid: linked,
        status: linked ? 'saved' : 'queued', duplicate: repeat ? 1 : 0, draft: null, error: '', createdAt: importedAt,
      })
      result.insertedReceipts++
    }

    if (toInsert.length > 0 || result.insertedAccounts > 0 || result.insertedReceipts > 0) {
      result.batchId = await db.importBatches.add({
        source: 'transfer', fileName: '', accountId: null, count: toInsert.length, imageCount: result.insertedReceipts,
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
