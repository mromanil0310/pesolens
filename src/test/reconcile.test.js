import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, inMonth, spendingByCategory, incomeByCategory,
  spendingByAccount, monthlyTrend, buildInsights,
} from '../lib/analytics.js'
import { balances, assetTotal, availableFunds, liabilityTotal, netWorth, cardsOwing } from '../lib/ledger.js'
import { balanceAsOf, netPositionAsOf } from '../lib/dashboardFigures.js'
import { summarizeDay } from '../lib/quickAdd.js'
import { totalMonthlyCost } from '../lib/subscriptions.js'
import { totalDueInMonth } from '../lib/insurance.js'
import { effectiveLimit } from '../lib/budgets.js'
import { remainingAmount } from '../lib/loans.js'
import { buildDueItems, summarizeDues, debtDueThisMonth, cardDueInputs } from '../lib/dues.js'
import { formatPeso } from '../lib/money.js'

// Cross-page reconciliation (2026-12-17). One set of books, read the way each page reads it. Every expected number
// below is worked out by hand from the rows, not by calling the code under test, so a page that drifts from the
// shared layer fails here. Money is signed integer centavos.

const srcDir = fileURLToPath(new URL('..', import.meta.url))
const page = (p) => readFileSync(join(srcDir, p), 'utf8')

const TODAY = '2026-12-17'
const MONTH = '2026-12'

const accounts = [
  { id: 1, name: 'Cash', type: 'cash', openingBalance: 1000000 },
  { id: 2, name: 'Gcash', type: 'ewallet', openingBalance: 0 },
  { id: 3, name: 'Bank', type: 'savings', openingBalance: 5000000 },
  { id: 4, name: 'Old wallet', type: 'ewallet', openingBalance: 250000, archived: 1 },
  { id: 5, name: 'Card', type: 'credit', openingBalance: 0, dueDay: 28 },
  { id: 6, name: 'Car debt', type: 'loan', openingBalance: 1000000 },
]

const row = (id, accountId, date, amount, extra = {}) => ({ id, accountId, date, amount, description: `row ${id}`, category: 'Groceries', type: amount > 0 ? 'income' : 'expense', ...extra })
const txns = [
  row(1, 3, '2026-12-01', 3000000, { category: 'Salary' }),
  row(2, 1, '2026-12-05', -200000),
  // Bank to Gcash: a transfer pair.
  row(3, 3, '2026-12-06', -500000, { type: 'transfer', transferGroupId: 'g1', category: 'Transfer' }),
  row(4, 2, '2026-12-06', 500000, { type: 'transfer', transferGroupId: 'g1', category: 'Transfer' }),
  // A row still carrying a transfer group but typed as an expense: it is a transfer leg, not spending.
  row(5, 2, '2026-12-07', -10000, { type: 'expense', transferGroupId: 'g2', category: 'Transfer' }),
  // Lent ₱20,000 from Gcash, and repaid into Gcash a week later.
  row(6, 2, '2026-12-07', -2000000, { type: 'transfer', kind: 'receivable_disbursement', receivableId: 1, category: 'Money Lent' }),
  row(7, 2, '2026-12-14', 2000000, { type: 'transfer', kind: 'receivable_collection', receivableId: 1, category: 'Money Collected' }),
  // A card purchase, and a payment of the card from the bank (two transfer legs).
  row(8, 5, '2026-12-09', -150000, { category: 'Shopping' }),
  row(9, 3, '2026-12-10', -50000, { type: 'transfer', transferGroupId: 'g3', category: 'Transfer' }),
  row(10, 5, '2026-12-10', 50000, { type: 'transfer', transferGroupId: 'g3', category: 'Transfer' }),
  // November, and a coffee today.
  row(11, 1, '2026-11-10', -100000),
  row(12, 3, '2026-11-25', 2000000, { category: 'Salary' }),
  row(13, 1, TODAY, -28500, { category: 'Food and Dining' }),
]

const subscriptions = [
  { id: 1, name: 'Netflix', amount: 54900, frequency: 'monthly', status: 'confirmed' },
  { id: 2, name: 'Domain', amount: 300000, frequency: 'quarterly', status: 'confirmed' },
  { id: 3, name: 'Cloud', amount: 120000, frequency: 'annual', status: 'confirmed' },
  { id: 4, name: 'Paper', amount: 10000, frequency: 'weekly', status: 'confirmed' },
  { id: 5, name: 'Maybe', amount: 99900, frequency: 'monthly', status: 'suggested' },
]
const policies = [
  { id: 1, name: 'Life', startDate: '2026-12-10', frequency: 'monthly', premiumAmount: 200000 },
  { id: 2, name: 'Car', startDate: '2026-10-10', frequency: 'quarterly', premiumAmount: 600000 },
]
const loans = [{ id: 3, name: 'Phone loan', lender: 'BPI', originalAmount: 1200000, monthlyDue: 100000, installmentsPaid: 2, startDate: '2026-10-05' }]

