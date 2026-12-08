// importService.js — commit a reviewed import batch into the database,
// categorizing each transaction and skipping duplicates.

import { db, dedupeHash } from './db.js'
import { suggestCategory, looksLikeTransfer, deriveType } from '../lib/categorize.js'

/**
 * Build one prepared import record from a normalized draft row. PURE (no db).
 *
 * Transfer handling (QA-DEF-0001): a transfer-like description is only a HINT.
 * We never set `type: 'transfer'` or the `Internal Transfer` category here,
 * because that would exclude the row from income/expense totals before the user
 * has confirmed a matched pair. Per the project rule, ambiguous transfers are
 * only suggested — the user confirms them later via transfer reconciliation,
 * which is what actually sets the transfer type and links the pair. The row
 * stays an ordinary income/expense (and counts in totals) until then.
 *
 * @param {object} d normalized draft (date, description, amount, valid, …)
 * @param {{rules:Array, hash:string, duplicate:boolean}} ctx
 */
export function buildImportRecord(d, { rules = [], hash, duplicate = false }) {
  const transferHint = looksLikeTransfer(d.description)
  const { category, source } = suggestCategory(d, rules)
  return {
    ...d,
    dedupeHash: hash,
    duplicate,
    category,
    categorySource: source,
    transferHint, // UI may suggest reconciling this after import; not applied yet
    type: deriveType({ amount: d.amount, category, isTransfer: false }),
    needsReview: transferHint || category === 'Uncategorized' || !d.valid,
  }
}

/**
 * Given normalized draft rows, prepare transaction records: attach a dedupe
 * hash, a suggested category, and a derived type. Also flag which drafts are
 * duplicates of records already in the database.
 */
export async function prepareImport(drafts, accountId) {
  const rules = await db.rules.toArray()
  // Existing hashes for this account, to detect duplicates on import.
  const existing = await db.transactions.where('accountId').equals(accountId).toArray()
  const existingHashes = new Set(existing.map((t) => t.dedupeHash))
  const batchHashes = new Set()

  return drafts.map((d) => {
    const hash = dedupeHash({ accountId, date: d.date, amount: d.amount, description: d.description })
    const duplicate = existingHashes.has(hash) || batchHashes.has(hash)
    batchHashes.add(hash)
    return buildImportRecord(d, { rules, hash, duplicate })
  })
}

/**
 * Write the selected records into the database as one import batch.
 * @param {Array} records prepared records (only the ones the user chose to keep)
 * @param {{accountId, source, fileName, mapping}} meta
 * @returns {{batchId, inserted}}
 */
export async function commitImport(records, meta) {
  const importedAt = Date.now()
  const batchId = await db.importBatches.add({
    source: meta.source || '',
    fileName: meta.fileName || '',
    accountId: meta.accountId,
    count: records.length,
    importedAt,
    mapping: meta.mapping || null,
  })

  const rows = records.map((r) => ({
    accountId: meta.accountId,
    date: r.date,
    postingDate: r.postingDate || r.date,
    description: r.description,
    originalDescription: r.description,
    merchant: r.merchant || '',
    amount: r.amount,
    originalAmount: r.amount,
    type: r.type,
    category: r.category,
    currency: 'PHP',
    reference: r.reference || '',
    importSource: meta.source || '',
    importBatchId: batchId,
    transferGroupId: null,
    dedupeHash: r.dedupeHash,
    notes: '',
    reviewed: r.needsReview ? 0 : 0,
    isSample: 0,
    createdAt: importedAt,
  }))

  await db.transactions.bulkAdd(rows)
  return { batchId, inserted: rows.length }
}

/** Delete an import batch and all its transactions. */
export async function undoImportBatch(batchId) {
  await db.transaction('rw', db.transactions, db.importBatches, async () => {
    await db.transactions.where('importBatchId').equals(batchId).delete()
    await db.importBatches.delete(batchId)
  })
}
