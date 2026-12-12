import { describe, it, expect } from '../testkit/expect.js'
import { summarizeCategories, summarizeTrend } from '../lib/chartSummary.js'
import { formatPeso } from '../lib/money.js'

describe('summarizeCategories — a spoken version of the spending chart', () => {
  it('is empty when there is no spending', () => {
    expect(summarizeCategories([])).toBe('')
    expect(summarizeCategories(null)).toBe('')
  })

  it('lists the biggest categories first, with peso amounts', () => {
    const text = summarizeCategories([
      { category: 'Shopping', amount: 622000 },
      { category: 'Groceries', amount: 843000 },
    ])
    expect(text.indexOf('Groceries')).toBeLessThan(text.indexOf('Shopping'))
    expect(text.includes(formatPeso(843000))).toBe(true)
    expect(text.includes(formatPeso(622000))).toBe(true)
  })

  it('keeps it short and says how many were left out', () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ category: `Cat${i}`, amount: (8 - i) * 1000 }))
    const text = summarizeCategories(rows, { max: 5 })
    expect(text.includes('Cat4')).toBe(true)
    expect(text.includes('Cat5')).toBe(false)
    expect(text.includes('3 more')).toBe(true)
  })

  it('does not change the list it was given', () => {
    const rows = [{ category: 'A', amount: 1 }, { category: 'B', amount: 2 }]
    summarizeCategories(rows)
    expect(rows[0].category).toBe('A')
  })
})

describe('summarizeTrend — a spoken version of the month-by-month chart', () => {
  it('says so when no month has any activity', () => {
    expect(summarizeTrend([{ month: '2026-01', income: 0, expenses: 0 }])).toBe('No activity in these months.')
    expect(summarizeTrend([])).toBe('No activity in these months.')
  })

  it('names each active month with Money In and Money Out, skipping empty months', () => {
    const text = summarizeTrend([
      { month: '2026-09', income: 0, expenses: 0 },
      { month: '2026-10', income: 7100000, expenses: 2800000 },
      { month: '2026-11', income: 7248000, expenses: 2838300 },
    ])
    expect(text.includes('September')).toBe(false)
    expect(text.indexOf('October')).toBeLessThan(text.indexOf('November'))
    expect(text.includes(`Money In ${formatPeso(7100000)}`)).toBe(true)
    expect(text.includes(`Money Out ${formatPeso(2800000)}`)).toBe(true)
  })

  it('can include the net for each month', () => {
    const text = summarizeTrend([{ month: '2026-10', income: 5000, expenses: 8000, net: -3000 }], { net: true })
    expect(text.includes(`Net ${formatPeso(-3000)}`)).toBe(true)
  })
})
