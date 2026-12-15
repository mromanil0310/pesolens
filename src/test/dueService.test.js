// dueService.test.js — runs the REAL due-payment service against fake-indexeddb. What is proven here (a payment
// is an actual transaction, a partial payment never marks a due paid, a card payment is a transfer and not a new
// expense, nothing half-saves) is a property of real Dexie transactions and the real ledger, not of mocks.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { recordDuePayment, DueError } from '../db/dueService.js'
import { deleteTransaction, deleteAccountWithTransactions } from '../db/transferService.js'
import { loadDerivedLoans } from '../db/loanService.js'
import { accountBalance, availableFunds, cardsOwing } from '../lib/ledger.js'
import { totalExpenses, totalIncome } from '../lib/analytics.js'
import { subscriptionDue } from '../lib/subscriptions.js'
import { policyDueSchedule } from '../lib/insurance.js'
import { remainingAmount, loanDue, nextDueDate } from '../lib/loans.js'
import { cardDueItem } from '../lib/dues.js'

afterEach(async () => { await deleteAllData() })

const addAccount = (data) => db.accounts.add({ institution: '', isSample: 0, archived: 0, openingBalance: 0, ...data })
const balanceOf = async (id) => {
  const a = await db.accounts.get(id)
  return accountBalance(a, await db.transactions.where('accountId').equals(id).toArray())
}
const rejects = async (fn, text) => {
  let err = null
  try { await fn() } catch (e) { err = e }
  expect(err instanceof DueError).toBe(true)
  if (text) expect(err.message.toLowerCase().includes(text)).toBe(true)
}
const txnCount = () => db.transactions.count()

async function world() {
  const bank = await addAccount({ name: 'BDO', type: 'savings', openingBalance: 10000000 })
  const subId = await db.subscriptions.add({ name: 'Claude', merchantKey: 'manual-claude', amount: 150000, frequency: 'monthly', nextDate: '2026-12-26', status: 'confirmed', accountId: bank, category: 'Subscriptions', isSample: 0 })
  const policyId = await db.insurancePolicies.add({ name: 'Sun Life', type: 'life', startDate: '2026-12-01', frequency: 'monthly', premiumAmount: 200000, accountId: bank, isSample: 0 })
  const loanId = await db.loans.add({ name: 'Car loan', lender: 'BPI', originalAmount: 1200000, monthlyDue: 100000, paidBeforeTracking: 2, startDate: '2026-10-05', endDate: '2027-10-05', accountId: bank, isSample: 0 })
  const cardId = await addAccount({ name: 'BPI Card', type: 'credit', openingBalance: 800000, dueDay: 28 })
  return { bank, subId, policyId, loanId, cardId }
}

describe('subscription payments', () => {
  it('a payment is a real money-out transaction against the due, and the balance follows it', async () => {
    const { bank, subId } = await world()
    const { transactionIds } = await recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 150000, date: '2026-12-10', accountId: bank })
    const t = await db.transactions.get(transactionIds[0])
    expect(t.amount).toBe(-150000)
    expect(t.subscriptionId).toBe(subId)
    expect(t.dueFor).toBe('2026-12-26')
    expect(t.kind).toBe('due_payment')
    expect(t.type).toBe('expense')
    expect(await balanceOf(bank)).toBe(10000000 - 150000)
  })

  it('a part payment leaves the subscription partial; the rest completes it', async () => {
    const { bank, subId } = await world()
    await recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 50000, date: '2026-12-10', accountId: bank })
    const sub = await db.subscriptions.get(subId)
    let due = subscriptionDue(sub, await db.transactions.toArray(), { today: '2026-12-10' })
    expect(due.status).toBe('partial')
    expect(due.remaining).toBe(100000)
    await recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 100000, date: '2026-12-11', accountId: bank })
    due = subscriptionDue(sub, await db.transactions.toArray(), { today: '2026-12-11' })
    expect(due.status).toBe('paid')
  })
})

