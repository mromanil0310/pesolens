// ocrParser.js — pure text-extraction functions that turn OCR-recognized
// receipt text into structured transaction fields: amount, date, merchant,
// reference number, and (for retail POS receipts) subtotal/VAT/total/change.
//
// Deliberately has NO dependency on an OCR engine, a camera, or an image.
// Given plain text — however it was produced: a real on-device OCR engine,
// or typed in for a test fixture — it extracts the same fields the same way.
// This is what makes the parser fully testable in this environment (no
// camera, no iPhone) and lets a real `recognize(image)` call be wired in
// later, or swapped for a different engine, without touching this file.
// See docs/ARCHITECTURE.md and context/2026-12-08_Phase5-OCR-Parser.md for
// the go/defer decision on actually wiring up an OCR engine.

import { parseDate } from './format.js'
import { toCentavos } from './money.js'

const WALLET_BRANDS = ['gcash', 'maya', 'paymaya', 'grabpay', 'shopeepay', "coins.ph", 'coins ph']

// A peso amount as it appears in receipt text: optional ₱/PHP/P prefix, then
// digits with optional thousands commas and an optional 2-decimal part.
const AMOUNT = '(?:₱|PHP|P)?\\s*\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?'
const AMOUNT_ONLY_LINE_RE = new RegExp(`^${AMOUNT}$`, 'i')

// toCentavos() (money.js) strips ₱/$/commas/whitespace, but not the literal
// currency code "PHP" or a bare "P" prefix that OCR text often carries
// (e.g. "PHP 5,000.00") — strip that first so the shared parser isn't
// changed just for this OCR-specific input quirk.
function toAmountCentavos(raw) {
  return toCentavos(raw.replace(/^(₱|PHP|P)/i, ''))
}

function labeledAmount(lines, labels) {
  // \b...\b: "total" must stand on its own, or it would also match inside
  // "SUBTOTAL" (word boundaries don't fall between adjoining letters). The
  // optional "(?:\d{1,2}%\s*)?" skips a VAT-rate figure like "12%" that
  // sits between the label and the actual amount (e.g. "VAT 12% 18.21").
  const re = new RegExp(`\\b(?:${labels.join('|')})\\b\\s*[:\\-]?\\s*(?:\\d{1,2}%\\s*)?(${AMOUNT})`, 'i')
  for (const line of lines) {
    const m = line.match(re)
    // The AMOUNT group requires at least one digit, so a match is always a
    // real (if possibly zero) value — never confused with "not found".
    if (m) return toAmountCentavos(m[1])
  }
  return null
}

/** Extract the primary transaction amount, in integer centavos, or null. */
export function extractAmount(lines) {
  const total = labeledAmount(lines, ['grand total', 'total due', 'amount due', 'total amount', 'total'])
  if (total !== null) return total
  const sentOrPaid = labeledAmount(lines, ['you sent', 'you paid', 'amount sent', 'amount paid', 'amount'])
  if (sentOrPaid !== null) return sentOrPaid
  // E-wallet receipts often show the amount alone on its own line, with no
  // label, usually near the top (right after the app name / status line).
  for (const line of lines) {
    if (AMOUNT_ONLY_LINE_RE.test(line)) return toAmountCentavos(line)
  }
  return null
}

/** Extract the ISO date (YYYY-MM-DD) of the transaction, or null. */
export function extractDate(lines) {
  const patterns = [
    /\d{4}-\d{1,2}-\d{1,2}/,
    /\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}/i,
    /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4}/i,
  ]
  for (const line of lines) {
    for (const re of patterns) {
      const m = line.match(re)
      if (m) {
        const iso = parseDate(m[0])
        if (iso) return iso
      }
    }
  }
  return null
}

/** Extract the counterparty name (who was paid, or the merchant), or null. */
export function extractMerchant(lines) {
  // Either the label is followed by ":"/"-" and a name ("To: SM Supermarket"),
  // or it stands alone on its line with the name on the next one ("To" /
  // "Juan Dela Cruz"). Deliberately does NOT match a bare "to" followed by
  // more words with no separator (e.g. "To Account: 1234567890") — that
  // would wrongly read the account line as a payee name.
  const labelRe = /^(?:to|paid to|payee|merchant|pay\s*to)(?:\s*[:\-]\s*(.+)|\s*)$/i
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(labelRe)
    if (m) {
      const sameLine = (m[1] || '').trim()
      if (sameLine) return sameLine
      const next = lines[i + 1]?.trim()
      if (next) return next
    }
  }
  // Fall back to the first line, unless it's just the wallet app's own brand
  // name (e.g. "GCash") or looks like an amount/date rather than a name.
  const first = lines[0]?.trim()
  if (first && !WALLET_BRANDS.includes(first.toLowerCase()) && !AMOUNT_ONLY_LINE_RE.test(first) && !extractDate([first])) {
    return first
  }
  return null
}

/** Extract a reference/transaction number, or null. Internal whitespace is collapsed. */
export function extractReference(lines) {
  const re = /\b(?:reference\s*(?:no\.?|number)?|ref\.?\s*no\.?|ref\s*#|transaction\s*(?:id|no\.?)|trace\s*number|or\s*#|or\s*no\.?|si\s*#)\s*[:\-]?\s*([a-z0-9][a-z0-9 \-]*)/i
  for (const line of lines) {
    const m = line.match(re)
    if (m) {
      const value = m[1].trim().replace(/\s+/g, ' ')
      if (value) return value
    }
  }
  return null
}

/** Extract retail-POS-style subtotal/VAT/cash/change amounts, each in centavos or null. */
export function extractBreakdown(lines) {
  return {
    subtotal: labeledAmount(lines, ['sub\\s*-?\\s*total']),
    vat: labeledAmount(lines, ['vat', 'tax']),
    cash: labeledAmount(lines, ['cash\\s*tendered', 'cash']),
    change: labeledAmount(lines, ['change']),
  }
}

/**
 * Parse OCR-recognized receipt text into structured fields. `text` is plain
 * text (newline-separated), exactly what an OCR engine's `recognize(image)`
 * would return as `.text` — see `recognize()` below for the interface this
 * is meant to sit behind.
 */
export function parseReceiptText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const breakdown = extractBreakdown(lines)
  return {
    amount: extractAmount(lines),
    date: extractDate(lines),
    merchant: extractMerchant(lines),
    reference: extractReference(lines),
    ...breakdown,
  }
}

/**
 * The swappable recognition interface a real OCR engine would implement:
 * `recognize(image)` takes a File/Blob/ImageData and resolves to
 * `{ text, wordConfidences }` — plain recognized text plus a per-word
 * confidence score (0-1), which the review UI could use to highlight
 * low-confidence fields for the user to double check.
 *
 * Deliberately NOT implemented here. Wiring up a real engine (e.g.
 * Tesseract.js) is a timeboxed spike this environment cannot validate — no
 * physical iPhone to measure real bundle-size, memory, or latency impact in
 * Safari. See context/2026-12-08_Phase5-OCR-Parser.md for the go/defer
 * decision. `parseReceiptText()` above works today against any text source
 * (a pasted receipt, a manually-typed line) without this function existing.
 */
export function recognize(/* image */) {
  throw new Error('recognize() is not implemented — OCR engine integration was deferred; see context/2026-12-08_Phase5-OCR-Parser.md')
}
