// analytics.js — all dashboard & report figures are derived here from the raw
// transactions, so every number is traceable to underlying records. Internal
// transfers are ALWAYS excluded from income/expense/cash-flow so money moving
// between your own accounts is never double-counted.

import { monthKey, currentMonthKey, formatMonth, monthPhrase, previousMonthLabel } from './format.js'
import { formatPeso } from './money.js'
import { totalMonthlyCost } from './subscriptions.js'
import { totalDueInMonth } from './insurance.js'
import { isPaidOff } from './loans.js'
import { debtDueThisMonth } from './dues.js'
import { cardsOwing } from './ledger.js'

export function isTransfer(t) {
  return t.type === 'transfer' || !!t.transferGroupId
}

/** The colour class of an amount. Green is money coming in; moving your own money around is neither in nor out. */
export function amountTone(t) {
  if (isTransfer(t)) return 'moved'
  return t.amount > 0 ? 'in' : 'out'
}

/** Money-in for the period, excluding transfers. Returns positive centavos. */
export function totalIncome(txns) {
  return txns
    .filter((t) => !isTransfer(t) && t.amount > 0)
    .reduce((a, t) => a + t.amount, 0)
}

/** Money-out for the period, excluding transfers. Returns positive centavos. */
export function totalExpenses(txns) {
  return txns
    .filter((t) => !isTransfer(t) && t.amount < 0)
    .reduce((a, t) => a + Math.abs(t.amount), 0)
}

export function netCashFlow(txns) {
  return totalIncome(txns) - totalExpenses(txns)
}

/** Savings rate = net / income, as a 0–100 percentage. 0 when no income. */
export function savingsRate(txns) {
  const income = totalIncome(txns)
  if (income <= 0) return 0
  return Math.round((netCashFlow(txns) / income) * 100)
}

/** Filter transactions to a single YYYY-MM month. */
export function inMonth(txns, key) {
  return txns.filter((t) => monthKey(t.date) === key)
}

