import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { monthVerdict } from '../lib/dashboardFigures.js'

// The Dashboard's one plain sentence under the net figure. Centavos in, words out; no new maths.
describe('monthVerdict — the answer first, in plain words', () => {
  it('says how much of the money in was kept', () => {
    expect(monthVerdict({ income: 3350000, expenses: 1435300 })).toBe('You kept 57% of what came in.')
  })

  it('says so when everything that came in went out', () => {
    expect(monthVerdict({ income: 500000, expenses: 500000 })).toBe('You spent everything that came in.')
  })

  it('says how far over, in pesos, when more went out than came in', () => {
    expect(monthVerdict({ income: 1000000, expenses: 1250000 })).toBe('You spent ₱2,500.00 more than came in.')
  })

  it('does not round a small saving up to a percentage it did not reach', () => {
    expect(monthVerdict({ income: 1000000, expenses: 999900 })).toBe('You kept less than 1% of what came in.')
  })

  it('keeps all of it when nothing went out', () => {
    expect(monthVerdict({ income: 200000, expenses: 0 })).toBe('You kept 100% of what came in.')
  })

  it('names the month with no income instead of showing a savings rate of 0%', () => {
    expect(monthVerdict({ income: 0, expenses: 74300 })).toBe('Nothing came in, and ₱743.00 went out.')
  })

  it('is quiet when there is no activity at all', () => {
    expect(monthVerdict({ income: 0, expenses: 0 })).toBe('Nothing recorded yet.')
  })

  it('works in centavos: a saving of one centavo less than a peso is still honest', () => {
    expect(monthVerdict({ income: 100, expenses: 99 })).toBe('You kept 1% of what came in.')
  })
})

describe('monthVerdict — on the Dashboard', () => {
  const page = readFileSync(join(fileURLToPath(new URL('..', import.meta.url)), 'pages/Dashboard.jsx'), 'utf8')
  it('replaces the savings-rate caption under the net figure', () => {
    expect(page.includes('monthVerdict(')).toBe(true)
    expect(page.includes('Savings rate')).toBe(false)
  })
})
