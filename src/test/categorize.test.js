import { describe, it, expect } from '../testkit/expect.js'
import { suggestCategory, looksLikeTransfer, deriveType } from '../lib/categorize.js'

describe('categorize — local keyword engine', () => {
  it('maps well-known PH merchants (money out)', () => {
    expect(suggestCategory({ description: 'GRABFOOD ORDER', amount: -38500 }).category).toBe('Food and Dining')
    expect(suggestCategory({ description: 'NETFLIX.COM', amount: -54900 }).category).toBe('Subscriptions')
    expect(suggestCategory({ description: 'SM SUPERMARKET', amount: -200000 }).category).toBe('Groceries')
    expect(suggestCategory({ description: 'MERALCO BILL', amount: -320000 }).category).toBe('Utilities')
    expect(suggestCategory({ description: 'PETRON FUEL', amount: -200000 }).category).toBe('Fuel')
  })

  it('applies income rules only to money in', () => {
    expect(suggestCategory({ description: 'ACME PAYROLL SALARY', amount: 2850000 }).category).toBe('Salary')
    // a negative amount mentioning salary should not be tagged as income Salary
    expect(suggestCategory({ description: 'salary loan deduction', amount: -5000 }).category).not.toBe('Salary')
  })

  it('user rules take priority over built-ins', () => {
    const rules = [{ match: 'grabfood', category: 'Entertainment' }]
    expect(suggestCategory({ description: 'GRABFOOD', amount: -100 }, rules).category).toBe('Entertainment')
  })

  it('returns Uncategorized when nothing matches', () => {
    expect(suggestCategory({ description: 'XYZ UNKNOWN THING', amount: -100 }).category).toBe('Uncategorized')
  })

  it('detects transfer wording', () => {
    expect(looksLikeTransfer('FUND TRANSFER TO BPI')).toBe(true)
    expect(looksLikeTransfer('CASH IN FROM BDO')).toBe(true)
    expect(looksLikeTransfer('GRABFOOD ORDER')).toBe(false)
  })

  it('derives type from sign and transfer flag', () => {
    expect(deriveType({ amount: 100, category: 'Salary', isTransfer: false })).toBe('income')
    expect(deriveType({ amount: -100, category: 'Food', isTransfer: false })).toBe('expense')
    expect(deriveType({ amount: -100, category: 'Internal Transfer', isTransfer: true })).toBe('transfer')
  })
})