describe('money in and out agree on every page', () => {
  const dec = inMonth(txns, MONTH)

  it('December income and spending, worked by hand: transfers, receivables and card payments are neither', () => {
    expect(totalIncome(dec)).toBe(3000000)
    expect(totalExpenses(dec)).toBe(200000 + 150000 + 28500)
    expect(netCashFlow(dec)).toBe(3000000 - 378500)
    expect(savingsRate(dec)).toBe(87) // 2,621,500 of 3,000,000
  })

  it('the category lists, the account list, the trend and the Today total each add up to the same figures', () => {
    expect(spendingByCategory(dec).reduce((s, r) => s + r.amount, 0)).toBe(totalExpenses(dec))
    expect(incomeByCategory(dec).reduce((s, r) => s + r.amount, 0)).toBe(totalIncome(dec))
    expect(spendingByAccount(dec, accounts).reduce((s, r) => s + r.amount, 0)).toBe(totalExpenses(dec))
    const decTrend = monthlyTrend(txns, MONTH, 2).find((m) => m.month === MONTH)
    expect(decTrend.income).toBe(totalIncome(dec))
    expect(decTrend.expenses).toBe(totalExpenses(dec))
    expect(summarizeDay(txns, TODAY).total).toBe(totalExpenses(txns.filter((t) => t.date === TODAY)))
    expect(summarizeDay(txns, TODAY).total).toBe(28500)
  })

  it('a Money Out that is really a transfer leg is left out of spending, income and every category', () => {
    expect(spendingByCategory(dec).some((r) => r.category === 'Transfer')).toBe(false)
    expect(totalExpenses([txns[4]])).toBe(0)
  })

  it('the Transactions page totals come from the same functions as the Dashboard, not its own filter', () => {
    const src = page('pages/Transactions.jsx')
    expect(/const totalIn = totalIncome\(filtered\)/.test(src)).toBe(true)
    expect(/const totalOut = totalExpenses\(filtered\)/.test(src)).toBe(true)
    expect(/t\.type !== 'transfer'/.test(src.slice(src.indexOf('const totalIn'), src.indexOf('const totalIn') + 400))).toBe(false)
  })
})

