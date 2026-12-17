// dashboardFigures.js — small, pure helpers behind the Dashboard's numbers.
// Everything here is derived from the same transactions the reports use, so a
// figure on the Dashboard can always be traced back to its records.

import { availableFunds, netWorth, liabilityTotal } from './ledger.js'
import { lastDayOfMonth, monthKey } from './format.js'
import { isTransfer } from './analytics.js'
import { transactionsLink } from './txnFilters.js'
import { formatPeso } from './money.js'

export const OTHER_CATEGORIES = 'Other categories'
const UNCATEGORIZED = 'Uncategorized'

/** How many Money Out categories the Dashboard names; everything smaller is folded into one "Other categories" row. */
export const DASHBOARD_TOP_CATEGORIES = 5

/**
 * Fold a spending-by-category list down to at most `max` rows without losing
 * any money: the smallest categories are merged into one "Other categories"
 * row (always last), so the rows always add up to Money Out.
 *
 * "Uncategorized" is never folded away — it is the one row the user can act on.
 * Input is expected biggest-first (as `spendingByCategory` returns it).
 */
export function categoriesWithOther(rows, max = 8) {
  if (!Array.isArray(rows) || rows.length === 0) return []
  if (rows.length <= max) return rows.slice()

  const pinned = rows.find((r) => r.category === UNCATEGORIZED)
  const rest = rows.filter((r) => r !== pinned)
  const room = max - 1 - (pinned ? 1 : 0) // one slot is for "Other", one for Uncategorized
  const shown = rest.slice(0, room)
  const folded = rest.slice(room)

  const keep = pinned ? [...shown, pinned].sort((a, b) => b.amount - a.amount) : shown
  const other = {
    category: OTHER_CATEGORIES,
    amount: folded.reduce((s, r) => s + r.amount, 0),
    isOther: true,
    count: folded.length,
  }
  return [...keep, other]
}

/** Last calendar day of a YYYY-MM month key, as YYYY-MM-DD. */
/**
 * The `top` biggest spending categories, then one "Other categories" row holding the rest, so the rows still add up to
 * Money Out. Five or fewer categories are all shown. "Uncategorized" always takes one of the `top` places when there is
 * any, so it can always be fixed. Input is biggest-first (as `spendingByCategory` returns it).
 */
export function topCategories(rows, top = DASHBOARD_TOP_CATEGORIES) {
  if (!Array.isArray(rows) || rows.length === 0) return []
  if (rows.length <= top) return rows.slice()

  const pinned = rows.find((r) => r.category === UNCATEGORIZED)
  const rest = rows.filter((r) => r !== pinned)
  const room = top - (pinned ? 1 : 0)
  const shown = rest.slice(0, room)
  const folded = rest.slice(room)

  const keep = pinned ? [...shown, pinned].sort((a, b) => b.amount - a.amount) : shown
  return [...keep, { category: OTHER_CATEGORIES, amount: folded.reduce((s, r) => s + r.amount, 0), isOther: true, count: folded.length }]
}

export function monthEndISO(key) {
  const [y, m] = key.split('-').map(Number)
  return `${key}-${String(lastDayOfMonth(y, m)).padStart(2, '0')}`
}

/**
 * Money you hold (cash, wallets, bank accounts) at the end of a month: each
 * non-debt account's opening balance plus its transactions dated on or before
 * the month's last day. Credit cards and loans are debts, not available money,
 * so they are left out — as on the Dashboard before this changed.
 */
export function balanceAsOf(accounts, txns, key) {
  return availableFunds(accounts, txns, { asOf: monthEndISO(key) })
}

/**
 * What you have minus what you owe at the end of a month: every asset account's balance less every credit card and
 * loan balance, both as of the month's last day. `owed` is the debt half, so the figure can be checked against the
 * Available balance beside it. It is built from the ledger's own sums and uses balances only: nothing you expect
 * (receivables) or have scheduled (dues) is counted. An overpaid card makes `owed` negative, which raises the net.
 */
export function netPositionAsOf(accounts, txns, key) {
  const opts = { asOf: monthEndISO(key) }
  return { net: netWorth(accounts || [], txns || [], opts), owed: liabilityTotal(accounts || [], txns || [], opts) }
}

/** The latest `limit` transactions dated in a month, newest first (same-day ties: newest entry first). */
export function monthActivity(txns, key, limit = 6) {
  return (txns || [])
    .filter((t) => monthKey(t.date) === key)
    .sort((a, b) => (a.date === b.date ? (b.id || 0) - (a.id || 0) : a.date < b.date ? 1 : -1))
    .slice(0, limit)
}

/** Money Out with no category: how many transactions, and how many centavos. Matches the "Uncategorized" row. */
export function uncategorizedSpending(txns) {
  let count = 0
  let amount = 0
  for (const t of txns || []) {
    if (isTransfer(t) || t.amount >= 0) continue
    if ((t.category || UNCATEGORIZED) !== UNCATEGORIZED) continue
    count += 1
    amount += Math.abs(t.amount)
  }
  return { count, amount }
}

/** Link from the Dashboard to Transactions, showing that month's uncategorized Money Out. */
export function categorizeLink(key) {
  return transactionsLink({ category: UNCATEGORIZED, type: 'expense', from: `${key}-01`, to: monthEndISO(key) })
}

/**
 * How Money Out compares with the month before: { direction: 'up' | 'down' | 'flat' | 'same', pct }.
 * 'same' means identical; 'flat' means it differs but rounds to 0%, so neither an up nor a down arrow
 * would be honest. null when last month had no spending to compare against. The percentage is the
 * one the Dashboard has always shown (rounded signed ratio, then its size).
 */
export function spendingTrend(expenses, prevExpenses) {
  if (!(prevExpenses > 0)) return null
  if (expenses === prevExpenses) return { direction: 'same', pct: 0 }
  const delta = Math.round(((expenses - prevExpenses) / prevExpenses) * 100)
  if (delta === 0) return { direction: 'flat', pct: 0 }
  return { direction: delta > 0 ? 'up' : 'down', pct: Math.abs(delta) }
}

/** The words for a spendingTrend, e.g. "▲ 12% vs last month" or "Same as last month". '' when none. */
export function trendLabel(trend, vs) {
  if (!trend) return ''
  if (trend.direction === 'same') return `Same as ${vs}`
  if (trend.direction === 'flat') return `About the same as ${vs}`
  return `${trend.direction === 'up' ? '▲' : '▼'} ${trend.pct}% vs ${vs}`
}

/**
 * The one plain sentence under the Dashboard's net figure: what the month came to, in words.
 * Takes the month's income and expenses in centavos (transfers already left out) and does no new maths:
 * the percentage is the same net / income the savings rate has always been.
 */
export function monthVerdict({ income, expenses }) {
  if (!(income > 0)) return expenses > 0 ? `Nothing came in, and ${formatPeso(expenses)} went out.` : 'Nothing recorded yet.'
  const net = income - expenses
  if (net < 0) return `You spent ${formatPeso(-net)} more than came in.`
  if (net === 0) return 'You spent everything that came in.'
  const pct = Math.round((net / income) * 100)
  return pct < 1 ? 'You kept less than 1% of what came in.' : `You kept ${pct}% of what came in.`
}
