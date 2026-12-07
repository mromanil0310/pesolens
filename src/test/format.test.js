import { describe, it, expect } from '../testkit/expect.js'
import { parseDate, monthKey, addMonths, daysBetween } from '../lib/format.js'

describe('date parsing across statement formats', () => {
  it('parses ISO', () => expect(parseDate('2026-03-05')).toBe('2026-03-05'))
  it('parses slashed dates (DD/MM default when ambiguous)', () => {
    expect(parseDate('03/05/2026')).toBe('2026-05-03') // both <=12 → DD/MM → 3 May
    expect(parseDate('5/3/2026')).toBe('2026-03-05')    // 5 Mar
  })
  it('treats a value >12 as the day regardless of position', () => {
    expect(parseDate('25/03/2026')).toBe('2026-03-25')  // 25 can only be the day
    expect(parseDate('03/15/2026')).toBe('2026-03-15')  // 15 can only be the day → MM/DD
  })
  it('parses two-digit years', () => expect(parseDate('03-05-26')).toBe('2026-05-03'))
  it('parses textual dates', () => expect(parseDate('Jan 5, 2026')).toBe('2026-01-05'))
  it('returns null for junk', () => expect(parseDate('not a date')).toBeNull())
})

describe('month helpers', () => {
  it('monthKey', () => expect(monthKey('2026-03-15')).toBe('2026-03'))
  it('addMonths wraps years', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
  })
  it('daysBetween', () => expect(daysBetween('2026-03-01', '2026-03-05')).toBe(4))
})