describe('insurance payments', () => {
  it('carries the policy and the due it pays, and two parts add up to paid', async () => {
    const { bank, policyId } = await world()
    await recordDuePayment({ kind: 'insurance', sourceId: policyId, dueDate: '2026-12-01', amount: 80000, date: '2026-12-02', accountId: bank })
    const policy = await db.insurancePolicies.get(policyId)
    let [d] = policyDueSchedule(policy, await db.transactions.toArray(), { today: '2026-12-15' }).filter((x) => x.dueDate === '2026-12-01')
    expect(d.status).toBe('overdue')
    expect(d.remaining).toBe(120000)
    await recordDuePayment({ kind: 'insurance', sourceId: policyId, dueDate: '2026-12-01', amount: 120000, date: '2026-12-05', accountId: bank })
    ;[d] = policyDueSchedule(policy, await db.transactions.toArray(), { today: '2026-12-15' }).filter((x) => x.dueDate === '2026-12-01')
    expect(d.status).toBe('paid')
    const rows = await db.transactions.toArray()
    expect(rows.every((t) => t.insuranceId === policyId && t.insuranceDue === '2026-12-01' && t.category === 'Insurance')).toBe(true)
  })
})

describe('loan payments', () => {
  const loanTxns = () => db.transactions.filter((t) => t.loanId != null).toArray()
  // What every page reads: the loan with its installments paid worked out from the payments recorded against it.
  const loanOf = async (id) => (await loadDerivedLoans()).find((l) => l.id === id)

  it('a part payment does not count the installment as paid, and the remaining balance does not move', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 40000, date: '2026-12-06', accountId: bank })
    const loan = await loanOf(loanId)
    expect(loan.installmentsPaid).toBe(2)
    expect(remainingAmount(loan)).toBe(1000000)
    const due = loanDue(loan, await loanTxns(), { today: '2026-12-15' })
    expect(due.paid).toBe(40000)
    expect(due.remaining).toBe(60000)
  })

  it('the payment that completes the installment counts one more installment paid, exactly once', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 40000, date: '2026-12-06', accountId: bank })
    const r = await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 60000, date: '2026-12-07', accountId: bank })
    expect(r.completed).toBe(true)
    let loan = await loanOf(loanId)
    expect(loan.installmentsPaid).toBe(3)
    expect(nextDueDate(loan)).toBe('2027-01-05')
    expect(remainingAmount(loan)).toBe(900000)
    // A further payment against the next installment starts that one fresh.
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2027-01-05', amount: 10000, date: '2026-12-20', accountId: bank })
    loan = await loanOf(loanId)
    expect(loan.installmentsPaid).toBe(3)
  })

  it('never writes a counter into the stored loan: the payments are the record', async () => {
    const { bank, loanId } = await world()
    const before = JSON.stringify(await db.loans.get(loanId))
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank })
    expect(JSON.stringify(await db.loans.get(loanId))).toBe(before)
  })

  it('paying more than the installment (interest folded in) still counts one installment, as before', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 120000, date: '2026-12-06', accountId: bank })
    expect((await loanOf(loanId)).installmentsPaid).toBe(3)
  })

  it('refuses a payment for an installment that is not the next one, and writes nothing', async () => {
    const { bank, loanId } = await world()
    const before = await txnCount()
    await rejects(() => recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2027-03-05', amount: 100000, date: '2026-12-06', accountId: bank }), 'next installment')
    expect(await txnCount()).toBe(before)
  })

  it('after an installment is paid, paying it again is refused as not the next one', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank })
    await rejects(() => recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-07', accountId: bank }), 'next installment')
  })

  it('a loan with no first due date can still be paid: part, then the rest completes the installment', async () => {
    const { bank } = await world()
    const id = await db.loans.add({ name: 'Salary loan', originalAmount: 600000, monthlyDue: 100000, paidBeforeTracking: 2, accountId: bank, isSample: 0 })
    await recordDuePayment({ kind: 'loan', sourceId: id, dueDate: '2026-12-15', amount: 30000, date: '2026-12-15', accountId: bank })
    expect((await loanOf(id)).installmentsPaid).toBe(2)
    const r = await recordDuePayment({ kind: 'loan', sourceId: id, dueDate: '2026-12-15', amount: 70000, date: '2026-12-16', accountId: bank })
    expect(r.completed).toBe(true)
    expect((await loanOf(id)).installmentsPaid).toBe(3)
    const rows = await db.transactions.filter((t) => t.loanId === id).toArray()
    expect(rows.every((t) => t.dueFor === '#3')).toBe(true)
  })

  it('refuses a payment on a loan that is already paid off', async () => {
    const { bank, loanId } = await world()
    await db.loans.update(loanId, { paidBeforeTracking: 12 })
    await rejects(() => recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank }), 'paid off')
  })

  it('deleting the payment that completed an installment takes it back, because the count follows the payments', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank })
    expect((await loanOf(loanId)).installmentsPaid).toBe(3)
    const [t] = await loanTxns()
    await deleteTransaction(t)
    expect((await loanOf(loanId)).installmentsPaid).toBe(2)
  })

  it('deleting only a part payment leaves the installments paid alone', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 40000, date: '2026-12-06', accountId: bank })
    const [t] = await loanTxns()
    await deleteTransaction(t)
    expect((await loanOf(loanId)).installmentsPaid).toBe(2)
  })

  it('deleting one of two parts that together completed it takes the installment back; the other alone is still part paid', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 40000, date: '2026-12-06', accountId: bank })
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 60000, date: '2026-12-07', accountId: bank })
    expect((await loanOf(loanId)).installmentsPaid).toBe(3)
    const rows = await loanTxns()
    await deleteTransaction(rows.find((t) => t.amount === -60000))
    expect((await loanOf(loanId)).installmentsPaid).toBe(2)
  })

  it('a payment recorded before this change (no due date on it) still takes its month back when deleted', async () => {
    const { bank, loanId } = await world()
    // The stored counter said 3 and one of those three was this recorded payment, so 2 were paid before tracking.
    await db.loans.update(loanId, { paidBeforeTracking: 2 })
    const id = await db.transactions.add({ date: '2026-11-06', amount: -100000, accountId: bank, type: 'expense', category: 'Debt Payments', description: 'Car loan installment', loanId, isSample: 0 })
    expect((await loanOf(loanId)).installmentsPaid).toBe(3)
    await deleteTransaction(await db.transactions.get(id))
    expect((await loanOf(loanId)).installmentsPaid).toBe(2)
  })

  it('deleting a whole account that paid the installments takes them back too: the history is gone', async () => {
    const { bank, loanId } = await world()
    await recordDuePayment({ kind: 'loan', sourceId: loanId, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank })
    expect((await loanOf(loanId)).installmentsPaid).toBe(3)
    await deleteAccountWithTransactions(bank)
    expect((await loanOf(loanId)).installmentsPaid).toBe(2)
  })

  it('a loan row saved by the old version (a months-paid counter, no frozen number) is fixed up by its first payment, without losing months', async () => {
    const { bank } = await world()
    const id = await db.loans.add({ name: 'Old loan', originalAmount: 1200000, monthlyDue: 100000, monthsPaid: 4, startDate: '2026-08-05', endDate: '2027-07-05', accountId: bank, isSample: 0 })
    expect((await loanOf(id)).installmentsPaid).toBe(4)
    await recordDuePayment({ kind: 'loan', sourceId: id, dueDate: '2026-12-05', amount: 100000, date: '2026-12-06', accountId: bank })
    expect((await db.loans.get(id)).paidBeforeTracking).toBe(4)
    expect((await loanOf(id)).installmentsPaid).toBe(5)
  })
})

