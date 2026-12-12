// quickAdd.js — pure logic for Mobile Mode: turning a Quick Add form into a
// transaction record, and summarising one day. No database access here.

import { toCentavos } from './money.js'
import { TRANSFER_CATEGORY, UNCATEGORIZED } from './categories.js'
import { suggestCategory } from './categorize.js'

/** Shortcut buttons → existing categories, so phone and computer agree. */
export const QUICK_CATEGORIES = [
  { id: 'fare', label: 'Fare', category: 'Transportation' },
  { id: 'meals', label: 'Meals', category: 'Food and Dining' },
  { id: 'snacks', label: 'Snacks', category: 'Food and Dining', note: 'Snacks' },
  { id: 'groceries', label: 'Groceries', category: 'Groceries' },
  { id: 'shopping', label: 'Shopping', category: 'Shopping' },
  { id: 'bills', label: 'Bills', category: 'Utilities' },
  { id: 'others', label: 'Others', category: 'Other Expenses' },
]

export const QUICK_SOURCE = 'Quick Add'

const isQuickExpense = (t) => t.importSource === QUICK_SOURCE && t.type === 'expense' && t.amount < 0 && !t.isDailyTotal && !t.transferGroupId

/**
 * Amounts (centavos) you keep spending in one category — up to three that were
 * entered at least twice, most common first, ties by most recent. Built only from
 * the user's own Quick Add entries on this device; nothing is assumed.
 */
export function frequentAmounts(txns, category, { max = 3, minUses = 2 } = {}) {
  if (!category) return []
  const seen = new Map()
  for (const t of txns || []) {
    if (!isQuickExpense(t) || t.category !== category) continue
    const cents = Math.abs(t.amount)
    const entry = seen.get(cents) || { cents, uses: 0, last: '' }
    entry.uses++
    if ((t.date || '') > entry.last) entry.last = t.date || ''
    seen.set(cents, entry)
  }
  return [...seen.values()]
    .filter((e) => e.uses >= minUses)
    .sort((a, b) => b.uses - a.uses || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) || b.cents - a.cents)
    .slice(0, max)
    .map((e) => e.cents)
}

/** Whether "add to that day's total" was on the last time this category was saved. */
export function dayTotalChoice(prefs, shortcutId) {
  return Boolean(shortcutId && prefs?.dayTotal?.[shortcutId])
}

/**
 * Which category chip fits what was typed ("Jollibee" → Meals)? Uses the same
 * rules as statement import, the user's own corrections first. Returns the chip
 * id, or '' when nothing is recognised or the category has no chip.
 */
export function suggestShortcut(text, userRules = []) {
  const typed = String(text || '').trim()
  if (!typed) return ''
  const { category, source } = suggestCategory({ description: typed, amount: -1 }, userRules)
  if (source === 'none') return ''
  return QUICK_CATEGORIES.find((c) => c.category === category)?.id || ''
}

/**
 * @returns {{error:string}|{record:object}} a record ready to insert, without
 * `dedupeHash` (the database layer adds it).
 */
export function buildQuickEntry({
  amount, type = 'expense', category, label = '', accountId, date,
  description = '', merchant = '', notes = '', isDailyTotal = false, now = Date.now(),
}) {
  const cents = Math.abs(toCentavos(amount))
  if (cents <= 0) return { error: 'Enter an amount.' }
  if (!accountId) return { error: 'Choose an account.' }
  if (!date) return { error: 'Pick a date.' }

  const signed = type === 'income' ? cents : -cents
  const cat = category || UNCATEGORIZED
  const text = description.trim() || merchant.trim() || (isDailyTotal ? `${label || cat} (day total)` : label || cat)
  return {
    record: {
      accountId: Number(accountId), date, postingDate: date,
      amount: signed, originalAmount: signed,
      type: type === 'income' ? 'income' : 'expense',
      category: cat,
      description: text, originalDescription: text,
      merchant: merchant.trim(), notes: notes.trim(),
      currency: 'PHP', reference: '', importSource: QUICK_SOURCE, importBatchId: null,
      transferGroupId: null, reviewed: 1, isSample: 0, createdAt: now,
      ...(isDailyTotal ? { isDailyTotal: 1 } : {}),
    },
  }
}

/**
 * The running "day total" row a new amount should be added into, if any.
 * A row already sent to another device is never changed: that device would not
 * receive the change, so a new total is started instead.
 */
export function findDailyTotal(txns, { date, accountId, category, type = 'expense' }) {
  return (txns || []).find((t) =>
    t.isDailyTotal && !t.exportedAt && !t.sourceDeviceId &&
    t.date === date && t.accountId === Number(accountId) && t.category === category && t.type === type
  ) || null
}

const isTransfer = (t) => t.type === 'transfer' || Boolean(t.transferGroupId) || t.category === TRANSFER_CATEGORY

/** What was spent on one day, on this device. Transfers are never spending. */
export function summarizeDay(txns, date) {
  const day = (txns || []).filter((t) => t.date === date)
  const expenses = day.filter((t) => !isTransfer(t) && t.amount < 0)
  const byCategory = new Map()
  for (const t of expenses) {
    byCategory.set(t.category, (byCategory.get(t.category) || 0) - t.amount)
  }
  return {
    total: expenses.reduce((sum, t) => sum - t.amount, 0),
    count: expenses.length,
    categories: [...byCategory].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    entries: [...day].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
  }
}
