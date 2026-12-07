// importService.js — commit a reviewed import batch into the database,
// categorizing each transaction and skipping duplicates.

import { db, dedupeHash } from './db.js'
import { suggestCategory, looksLikeTransfer, deriveType } from '../lib/categorize.js'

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
    const dupInDb = existingHashes.has(hash)
    const dupInBatch = batchHashes.has(hash)
    batchHashes.add(hash)

    const isTransfer = looksLikeTransfer(d.description)
    const { category, source } = suggestCategory(d, rules)
    const finalCategory = isTransfer ? 'Internal Transfer' : category
    return {
      ...d,
      dedupeHash: hash,
      duplicate: dupInDb || dupInBatch,
      category: finalCategory,
      categorySource: isTransfer ? 'transfer-hint' : source,
      type: deriveType({ amount: d.amount, category: finalCategory, isTransfer }),
      needsReview: finalCategory === 'Uncategorized' || !d.valid,
    }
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
