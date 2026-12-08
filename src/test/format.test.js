import { describe, it, expect } from '../testkit/expect.js'
import { parseDate, monthKey, addMonths, daysBetween, isValidYMD, addDaysISO, addMonthsISO, addYearsISO, lastDayOfMonth } from '../lib/format.js'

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

  it('rejects impossible calendar dates (QA-DEF-0003)', () => {
    expect(parseDate('2026-02-31')).toBeNull()
    expect(parseDate('2026-02-30')).toBeNull()
    expect(parseDate('2026-13-01')).toBeNull()
    expect(parseDate('2026-00-10')).toBeNull()
    expect(parseDate('2026-01-00')).toBeNull()
    expect(parseDate('2025-02-29')).toBeNull() // 2025 is not a leap year
    expect(parseDate('31/02/2026')).toBeNull() // slashed impossible date
  })
  it('accepts real edge dates', () => {
    expect(parseDate('2024-02-29')).toBe('2024-02-29') // 2024 is a leap year
    expect(parseDate('2026-12-31')).toBe('2026-12-31')
  })
})

describe('calendar validity + timezone-safe date math', () => {
  it('isValidYMD', () => {
    expect(isValidYMD(2024, 2, 29)).toBe(true)
    expect(isValidYMD(2025, 2, 29)).toBe(false)
    expect(isValidYMD(2026, 2, 31)).toBe(false)
    expect(isValidYMD(2026, 13, 1)).toBe(false)
  })
  it('lastDayOfMonth', () => {
    expect(lastDayOfMonth(2026, 2)).toBe(28)
    expect(lastDayOfMonth(2024, 2)).toBe(29)
    expect(lastDayOfMonth(2026, 4)).toBe(30)
    expect(lastDayOfMonth(2026, 1)).toBe(31)
  })
  it('addDaysISO is timezone-independent (QA-DEF-0004)', () => {
    expect(addDaysISO('2026-12-01', 7)).toBe('2026-12-08')
    expect(addDaysISO('2026-12-01', 14)).toBe('2026-12-15')
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('addMonthsISO clamps to month end', () => {
    expect(addMonthsISO('2026-01-31', 1)).toBe('2026-02-28') // not 2026-02-31
    expect(addMonthsISO('2024-01-31', 1)).toBe('2024-02-29') // leap year
    expect(addMonthsISO('2026-12-15', 1)).toBe('2027-01-15') // wraps the year
  })
  it('addYearsISO clamps leap day', () => {
    expect(addYearsISO('2024-02-29', 1)).toBe('2025-02-28')
    expect(addYearsISO('2026-06-15', 1)).toBe('2027-06-15')
  })
})

describe('month helpers', () => {
  it('monthKey', () => expect(monthKey('2026-03-15')).toBe('2026-03'))
  it('addMonths wraps years', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
  })
  it('daysBetween', () => expect(daysBetween('2026-03-01', '2026-03-05')).toBe(4))
})