describe('credit card payments', () => {
  it('moves money from the paying account to the card as a transfer: cash down, card owed down, no new expense', async () => {
    const { bank, cardId } = await world()
    const { transactionIds } = await recordDuePayment({ kind: 'card', sourceId: cardId, dueDate: '2026-12-28', amount: 300000, date: '2026-12-10', accountId: bank })
    expect(transactionIds.length).toBe(2)
    const rows = await db.transactions.toArray()
    expect(rows.every((t) => t.type === 'transfer' && t.transferGroupId.startsWith('TG-manual-') && t.kind === 'card_payment')).toBe(true)
    expect(await balanceOf(bank)).toBe(10000000 - 300000)
    expect(await balanceOf(cardId)).toBe(800000 - 300000) // a liability: owed went down
    expect(totalExpenses(rows)).toBe(0)
    expect(totalIncome(rows)).toBe(0)
    const accounts = await db.accounts.toArray()
    expect(cardsOwing(accounts, rows).total).toBe(500000)
  })

  it('a part payment against a statement leaves the card partial', async () => {
    const { bank, cardId } = await world()
    await db.accounts.update(cardId, { statementDate: '2026-12-01', statementBalance: 800000, minimumDue: 40000 })
    await recordDuePayment({ kind: 'card', sourceId: cardId, dueDate: '2026-12-28', amount: 300000, date: '2026-12-10', accountId: bank })
    const card = await db.accounts.get(cardId)
    const txns = await db.transactions.where('accountId').equals(cardId).toArray()
    const item = cardDueItem(card, accountBalance(card, txns), txns, { today: '2026-12-15' })
    expect(item.status).toBe('partial')
    expect(item.remaining).toBe(500000)
  })

  it('will not pay a card from another card or loan', async () => {
    const { cardId } = await world()
    const other = await addAccount({ name: 'Other card', type: 'credit', openingBalance: 0 })
    await rejects(() => recordDuePayment({ kind: 'card', sourceId: cardId, dueDate: '2026-12-28', amount: 100000, date: '2026-12-10', accountId: other }), 'cash or bank')
  })

  it('refuses something that is not a credit card', async () => {
    const { bank } = await world()
    await rejects(() => recordDuePayment({ kind: 'card', sourceId: bank, dueDate: '2026-12-28', amount: 100000, date: '2026-12-10', accountId: bank }), 'credit card')
  })
})

