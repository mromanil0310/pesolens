import { describe, it, expect } from '../testkit/expect.js'
import {
  KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN, KIND_LABEL,
  cardDueItem, buildDueItems, summarizeDues, calendarGroups,
} from '../lib/dues.js'

const TODAY = '2026-12-15'

const sub = { id: 1, name: 'Netflix', merchantKey: 'netflix', amount: 54900, frequency: 'monthly', nextDate: '2026-12-20', status: 'confirmed', accountId: 1, category: 'Subscriptions' }
const policy = { id: 2, name: 'Sun Life', startDate: '2026-12-10', frequency: 'monthly', premiumAmount: 200000, accountId: 1, type: 'life' }
const loan = { id: 3, name: 'Car loan', lender: 'BPI', originalAmount: 1200000, monthlyDue: 100000, installmentsPaid: 2, startDate: '2026-10-05', accountId: 1 }
const card = { id: 9, name: 'BPI Credit Card', type: 'credit', dueDay: 28 }

describe('cardDueItem', () => {
  it('is null when nothing is owed on the card', () => {
    expect(cardDueItem(card, 0, [], { today: TODAY })).toBeNull()
  })

  it('without a statement, owes what the card owes now and follows the existing paid/due rule', () => {
    const item = cardDueItem(card, 500000, [], { today: TODAY })
    expect(item.kind).toBe(KIND_CARD)
    expect(item.dueDate).toBe('2026-12-28')
    expect(item.amount).toBe(500000)
    expect(item.remaining).toBe(500000)
    expect(item.status).toBe('upcoming')
  })

  it('without a statement, a payment already made this month counts the card as paid for now', () => {
    const item = cardDueItem(card, 200000, [{ date: '2026-12-05', amount: 300000, type: 'transfer' }], { today: TODAY })
    expect(item.status).toBe('paid')
    expect(item.remaining).toBe(0)
  })

  it('without a statement, a card past its due day and unpaid is overdue', () => {
    const item = cardDueItem({ ...card, dueDay: 10 }, 500000, [], { today: TODAY })
    expect(item.status).toBe('overdue')
    expect(item.dueDate).toBe('2026-12-10')
  })

  const withStatement = { ...card, statementDate: '2026-12-01', statementBalance: 800000, minimumDue: 40000 }

  it('with a statement, owes the statement balance and shows the minimum', () => {
    const item = cardDueItem(withStatement, 950000, [], { today: TODAY })
    expect(item.amount).toBe(800000)
    expect(item.minimumDue).toBe(40000)
    expect(item.remaining).toBe(800000)
  })

  it('with a statement, payments since the statement date reduce what is due', () => {
    const txns = [{ id: 1, date: '2026-12-08', amount: 300000, type: 'transfer' }]
    const item = cardDueItem(withStatement, 650000, txns, { today: TODAY })
    expect(item.paid).toBe(300000)
    expect(item.remaining).toBe(500000)
    expect(item.status).toBe('partial')
    expect(item.payments.length).toBe(1)
  })

  it('with a statement, a payment from before it was issued does not count', () => {
    const txns = [{ id: 1, date: '2026-11-20', amount: 300000, type: 'transfer' }]
    expect(cardDueItem(withStatement, 650000, txns, { today: TODAY }).paid).toBe(0)
  })

  it('with a statement, a refund is not a payment', () => {
    const txns = [{ id: 1, date: '2026-12-08', amount: 90000, type: 'income', description: 'LAZADA REFUND' }]
    expect(cardDueItem(withStatement, 860000, txns, { today: TODAY }).paid).toBe(0)
  })

  it('with a statement, paying all of it is paid', () => {
    const txns = [{ id: 1, date: '2026-12-08', amount: 800000, type: 'transfer' }]
    expect(cardDueItem(withStatement, 150000, txns, { today: TODAY }).status).toBe('paid')
  })
})

