// txnFilters.js — lets another page open Transactions with some filters already
// set (for example Dashboard → "Categorize 3"). Filters travel in the address
// as plain text; nothing here touches any data, and anything unrecognised is
// ignored so a mistyped link can never break the page.

import { isValidYMD } from './format.js'

const TYPES = ['income', 'expense', 'transfer']
const MAX_CATEGORY = 80

function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '')
  return !!m && isValidYMD(Number(m[1]), Number(m[2]), Number(m[3]))
}

/** "/transactions?category=…&type=…&from=…&to=…" with only the filters given. */
export function transactionsLink({ category, type, from, to } = {}) {
  const q = new URLSearchParams()
  if (category) q.set('category', category)
  if (type) q.set('type', type)
  if (from) q.set('from', from)
  if (to) q.set('to', to)
  const s = q.toString()
  return s ? `/transactions?${s}` : '/transactions'
}

/** The valid filters in a query string ("?category=…"), and nothing else. */
export function parseTransactionFilters(search) {
  const q = new URLSearchParams(search || '')
  const out = {}
  const category = (q.get('category') || '').trim()
  if (category && category.length <= MAX_CATEGORY) out.category = category
  const type = q.get('type')
  if (TYPES.includes(type)) out.type = type
  const from = q.get('from')
  if (validDate(from)) out.from = from
  const to = q.get('to')
  if (validDate(to)) out.to = to
  return out
}
