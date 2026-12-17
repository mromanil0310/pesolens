// transfers.js — detect money moving between the user's OWN accounts.
// A transfer is a pair: a money-out in one account and a matching money-in in
// another, close in date and equal (or near-equal) in amount.
//
// PesoLens NEVER auto-confirms an ambiguous match — it only *suggests* pairs for
// the user to confirm. Confirmed pairs are excluded from income/expense totals.

import { daysBetween } from './format.js'

/**
 * Find candidate transfer pairs.
 * @param {Array} txns transactions (each: id, accountId, date, amount, description, transferGroupId, type)
 * @param {{dayTolerance?:number}} opts
 * @returns {Array<{out, in:object, confidence:number, dayGap:number}>}
 */
export function findTransferCandidates(txns, { dayTolerance = 2 } = {}) {
  // Only consider transactions not already part of a confirmed transfer.
  // A receivable's lend / collection rows are never half of a transfer, however well they happen to match.
  const pool = txns.filter((t) => !t.transferGroupId && t.receivableId == null)
  const outs = pool.filter((t) => t.amount < 0)
  const ins = pool.filter((t) => t.amount > 0)

  const pairs = []
  const usedIn = new Set()

  for (const out of outs) {
    let best = null
    for (const inc of ins) {
      if (usedIn.has(inc.id)) continue
      if (inc.accountId === out.accountId) continue // must cross accounts
      if (Math.abs(inc.amount) !== Math.abs(out.amount)) continue // equal magnitude
      const gap = daysBetween(out.date, inc.date)
      if (gap > dayTolerance) continue

      // Confidence: closer dates and transfer-like wording raise it.
      let confidence = 0.6
      if (gap === 0) confidence += 0.2
      else if (gap === 1) confidence += 0.1
      const text = `${out.description} ${inc.description}`.toLowerCase()
      if (/transfer|instapay|pesonet|cash in|cash-in|send money|to gcash|to maya/.test(text)) {
        confidence += 0.2
      }
      confidence = Math.min(0.99, confidence)

      if (!best || confidence > best.confidence || (confidence === best.confidence && gap < best.dayGap)) {
        best = { out, in: inc, confidence, dayGap: gap }
      }
    }
    if (best) {
      usedIn.add(best.in.id)
      pairs.push(best)
    }
  }

  // Highest confidence first.
  return pairs.sort((a, b) => b.confidence - a.confidence)
}

// A manually-entered "Fund Transfer" (Transactions → Add transaction → Transfer)
// always creates BOTH legs itself — unlike a reconciled transfer (TransferReconcile.jsx),
// whose two legs already existed as independently-imported transactions. This
// prefix tells the two apart so deleting a manual transfer removes both legs
// together (one movement of money), while deleting a reconciled leg only
// unpairs the other side back to a normal income/expense (its history is real
// and independent of this one).
export const MANUAL_TRANSFER_PREFIX = 'TG-manual-'

export function isManualTransferGroup(groupId) {
  return typeof groupId === 'string' && groupId.startsWith(MANUAL_TRANSFER_PREFIX)
}

/**
 * PURE: the field changes that turn a surviving transfer member back into a
 * normal income/expense. Keeps a user-chosen category, but replaces the
 * auto-applied "Internal Transfer" label (now meaningless) with Uncategorized
 * and flags the row for review so the user can re-categorize it.
 */
export function unpairedFields(txn) {
  const wasAutoCategory = txn.category === 'Internal Transfer'
  return {
    transferGroupId: null,
    type: (txn.amount || 0) >= 0 ? 'income' : 'expense',
    category: wasAutoCategory ? 'Uncategorized' : txn.category,
    ...(wasAutoCategory ? { reviewed: 0 } : {}),
  }
}