describe('buildDueItems — one list across every kind of due', () => {
  const input = { subscriptions: [sub], policies: [policy], loans: [loan], cards: [{ account: card, balance: 500000, txns: [] }], txns: [] }

  it('includes one item per obligation, each tagged with its kind', () => {
    const items = buildDueItems(input, { today: TODAY })
    const kinds = items.map((i) => i.kind)
    expect(kinds).toContain(KIND_SUBSCRIPTION)
    expect(kinds).toContain(KIND_INSURANCE)
    expect(kinds).toContain(KIND_LOAN)
    expect(kinds).toContain(KIND_CARD)
  })

  it('every item has a name, a due date, an amount, what is paid and what is left', () => {
    for (const i of buildDueItems(input, { today: TODAY })) {
      expect(typeof i.name).toBe('string')
      expect(/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate)).toBe(true)
      expect(Number.isInteger(i.amount)).toBe(true)
      expect(Number.isInteger(i.paid)).toBe(true)
      expect(Number.isInteger(i.remaining)).toBe(true)
    }
  })

  it('is sorted by due date, soonest first', () => {
    const dates = buildDueItems(input, { today: TODAY }).map((i) => i.dueDate)
    expect([...dates].sort()).toEqual(dates)
  })

  it('leaves out a subscription that is not confirmed, a paid-off loan and a card that owes nothing', () => {
    const items = buildDueItems({
      subscriptions: [{ ...sub, status: 'dismissed' }], policies: [], loans: [{ ...loan, installmentsPaid: 12 }],
      cards: [{ account: card, balance: 0, txns: [] }], txns: [],
    }, { today: TODAY })
    expect(items).toEqual([])
  })

  it('leaves out insurance dues that are paid and a policy with no dues in the window', () => {
    const ended = { ...policy, startDate: '2024-01-01', endDate: '2024-06-01' }
    const items = buildDueItems({ subscriptions: [], policies: [ended], loans: [], cards: [], txns: [] }, { today: TODAY })
    expect(items).toEqual([])
  })

  it('has stable, unique keys so a list can be rendered', () => {
    const items = buildDueItems(input, { today: TODAY })
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length)
  })

  it('does not change what it is given', () => {
    const copy = JSON.parse(JSON.stringify(input))
    buildDueItems(input, { today: TODAY })
    expect(input).toEqual(copy)
  })

  it('handles missing lists as empty', () => {
    expect(buildDueItems({}, { today: TODAY })).toEqual([])
  })
})

