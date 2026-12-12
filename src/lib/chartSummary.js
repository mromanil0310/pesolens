// chartSummary.js — plain-words versions of the charts, for screen readers.
// A chart is only pixels; these sentences carry the same numbers as text.

import { formatPeso } from './money.js'
import { formatMonth } from './format.js'

/** "Groceries ₱8,430.00, Shopping ₱6,220.00 and 3 more categories." Biggest first. */
export function summarizeCategories(rows, { max = 5 } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  const sorted = [...rows].sort((a, b) => b.amount - a.amount)
  const shown = sorted.slice(0, max).map((r) => `${r.category} ${formatPeso(r.amount)}`)
  const left = sorted.length - shown.length
  const text = shown.join(', ')
  if (left <= 0) return `${text}.`
  return `${text}, and ${left} more ${left === 1 ? 'category' : 'categories'}.`
}

/** One sentence per month that had any activity, oldest first as given. */
export function summarizeTrend(rows, { net = false } = {}) {
  const active = (rows || []).filter((r) => (r.income || 0) !== 0 || (r.expenses || 0) !== 0)
  if (active.length === 0) return 'No activity in these months.'
  return active
    .map((r) => {
      const parts = [`Money In ${formatPeso(r.income || 0)}`, `Money Out ${formatPeso(r.expenses || 0)}`]
      if (net) parts.push(`Net ${formatPeso(r.net ?? (r.income || 0) - (r.expenses || 0))}`)
      return `${formatMonth(r.month)}: ${parts.join(', ')}.`
    })
    .join(' ')
}
