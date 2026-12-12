// receipts.js — the Receipt Inbox: pictures waiting to be read and confirmed.
// Pictures are stored as Blobs. One is read at a time, to protect memory.
// A row stays after saving (without its picture, unless the user keeps
// pictures) so the same picture is recognised if added again.

import { db, dedupeHash, getMeta } from './db.js'
import { generateUid } from '../lib/identity.js'
import { draftFromText } from '../lib/receiptReview.js'
import { buildQuickEntry } from '../lib/quickAdd.js'

export const KEEP_IMAGES_KEY = 'keepReceiptImages'
export const RECEIPT_SOURCE = 'Receipt scan'

export async function hashImage(blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Add pictures to the queue. A repeat is added too, but marked as one. */
export async function addImages(files) {
  let added = 0
  let repeats = 0
  for (const file of files) {
    const imageHash = await hashImage(file)
    const duplicate = (await db.receipts.where('imageHash').equals(imageHash).count()) > 0
    await db.receipts.add({
      uid: generateUid(), name: file.name || 'photo', image: file, imageHash,
      status: 'queued', duplicate: duplicate ? 1 : 0, txnUid: null, draft: null, error: '', createdAt: Date.now(),
    })
    added++
    if (duplicate) repeats++
  }
  return { added, repeats }
}

let running = false
const listeners = new Set()

/** True while pictures are being read — on any page, since the reading outlives the screen that began it. */
export function isReading() { return running }
export function subscribeReading(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function setRunning(value) {
  running = value
  listeners.forEach((fn) => fn())
}

/**
 * Read every queued picture, one at a time. `recognize(blob)` resolves to
 * `{ text, confidence }`. A failure marks that picture and carries on.
 */
export async function processQueue(recognize) {
  if (running) return { processed: 0, busy: true }
  setRunning(true)
  let processed = 0
  try {
    // Anything left "processing" by a closed tab goes back in line.
    await db.receipts.where('status').equals('processing').modify({ status: 'queued' })
    for (;;) {
      const next = await db.receipts.where('status').equals('queued').first()
      if (!next) break
      await db.receipts.update(next.id, { status: 'processing', error: '' })
      try {
        const { text, confidence } = await recognize(next.image)
        if (!text.trim()) throw new Error('No text could be read from this picture.')
        await db.receipts.update(next.id, { status: 'review', draft: draftFromText(text, confidence) })
      } catch (err) {
        await db.receipts.update(next.id, { status: 'failed', error: err?.message || 'Could not read this picture.' })
      }
      processed++
    }
  } finally {
    setRunning(false)
  }
  return { processed }
}

export async function retryReceipt(id) {
  await db.receipts.update(id, { status: 'queued', error: '' })
}

export async function removeReceipt(id) {
  await db.receipts.delete(id)
}

/** Drop the picture but keep the record of it (and its entry). */
export async function deleteReceiptImage(id) {
  await db.receipts.update(id, { image: null })
}

/** Create the entry the user confirmed, and link the picture to it. */
export async function saveReceipt(id, form) {
  const built = buildQuickEntry(form)
  if (built.error) return built
  const keep = Boolean(await getMeta(KEEP_IMAGES_KEY, false))
  const record = { ...built.record, importSource: RECEIPT_SOURCE, reference: form.reference || '' }

  return db.transaction('rw', db.transactions, db.receipts, async () => {
    const receipt = await db.receipts.get(id)
    if (!receipt || receipt.status === 'saved') return { error: 'This picture was already saved.' }
    const uid = generateUid()
    await db.transactions.add({ ...record, uid, dedupeHash: dedupeHash(record) })
    await db.receipts.update(id, { status: 'saved', txnUid: uid, ...(keep ? {} : { image: null }) })
    return { txnUid: uid, keptImage: keep }
  })
}

/** Link a picture to an entry already recorded, e.g. one from a statement. */
export async function attachReceipt(id, txnUid) {
  const keep = Boolean(await getMeta(KEEP_IMAGES_KEY, false))
  return db.transaction('rw', db.transactions, db.receipts, async () => {
    const receipt = await db.receipts.get(id)
    if (!receipt || receipt.status === 'saved') return { error: 'This picture was already saved.' }
    if (!(await db.transactions.where('uid').equals(txnUid).count())) return { error: 'That entry no longer exists.' }
    await db.receipts.update(id, { status: 'saved', txnUid, ...(keep ? {} : { image: null }) })
    return { txnUid, keptImage: keep }
  })
}

/** Counts for the progress line. */
export function queueCounts(receipts) {
  const by = (status) => (receipts || []).filter((r) => r.status === status).length
  const waiting = by('queued') + by('processing')
  const total = (receipts || []).length - by('sent')
  return {
    total, waiting, ready: by('review'), failed: by('failed'), saved: by('saved'),
    processed: total - waiting,
    needsCheck: (receipts || []).filter((r) => r.status === 'review' && r.draft?.uncertain?.length).length,
  }
}
