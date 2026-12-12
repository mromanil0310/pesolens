// receiptReview.js — pure helpers that turn recognised text into a draft the
// user must confirm. Nothing here saves anything, and nothing is guessed: a
// field that can't be read stays empty and is flagged.

import { parseReceiptText } from './ocrParser.js'
import { daysBetween } from './format.js'

const LOW_CONFIDENCE = 0.7

const ACCOUNT_HINTS = [
  [/\bg-?cash\b/i, 'GCash'],
  [/\b(?:pay)?maya\b/i, 'Maya'],
  [/\bbdo\b/i, 'BDO'],
  [/\bbpi\b/i, 'BPI'],
  [/\bunion\s?bank\b/i, 'UnionBank'],
  [/\bmetrobank\b/i, 'Metrobank'],
]

export function extractTime(text) {
  const m = String(text || '').match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*([ap]\.?m\.?)?/i)
  if (!m) return null
  let hour = Number(m[1])
  const half = (m[3] || '').toLowerCase()[0]
  if (half === 'p' && hour < 12) hour += 12
  if (half === 'a' && hour === 12) hour = 0
  return `${String(hour).padStart(2, '0')}:${m[2]}`
}

export function extractAccountHint(text) {
  return ACCOUNT_HINTS.find(([re]) => re.test(text || ''))?.[1] || null
}

/** "12/10/2026" could be 12 October or December 10. */
function ambiguousDate(text) {
  const m = String(text || '').match(/\b(\d{1,2})[/-](\d{1,2})[/-](?:\d{4}|\d{2})\b/)
  return Boolean(m) && Number(m[1]) <= 12 && Number(m[2]) <= 12 && Number(m[1]) !== Number(m[2])
}

/** @returns draft fields plus `uncertain`, the names the user should check. */
export function draftFromText(text, confidence = 0) {
  const parsed = parseReceiptText(text)
  const draft = {
    amount: parsed.amount || null,
    date: parsed.date,
    time: extractTime(text),
    merchant: parsed.merchant || '',
    reference: parsed.reference || '',
    accountHint: extractAccountHint(text),
    confidence,
  }
  const shaky = confidence < LOW_CONFIDENCE
  draft.uncertain = ['amount', 'date', 'merchant'].filter((k) => !draft[k] || shaky || (k === 'date' && ambiguousDate(text)))
  return draft
}

/**
 * Entries already recorded that may be the same payment: the same reference
 * number, or the same amount within a day. Only a warning — never a deletion.
 */
export function possibleDuplicates({ amount, date, reference }, txns) {
  const ref = (reference || '').replace(/\s+/g, '').toLowerCase()
  return (txns || []).filter((t) => {
    if (ref && (t.reference || '').replace(/\s+/g, '').toLowerCase() === ref) return true
    return Boolean(amount && date) && Math.abs(t.amount) === Math.abs(amount) && daysBetween(t.date, date) <= 1
  })
}