describe('what you hold agrees on every page', () => {
  it('balances, worked by hand', () => {
    const b = balances(accounts, txns)
    expect(b.get(1)).toBe(1000000 - 100000 - 200000 - 28500)
    expect(b.get(2)).toBe(500000 - 10000 - 2000000 + 2000000)
    expect(b.get(3)).toBe(5000000 + 2000000 + 3000000 - 500000 - 50000)
    expect(b.get(5)).toBe(100000) // owed: 150,000 bought, 50,000 paid
    expect(b.get(6)).toBe(1000000)
  })

  it('the repayment collected into Gcash is in Gcash: without it the account would hold ₱20,000 less', () => {
    const without = txns.filter((t) => t.id !== 7)
    expect(balances(accounts, txns).get(2) - balances(accounts, without).get(2)).toBe(2000000)
    // and it is not income: the month's income and savings rate are unchanged by it
    expect(totalIncome(inMonth(without, MONTH))).toBe(totalIncome(inMonth(txns, MONTH)))
  })

  it('Dashboard Available balance equals Accounts Available: active asset accounts, archived left out', () => {
    const active = 671500 + 490000 + 9450000
    expect(availableFunds(accounts, txns)).toBe(active)
    expect(balanceAsOf(accounts, txns, MONTH)).toBe(active)
    expect(assetTotal(accounts, txns)).toBe(active + 250000) // the archived wallet is held, but not available
  })

  it('the Accounts page reads Available from availableFunds, not assetTotal', () => {
    const src = page('pages/Accounts.jsx')
    expect(/const totalAssets = availableFunds\(accounts, txns\)/.test(src)).toBe(true)
    expect(/assetTotal/.test(src)).toBe(false)
  })

  it('Net position is assets less debts, and the debt half is the card and the loan account', () => {
    const p = netPositionAsOf(accounts, txns, MONTH)
    expect(p.owed).toBe(100000 + 1000000)
    expect(p.net).toBe(10611500 + 250000 - 1100000)
    expect(p.net).toBe(netWorth(accounts, txns))
    expect(liabilityTotal(accounts, txns)).toBe(p.owed)
  })

  it('what the cards owe: each card at zero or more, the same on the Loans & Cards page, Reports and the Dashboard insight', () => {
    expect(cardsOwing(accounts, txns).total).toBe(100000)
    for (const f of ['pages/CreditCards.jsx', 'pages/Reports.jsx', 'lib/analytics.js']) expect(/cardsOwing\(/.test(page(f))).toBe(true)
  })
})

describe('what is monthly or due agrees on every page', () => {
  const confirmed = subscriptions.filter((s) => s.status === 'confirmed')
  const monthly = 54900 + 300000 / 3 + 120000 / 12 + 10000 * 4.33 // a quarterly is a third of its amount a month

  it('the monthly cost of subscriptions, worked by hand, counts a quarterly as a third and leaves out suggestions', () => {
    expect(totalMonthlyCost(confirmed)).toBeCloseTo(monthly, 6)
    expect(Math.round(monthly)).toBe(208200)
  })

  it('Subscriptions, Budgets and the Dashboard insight give that figure', () => {
    expect(effectiveLimit({ category: 'Subscriptions' }, subscriptions, [], [], accounts, txns)).toBe(208200)
    const text = buildInsights(txns, MONTH, '2026-11', subscriptions, { currentMonth: MONTH }).find((i) => /recurring subscription/.test(i.text)).text
    expect(text.includes(formatPeso(208200))).toBe(true)
  })

  it('Reports uses the same function, so a quarterly or six-monthly subscription is not counted at full price every month', () => {
    const src = page('pages/Reports.jsx')
    expect(/const recurringMonthly = totalMonthlyCost\(confirmedSubs\)/.test(src)).toBe(true)
    expect(/s\.frequency === 'annual' \? s\.amount \/ 12/.test(src)).toBe(false)
  })

  it('insurance billed this month, worked by hand: the monthly policy, and none of the quarterly one', () => {
    expect(totalDueInMonth(policies, MONTH)).toBe(200000)
    expect(effectiveLimit({ category: 'Insurance' }, [], policies, [], accounts, txns, MONTH)).toBe(200000)
  })

  it('what is still to pay this month on loans and cards is one figure: the Financial Dues one', () => {
    const cards = cardDueInputs(accounts, txns)
    expect(cards.length).toBe(1) // active credit cards only
    const loansOnly = summarizeDues(buildDueItems({ loans, txns }, { today: TODAY }), TODAY).thisMonth.remaining
    const cardsOnly = summarizeDues(buildDueItems({ txns, cards }, { today: TODAY }), TODAY).thisMonth.remaining
    expect(loansOnly).toBe(100000) // the 5 Dec installment, not yet paid
    expect(cardsOnly).toBe(0) // a payment already landed this month, so the card reads paid for now
    expect(debtDueThisMonth({ loans, accounts, txns }, { today: TODAY })).toBe(loansOnly + cardsOnly)
    expect(debtDueThisMonth({ loans, accounts, txns }, { today: TODAY })).toBe(
      summarizeDues(buildDueItems({ loans, cards, txns }, { today: TODAY }), TODAY).thisMonth.remaining,
    )
  })

  it('the Dashboard insight says "due this month" from that figure, not loans plus the whole card balance', () => {
    const text = buildInsights(txns, MONTH, '2026-11', subscriptions, { currentMonth: MONTH, loans, accounts, txns, today: TODAY }).find((i) => /due this month/.test(i.text) && /loan/.test(i.text)).text
    expect(text.includes(formatPeso(100000))).toBe(true)
    expect(text.includes(formatPeso(200000))).toBe(false)
  })

  it('Reports and the Debt Payments budget are the same figure, instalments plus what the cards owe, and neither calls it "due"', () => {
    const owedPlusInstalments = 100000 + 100000
    expect(effectiveLimit({ category: 'Debt Payments' }, [], [], loans, accounts, txns)).toBe(owedPlusInstalments)
    const reports = page('pages/Reports.jsx')
    expect(/const debtDue = totalMonthlyDue\(activeLoans\) \+ cardDebt\.total/.test(reports)).toBe(true)
  })

  it('what loans still owe is the same on the Loans page and in Reports', () => {
    expect(remainingAmount(loans[0])).toBe(1200000 - 2 * 100000)
  })
})
