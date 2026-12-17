import { describe, it, expect } from '../testkit/expect.js'
import { formatMonth } from '../lib/format.js'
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
    { id: 1, originalAmount: 1000000, monthlyDue: 50000, installmentsPaid: 0, startDate: '2026-12-05' },
    { id: 2, originalAmount: 100000, monthlyDue: 20000, installmentsPaid: 5, startDate: '2026-06-05' }, // paid off
  ]
  const accounts = [{ id: 1, type: 'credit', openingBalance: 300000, dueDay: 28 }]
  const texts = (extras) => buildInsights(month, '2026-12', '2026-11', subs, { currentMonth: '2026-12', ...extras }).map((i) => i.text)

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

  // "Due this month" is what is still unpaid this month, the same figure the Loans, Credit Cards and Financial Dues pages show.
  it('adds a loans and cards line: what is still to pay this month, paid-off loans left out', () => {
    const line = texts({ loans, accounts, txns: [], month: '2026-12', today: '2026-12-17' }).find((t) => t.includes('loan'))
    expect(line).toBe('You have 1 loan and 1 credit card with ₱3,500.00 due this month.')
  })

  it('leaves the lines out when there is nothing to report', () => {
    const all = texts({ policies: [], loans: [], accounts: [] })
    expect(all.some((t) => t.includes('insurance') || t.includes('loan'))).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// F4 — the wording follows the month being viewed, not today's date
// ---------------------------------------------------------------------------
describe('buildInsights — wording matches the month being viewed (F4)', () => {
  const data = [
    { date: '2026-11-01', amount: 5000000, type: 'income', category: 'Salary' },
    { date: '2026-11-05', amount: -300000, type: 'expense', category: 'Groceries' },
    { date: '2026-11-06', amount: -100000, type: 'expense', category: 'Utilities' },
    { date: '2026-10-01', amount: 5000000, type: 'income', category: 'Salary' },
    { date: '2026-10-05', amount: -100000, type: 'expense', category: 'Groceries' },
    { date: '2026-10-06', amount: -200000, type: 'expense', category: 'Utilities' },
  ]
  const subs = [{ amount: 150000, frequency: 'monthly', status: 'confirmed' }]
  const policies = [{ startDate: '2026-05-10', frequency: 'monthly', premiumAmount: 100000 }]
  const loans = [{ originalAmount: 1000000, monthlyDue: 50000, installmentsPaid: 0 }]
  const run = (view, prev, now) => buildInsights(data, view, prev, subs, { currentMonth: now, month: view, policies, loans, accounts: [], txns: data }).map((i) => i.text)
  const NOV = formatMonth('2026-11'), OCT = formatMonth('2026-10')

  it('the current month keeps its familiar "this month" / "last month" sentences', () => {
    const t = run('2026-11', '2026-10', '2026-11')
    expect(t).toContain('You spent ₱2,000.00 more on Groceries than last month.')
    expect(t).toContain('Your Utilities spending went down by 50% this month — nice.')
    expect(t).toContain('You saved 92% of your income this month. Keep it up!')
    expect(t).toContain('Your biggest expense this month is Groceries at ₱3,000.00.')
    expect(t).toContain('You have 1 insurance policy with ₱1,000.00 due this month.')
  })

  it('a past month never says "this month" or "last month" about itself', () => {
    const t = run('2026-11', '2026-10', '2026-12')          // viewing November, today is December
    const bad = t.filter((x) => /this month|last month/.test(x) && !x.startsWith('Right now'))
    expect(bad).toEqual([])
    expect(t).toContain(`You spent ₱2,000.00 more on Groceries than in ${OCT}.`)
    expect(t).toContain(`You saved 92% of your income in ${NOV}.`)
    expect(t).toContain(`Your biggest expense in ${NOV} was Groceries at ₱3,000.00.`)
    expect(t).toContain(`You have 1 insurance policy with ₱1,000.00 due in ${NOV}.`)
  })

  it('a past month does not carry the forward-looking "Keep it up!"', () => {
    expect(run('2026-11', '2026-10', '2026-12').some((x) => x.includes('Keep it up'))).toBe(false)
  })

  it('facts that are true only today say "Right now", so they cannot be read as that month\'s', () => {
    const t = run('2026-11', '2026-10', '2026-12')
    expect(t).toContain('Right now, you have 1 recurring subscription payment totaling about ₱1,500.00 a month.')
    expect(t.some((x) => x.startsWith('Right now, you have 1 loan'))).toBe(true)
    // …while the current month reads exactly as before
    const now = run('2026-12', '2026-11', '2026-12')
    expect(now.some((x) => x.startsWith('Right now'))).toBe(false)
  })

  it('does not change a single figure — only the words around it', () => {
    const figures = (arr) => arr.map((x) => (x.match(/₱[\d,.]+|\d+%/g) || []).join('|'))
    expect(figures(run('2026-11', '2026-10', '2026-12'))).toEqual(figures(run('2026-11', '2026-10', '2026-11')))
  })
})
