import { describe, it, expect } from '../testkit/expect.js'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, spendingByCategory,
  incomeByCategory, monthlyTrend, inMonth, buildInsights,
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

describe('buildInsights — recurring commitments', () => {
  const month = [{ date: '2026-12-03', amount: -100000, type: 'expense', category: 'Groceries' }]
  const subs = [
    { amount: 150000, frequency: 'monthly', status: 'confirmed' },
    { amount: 60000, frequency: 'monthly', status: 'confirmed' },
  ]
  const policies = [
    { startDate: '2026-10-26', frequency: 'quarterly', premiumAmount: 1250000 },
    { startDate: '2026-05-10', frequency: 'monthly', premiumAmount: 100000 },
  ]
  const loans = [
    { originalAmount: 1000000, monthlyDue: 50000, monthsPaid: 0 },
    { originalAmount: 100000, monthlyDue: 20000, monthsPaid: 5 }, // paid off
  ]
  const accounts = [{ id: 1, type: 'credit', openingBalance: 300000 }]
  const texts = (extras) => buildInsights(month, '2026-12', '2026-11', subs, extras).map((i) => i.text)

  it('names subscriptions as recurring subscription payments', () => {
    expect(texts({}).some((t) => t.includes('2 recurring subscription payments') && t.includes('a month'))).toBe(true)
    expect(texts({}).some((t) => t.includes('recurring payments'))).toBe(false)
  })

  it('adds an insurance line with what is due this month, not the average', () => {
    const line = texts({ policies }).find((t) => t.includes('insurance'))
    expect(line).toBe('You have 2 insurance policies with ₱1,000.00 due this month.')
  })

  it('says so when no insurance premium falls in the month', () => {
    const quarterlyOnly = [policies[0]]
    expect(texts({ policies: quarterlyOnly }).find((t) => t.includes('insurance'))).toBe('You have 1 insurance policy with nothing due this month.')
  })

  it('adds a loans and cards line: loan installments plus card balances, paid-off loans left out', () => {
    const line = texts({ loans, accounts, txns: [], month: '2026-12' }).find((t) => t.includes('loan'))
    expect(line).toBe('You have 1 loan and 1 credit card with ₱3,500.00 due this month.')
  })

  it('leaves the lines out when there is nothing to report', () => {
    const all = texts({ policies: [], loans: [], accounts: [] })
    expect(all.some((t) => t.includes('insurance') || t.includes('loan'))).toBe(false)
  })
})
