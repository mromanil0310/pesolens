import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildDueItems, cardDueInputs, dueNeedsAttention, attentionCount, KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_LOAN, KIND_CARD } from '../lib/dues.js'

// "Needs attention" on the four Financial Dues pages is about THIS MONTH: something overdue, or due this month and
// not paid yet. A due that is paid, or that falls in a later month, needs nothing from you today.

const TODAY = '2026-12-25'
const pay = (id, date, amount, extra) => ({ id, date, amount, type: 'expense', category: 'Insurance', description: 'payment', ...extra })

describe('dueNeedsAttention', () => {
  const item = (o) => ({ kind: KIND_LOAN, sourceId: 1, remaining: 100000, dueDate: '2026-12-28', ...o })

  it('is false when it is paid, whatever the date', () => {
    expect(dueNeedsAttention(item({ remaining: 0 }), TODAY)).toBe(false)
  })
  it('is true when it is overdue, or due later this month and unpaid', () => {
    expect(dueNeedsAttention(item({ dueDate: '2026-11-05' }), TODAY)).toBe(true)
    expect(dueNeedsAttention(item({ dueDate: '2026-12-05' }), TODAY)).toBe(true)
    expect(dueNeedsAttention(item({ dueDate: '2026-12-28' }), TODAY)).toBe(true)
    expect(dueNeedsAttention(item({ dueDate: TODAY }), TODAY)).toBe(true)
  })
  it('is false for a due that falls in a later month', () => {
    expect(dueNeedsAttention(item({ dueDate: '2027-01-05' }), TODAY)).toBe(false)
    expect(dueNeedsAttention(item({ dueDate: '2027-08-01' }), TODAY)).toBe(false)
  })
  it('is false for something with no date, except a card that owes (it has a balance and no day to wait for)', () => {
    expect(dueNeedsAttention(item({ dueDate: null }), TODAY)).toBe(false)
    expect(dueNeedsAttention(item({ dueDate: null, kind: KIND_CARD }), TODAY)).toBe(true)
  })
})

describe('attentionCount — counts items, not dues', () => {
  it('counts a policy once even if it has two unpaid dues', () => {
    const items = [
      { kind: KIND_INSURANCE, sourceId: 7, remaining: 1, dueDate: '2026-11-05' },
      { kind: KIND_INSURANCE, sourceId: 7, remaining: 1, dueDate: '2026-12-05' },
      { kind: KIND_INSURANCE, sourceId: 8, remaining: 1, dueDate: '2027-01-05' },
      { kind: KIND_LOAN, sourceId: 7, remaining: 1, dueDate: '2026-12-05' },
    ]
    expect(attentionCount(items, KIND_INSURANCE, TODAY)).toBe(1)
  })
})