describe('summarizeDues', () => {
  const item = (over) => ({ key: Math.random().toString(), kind: KIND_SUBSCRIPTION, name: 'x', dueDate: '2026-12-20', amount: 100000, paid: 0, remaining: 100000, status: 'upcoming', ...over })

  it('splits what is still owed into overdue and upcoming', () => {
    const s = summarizeDues([
      item({ dueDate: '2026-12-10', status: 'overdue' }),
      item({ dueDate: '2026-12-20', status: 'upcoming' }),
      item({ dueDate: '2027-01-05', status: 'upcoming', amount: 50000, remaining: 50000 }),
    ], TODAY)
    expect(s.overdue).toEqual({ count: 1, amount: 100000 })
    expect(s.upcoming).toEqual({ count: 2, amount: 150000 })
  })

  it('counts only what is left on a part-paid due', () => {
    const s = summarizeDues([item({ dueDate: '2026-12-10', status: 'overdue', paid: 40000, remaining: 60000 })], TODAY)
    expect(s.overdue.amount).toBe(60000)
  })

  it('leaves paid dues out of overdue and upcoming', () => {
    const s = summarizeDues([item({ status: 'paid', paid: 100000, remaining: 0 })], TODAY)
    expect(s.overdue).toEqual({ count: 0, amount: 0 })
    expect(s.upcoming).toEqual({ count: 0, amount: 0 })
  })

  it('due this month shows the month total, what is paid and what is left', () => {
    const s = summarizeDues([
      item({ dueDate: '2026-12-10', status: 'overdue', paid: 25000, remaining: 75000 }),
      item({ dueDate: '2026-12-20', status: 'upcoming' }),
      item({ dueDate: '2026-12-02', status: 'paid', paid: 100000, remaining: 0 }),
      item({ dueDate: '2027-01-05', status: 'upcoming' }),
    ], TODAY)
    expect(s.thisMonth).toEqual({ count: 3, total: 300000, paid: 125000, remaining: 175000 })
  })

  it('outstanding is overdue plus this month, counting a this-month overdue due only once', () => {
    const s = summarizeDues([
      item({ dueDate: '2026-11-20', status: 'overdue' }),                   // overdue, earlier month
      item({ dueDate: '2026-12-10', status: 'overdue', remaining: 75000, paid: 25000 }), // overdue AND this month
      item({ dueDate: '2026-12-20', status: 'upcoming' }),                  // this month
      item({ dueDate: '2027-01-05', status: 'upcoming' }),                  // later: not outstanding yet
    ], TODAY)
    expect(s.outstanding).toBe(100000 + 75000 + 100000)
  })

  it('breaks the amount still owed down by kind', () => {
    const s = summarizeDues([
      item({ kind: KIND_SUBSCRIPTION }),
      item({ kind: KIND_CARD, remaining: 500000, amount: 500000 }),
      item({ kind: KIND_CARD, remaining: 100000 }),
    ], TODAY)
    expect(s.byKind[KIND_CARD]).toEqual({ count: 2, amount: 600000 })
    expect(s.byKind[KIND_SUBSCRIPTION]).toEqual({ count: 1, amount: 100000 })
    expect(s.byKind[KIND_LOAN]).toEqual({ count: 0, amount: 0 })
    expect(s.byKind[KIND_INSURANCE]).toEqual({ count: 0, amount: 0 })
  })

  it('is all zeros for nothing, never NaN', () => {
    const s = summarizeDues([], TODAY)
    expect(s.overdue).toEqual({ count: 0, amount: 0 })
    expect(s.upcoming).toEqual({ count: 0, amount: 0 })
    expect(s.thisMonth).toEqual({ count: 0, total: 0, paid: 0, remaining: 0 })
    expect(s.outstanding).toBe(0)
  })

  it('works for a different month than today', () => {
    const s = summarizeDues([item({ dueDate: '2026-12-20' }), item({ dueDate: '2027-01-05', amount: 50000, remaining: 50000 })], '2027-01-02')
    expect(s.thisMonth.total).toBe(50000)
  })
})

describe('calendarGroups', () => {
  const item = (dueDate, over = {}) => ({ key: dueDate + (over.name || ''), kind: KIND_SUBSCRIPTION, name: 'x', dueDate, amount: 1000, paid: 0, remaining: 1000, status: 'upcoming', ...over })

  it('groups dues by day, in date order, inside the window', () => {
    const groups = calendarGroups([item('2026-12-28'), item('2026-12-20', { name: 'a' }), item('2026-12-20', { name: 'b' }), item('2027-03-01')], { from: '2026-12-15', to: '2027-01-31' })
    expect(groups.map((g) => g.date)).toEqual(['2026-12-20', '2026-12-28'])
    expect(groups[0].items.length).toBe(2)
  })

  it('includes overdue dues from before the window start, grouped as they are', () => {
    const groups = calendarGroups([item('2026-12-10', { status: 'overdue' })], { from: '2026-12-15', to: '2027-01-31' })
    expect(groups.length).toBe(1)
    expect(groups[0].overdue).toBe(true)
  })

  it('leaves paid dues out', () => {
    expect(calendarGroups([item('2026-12-20', { status: 'paid', remaining: 0, paid: 1000 })], { from: '2026-12-15', to: '2027-01-31' })).toEqual([])
  })
})

describe('KIND_LABEL', () => {
  it('uses plain names, with loans you owe called Loans you owe', () => {
    expect(KIND_LABEL[KIND_LOAN]).toBe('Loans you owe')
    expect(KIND_LABEL[KIND_CARD]).toBe('Credit cards')
    expect(KIND_LABEL[KIND_SUBSCRIPTION]).toBe('Subscriptions')
    expect(KIND_LABEL[KIND_INSURANCE]).toBe('Insurance')
  })
})
