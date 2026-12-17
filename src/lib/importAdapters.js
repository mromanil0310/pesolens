// importAdapters.js — turn raw statement rows into normalized PesoLens
// transactions. Different institutions use different column names and sign
// conventions, so we use a flexible header-hint matcher plus per-institution
// defaults. Unknown formats fall back to manual column mapping in the UI.

import { toCentavos } from './money.js'
import { parseDate } from './format.js'

// Institutions shown in the import wizard's first step. `hints` extend the
// generic header matching; `defaultSign` says how a single Amount column reads.
export const INSTITUTIONS = [
  { id: 'gcash', label: 'GCash', type: 'ewallet' },
  { id: 'maya', label: 'Maya', type: 'ewallet' },
  { id: 'bdo', label: 'BDO', type: 'savings' },
  { id: 'bpi', label: 'BPI', type: 'savings' },
  { id: 'unionbank', label: 'UnionBank', type: 'savings' },
  { id: 'metrobank', label: 'Metrobank', type: 'savings' },
  { id: 'securitybank', label: 'Security Bank', type: 'savings' },
  { id: 'rcbc', label: 'RCBC', type: 'savings' },
  { id: 'landbank', label: 'Landbank', type: 'savings' },
  { id: 'seabank', label: 'SeaBank', type: 'ewallet' },
  { id: 'cimb', label: 'CIMB', type: 'savings' },
  { id: 'other', label: 'Other bank / wallet', type: 'other' },
]

// Header keyword hints per normalized field. Matching is case-insensitive and
// uses "header contains hint".
const HINTS = {
  date: ['transaction date', 'date and time', 'trans date', 'txn date', 'date', 'posted'],
  postingDate: ['posting date', 'post date', 'value date'],
  description: ['description', 'details', 'narration', 'particulars', 'transaction', 'remarks', 'memo', 'merchant'],
  reference: ['reference no', 'reference', 'ref no', 'ref.', 'transaction id', 'trans no', 'check no'],
  // Note: short abbreviations like "dr"/"cr" are deliberately omitted — they
  // match inside unrelated headers (e.g. "des-cr-iption") and misread the file.
  debit: ['debit', 'withdrawal', 'money out', 'amount out', 'outflow', 'paid out'],
  credit: ['credit', 'deposit', 'money in', 'amount in', 'inflow', 'received'],
  amount: ['amount', 'transaction amount', 'value'],
  balance: ['balance', 'running balance', 'available balance'],
}

function findColumn(headers, hints) {
  const lower = headers.map((h) => String(h).toLowerCase().trim())
  // Prefer the most specific (longest) hint match.
  for (const hint of hints) {
    const idx = lower.findIndex((h) => h === hint)
    if (idx >= 0) return idx
  }
  for (const hint of hints) {
    const idx = lower.findIndex((h) => h.includes(hint))
    if (idx >= 0) return idx
  }
  return -1
}

/**
 * Guess a column mapping from the headers.
 * @returns {{date, postingDate, description, reference, amountMode, amount, debit, credit, confident}}
 */
export function autoMap(headers) {
  const date = findColumn(headers, HINTS.date)
  const postingDate = findColumn(headers, HINTS.postingDate)
  const description = findColumn(headers, HINTS.description)
  const reference = findColumn(headers, HINTS.reference)
  const debit = findColumn(headers, HINTS.debit)
  const credit = findColumn(headers, HINTS.credit)
  let amount = findColumn(headers, HINTS.amount)
  // Avoid picking a balance column as the amount.
  const balance = findColumn(headers, HINTS.balance)
  if (amount === balance) amount = -1

  let amountMode
  if (debit >= 0 || credit >= 0) amountMode = 'debitCredit'
  else amountMode = 'single'

  const confident = date >= 0 && description >= 0 && (amount >= 0 || debit >= 0 || credit >= 0)
  return { date, postingDate, description, reference, amountMode, amount, debit, credit, balance, confident }
}

/**
 * True when the column guess is clearly right, so the mapping screen can be skipped:
 * every needed column was recognised AND at least 80% of the first rows read cleanly.
 * Anything doubtful still shows the mapping step. (PDFs never get a mapping step.)
 */
export function canSkipMapping(parsed, mapping, institution) {
  if (!mapping?.confident) return false
  const sample = (parsed?.rows || []).slice(0, 20).map((r) => normalizeRow(r, mapping, institution))
  if (sample.length === 0) return false
  return sample.filter((r) => r.valid).length / sample.length >= 0.8
}

