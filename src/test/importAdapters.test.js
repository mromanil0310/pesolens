import { describe, it, expect } from '../testkit/expect.js'
import { autoMap, normalizeRow, parsePdfLine, canSkipMapping } from '../lib/importAdapters.js'

describe('import adapters — column mapping & normalization', () => {
  it('auto-maps a single-amount CSV header', () => {
    const headers = ['Date', 'Description', 'Amount', 'Balance']
    const m = autoMap(headers)
    expect(m.date).toBe(0)
    expect(m.description).toBe(1)
    expect(m.amount).toBe(2)
    expect(m.amountMode).toBe('single')
    expect(m.confident).toBe(true)
  })

  it('auto-maps a debit/credit statement', () => {
    const headers = ['Transaction Date', 'Details', 'Debit', 'Credit', 'Running Balance']
    const m = autoMap(headers)
    expect(m.amountMode).toBe('debitCredit')
    expect(m.debit).toBe(2)
    expect(m.credit).toBe(3)
  })

  it('does not pick the balance column as the amount', () => {
    const headers = ['Date', 'Description', 'Balance']
    const m = autoMap(headers)
    expect(m.amount).toBe(-1)
  })

  it('normalizes a single-amount row (negative = money out)', () => {
    const m = { date: 0, description: 1, amount: 2, reference: -1, postingDate: -1, amountMode: 'single' }
    const row = normalizeRow(['03/15/2026', 'GRABFOOD', '-385.00'], m)
    expect(row.date).toBe('2026-03-15')
    expect(row.amount).toBe(-38500)
    expect(row.valid).toBe(true)
  })

  it('normalizes a debit/credit row', () => {
    const m = { date: 0, description: 1, debit: 2, credit: 3, reference: -1, postingDate: -1, amountMode: 'debitCredit' }
    const out = normalizeRow(['2026-03-05', 'TRANSFER OUT', '6000.00', ''], m)
    expect(out.amount).toBe(-600000)
    const inc = normalizeRow(['2026-03-05', 'SALARY', '', '28500.00'], m)
    expect(inc.amount).toBe(2850000)
  })

  it('flags rows with unreadable dates or zero amount', () => {
    const m = { date: 0, description: 1, amount: 2, reference: -1, postingDate: -1, amountMode: 'single' }
    expect(normalizeRow(['not a date', 'x', '100'], m).valid).toBe(false)
    expect(normalizeRow(['2026-03-01', 'x', '0'], m).valid).toBe(false)
  })

  it('parses a PDF statement line into a draft', () => {
    const d = parsePdfLine('03/15/2026  GRABFOOD ORDER  385.00  12,345.00')
    expect(d).not.toBeNull()
    expect(d.date).toBe('2026-03-15')
    expect(d.amount).toBeLessThan(0) // default to money out
    const credit = parsePdfLine('03/15/2026  SALARY CREDIT  28,500.00')
    expect(credit.amount).toBeGreaterThan(0)
    expect(parsePdfLine('no date or amount here')).toBeNull()
  })
})

describe('canSkipMapping — go straight to review when the guess is clearly right', () => {
  const headers = ['Date', 'Description', 'Amount', 'Balance']
  const good = [['2026-12-01', 'Jollibee', '-250.00', '9000'], ['2026-12-02', 'Grab', '-180.00', '8820'], ['2026-12-03', 'Salary', '30000', '38820']]

  it('skips when the headers were recognised and the rows read cleanly', () => {
    expect(canSkipMapping({ headers, rows: good }, autoMap(headers), 'gcash')).toBe(true)
  })

  it('shows the mapping step when a needed column was not found', () => {
    const odd = ['When', 'Stuff', 'Value']
    expect(canSkipMapping({ headers: odd, rows: good }, autoMap(odd), 'other')).toBe(false)
  })

  it('shows the mapping step when most rows would not read', () => {
    const junk = [['not a date', 'x', 'abc'], ['??', 'y', 'def'], ['2026-12-01', 'z', '-5']]
    expect(canSkipMapping({ headers, rows: junk }, autoMap(headers), 'gcash')).toBe(false)
  })

  it('shows the mapping step for an empty file', () => {
    expect(canSkipMapping({ headers, rows: [] }, autoMap(headers), 'gcash')).toBe(false)
  })
})
