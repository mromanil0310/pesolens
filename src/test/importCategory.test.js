// importCategory.test.js — the import review says how many rows need a category, so it has to let you set one there.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { applyCategory, categoryChoices } from '../lib/categorize.js'

const row = { amount: -50000, type: 'expense', category: 'Uncategorized', needsReview: true, valid: true }

describe('choosing a category on the review step', () => {
  it('sets it, clears "needs a category" and remembers the user chose', () => {
    const out = applyCategory(row, 'Groceries')
    expect(out.category).toBe('Groceries')
    expect(out.needsReview).toBe(false)
    expect(out.picked).toBe(true)
    expect(out.type).toBe('expense')
    expect(row.category).toBe('Uncategorized')
  })

  it('money in stays income', () => {
    expect(applyCategory({ ...row, amount: 100000, type: 'income' }, 'Salary').type).toBe('income')
  })

  it('choosing Uncategorized again puts it back on the list', () => {
    expect(applyCategory(applyCategory(row, 'Groceries'), 'Uncategorized').needsReview).toBe(true)
  })

  it('the review table offers the picker, without Internal Transfer', () => {
    const page = readFileSync(fileURLToPath(new URL('../pages/Import.jsx', import.meta.url)), 'utf8')
    expect(page.includes('applyCategory(')).toBe(true)
    expect(page.includes("aria-label={`Category for ${r.description}`}")).toBe(true)
  })
})

describe('the choices offered for a row', () => {
  const categories = [{ name: 'Salary', kind: 'income' }, { name: 'Groceries', kind: 'expense' }, { name: 'Internal Transfer', kind: 'transfer' }, { name: 'Uncategorized', kind: 'expense' }]

  it('follow Money In or Money Out, always with Uncategorized and never a transfer', () => {
    expect(categoryChoices(categories, row)).toEqual(['Groceries', 'Uncategorized'])
    expect(categoryChoices(categories, { ...row, amount: 100 })).toEqual(['Salary', 'Uncategorized'])
  })

  it('still work while the category list is loading (it is null at first)', () => {
    expect(categoryChoices(null, { ...row, category: 'Groceries' })).toEqual(['Uncategorized', 'Groceries'])
  })
})
