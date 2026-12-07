import { describe, it, expect } from '../testkit/expect.js'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, spendingByCategory,
  incomeByCategory, monthlyTrend, inMonth,
} from '../lib/analytics.js'

// amounts in centavos; positive = in, negative = out
const txns = [
  { date: '2026-03-15', amount: 2850000, type: 'income', category: 'Salary' },
  { date: '2026-03-02', amount: -50000, type: 'expense', category: 'Food and Dining' },
  { date: '2026-03-07', amount: -485000, type: 'expense', category: 'Groceries' },
  { date: '2026-03-10', amount: -600000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1' },
  { date: '2026-03-10', amount: 600000, type: 'transfer', category: 'Internal Transfer', transferGroupId: 'g1' },
  { date: '2026-02-15', amount: 2850000, type: 'income', category: 'Salary' },
  { date: '2026-02-05', amount: -100000, type: 'expense', category: 'Food and Dining' },
]

describe('analytics — transfers never counted as income/expense', () => {
  const march = inMonth(txns, '2026-03')

  it('totals income excluding transfers', () => {
    expect(totalIncome(march)).toBe(2850000)
  })

  it('totals expenses excluding transfers', () => {
    expect(totalExpenses(march)).toBe(535000) // 5000 + 4850
  })

  it('net cash flow ignores the transfer pair entirely', () => {
    expect(netCashFlow(march)).toBe(2850000 - 535000)
  })

  it('savings rate as a percentage', () => {
    expect(savingsRate(march)).toBe(Math.round(((2850000 - 535000) / 2850000) * 100))
  })

  it('savings rate is 0 with no income', () => {
    expect(savingsRate([{ date: '2026-03-01', amount: -1000, type: 'expense' }])).toBe(0)
  })

  it('spending by category, largest first, no transfers', () => {
    const rows = spendingByCategory(march)
    expect(rows[0]).toEqual({ category: 'Groceries', amount: 485000 })
    expect(rows.find((r) => r.category === 'Internal Transfer')).toBeUndefined()
  })

  it('income by category', () => {
    expect(incomeByCategory(march)).toEqual([{ category: 'Salary', amount: 2850000 }])
  })

  it('monthly trend spans the requested window', () => {
    const trend = monthlyTrend(txns, '2026-03', 3)
    expect(trend).toHaveLength(3)
    expect(trend[trend.length - 1].month).toBe('2026-03')
    expect(trend[trend.length - 1].income).toBe(2850000)
  })
})
