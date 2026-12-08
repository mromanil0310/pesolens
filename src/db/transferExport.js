// transferExport.js — build an encrypted .peso package of this device's
// transactions (and the accounts they belong to), for transfer to another
// device. Incremental by default: only transactions CREATED LOCALLY since
// the last successful export are included, tracked by an auto-increment-id
// watermark kept in `meta` (device-local bookkeeping only — never part of
// the exported payload itself). Records already imported FROM another
// device (`sourceDeviceId` set) are never re-exported, so data can't bounce
// endlessly between two devices. Sample/demo data is never exported.
//
// Pass `{ full: true }` to ignore the watermark — a first-time or recovery
// export that resends everything eligible.

import { db, getDeviceId } from './db.js'
import { generateUid } from '../lib/identity.js'
import { createTransferPackage, FILE_EXT } from '../lib/transferFormat.js'

const WATERMARK_KEY = 'lastExportedLocalTxnId'

async function getWatermark() {
  const row = await db.meta.get(WATERMARK_KEY)
  return row ? row.value : 0
}

async function eligibleTransactions(full) {
  const since = full ? 0 : await getWatermark()
  const rows = await db.transactions.where(':id').above(since).toArray()
  return rows.filter((t) => !t.sourceDeviceId && !t.isSample)
}

/** How many transactions a call to createExport() would include right now. */
export async function pendingExportCount({ full = false } = {}) {
  return (await eligibleTransactions(full)).length
}

/**
 * Build a `.peso` package of everything currently eligible. Advances the
 * local export watermark on success, so the next incremental export won't
 * resend these records. Throws (`code: 'empty'`) rather than emitting a
 * pointless empty package when there's nothing new to send.
 */
export async function createExport(password, { full = false } = {}) {
  const txns = await eligibleTransactions(full)
  if (txns.length === 0) {
    throw Object.assign(
      new Error('Nothing new to transfer — every transaction on this device has already been sent.'),
      { code: 'empty' }
    )
  }

  const accountIds = [...new Set(txns.map((t) => t.accountId))]
  const accounts = (await db.accounts.bulkGet(accountIds)).filter(Boolean)
  const accountUidById = new Map(accounts.map((a) => [a.id, a.uid]))

  const payload = {
    accounts: accounts.map((a) => ({
      uid: a.uid, name: a.name, institution: a.institution || '', type: a.type, currency: a.currency || 'PHP',
    })),
    transactions: txns.map((t) => ({
      uid: t.uid,
      accountUid: accountUidById.get(t.accountId),
      date: t.date, amount: t.amount, type: t.type, category: t.category,
      merchant: t.merchant || '', description: t.description || '', originalDescription: t.originalDescription || '',
      notes: t.notes || '', reference: t.reference || '', reviewed: t.reviewed ? 1 : 0,
      transferGroupId: t.transferGroupId || null,
    })),
  }

  const sourceDeviceId = await getDeviceId()
  const batchId = generateUid()
  const pkg = await createTransferPackage(payload, password, {
    batchId, sourceDeviceId, recordCount: payload.transactions.length,
  })

  const maxId = txns.reduce((m, t) => Math.max(m, t.id), 0)
  await db.meta.put({ key: WATERMARK_KEY, value: maxId })

  return {
    blob: new Blob([JSON.stringify(pkg)], { type: 'application/octet-stream' }),
    ext: FILE_EXT,
    batchId,
    recordCount: payload.transactions.length,
    accountCount: payload.accounts.length,
  }
}