/** Spending grouped by category (expenses only, transfers excluded). */
export function spendingByCategory(txns) {
  const map = new Map()
  for (const t of txns) {
    if (isTransfer(t) || t.amount >= 0) continue
    const key = t.category || 'Uncategorized'
    map.set(key, (map.get(key) || 0) + Math.abs(t.amount))
  }
  return [...map.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
}

/** Spending grouped by account (expenses only). */
export function spendingByAccount(txns, accounts) {
  const names = new Map(accounts.map((a) => [a.id, a.name]))
  const map = new Map()
  for (const t of txns) {
    if (isTransfer(t) || t.amount >= 0) continue
    map.set(t.accountId, (map.get(t.accountId) || 0) + Math.abs(t.amount))
  }
  return [...map.entries()]
    .map(([accountId, amount]) => ({ accountId, name: names.get(accountId) || 'Unknown', amount }))
    .sort((a, b) => b.amount - a.amount)
}

/** Income grouped by category. */
export function incomeByCategory(txns) {
  const map = new Map()
  for (const t of txns) {
    if (isTransfer(t) || t.amount <= 0) continue
    const key = t.category || 'Other Income'
    map.set(key, (map.get(key) || 0) + t.amount)
  }
  return [...map.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
}

/**
 * Monthly cash-flow trend for the last `count` months ending at `endKey`.
 * Returns [{month, income, expenses, net}] oldest→newest.
 */
export function monthlyTrend(txns, endKey, count = 6) {
  const [ey, em] = endKey.split('-').map(Number)
  const rows = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(ey, em - 1 - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const monthTx = inMonth(txns, key)
    rows.push({
      month: key,
      income: totalIncome(monthTx),
      expenses: totalExpenses(monthTx),
      net: netCashFlow(monthTx),
    })
  }
  return rows
}

/** All month keys present in the data, newest first. */
export function availableMonths(txns) {
  const set = new Set(txns.map((t) => monthKey(t.date)).filter(Boolean))
  return [...set].sort((a, b) => b.localeCompare(a))
}

/**
 * Generate plain-language, data-backed insights comparing this month to last.
 * Returns an array of {tone, text}. Never invents figures.
 */
export function buildInsights(txns, thisKey, prevKey, subscriptions = [], extras = {}) {
  const insights = []
  // Words follow the month being viewed: "this month" / "last month" only when it really is the
  // current month. Facts that are true only today are marked "Right now" when viewing another month.
  const now = extras.currentMonth || currentMonthKey()
  const isNow = thisKey === now
  const when = monthPhrase(thisKey, now)
  const thisName = formatMonth(thisKey)
  const prevLabel = previousMonthLabel(thisKey, now)
  const vsPrev = isNow ? prevLabel : `in ${prevLabel}`
  const you = isNow ? 'You' : 'Right now, you'
  const thisTx = inMonth(txns, thisKey)
  const prevTx = inMonth(txns, prevKey)
  if (thisTx.length === 0) return insights

  const thisByCat = new Map(spendingByCategory(thisTx).map((r) => [r.category, r.amount]))
  const prevByCat = new Map(spendingByCategory(prevTx).map((r) => [r.category, r.amount]))

  // Biggest category movements.
  const cats = new Set([...thisByCat.keys(), ...prevByCat.keys()])
  const moves = []
  for (const c of cats) {
    const now = thisByCat.get(c) || 0
    const before = prevByCat.get(c) || 0
    const diff = now - before
    if (Math.abs(diff) >= 50000) moves.push({ category: c, diff, now, before }) // ≥ ₱500
  }
  moves.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
  for (const m of moves.slice(0, 2)) {
    if (m.diff > 0) {
      insights.push({ tone: 'warn', text: `You spent ${formatPeso(m.diff)} more on ${m.category} than ${vsPrev}.` })
    } else {
      const pct = m.before > 0 ? Math.round((Math.abs(m.diff) / m.before) * 100) : 0
      const down = `Your ${m.category} spending went down${pct ? ` by ${pct}%` : ''}`
      insights.push({ tone: 'good', text: isNow ? `${down} this month — nice.` : `${down} in ${thisName}, compared with ${prevLabel}.` })
    }
  }

  // Savings rate.
  const rate = savingsRate(thisTx)
  if (totalIncome(thisTx) > 0) {
    if (rate >= 20) insights.push({ tone: 'good', text: `You saved ${rate}% of your income ${when}.${isNow ? ' Keep it up!' : ''}` })
    else if (rate < 0) insights.push({ tone: 'warn', text: `You spent more than you earned ${when}.${isNow ? ' Time to review your Money Out.' : ''}` })
    else insights.push({ tone: 'neutral', text: `Your savings rate ${when} ${isNow ? 'is' : 'was'} ${rate}%.` })
  }

  // Subscriptions.
  const confirmed = subscriptions.filter((s) => s.status === 'confirmed')
  if (confirmed.length > 0) {
    const monthly = totalMonthlyCost(confirmed)
    insights.push({ tone: 'neutral', text: `${you} have ${confirmed.length} recurring subscription payment${confirmed.length > 1 ? 's' : ''} totaling about ${formatPeso(Math.round(monthly))} a month.` })
  }

  // Insurance — what is actually billed this month, not an average.
  const policies = extras.policies || []
  if (policies.length > 0) {
    const due = Math.round(totalDueInMonth(policies, extras.month || currentMonthKey()))
    insights.push({ tone: 'neutral', text: `You have ${policies.length} insurance ${policies.length > 1 ? 'policies' : 'policy'} with ${due > 0 ? formatPeso(due) : 'nothing'} due ${when}.` })
  }

  // Loans and credit cards — loan installments plus what the cards currently owe.
  const activeLoans = (extras.loans || []).filter((l) => !isPaidOff(l))
  const cards = cardsOwing(extras.accounts, extras.txns)
  if (activeLoans.length > 0 || cards.count > 0) {
    const parts = []
    if (activeLoans.length > 0) parts.push(`${activeLoans.length} loan${activeLoans.length > 1 ? 's' : ''}`)
    if (cards.count > 0) parts.push(`${cards.count} credit card${cards.count > 1 ? 's' : ''}`)
    const due = Math.round(debtDueThisMonth({ loans: activeLoans, accounts: extras.accounts, txns: extras.txns }, extras.today ? { today: extras.today } : {}))
    insights.push({ tone: 'neutral', text: `${you} have ${parts.join(' and ')} with ${formatPeso(due)} due this month.` })
  }

  // Top spending category.
  const top = spendingByCategory(thisTx)[0]
  if (top) insights.push({ tone: 'neutral', text: `Your biggest expense ${when} ${isNow ? 'is' : 'was'} ${top.category} at ${formatPeso(top.amount)}.` })

  return insights
}
