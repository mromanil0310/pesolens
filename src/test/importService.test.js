import { describe, it, expect } from '../testkit/expect.js'
import { buildImportRecord } from '../db/importService.js'
import { totalIncome, totalExpenses, isTransfer } from '../lib/analytics.js'

// QA-DEF-0001: transfer-like wording on import is only a HINT. It must NOT
// pre-classify the row as a transfer (which would silently drop it from income/
// expense totals) before the user confirms a matched pair.
describe('import record preparation — transfers are suggested, not applied', () => {
  it('keeps a transfer-looking credit as income until confirmed', () => {
    const draft = { date: '2026-03-01', description: 'CASH IN FROM BDO', amount: 500000, valid: true }
    const rec = buildImportRecord(draft, { rules: [], hash: 'h1' })

    expect(rec.transferHint).toBe(true)        // detection still surfaces the hint
    expect(rec.type).toBe('income')            // but it is NOT typed as a transfer
    expect(rec.category).not.toBe('Internal Transfer')
    expect(rec.transferGroupId).toBeUndefined()
    expect(rec.needsReview).toBe(true)         // flagged so the user can reconcile

    // And it is counted in income totals (not excluded) until the user confirms.
    expect(isTransfer(rec)).toBe(false)
    expect(totalIncome([rec])).toBe(500000)
  })

  it('keeps a transfer-looking debit as an expense until confirmed', () => {
    const draft = { date: '2026-03-02', description: 'FUND TRANSFER TO GCASH', amount: -300000, valid: true }
    const rec = buildImportRecord(draft, { rules: [], hash: 'h2' })
    expect(rec.transferHint).toBe(true)
    expect(rec.type).toBe('expense')
    expect(totalExpenses([rec])).toBe(300000)
  })

  it('classifies an ordinary expense normally', () => {
    const draft = { date: '2026-03-03', description: 'SM Supermarket', amount: -125000, valid: true }
    const rec = buildImportRecord(draft, { rules: [], hash: 'h3', duplicate: false })
    expect(rec.transferHint).toBe(false)
    expect(rec.type).toBe('expense')
  })

  it('carries the duplicate flag and dedupe hash through', () => {
    const draft = { date: '2026-03-03', description: 'Grab', amount: -20000, valid: true }
    const rec = buildImportRecord(draft, { rules: [], hash: 'abc', duplicate: true })
    expect(rec.duplicate).toBe(true)
    expect(rec.dedupeHash).toBe('abc')
  })
})
