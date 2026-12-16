// topCategories.test.js — the Dashboard's "Where your money went" lists the top 5 Money Out categories.
// Everything below the fifth is folded into one muted "Other categories (N more)" row, so the rows still add up to
// Money Out (the F1 rule: no peso goes missing). "Uncategorized" is always one of the five when there is any, so
// there is always a way to fix it. This reads the page source for the wiring, as the other page guards do.
import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { topCategories, DASHBOARD_TOP_CATEGORIES, OTHER_CATEGORIES } from '../lib/dashboardFigures.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0)
const cat = (category, amount) => ({ category, amount })
const many = (n) => Array.from({ length: n }, (_, i) => cat(`C${i}`, 10000 - i * 700))

describe('topCategories — the five biggest, the rest in one row', () => {
  it('the Dashboard shows five', () => {
    expect(DASHBOARD_TOP_CATEGORIES).toBe(5)
  })

  it('five or fewer categories: all shown, no "Other" row', () => {
    for (const n of [0, 1, 4, 5]) {
      const rows = many(n)
      expect(topCategories(rows, 5)).toEqual(rows)
    }
    expect(topCategories(null, 5)).toEqual([])
  })

  it('more than five: the five biggest, then one "Other categories" row last', () => {
    const rows = many(9)
    const out = topCategories(rows, 5)
    expect(out.length).toBe(6)
    expect(out.slice(0, 5).map((r) => r.category)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4'])
    const other = out[5]
    expect(other.category).toBe(OTHER_CATEGORIES)
    expect(other.isOther).toBe(true)
    expect(other.count).toBe(4)
    expect(other.amount).toBe(sum(rows.slice(5)))
  })

  it('exactly six: still five shown, with the sixth alone in "Other"', () => {
    const rows = many(6)
    const out = topCategories(rows, 5)
    expect(out.length).toBe(6)
    expect(out[5].isOther).toBe(true)
    expect(out[5].count).toBe(1)
    expect(out[5].amount).toBe(rows[5].amount)
  })

  it('the rows always add up to the full total', () => {
    for (const n of [6, 7, 12, 30]) {
      const rows = many(n)
      expect(sum(topCategories(rows, 5))).toBe(sum(rows))
    }
  })

  it('"Uncategorized" is always one of the five, even when it is small', () => {
    const rows = [...many(9), cat('Uncategorized', 50)]
    const out = topCategories(rows, 5)
    expect(out.length).toBe(6)
    expect(out.filter((r) => !r.isOther).length).toBe(5)
    expect(out.some((r) => r.category === 'Uncategorized')).toBe(true)
    expect(out[5].category).toBe(OTHER_CATEGORIES)
    expect(sum(out)).toBe(sum(rows))
  })

  it('a big "Uncategorized" is not shown twice and the other four are the biggest of the rest', () => {
    const rows = [cat('C0', 9000), cat('Uncategorized', 8000), ...many(8).slice(1)]
    const out = topCategories(rows, 5)
    expect(out.filter((r) => r.category === 'Uncategorized').length).toBe(1)
    const names = out.filter((r) => !r.isOther).map((r) => r.category)
    expect(names.length).toBe(5)
    expect(names.includes('C0')).toBe(true)
    expect(sum(out)).toBe(sum(rows))
  })

  it('the five shown stay biggest-first', () => {
    const rows = [...many(8), cat('Uncategorized', 3000)].sort((a, b) => b.amount - a.amount)
    const shown = topCategories(rows, 5).filter((r) => !r.isOther)
    for (let i = 1; i < shown.length; i++) expect(shown[i - 1].amount >= shown[i].amount).toBe(true)
  })

  it('does not change the list it was given', () => {
    const rows = many(10)
    const copy = JSON.parse(JSON.stringify(rows))
    topCategories(rows, 5)
    expect(rows).toEqual(copy)
  })
})

describe('the Dashboard uses it', () => {
  const page = read('../pages/Dashboard.jsx')
  it('builds its category list with topCategories and the shared count', () => {
    expect(page.includes('topCategories(spendingByCategory(monthTx), DASHBOARD_TOP_CATEGORIES)')).toBe(true)
  })
  it('no longer folds at eight', () => {
    expect(page.includes('categoriesWithOther(')).toBe(false)
  })
})