describe('Needs attention — each kind, from its real rows', () => {
  it('insurance paid this month whose next premium is nearer than last one: nothing needs attention', () => {
    // Paid on the 5th; today is the 25th, so next month's 5th (11 days away) is nearer than this month's (20 days ago).
    const policy = { id: 1, name: 'Life', startDate: '2026-12-05', frequency: 'monthly', premiumAmount: 200000 }
    const txns = [pay(1, '2026-12-05', -200000, { insuranceId: 1, insuranceDue: '2026-12-05' })]
    const items = buildDueItems({ policies: [policy], txns }, { today: TODAY })
    expect(attentionCount(items, KIND_INSURANCE, TODAY)).toBe(0)
  })

  it('insurance with a premium still unpaid this month, or overdue, needs attention', () => {
    const policy = { id: 1, name: 'Life', startDate: '2026-06-05', frequency: 'monthly', premiumAmount: 200000 }
    expect(attentionCount(buildDueItems({ policies: [policy], txns: [] }, { today: TODAY }), KIND_INSURANCE, TODAY)).toBe(1)
  })

  it('a quarterly policy with no premium this month needs nothing this month', () => {
    const policy = { id: 2, name: 'Car', startDate: '2026-10-10', frequency: 'quarterly', premiumAmount: 600000 }
    const items = buildDueItems({ policies: [policy], txns: [pay(2, '2026-10-10', -600000, { insuranceId: 2, insuranceDue: '2026-10-10' })] }, { today: TODAY })
    expect(attentionCount(items, KIND_INSURANCE, TODAY)).toBe(0)
  })

  it('a yearly subscription due in eight months does not need attention now', () => {
    const sub = { id: 1, name: 'Cloud', merchantKey: 'cloud', amount: 120000, frequency: 'annual', nextDate: '2027-08-20', status: 'confirmed' }
    const items = buildDueItems({ subscriptions: [sub], txns: [] }, { today: TODAY })
    expect(attentionCount(items, KIND_SUBSCRIPTION, TODAY)).toBe(0)
  })

  it('a monthly subscription due on the 28th and not paid needs attention; once paid, it does not', () => {
    const sub = { id: 1, name: 'Netflix', merchantKey: 'netflix', amount: 54900, frequency: 'monthly', nextDate: '2026-12-28', status: 'confirmed', category: 'Subscriptions' }
    expect(attentionCount(buildDueItems({ subscriptions: [sub], txns: [] }, { today: TODAY }), KIND_SUBSCRIPTION, TODAY)).toBe(1)
    const paid = [pay(1, '2026-12-24', -54900, { subscriptionId: 1, category: 'Subscriptions' })]
    expect(attentionCount(buildDueItems({ subscriptions: [sub], txns: paid }, { today: TODAY }), KIND_SUBSCRIPTION, TODAY)).toBe(0)
  })

  it('a loan installment paid in full this month does not need attention; part paid does', () => {
    const loan = { id: 3, name: 'Phone', lender: 'BPI', originalAmount: 1200000, monthlyDue: 100000, installmentsPaid: 2, startDate: '2026-10-25' }
    const part = [{ id: 1, date: '2026-12-20', amount: -40000, type: 'expense', loanId: 3, dueFor: '2026-12-25', category: 'Debt Payments', description: 'p' }]
    expect(attentionCount(buildDueItems({ loans: [loan], txns: part }, { today: TODAY }), KIND_LOAN, TODAY)).toBe(1)
    const full = [{ ...part[0], amount: -100000 }]
    expect(attentionCount(buildDueItems({ loans: [loan], txns: full }, { today: TODAY }), KIND_LOAN, TODAY)).toBe(0)
  })

  it('a card paid this month does not need attention; one not paid yet does', () => {
    const accounts = [{ id: 5, name: 'Card', type: 'credit', openingBalance: 0, dueDay: 28 }]
    const owed = [{ id: 1, accountId: 5, date: '2026-12-02', amount: -300000, type: 'expense', category: 'Shopping', description: 'buy' }]
    const paid = [...owed, { id: 2, accountId: 5, date: '2026-12-10', amount: 100000, type: 'transfer', transferGroupId: 'g', category: 'Transfer', description: 'pay' }]
    const count = (txns) => attentionCount(buildDueItems({ txns, cards: cardDueInputs(accounts, txns) }, { today: TODAY }), KIND_CARD, TODAY)
    expect(count(owed)).toBe(1)
    expect(count(paid)).toBe(0)
  })
})

describe('Needs attention — on the pages', () => {
  const src = (p) => readFileSync(join(fileURLToPath(new URL('..', import.meta.url)), p), 'utf8')
  it('Subscriptions, Insurance, Loans and Credit Cards count it with attentionCount, one rule', () => {
    for (const [file, kind] of [['Subscriptions', 'KIND_SUBSCRIPTION'], ['Insurance', 'KIND_INSURANCE'], ['Loans', 'KIND_LOAN'], ['CreditCards', 'KIND_CARD']]) {
      expect(new RegExp(`attentionCount\\([^)]*${kind}`).test(src(`pages/${file}.jsx`))).toBe(true)
    }
  })
})