describe('rules every payment follows', () => {
  it('rejects centavos that are not whole and amounts that are not positive, writing nothing', async () => {
    const { bank, subId } = await world()
    const before = await txnCount()
    for (const amount of [0, -5, 1.5, NaN]) {
      await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount, date: '2026-12-10', accountId: bank }), 'amount')
    }
    expect(await txnCount()).toBe(before)
  })

  it('rejects a date that is not a real date', async () => {
    const { bank, subId } = await world()
    await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 100, date: '2026-13-45', accountId: bank }), 'date')
    await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: 'soon', amount: 100, date: '2026-12-10', accountId: bank }), 'date')
  })

  it('rejects an unknown kind, an unknown source, a card or archived account as the payer', async () => {
    const { bank, subId, cardId } = await world()
    await rejects(() => recordDuePayment({ kind: 'mystery', sourceId: 1, dueDate: '2026-12-26', amount: 100, date: '2026-12-10', accountId: bank }), 'kind')
    await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: 9999, dueDate: '2026-12-26', amount: 100, date: '2026-12-10', accountId: bank }), 'find')
    await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 100, date: '2026-12-10', accountId: cardId }), 'cash or bank')
    await db.accounts.update(bank, { archived: 1 })
    await rejects(() => recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 100, date: '2026-12-10', accountId: bank }), 'account')
  })

  it('the books still reconcile: available cash fell by exactly what was paid', async () => {
    const { bank, subId, policyId } = await world()
    const accounts = await db.accounts.toArray()
    const before = availableFunds(accounts, await db.transactions.toArray())
    await recordDuePayment({ kind: 'subscription', sourceId: subId, dueDate: '2026-12-26', amount: 150000, date: '2026-12-10', accountId: bank })
    await recordDuePayment({ kind: 'insurance', sourceId: policyId, dueDate: '2026-12-01', amount: 80000, date: '2026-12-10', accountId: bank })
    const after = availableFunds(await db.accounts.toArray(), await db.transactions.toArray())
    expect(before - after).toBe(230000)
  })
})
