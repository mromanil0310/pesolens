// quickAdd.js — pure logic for Mobile Mode: turning a Quick Add form into a
// transaction record, and summarising one day. No database access here.

import { toCentavos } from './money.js'
import { TRANSFER_CATEGORY, UNCATEGORIZED } from './categories.js'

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
