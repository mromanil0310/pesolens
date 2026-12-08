// ocrParser.test.js — synthetic OCR-text fixtures for src/lib/ocrParser.js.
// No OCR engine, camera, or image involved: these are plain strings shaped
// like what a real OCR engine would hand back as `.text` for a photographed
// receipt, per the four formats named in the spec (§2.5): a GCash
// send-money receipt, a Maya payment receipt, a PH retail POS receipt with
// subtotal/VAT/total/change, and a bank e-receipt.
import { describe, it, expect } from '../testkit/expect.js'
import { parseReceiptText, extractAmount, extractDate, extractMerchant, extractReference, recognize } from '../lib/ocrParser.js'

describe('parseReceiptText — GCash send-money receipt', () => {
  it('extracts amount, date, merchant and reference', () => {
    const text = [
      'GCash',
      'You sent money',
      '₱500.00',
      'To',
      'Juan Dela Cruz',
      '09171234567',
      'Reference No. 1234 567 890123',
      'Dec 08, 2026 2:34 PM',
    ].join('\n')

    const result = parseReceiptText(text)
    expect(result.amount).toBe(50000)
    expect(result.date).toBe('2026-12-08')
    expect(result.merchant).toBe('Juan Dela Cruz')
    expect(result.reference).toBe('1234 567 890123')
  })
})

describe('parseReceiptText — Maya payment receipt', () => {
  it('extracts amount, date, merchant and reference', () => {
    const text = [
      'Maya',
      'Payment Successful',
      '₱1,250.00',
      'To: SM Supermarket',
      'Ref No: 2026120812345678',
      '08 Dec 2026, 14:35',
    ].join('\n')

    const result = parseReceiptText(text)
    expect(result.amount).toBe(125000)
    expect(result.date).toBe('2026-12-08')
    expect(result.merchant).toBe('SM Supermarket')
    expect(result.reference).toBe('2026120812345678')
  })
})

describe('parseReceiptText — PH retail POS receipt', () => {
  it('extracts total, date, merchant, and the subtotal/VAT/cash/change breakdown', () => {
    const text = [
      'SM SUPERMARKET',
      'Branch: SM North EDSA',
      '12/08/2026 14:30',
      'Item 1 ................. 50.00',
      'Item 2 ................. 120.00',
      'SUBTOTAL 170.00',
      'VAT 12% 18.21',
      'TOTAL 170.00',
      'CASH 200.00',
      'CHANGE 30.00',
    ].join('\n')

    const result = parseReceiptText(text)
    // "TOTAL" must win over "SUBTOTAL" even though the word "total" is a
    // substring of "SUBTOTAL" — both happen to be 170.00 here, so this only
    // proves the right field was populated, not which line it came from.
    expect(result.amount).toBe(17000)
    expect(result.subtotal).toBe(17000)
    expect(result.vat).toBe(1821) // the "12%" rate must be skipped, not captured as the amount
    expect(result.cash).toBe(20000)
    expect(result.change).toBe(3000)
    // Both day and month are <= 12 here, so PesoLens's documented PH-default
    // (DD/MM) applies: "12/08/2026" reads as 12 August, not 8 December.
    expect(result.date).toBe('2026-08-12')
    expect(result.merchant).toBe('SM SUPERMARKET')
  })

  it('distinguishes TOTAL from SUBTOTAL when their amounts differ', () => {
    const text = ['SUBTOTAL 150.00', 'VAT 16.07', 'TOTAL 166.07'].join('\n')
    const result = parseReceiptText(text)
    expect(result.subtotal).toBe(15000)
    expect(result.amount).toBe(16607)
  })
})

describe('parseReceiptText — bank e-receipt', () => {
  it('extracts a PHP-prefixed amount, date and reference; does not mistake "To Account" for a payee', () => {
    const text = [
      'BDO',
      'Fund Transfer Confirmation',
      'Amount: PHP 5,000.00',
      'To Account: 1234567890',
      'Reference Number: FT20261208001',
      'Date: December 8, 2026',
    ].join('\n')

    const result = parseReceiptText(text)
    expect(result.amount).toBe(500000)
    expect(result.date).toBe('2026-12-08')
    expect(result.reference).toBe('FT20261208001')
    // "To Account: ..." must never be read as a payee name.
    expect(result.merchant).not.toBe('Account: 1234567890')
  })
})

describe('extractAmount — edge cases', () => {
  it('returns null when no amount-shaped text is present', () => {
    expect(extractAmount(['hello', 'world'])).toBe(null)
  })

  it('prefers a labeled total over a bare standalone number', () => {
    const lines = ['₱99.00', 'Total: ₱150.00']
    expect(extractAmount(lines)).toBe(15000)
  })

  it('handles a bare "P" currency prefix with no space', () => {
    expect(extractAmount(['Total: P250.50'])).toBe(25050)
  })
})

describe('extractDate — edge cases', () => {
  it('returns null when no date-shaped text is present', () => {
    expect(extractDate(['no dates here'])).toBe(null)
  })

  it('parses an ISO date embedded in a longer line', () => {
    expect(extractDate(['Processed on 2026-12-08 at 10:00'])).toBe('2026-12-08')
  })
})

describe('extractMerchant — edge cases', () => {
  it('does not use the wallet app name itself as the merchant', () => {
    expect(extractMerchant(['GCash', 'You sent money'])).toBe(null)
  })

  it('falls back to the first line for a retail header with no "to" label', () => {
    expect(extractMerchant(['Jollibee Katipunan', 'Branch 123'])).toBe('Jollibee Katipunan')
  })
})

describe('extractReference — edge cases', () => {
  it('returns null when no reference-shaped text is present', () => {
    expect(extractReference(['just some text'])).toBe(null)
  })
})

describe('recognize — deliberately not implemented (OCR engine integration deferred)', () => {
  it('throws, rather than silently returning fabricated text', () => {
    let threw = false
    try { recognize({}) } catch { threw = true }
    expect(threw).toBe(true)
  })
})
