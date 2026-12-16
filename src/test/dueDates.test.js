// dueDates.test.js — Financial Dues shows the due date for every kind of due: subscriptions, insurance, loans and
// credit cards. Before, a part-paid due ("Part paid · ₱550 left") and the by-type cards showed no date at all, and an
// upcoming due showed it only inside the status badge. Now every card has a "Due <date>" line in the same place, and
// each by-type card says when its next one falls.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { nextDueByKind, KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_LOAN, KIND_CARD } from '../lib/dues.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const dues = read('../pages/Dues.jsx')
const dueBits = read('../components/DueBits.jsx')

const TODAY = '2026-12-15'
const item = (kind, dueDate, extra = {}) => ({ key: `${kind}-${dueDate}`, kind, name: kind, dueDate, amount: 100000, paid: 0, remaining: 100000, status: 'upcoming', payments: [], ...extra })

describe('nextDueByKind — when the next one of each kind falls', () => {
  it('is the earliest date still owed, per kind', () => {
    const items = [item(KIND_INSURANCE, '2027-01-10'), item(KIND_INSURANCE, '2026-12-20'), item(KIND_LOAN, '2026-12-28')]
    const next = nextDueByKind(items, TODAY)
    expect(next[KIND_INSURANCE]).toEqual({ date: '2026-12-20', overdue: false })
    expect(next[KIND_LOAN]).toEqual({ date: '2026-12-28', overdue: false })
  })

  it('a kind with nothing owed has none', () => {
    const next = nextDueByKind([item(KIND_LOAN, '2026-12-28')], TODAY)
    expect(next[KIND_SUBSCRIPTION]).toBe(null)
    expect(next[KIND_CARD]).toBe(null)
  })

  it('an overdue due comes first and is flagged', () => {
    const items = [item(KIND_SUBSCRIPTION, '2027-01-05'), item(KIND_SUBSCRIPTION, '2026-12-01', { status: 'overdue' })]
    expect(nextDueByKind(items, TODAY)[KIND_SUBSCRIPTION]).toEqual({ date: '2026-12-01', overdue: true })
  })

  it('ignores a due already paid, and one with no date', () => {
    const items = [
      item(KIND_CARD, '2026-12-18', { status: 'paid', paid: 100000, remaining: 0 }),
      item(KIND_CARD, null),
      item(KIND_CARD, '2027-01-12'),
    ]
    expect(nextDueByKind(items, TODAY)[KIND_CARD]).toEqual({ date: '2027-01-12', overdue: false })
  })

  it('a part-paid due still counts: it is still owed', () => {
    const items = [item(KIND_INSURANCE, '2026-12-20', { status: 'partial', paid: 30000, remaining: 70000 })]
    expect(nextDueByKind(items, TODAY)[KIND_INSURANCE]).toEqual({ date: '2026-12-20', overdue: false })
  })

  it('handles empty and missing input, and does not change what it is given', () => {
    const empty = nextDueByKind([], TODAY)
    for (const k of [KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_LOAN, KIND_CARD]) expect(empty[k]).toBe(null)
    expect(nextDueByKind(null, TODAY)[KIND_LOAN]).toBe(null)
    const items = [item(KIND_LOAN, '2026-12-28')]
    const before = JSON.stringify(items)
    nextDueByKind(items, TODAY)
    expect(JSON.stringify(items)).toBe(before)
  })
})

describe('the Financial Dues page shows the dates', () => {
  it('every dated card carries a "Due <date>" line, whatever its status', () => {
    expect(dues.includes('Due ${formatDate(i.dueDate)}')).toBe(true)
  })

  it('the status badge there no longer repeats the date, since the line above says it', () => {
    expect(dues.includes('<DueBadge item={i} showDate={false}')).toBe(true)
    expect(/function DueBadge\(\{ item, showDate = true \}\)/.test(dueBits)).toBe(true)
  })

  it('the other pages keep the badge with its date', () => {
    for (const rel of ['../pages/Subscriptions.jsx', '../pages/Insurance.jsx', '../pages/Loans.jsx', '../pages/CreditCards.jsx']) {
      expect(read(rel).includes('showDate={false}')).toBe(false)
    }
  })

  it('each by-type card says when its next one falls, or that it is overdue', () => {
    expect(dues.includes('nextDueByKind(')).toBe(true)
    expect(dues.includes('Next due')).toBe(true)
    expect(dues.includes('Overdue since')).toBe(true)
  })
})
