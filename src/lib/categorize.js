// categorize.js — lightweight, fully local categorization engine.
// Priority order:
//   1. User-defined rules (learned from the user's own corrections)
//   2. Built-in Philippine merchant keyword rules
// Income rules only apply to money-in; expense rules only to money-out.

import { BUILTIN_RULES, TRANSFER_HINTS, UNCATEGORIZED } from './categories.js'

/** Normalize a description for matching. */
function norm(s) {
  return String(s || '').toLowerCase()
}

/**
 * Suggest a category for a transaction.
 * @param {{description:string, merchant?:string, amount:number}} txn signed centavos amount
 * @param {Array<{match:string, category:string, kind?:string}>} userRules
 * @returns {{category:string, source:'user'|'builtin'|'none'}}
 */
export function suggestCategory(txn, userRules = []) {
  const text = norm(txn.merchant ? `${txn.merchant} ${txn.description}` : txn.description)
  const isIncome = (txn.amount || 0) > 0

  // 1. User rules first (most specific match wins — longest match string).
  const matchedUser = [...userRules]
    .filter((r) => r.match && text.includes(norm(r.match)))
    .sort((a, b) => b.match.length - a.match.length)[0]
  if (matchedUser) return { category: matchedUser.category, source: 'user' }

  // 2. Built-in rules, respecting income/expense direction.
  const candidates = BUILTIN_RULES.filter((r) => {
    if (!text.includes(norm(r.match))) return false
    const ruleKind = r.kind || 'expense'
    return ruleKind === 'income' ? isIncome : !isIncome
  }).sort((a, b) => b.match.length - a.match.length)
  if (candidates[0]) return { category: candidates[0].category, source: 'builtin' }

  return { category: UNCATEGORIZED, source: 'none' }
}

/** Heuristic: does this description look like a transfer between own accounts? */
export function looksLikeTransfer(description) {
  const text = norm(description)
  return TRANSFER_HINTS.some((h) => text.includes(h))
}

/**
 * Derive the transaction `type` from its amount, category and transfer status.
 */
export function deriveType({ amount, category, isTransfer }) {
  if (isTransfer || category === 'Internal Transfer') return 'transfer'
  return (amount || 0) >= 0 ? 'income' : 'expense'
}
