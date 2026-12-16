// transferExport.js — build an encrypted .peso package of records (and, if the
// user chooses, pictures) to move to another device. Only records created on
// this device and not yet sent are offered; each is stamped `exportedAt` once
// it has been put in a package. Records received FROM another device are never
// re-sent, so data can't bounce between devices. Sample data is never exported.
//
// Pass `{ full: true }` to resend everything eligible (first time, or recovery).

import { db, getDeviceId } from './db.js'
import { generateUid } from '../lib/identity.js'
import { buf2b64 } from '../lib/crypto.js'
import { createTransferPackage, FILE_EXT } from '../lib/transferFormat.js'

// Written by earlier versions, which tracked "already sent" as a row number.
const WATERMARK_KEY = 'lastExportedLocalTxnId'

/** Pictures per package. Larger sends are split, to keep memory in bounds. */
export const PACKAGE_IMAGE_BYTES = 30 * 1024 * 1024

async function getWatermark() {
  const row = await db.meta.get(WATERMARK_KEY)
  return row ? row.value : 0
}

/** Transactions a send would offer, newest first. */
export async function exportCandidates({ full = false } = {}) {
  const watermark = full ? 0 : await getWatermark()
  const rows = await db.transactions.toArray()
  return rows
    .filter((t) => !t.sourceDeviceId && !t.isSample && (full || (!t.exportedAt && t.id > watermark)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
}

/** How many transactions a call to createExport() would include right now. */
export async function pendingExportCount(options) {
  return (await exportCandidates(options)).length
}

/** Pictures that have not been read and saved on this device. */
export async function unreadReceipts() {
  const rows = await db.receipts.where('status').anyOf('queued', 'review', 'failed').toArray()
  return rows.filter((r) => r.image)
}

/**
 * Split a send into packages whose pictures stay under `limit`. Returns
 * `[{ ids, receiptIds }]`; the transactions travel with their pictures.
 */
export async function planExport({ ids, includeImages = false, includeUnread = false, full = false, limit = PACKAGE_IMAGE_BYTES } = {}) {
  const candidates = await exportCandidates({ full })
  const wanted = ids ? candidates.filter((t) => ids.includes(t.id)) : candidates
  const byUid = new Map(wanted.map((t) => [t.uid, t.id]))
  const attached = includeImages
    ? (await db.receipts.where('txnUid').anyOf([...byUid.keys()]).toArray()).filter((r) => r.image)
    : []
  const unread = includeUnread ? await unreadReceipts() : []

  const parts = [{ ids: [], receiptIds: [], bytes: 0 }]
  const room = (size) => {
    let part = parts[parts.length - 1]
    if (part.bytes > 0 && part.bytes + size > limit) {
      part = { ids: [], receiptIds: [], bytes: 0 }
      parts.push(part)
    }
    part.bytes += size
    return part
  }
  const placed = new Set()
  for (const r of attached) {
    const part = room(r.image.size)
    part.receiptIds.push(r.id)
    const id = byUid.get(r.txnUid)
    if (!placed.has(id)) { part.ids.push(id); placed.add(id) }
  }
  parts[0].ids.push(...wanted.map((t) => t.id).filter((id) => !placed.has(id)))
  for (const r of unread) room(r.image.size).receiptIds.push(r.id)
  return parts.filter((p) => p.ids.length || p.receiptIds.length)
}

async function encodeReceipt(r) {
  return {
    uid: r.uid, name: r.name, mime: r.image.type || 'image/jpeg', imageHash: r.imageHash,
    txnUid: r.status === 'saved' ? r.txnUid : null,
    data: buf2b64(await r.image.arrayBuffer()),
  }
}

/**
 * Build one `.peso` package. `ids` limits the transactions (default: all
 * eligible); `receiptIds` names the pictures to attach. Throws (`code:
 * 'empty'`) rather than emitting a pointless empty package.
 */
export async function createExport(password, { full = false, ids = null, receiptIds = [] } = {}) {
  const candidates = await exportCandidates({ full })
  const txns = ids ? candidates.filter((t) => ids.includes(t.id)) : candidates
  const pictures = (await db.receipts.bulkGet(receiptIds)).filter((r) => r?.image)
  if (txns.length === 0 && pictures.length === 0) {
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
    ...(pictures.length ? { receipts: await Promise.all(pictures.map(encodeReceipt)) } : {}),
  }

  const sourceDeviceId = await getDeviceId()
  const batchId = generateUid()
  const pkg = await createTransferPackage(payload, password, {
    batchId, sourceDeviceId, recordCount: payload.transactions.length,
  })

  const now = Date.now()
  await db.transaction('rw', db.transactions, db.receipts, async () => {
    await db.transactions.where(':id').anyOf(txns.map((t) => t.id)).modify({ exportedAt: now })
    // Unread pictures stay here (marked sent) until the user removes them, so
    // nothing is lost if the file never arrives.
    await db.receipts.where(':id').anyOf(pictures.filter((r) => r.status !== 'saved').map((r) => r.id)).modify({ status: 'sent' })
  })

  return {
    blob: new Blob([JSON.stringify(pkg)], { type: 'application/octet-stream' }),
    ext: FILE_EXT,
    batchId,
    recordCount: payload.transactions.length,
    accountCount: payload.accounts.length,
    imageCount: pictures.length,
  }
}
