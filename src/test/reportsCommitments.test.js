import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The three "Recurring …" cards on Reports are about what the owner has committed to pay TODAY.
// They cannot follow the date range above them: PesoLens keeps no price, status or payment history
// for subscriptions, loans or cards, so a past figure would be invented. The page therefore says so,
// and each label says what its number actually is. (PRODUCT.md: "Correct before clever", "Plain
// words, honest limits".)
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const reports = read('../pages/Reports.jsx')
const subscriptions = read('../pages/Subscriptions.jsx')

// The source of one card: from its title up to the next card's title (or the end of the grid).
function cardSource(title) {
  const start = reports.indexOf(`<Card title="${title}">`)
  expect(start).toBeGreaterThan(-1)
  const next = reports.indexOf('<Card title="', start + 10)
  return reports.slice(start, next === -1 ? undefined : next)
}

describe('Reports — recurring cards say they are as of today', () => {
  it('has one caption, above the first recurring card, naming "as of today" and the date range', () => {
    const caption = reports.indexOf('as of today')
    expect(caption).toBeGreaterThan(-1)
    expect(reports.indexOf('as of today', caption + 1)).toBe(-1)                       // exactly one
    expect(caption).toBeLessThan(reports.indexOf('<Card title="Recurring subscription payments">'))
    const sentence = reports.slice(reports.lastIndexOf('<p', caption), reports.indexOf('</p>', caption))
    expect(/dates above/.test(sentence)).toBe(true)
  })

  it('the caption is shown whatever range is chosen (it is not conditional on the period)', () => {
    const caption = reports.indexOf('as of today')
    const before = reports.slice(Math.max(0, caption - 160), caption)
    expect(/\?\s|&&|\bif\b/.test(before)).toBe(false)
  })
})

describe('Reports — each label says what its number is', () => {
  it('subscriptions: a monthly-equivalent cost, not "due this month"', () => {
    const card = cardSource('Recurring subscription payments')
    expect(card.includes('Monthly cost')).toBe(true)
    expect(card.includes('Due this month')).toBe(false)
  })

  it('loans & cards: instalments plus balances owed, not "due this month"', () => {
    const card = cardSource('Recurring loan & card payments')
    expect(card.includes('Loan payments + card balances')).toBe(true)
    expect(card.includes('Due this month')).toBe(false)
  })

  it('insurance keeps "Due this month": it really is computed for the current month', () => {
    expect(cardSource('Recurring insurance payments').includes('Due this month')).toBe(true)
  })

  it('the Subscriptions page uses the same "Monthly cost" label for the same number', () => {
    expect(subscriptions.includes('<span className="label">Monthly cost</span>')).toBe(true)
    expect(subscriptions.includes('<span className="label">Due this month</span>')).toBe(false)
  })
})

describe('Reports — the date range follows the address', () => {
  it('re-reads the range from the address whenever it changes, not only on first load', () => {
    expect(reports.includes('useEffect')).toBe(true)
    expect(/useEffect\(\(\) => \{[^}]*setFrom\([^)]*\)[^}]*setTo\(/.test(reports)).toBe(true)
  })

  it('offers "Back to Dashboard" from the address, so it also vanishes when the range does', () => {
    expect(reports.includes('urlRange.from ? rangeMonth(')).toBe(true)
  })
})
