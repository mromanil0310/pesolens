// reportsLayout.test.js — Reports leaves no hole beside the tall category list.
// "Spending by category" (11 rows in the sample) sat beside two short cards, so the space under "Income sources" was
// empty. Now the category card takes the full width with its list in two columns, and "Spending by account" and
// "Income sources" sit side by side below it at the same height. These read the source, as the other page guards do;
// the rendered boxes are measured in the browser.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const page = read('../pages/Reports.jsx')
const css = read('../styles/global.css')

const between = (from, to) => page.slice(page.indexOf(from), page.indexOf(to))

describe('the category card is full width, with its list in two columns', () => {
  it('stands on its own, not inside a two-column grid', () => {
    expect(page.includes('<Card title="Spending by category" className="mb">')).toBe(true)
  })
  it('lays its rows out in columns', () => {
    expect(between('title="Spending by category"', 'title="Spending by account"').includes('className="cat-columns"')).toBe(true)
  })
})

describe('account and income sit side by side', () => {
  it('both are direct cards of one two-column grid', () => {
    expect(/<div className="grid cols-2 mb">\s*<Card title="Spending by account">/.test(page)).toBe(true)
    expect(page.includes("alignContent: 'start'")).toBe(false)
    expect(page.includes("gridTemplateColumns: '1fr'")).toBe(false)
  })
})

describe('the column list', () => {
  it('reads down the left column, then the right, and never splits a row', () => {
    expect(/\.cat-columns \{ columns: 2; column-gap: 32px; \}/.test(css)).toBe(true)
    expect(/\.cat-columns > \* \{ break-inside: avoid; \}/.test(css)).toBe(true)
  })
  it('is one column on a phone', () => {
    expect(/@media \(max-width: 600px\) \{ \.cat-columns \{ columns: 1; \} \}/.test(css)).toBe(true)
  })
})
