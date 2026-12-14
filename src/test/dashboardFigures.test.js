import { describe, it, expect } from '../testkit/expect.js'
import {
  categoriesWithOther, OTHER_CATEGORIES, monthEndISO, balanceAsOf, monthActivity,
  uncategorizedSpending, categorizeLink, spendingTrend, trendLabel,
} from '../lib/dashboardFigures.js'
import { transactionsLink, parseTransactionFilters } from '../lib/txnFilters.js'
import { spendingByCategory, totalExpenses, inMonth } from '../lib/analytics.js'

const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0)
const cat = (category, amount) => ({ category, amount })

// ---------------------------------------------------------------------------
// F1 — the category list must add up to Money Out
// ---------------------------------------------------------------------------
describe('categoriesWithOther — the list adds up to Money Out', () => {
  it('leaves a short list alone: no "Other" row when nothing is left out', () => {
    const rows = [cat('Groceries', 900), cat('Utilities', 400)]
    expect(categoriesWithOther(rows, 8)).toEqual(rows)
    expect(categoriesWithOther([], 8)).toEqual([])
    expect(categoriesWithOther(null, 8)).toEqual([])
  })

  it('exactly max categories fit without folding anything', () => {
    const rows = Array.from({ length: 8 }, (_, i) => cat(`C${i}`, 800 - i * 10))
    const out = categoriesWithOther(rows, 8)
    expect(out.length).toBe(8)
    expect(out.some((r) => r.category === OTHER_CATEGORIES)).toBe(false)
  })

  it('folds the smallest categories into one "Other categories" row, kept last', () => {
    const rows = Array.from({ length: 11 }, (_, i) => cat(`C${i}`, 1100 - i * 100)) // 1100 … 100
    const out = categoriesWithOther(rows, 8)
    expect(out.length).toBe(8)
    const other = out[out.length - 1]
    expect(other.category).toBe(OTHER_CATEGORIES)
    expect(other.isOther).toBe(true)
    expect(other.count).toBe(4)
    // the 4 smallest: 400 + 300 + 200 + 100
    expect(other.amount).toBe(1000)
    // the 7 biggest stay, in order
    expect(out.slice(0, 7).map((r) => r.category)).toEqual(['C0', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6'])
  })

  it('the shown rows always add up to the full total', () => {
    const rows = Array.from({ length: 13 }, (_, i) => cat(`C${i}`, 137 * (i + 3)))
    expect(sum(categoriesWithOther(rows, 8))).toBe(sum(rows))
    expect(sum(categoriesWithOther(rows, 5))).toBe(sum(rows))
  })

  it('"Uncategorized" is never hidden inside Other, so it can always be fixed', () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => cat(`C${i}`, 5000 - i * 100)),
      cat('Uncategorized', 50), // smaller than everything else
    ]
    const out = categoriesWithOther(rows, 8)
    expect(out.length).toBe(8)
    expect(out.some((r) => r.category === 'Uncategorized')).toBe(true)
    expect(out[out.length - 1].category).toBe(OTHER_CATEGORIES)
    expect(sum(out)).toBe(sum(rows))
  })

  it('does not change the list it was given', () => {
    const rows = Array.from({ length: 10 }, (_, i) => cat(`C${i}`, 1000 - i))
    const copy = JSON.parse(JSON.stringify(rows))
    categoriesWithOther(rows, 8)
    expect(rows).toEqual(copy)
  })

  it('reconciles with Money Out for real months, transfers and refunds included', () => {
    const txns = [
      // October: 10 spending categories, a transfer, a refund (money in) and salary
      ...Array.from({ length: 10 }, (_, i) => ({ date: '2026-10-05', amount: -(10000 - i * 700), category: `C${i}`, type: 'expense' })),
      { date: '2026-10-06', amount: -250000, category: 'Internal Transfer', type: 'transfer', transferGroupId: 'g1' },
      { date: '2026-10-07', amount: 98000, category: 'Shopping', type: 'income' },
      { date: '2026-10-01', amount: 2850000, category: 'Salary', type: 'income' },
      // November: just two categories
      { date: '2026-11-02', amount: -4000, category: 'Groceries', type: 'expense' },
      { date: '2026-11-03', amount: -1000, category: 'Utilities', type: 'expense' },
    ]
    for (const month of ['2026-10', '2026-11', '2026-12']) {
      const monthTx = inMonth(txns, month)
      const rows = categoriesWithOther(spendingByCategory(monthTx), 8)
      expect(sum(rows)).toBe(totalExpenses(monthTx))
    }
    // an empty month has no rows at all
    expect(categoriesWithOther(spendingByCategory(inMonth(txns, '2026-12')), 8)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// F2 — Available balance follows the month being viewed
// ---------------------------------------------------------------------------
describe('monthEndISO', () => {
  it('gives the last calendar day, including leap years', () => {
    expect(monthEndISO('2026-10')).toBe('2026-10-31')
    expect(monthEndISO('2026-11')).toBe('2026-11-30')
    expect(monthEndISO('2026-02')).toBe('2026-02-28')
    expect(monthEndISO('2028-02')).toBe('2028-02-29')
    expect(monthEndISO('2026-12')).toBe('2026-12-31')
  })
})

describe('balanceAsOf — money you hold at the end of a month', () => {
  const accounts = [
    { id: 1, type: 'savings', openingBalance: 100000 },
    { id: 2, type: 'ewallet', openingBalance: 5000 },
    { id: 3, type: 'credit', openingBalance: 300000 }, // a liability: not "available"
  ]
  const txns = [
    { accountId: 1, date: '2026-09-30', amount: 20000 },
    { accountId: 1, date: '2026-10-15', amount: -30000 },
    { accountId: 1, date: '2026-10-31', amount: 10000 },   // last day of October: counts for October
    { accountId: 1, date: '2026-11-01', amount: -50000 },  // first day of November: does not
    { accountId: 2, date: '2026-11-20', amount: 7000 },
    { accountId: 3, date: '2026-10-10', amount: -99999 },  // card purchase: must not touch available money
  ]

  it('counts everything up to and including the last day of the month', () => {
    // savings 100000 + 20000 - 30000 + 10000 = 100000 ; wallet 5000 (its txn is in November)
    expect(balanceAsOf(accounts, txns, '2026-10')).toBe(105000)
  })

  it('a later month picks up the later transactions', () => {
    // savings 100000 + 20000 - 30000 + 10000 - 50000 = 50000 ; wallet 5000 + 7000
    expect(balanceAsOf(accounts, txns, '2026-11')).toBe(62000)
  })

  it('an earlier month leaves later activity out', () => {
    // September: savings 100000 + 20000 ; wallet 5000
    expect(balanceAsOf(accounts, txns, '2026-09')).toBe(125000)
  })

  it('a month before any activity is just the opening balances', () => {
    expect(balanceAsOf(accounts, txns, '2025-01')).toBe(105000)
  })

  it('ignores credit cards and loans, however much is owed', () => {
    const onlyDebt = [{ id: 3, type: 'credit', openingBalance: 500000 }]
    expect(balanceAsOf(onlyDebt, [], '2026-10')).toBe(0)
  })

  it('handles an empty dataset: no accounts, or no transactions', () => {
    expect(balanceAsOf([], [], '2026-10')).toBe(0)
    expect(balanceAsOf([], txns, '2026-10')).toBe(0)
    expect(balanceAsOf([{ id: 1, type: 'cash', openingBalance: 4200 }], [], '2026-10')).toBe(4200)
    expect(balanceAsOf(null, null, '2026-10')).toBe(0)
  })

  it('does not change the lists it was given', () => {
    const a = JSON.parse(JSON.stringify(accounts)); const t = JSON.parse(JSON.stringify(txns))
    balanceAsOf(accounts, txns, '2026-10')
    expect(accounts).toEqual(a); expect(txns).toEqual(t)
  })
})

// ---------------------------------------------------------------------------
// F3 — Recent activity follows the month being viewed
// ---------------------------------------------------------------------------
describe('monthActivity — the latest transactions in the chosen month', () => {
  const txns = [
    { id: 1, date: '2026-10-02', amount: -100 },
    { id: 2, date: '2026-10-20', amount: -200 },
    { id: 3, date: '2026-11-05', amount: -300 },
    { id: 4, date: '2026-10-20', amount: -400 }, // same day as id 2 — the later entry goes first
    { id: 5, date: '2026-10-31', amount: 500 },
    { id: 6, date: '2026-09-30', amount: -600 },
  ]

  it('only that month, newest first, same-day ties by newest entry', () => {
    expect(monthActivity(txns, '2026-10').map((t) => t.id)).toEqual([5, 4, 2, 1])
  })

  it('respects the limit', () => {
    expect(monthActivity(txns, '2026-10', 2).map((t) => t.id)).toEqual([5, 4])
  })

  it('a month with nothing in it is empty, not the latest of another month', () => {
    expect(monthActivity(txns, '2026-12')).toEqual([])
    expect(monthActivity([], '2026-10')).toEqual([])
    expect(monthActivity(null, '2026-10')).toEqual([])
  })

  it('does not change the list it was given', () => {
    const copy = JSON.parse(JSON.stringify(txns))
    monthActivity(txns, '2026-10')
    expect(txns).toEqual(copy)
  })
})

// ---------------------------------------------------------------------------
// F6 — "Categorize N" gets you straight to the transactions that need it
// ---------------------------------------------------------------------------
describe('uncategorizedSpending — what the Uncategorized row is made of', () => {
  const txns = [
    { id: 1, date: '2026-10-02', amount: -300000, category: 'Uncategorized', type: 'expense' },
    { id: 2, date: '2026-10-09', amount: -204000, category: 'Uncategorized', type: 'expense' },
    { id: 3, date: '2026-10-11', amount: -9000, category: undefined, type: 'expense' },        // no category at all
    { id: 4, date: '2026-10-12', amount: 50000, category: 'Uncategorized', type: 'income' },   // money IN: not spending
    { id: 5, date: '2026-10-13', amount: -70000, category: 'Uncategorized', type: 'transfer', transferGroupId: 'g' },
    { id: 6, date: '2026-10-14', amount: -1000, category: 'Groceries', type: 'expense' },
  ]

  it('counts only Money Out that has no category, and adds up the pesos', () => {
    expect(uncategorizedSpending(txns)).toEqual({ count: 3, amount: 513000 })
  })

  it('matches the Uncategorized row of the spending list exactly', () => {
    const row = spendingByCategory(txns).find((r) => r.category === 'Uncategorized')
    expect(uncategorizedSpending(txns).amount).toBe(row.amount)
  })

  it('is zero when everything is categorized, or there is nothing at all', () => {
    expect(uncategorizedSpending([{ date: '2026-10-01', amount: -500, category: 'Groceries', type: 'expense' }])).toEqual({ count: 0, amount: 0 })
    expect(uncategorizedSpending([])).toEqual({ count: 0, amount: 0 })
    expect(uncategorizedSpending(null)).toEqual({ count: 0, amount: 0 })
  })
})

describe('transactionsLink / parseTransactionFilters — the way into the filtered list', () => {
  it('builds a link and reads the same filters back', () => {
    const f = { category: 'Uncategorized', type: 'expense', from: '2026-10-01', to: '2026-10-31' }
    const link = transactionsLink(f)
    expect(link.startsWith('/transactions?')).toBe(true)
    expect(parseTransactionFilters(link.slice(link.indexOf('?')))).toEqual(f)
  })

  it('leaves out anything not given, and a bare link has no query', () => {
    expect(transactionsLink({ category: 'Groceries' })).toBe('/transactions?category=Groceries')
    expect(transactionsLink({})).toBe('/transactions')
  })

  it('keeps names with spaces and symbols intact', () => {
    const link = transactionsLink({ category: 'Food & Dining' })
    expect(parseTransactionFilters(link.slice(link.indexOf('?'))).category).toBe('Food & Dining')
  })

  it('ignores anything invalid instead of breaking the page', () => {
    expect(parseTransactionFilters('')).toEqual({})
    expect(parseTransactionFilters('?type=bogus&from=2026-13-40&to=yesterday&category=')).toEqual({})
    expect(parseTransactionFilters('?from=2026-02-30')).toEqual({}) // not a real date
    expect(parseTransactionFilters('?type=income&from=2026-10-01')).toEqual({ type: 'income', from: '2026-10-01' })
  })
})

describe('categorizeLink — Dashboard to Transactions for a month', () => {
  // The same checks the Transactions page applies to the category, type and date filters.
  const shown = (txns, link) => {
    const f = parseTransactionFilters(link.slice(link.indexOf('?')))
    return txns.filter((t) => (
      (!f.category || (t.category || 'Uncategorized') === f.category) &&
      (!f.type || t.type === f.type) &&
      (!f.from || t.date >= f.from) && (!f.to || t.date <= f.to)
    ))
  }
  const txns = [
    { id: 1, date: '2026-10-01', amount: -100, category: 'Uncategorized', type: 'expense' },   // first day: in
    { id: 2, date: '2026-10-31', amount: -200, category: 'Uncategorized', type: 'expense' },   // last day: in
    { id: 3, date: '2026-11-01', amount: -300, category: 'Uncategorized', type: 'expense' },   // next month: out
    { id: 4, date: '2026-09-30', amount: -400, category: 'Uncategorized', type: 'expense' },   // previous month: out
    { id: 5, date: '2026-10-15', amount: 500, category: 'Uncategorized', type: 'income' },     // money in: out
    { id: 6, date: '2026-10-15', amount: -600, category: 'Groceries', type: 'expense' },       // categorized: out
    { id: 7, date: '2026-10-16', amount: -700, category: undefined, type: 'expense' },         // no category: in
  ]

  it('lands on exactly the transactions the Categorize N count was built from', () => {
    for (const month of ['2026-09', '2026-10', '2026-11', '2026-12']) {
      const inThisMonth = inMonth(txns, month)
      const expected = uncategorizedSpending(inThisMonth)
      const landed = shown(txns, categorizeLink(month))
      expect(landed.length).toBe(expected.count)
      expect(landed.reduce((s, t) => s + Math.abs(t.amount), 0)).toBe(expected.amount)
    }
  })

  it('covers a leap-year February to its 29th', () => {
    const link = categorizeLink('2028-02')
    expect(parseTransactionFilters(link.slice(link.indexOf('?'))).to).toBe('2028-02-29')
  })
})

// ---------------------------------------------------------------------------
// F5 — an unchanged Money Out must not look like it went up or down
// ---------------------------------------------------------------------------
describe('spendingTrend / trendLabel — "no change" is not an increase or a decrease', () => {
  const label = (now, before, vs = 'last month') => trendLabel(spendingTrend(now, before), vs)

  it('identical spending reads "Same as last month", with no arrow and no percentage', () => {
    expect(spendingTrend(2838300, 2838300)).toEqual({ direction: 'same', pct: 0 })
    expect(label(2838300, 2838300)).toBe('Same as last month')
  })

  it('a change that rounds to 0% reads "About the same", never "▼ 0%" or "▲ 0%"', () => {
    expect(spendingTrend(100200, 100000).direction).toBe('flat')   // +0.2%
    expect(spendingTrend(99800, 100000).direction).toBe('flat')    // -0.2%
    expect(label(100200, 100000)).toBe('About the same as last month')
  })

  it('real increases and decreases keep their arrow and rounded percentage', () => {
    expect(spendingTrend(112000, 100000)).toEqual({ direction: 'up', pct: 12 })
    expect(label(112000, 100000)).toBe('▲ 12% vs last month')
    expect(spendingTrend(88000, 100000)).toEqual({ direction: 'down', pct: 12 })
    expect(label(88000, 100000)).toBe('▼ 12% vs last month')
  })

  it('is exactly the old percentage: Math.round of the signed ratio, then its size', () => {
    for (const [now, before] of [[175, 200], [225, 200], [101, 100], [150, 1000], [1000, 150]]) {
      const old = Math.round(((now - before) / before) * 100)
      const t = spendingTrend(now, before)
      expect(t.pct).toBe(Math.abs(old))
      expect(t.direction).toBe(old > 0 ? 'up' : 'down')
    }
  })

  it('no arrow ever sits next to a 0%', () => {
    for (let now = 9900; now <= 10100; now += 7) {
      const text = label(now, 10000)
      expect(/[▲▼]/.test(text) && /\b0%/.test(text)).toBe(false)
    }
  })

  it('has nothing to compare against when last month had no spending', () => {
    expect(spendingTrend(5000, 0)).toBe(null)
    expect(spendingTrend(5000, undefined)).toBe(null)
    expect(spendingTrend(0, 0)).toBe(null)
    expect(trendLabel(null, 'last month')).toBe('')
  })

  it('compares against the named month when it is not "last month"', () => {
    expect(label(112000, 100000, 'Oct 2026')).toBe('▲ 12% vs Oct 2026')
    expect(label(100000, 100000, 'Oct 2026')).toBe('Same as Oct 2026')
  })
})