/** A row with nothing in any cell. Only these are left out of an import; anything else must reach the review. */
export function isBlankRow(row) {
  return !Array.from(row || []).some((cell) => String(cell ?? '').trim() !== '')
}

export function draftRows(rows, mapping, institution) {
  return (rows || []).filter((r) => !isBlankRow(r)).map((r) => normalizeRow(r, mapping, institution))
}

/**
 * Normalize one raw row into a transaction draft using the mapping.
 * @returns {{date, postingDate, description, merchant, amount, reference, valid, error}}
 */
export function normalizeRow(row, mapping, institution) {
  const get = (idx) => (idx >= 0 && idx < row.length ? String(row[idx]).trim() : '')

  const rawDate = get(mapping.date)
  const date = parseDate(rawDate)
  const description = get(mapping.description) || '(no description)'
  const reference = get(mapping.reference)
  const postingDate = parseDate(get(mapping.postingDate)) || date

  let amount = 0
  if (mapping.amountMode === 'debitCredit') {
    const debit = toCentavos(get(mapping.debit)) // money out
    const credit = toCentavos(get(mapping.credit)) // money in
    // debit is stored as a positive number in the file; it means money out.
    amount = Math.abs(credit) - Math.abs(debit)
  } else {
    amount = toCentavos(get(mapping.amount))
    // Many single-amount exports already carry a minus sign for outflows.
    // Nothing more to do; toCentavos preserves the sign.
  }

  const valid = !!date && amount !== 0
  let error = null
  if (!date) error = 'Could not read the date'
  else if (amount === 0) error = 'Amount is zero or unreadable'

  return {
    date,
    postingDate,
    description,
    merchant: extractMerchant(description),
    amount,
    reference,
    valid,
    error,
    rawDate,
  }
}

/**
 * Best-effort parse of a single text line from a PDF statement into a draft.
 * PDF layouts vary, so this extracts the first date-like token and the last
 * money-like token on the line; the remainder becomes the description. Sign is
 * guessed from credit/debit keywords and defaults to money-out (expense), which
 * the user reviews. Returns null when no date or amount is found.
 */
export function parsePdfLine(line) {
  const text = String(line || '').trim()
  if (!text) return null

  // Find a date token.
  const dateMatch = text.match(/\b\d{1,4}[/\-.]\d{1,2}[/\-.]\d{1,4}\b/) ||
    text.match(/\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{2,4}\b/i) ||
    text.match(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{2,4}\b/i)
  if (!dateMatch) return null
  const date = parseDate(dateMatch[0])
  if (!date) return null

  // Find all money-like tokens (numbers with two decimals). On bank statement
  // lines the LAST such token is usually the running balance, so when there are
  // two or more we take the second-to-last as the transaction amount.
  const moneyTokens = text.match(/-?\(?\s*(?:php|₱)?\s*[\d,]+\.\d{2}\)?-?/gi) || []
  if (moneyTokens.length === 0) return null
  const amountToken = moneyTokens.length >= 2 ? moneyTokens[moneyTokens.length - 2] : moneyTokens[0]
  let amount = toCentavos(amountToken)
  if (amount === 0) return null

  const lower = text.toLowerCase()
  const isCredit = /\b(credit|deposit|received|refund|cash in|cash-in|reversal|salary|payment received)\b/.test(lower)
  amount = isCredit ? Math.abs(amount) : -Math.abs(amount)

  // Build the description by removing the date and every money token.
  let description = text.replace(dateMatch[0], ' ')
  for (const tok of moneyTokens) description = description.replace(tok, ' ')
  description = description.replace(/\s+/g, ' ').trim() || '(no description)'

  return {
    date,
    postingDate: date,
    description,
    merchant: extractMerchant(description),
    amount,
    reference: '',
    valid: true,
    error: null,
    rawDate: dateMatch[0],
  }
}

/** Pull a short merchant name out of a description for nicer display. */
export function extractMerchant(description) {
  const s = String(description || '').trim()
  // Take text before common separators / reference noise.
  const cut = s.split(/\s{2,}|\s-\s|,|\|/)[0] || s
  return cut.replace(/\s+/g, ' ').trim().slice(0, 40)
}
