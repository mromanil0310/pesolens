import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { reportsLink, parseReportRange, rangeMonth, dashboardLink, resolveMonth } from '../lib/monthLinks.js'
import { addMonths } from '../lib/format.js'

// F7: "Details" used to open Reports for all time, and coming back reset the Dashboard to the
// latest month. The month now travels in the address both ways.
const search = (link) => link.slice(link.indexOf('?'))
const monthsFrom = (start, n) => Array.from({ length: n }, (_, i) => addMonths(start, i))

describe('reportsLink / parseReportRange — Details opens Reports for the month being viewed', () => {
  it('spans the first to the last day of the month', () => {
    expect(reportsLink('2026-11')).toBe('/reports?from=2026-11-01&to=2026-11-30')
    expect(reportsLink('2026-12')).toBe('/reports?from=2026-12-01&to=2026-12-31')
  })

  it('knows February: 28 days, and 29 in a leap year', () => {
    expect(reportsLink('2027-02')).toBe('/reports?from=2027-02-01&to=2027-02-28')
    expect(reportsLink('2028-02')).toBe('/reports?from=2028-02-01&to=2028-02-29')
  })

  it('round-trips every month of several years, including each year boundary', () => {
    for (const key of monthsFrom('2025-01', 48)) {
      const { from, to } = parseReportRange(search(reportsLink(key)))
      expect(from).toBe(`${key}-01`)
      expect(rangeMonth(from, to)).toBe(key)
    }
  })

  it('with no address parameters the Reports page keeps its old default range', () => {
    expect(parseReportRange('')).toEqual({})
    expect(parseReportRange(undefined)).toEqual({})
    expect(parseReportRange('?tab=statements')).toEqual({})
  })

  it('ignores anything that is not a real date, so a mistyped link cannot break the page', () => {
    expect(parseReportRange('?from=yesterday&to=2026-11-30')).toEqual({ to: '2026-11-30' })
    expect(parseReportRange('?from=2026-02-30&to=2026-13-01')).toEqual({})
    expect(parseReportRange('?from=<script>&to=')).toEqual({})
  })

  it('drops a range that runs backwards rather than showing an empty report', () => {
    expect(parseReportRange('?from=2026-12-01&to=2026-11-01')).toEqual({})
  })
})

describe('rangeMonth — recognises a range that is exactly one calendar month', () => {
  it('returns the month for a full month and null for anything else', () => {
    expect(rangeMonth('2026-11-01', '2026-11-30')).toBe('2026-11')
    expect(rangeMonth('2026-11-02', '2026-11-30')).toBe(null)      // starts late
    expect(rangeMonth('2026-11-01', '2026-11-29')).toBe(null)      // ends early
    expect(rangeMonth('2026-10-01', '2026-11-30')).toBe(null)      // two months
    expect(rangeMonth('2026-11-01', undefined)).toBe(null)
    expect(rangeMonth(undefined, undefined)).toBe(null)
  })
})

describe('dashboardLink / resolveMonth — the Dashboard keeps its month when you come back', () => {
  const months = ['2026-12', '2026-11', '2026-10']

  it('puts the month in the address and reads it back', () => {
    expect(dashboardLink('2026-11')).toBe('/dashboard?month=2026-11')
    for (const m of months) {
      const param = new URLSearchParams(search(dashboardLink(m))).get('month')
      expect(resolveMonth(param, months)).toBe(m)
    }
  })

  it('only accepts a month that actually has a place in the month list', () => {
    expect(resolveMonth('2026-09', months)).toBe(null)              // well-formed, but not offered
    expect(resolveMonth('2027-01', months)).toBe(null)
  })

  it('rejects malformed values instead of trusting them', () => {
    for (const bad of ['', null, undefined, '2026-13', '2026-1', '2026-11-01', 'November', '<b>', '2026-11 ', '0000-00']) {
      expect(resolveMonth(bad, months)).toBe(null)
    }
    expect(resolveMonth('2026-11', [])).toBe(null)
    expect(resolveMonth('2026-11', null)).toBe(null)
  })
})

describe('the pages use them', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
  const dashboard = read('../pages/Dashboard.jsx')
  const reports = read('../pages/Reports.jsx')

  it('Dashboard sends "Details" to the month being viewed, and keeps that month in the address', () => {
    expect(dashboard.includes('to={reportsLink(activeMonth)}')).toBe(true)
    expect(dashboard.includes('useSearchParams')).toBe(true)
    expect(/<Link[^>]*to="\/reports"/.test(dashboard)).toBe(false)   // no month-less Details link left
  })

  it('Reports starts from the range in the address and links back to that month', () => {
    expect(reports.includes('parseReportRange(')).toBe(true)
    expect(reports.includes('dashboardLink(')).toBe(true)
  })
})
