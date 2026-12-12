// bulkCategory.js — set one category on many transactions at once (e.g. the
// "Needs review" rows left by a statement import), optionally remembering it as
// a rule for the same merchant next time. Pure: it only builds a plan.

import { deriveType } from './categorize.js'

/** The merchant text a "remember this" rule matches on ('' when too short to be safe). */
export function ruleKeyFor(description) {
  const key = String(description || '').trim().toLowerCase().split(/\s{2,}|-/)[0].trim().slice(0, 30)
  return key.length >= 3 ? key : ''
}

const isTransferRow = (t) => t.type === 'transfer' || Boolean(t.transferGroupId)

/**
 * @returns {{ updates: {id, category, type, reviewed}[], rules: {match, category}[], skippedTransfers: number }}
 * Transfers are skipped: a transfer is not spending, and changing its category
 * would quietly turn it into income or an expense.
 */
export function planBulkCategory(txns, category, { remember = false } = {}) {
  const updates = []
  const rules = []
  const seen = new Set()
  let skippedTransfers = 0
  for (const t of txns) {
    if (isTransferRow(t)) { skippedTransfers++; continue }
    updates.push({ id: t.id, category, type: deriveType({ amount: t.amount, category, isTransfer: false }), reviewed: 1 })
    if (remember) {
      const match = ruleKeyFor(t.description)
      if (match && !seen.has(match)) { seen.add(match); rules.push({ match, category }) }
    }
  }
  return { updates, rules, skippedTransfers }
}
