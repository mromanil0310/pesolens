// receivableService.test.js — runs the REAL service against fake-indexeddb. What is being proven (a lend moves
// cash, a collection is not income, nothing half-saves, it survives a restart) is a property of real Dexie
// transactions and the real ledger, not of mocks.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, clearSampleData, applySchema } from '../db/db.js'
import {
  createLoanReceivable, collectLoan, createExpectedIncome, receiveIncome, cancelExpectedIncome, ReceivableError,
} from '../db/receivableService.js'
import { outstanding, receivableStatus, summarizeReceivables, collectedAmount, receivedAmount } from '../lib/receivables.js'
import { accountBalance, availableFunds, groupByAccount } from '../lib/ledger.js'
import { totalIncome, totalExpenses, spendingByCategory, incomeByCategory } from '../lib/analytics.js'
import { findTransferCandidates } from '../lib/transfers.js'

afterEach(async () => { await deleteAllData() })

const addAccount = (data) => db.accounts.add({ institution: '', isSample: 0, archived: 0, openingBalance: 0, ...data })
const books = async () => ({ accounts: await db.accounts.toArray(), txns: await db.transactions.toArray(), receivables: await db.receivables.toArray() })
const balanceOf = async (id) => {
  const a = await db.accounts.get(id)
  return accountBalance(a, await db.transactions.where('accountId').equals(id).toArray())
}
const rejects = async (fn, text) => {
  let err = null
  try { await fn() } catch (e) { err = e }
  expect(err instanceof ReceivableError).toBe(true)
  if (text) expect(err.message.toLowerCase().includes(text)).toBe(true)
}

describe('lending money', () => {
  it('creates the receivable and takes the money out of the account, as one step', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    const { receivableId, transactionId } = await createLoanReceivable({
      borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', expectedDate: '2026-12-31', accountId: cash, notes: 'for tuition',
    })
    const r = await db.receivables.get(receivableId)
    const t = await db.transactions.get(transactionId)
    expect(r.kind).toBe('loan')
    expect(r.borrower).toBe('Ana')
    expect(r.amount).toBe(1000000)
    expect(typeof r.uid).toBe('string')
    expect(t.amount).toBe(-1000000)
    expect(t.kind).toBe('receivable_disbursement')
    expect(t.receivableId).toBe(receivableId)
    expect(t.accountId).toBe(cash)
    expect(await balanceOf(cash)).toBe(4000000)
    expect(outstanding(r, [t])).toBe(1000000)
  })

  it('lending is NOT an expense, and the loan does not appear in spending by category', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', accountId: cash })
    const { txns } = await books()
    expect(totalExpenses(txns)).toBe(0)
    expect(totalIncome(txns)).toBe(0)
    expect(spendingByCategory(txns)).toEqual([])
  })

  it('the lend row is never offered as one half of a transfer, even next to an equal-and-opposite row', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    const gcash = await addAccount({ name: 'GCash', type: 'ewallet' })
    await createLoanReceivable({ borrower: 'Ana', amount: 250000, dateLent: '2026-12-01', accountId: cash })
    await db.transactions.add({ accountId: gcash, date: '2026-12-01', amount: 250000, type: 'income', category: 'Salary', description: 'deposit', isSample: 0 })
    expect(findTransferCandidates((await books()).txns)).toEqual([])
  })

  it('refuses a credit card or loan account: you can only lend money you have', async () => {
    const card = await addAccount({ name: 'Card', type: 'credit' })
    await rejects(() => createLoanReceivable({ borrower: 'Ana', amount: 100, dateLent: '2026-12-01', accountId: card }), 'cash or bank')
    const loanAcc = await addAccount({ name: 'Car', type: 'loan' })
    await rejects(() => createLoanReceivable({ borrower: 'Ana', amount: 100, dateLent: '2026-12-01', accountId: loanAcc }))
  })

  it('refuses a missing or archived account, a blank borrower, and amounts that are zero, negative or fractional', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash' })
    const old = await addAccount({ name: 'Old', type: 'cash', archived: 1 })
    const base = { borrower: 'Ana', amount: 100, dateLent: '2026-12-01', accountId: cash }
    await rejects(() => createLoanReceivable({ ...base, accountId: 9999 }))
    await rejects(() => createLoanReceivable({ ...base, accountId: old }))
    await rejects(() => createLoanReceivable({ ...base, borrower: '   ' }), 'who')
    for (const amount of [0, -100, 12.5, NaN, undefined]) await rejects(() => createLoanReceivable({ ...base, amount }))
    await rejects(() => createLoanReceivable({ ...base, dateLent: 'next week' }), 'date')
  })

  it('a refused lend leaves no trace: no receivable and no transaction', async () => {
    const card = await addAccount({ name: 'Card', type: 'credit' })
    await rejects(() => createLoanReceivable({ borrower: 'Ana', amount: 100, dateLent: '2026-12-01', accountId: card }))
    expect(await db.receivables.count()).toBe(0)
    expect(await db.transactions.count()).toBe(0)
  })

  it('creates the "Money Lent" category on first use, once', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 9000000 })
    await createLoanReceivable({ borrower: 'A', amount: 100, dateLent: '2026-12-01', accountId: cash })
    await createLoanReceivable({ borrower: 'B', amount: 100, dateLent: '2026-12-02', accountId: cash })
    expect(await db.categories.where('name').equals('Money Lent').count()).toBe(1)
  })
})

describe('collecting a loan', () => {
  async function lent() {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    const bank = await addAccount({ name: 'BDO', type: 'savings', openingBalance: 0 })
    const { receivableId } = await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', expectedDate: '2026-12-31', accountId: cash })
    return { cash, bank, receivableId }
  }
  const state = async (receivableId, today = '2026-12-14') => {
    const { txns } = await books()
    const r = await db.receivables.get(receivableId)
    return { owed: outstanding(r, txns), status: receivableStatus(r, txns, today), collected: collectedAmount(r, txns), txns }
  }

  it('a partial collection brings money back into the account the loan is assigned to and lowers what is owed', async () => {
    const { cash, bank, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: cash })
    expect(await balanceOf(cash)).toBe(4300000)
    expect(await balanceOf(bank)).toBe(0)
    const s = await state(receivableId)
    expect(s.owed).toBe(700000)
    expect(s.collected).toBe(300000)
    expect(s.status).toBe('partial')
  })

  it('collecting principal is NOT income', async () => {
    const { cash, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: cash })
    const { txns } = await books()
    expect(totalIncome(txns)).toBe(0)
    expect(incomeByCategory(txns)).toEqual([])
  })

  it('collects in full over several payments; the loan then reads Fully Collected', async () => {
    const { cash, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 400000, date: '2026-12-05', accountId: cash })
    await collectLoan(receivableId, { amount: 600000, date: '2026-12-20', accountId: cash })
    const s = await state(receivableId, '2027-02-01')
    expect(s.owed).toBe(0)
    expect(s.status).toBe('collected')
    expect(await balanceOf(cash)).toBe(5000000)   // every peso is back where it came from
  })

  it('refuses to collect more than is owed, zero, negative or fractional amounts, and a loan already settled', async () => {
    const { cash, receivableId } = await lent()
    await rejects(() => collectLoan(receivableId, { amount: 1000001, date: '2026-12-10', accountId: cash }), 'more than')
    await rejects(() => collectLoan(receivableId, { amount: 0, date: '2026-12-10', accountId: cash }))
    await rejects(() => collectLoan(receivableId, { amount: 1.5, date: '2026-12-10', accountId: cash }))
    await collectLoan(receivableId, { amount: 1000000, date: '2026-12-10', accountId: cash })
    await rejects(() => collectLoan(receivableId, { amount: 1, date: '2026-12-11', accountId: cash }), 'already')
    expect(await db.transactions.where('receivableId').equals(receivableId).count()).toBe(2)   // the lend + the one collection
  })

  it('refuses a credit card as the place the money lands (it is not the assigned account), and an unknown receivable', async () => {
    const { receivableId } = await lent()
    const card = await addAccount({ name: 'Card', type: 'credit' })
    await rejects(() => collectLoan(receivableId, { amount: 100, date: '2026-12-10', accountId: card }), 'assigned')
    await rejects(() => collectLoan(424242, { amount: 100, date: '2026-12-10', accountId: 1 }))
  })

  it('an unpaid loan past its expected date is Overdue', async () => {
    const { receivableId } = await lent()
    expect((await state(receivableId, '2027-01-05')).status).toBe('overdue')
  })

  it('cash plus what is still owed is conserved through lending and collecting (nothing is created or lost)', async () => {
    const { cash, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 250000, date: '2026-12-10', accountId: cash })
    const { accounts, txns } = await books()
    const r = await db.receivables.get(receivableId)
    expect(availableFunds(accounts, txns) + outstanding(r, txns)).toBe(5000000)
    expect(await balanceOf(cash)).toBe(4250000)
  })
})

describe('expected income (13th Month Pay, Performance Bonus)', () => {
  const setup = async () => {
    const bank = await addAccount({ name: 'BDO', type: 'savings', openingBalance: 100000 })
    const { receivableId } = await createExpectedIncome({ title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15', accountId: bank })
    return { bank, receivableId }
  }

  it('an expected amount changes no balance and counts as no income until it really arrives', async () => {
    const { bank, receivableId } = await setup()
    expect(await balanceOf(bank)).toBe(100000)
    const { txns } = await books()
    expect(txns.length).toBe(0)
    expect(totalIncome(txns)).toBe(0)
    const r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-14')).toBe('expected')
    expect(outstanding(r, txns)).toBe(3000000)
  })

  it('receiving it raises the account and IS income, under its own category', async () => {
    const { bank, receivableId } = await setup()
    await receiveIncome(receivableId, { amount: 3000000, date: '2026-12-15', accountId: bank })
    expect(await balanceOf(bank)).toBe(3100000)
    const { txns } = await books()
    expect(totalIncome(txns)).toBe(3000000)
    expect(incomeByCategory(txns).find((c) => c.category === '13th Month Pay').amount).toBe(3000000)
    const r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-15')).toBe('received')
    expect(await db.categories.where('name').equals('13th Month Pay').count()).toBe(1)
  })

  it('part now, the rest later: Partially Received, then Received', async () => {
    const { bank, receivableId } = await setup()
    await receiveIncome(receivableId, { amount: 1000000, date: '2026-12-15', accountId: bank, final: false })
    let { txns } = await books()
    let r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-16')).toBe('partial_income')
    expect(outstanding(r, txns)).toBe(2000000)
    await receiveIncome(receivableId, { amount: 2000000, date: '2026-12-20', accountId: bank })
    ;({ txns } = await books())
    r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-21')).toBe('received')
    expect(receivedAmount(r, txns)).toBe(3000000)
  })

  it('the actual amount may be less than expected: marking it final settles it', async () => {
    const { bank, receivableId } = await setup()
    await receiveIncome(receivableId, { amount: 2500000, date: '2026-12-15', accountId: bank, final: true })
    const { txns } = await books()
    const r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-15')).toBe('received')
    expect(outstanding(r, txns)).toBe(0)
    expect(totalIncome(txns)).toBe(2500000)
  })

  it('cancelling stops it being expected, but keeps anything already received', async () => {
    const { bank, receivableId } = await setup()
    await receiveIncome(receivableId, { amount: 500000, date: '2026-12-15', accountId: bank, final: false })
    await cancelExpectedIncome(receivableId, '2026-12-16')
    const { txns } = await books()
    const r = await db.receivables.get(receivableId)
    expect(receivableStatus(r, txns, '2026-12-16')).toBe('cancelled')
    expect(outstanding(r, txns)).toBe(0)
    expect(await balanceOf(bank)).toBe(600000)
    await rejects(() => receiveIncome(receivableId, { amount: 100, date: '2026-12-17', accountId: bank }), 'cancel')
  })

  it('refuses bad amounts, a credit card, and cancelling a loan', async () => {
    const { receivableId } = await setup()
    const card = await addAccount({ name: 'Card', type: 'credit' })
    await rejects(() => receiveIncome(receivableId, { amount: 0, date: '2026-12-15', accountId: 1 }))
    await rejects(() => receiveIncome(receivableId, { amount: 100, date: '2026-12-15', accountId: card }), 'assigned')
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 100 })
    const { receivableId: loanId } = await createLoanReceivable({ borrower: 'Z', amount: 100, dateLent: '2026-12-01', accountId: cash })
    await rejects(() => cancelExpectedIncome(loanId, '2026-12-02'))
    await rejects(() => receiveIncome(loanId, { amount: 100, date: '2026-12-02', accountId: cash }))
  })

  it('refuses a blank title, a non-positive expected amount, and a bad expected date', async () => {
    const bank = await addAccount({ name: 'BDO', type: 'savings' })
    const base = { title: 'Bonus', category: 'Performance Bonus', expectedAmount: 100, expectedDate: '2027-03-01', accountId: bank }
    await rejects(() => createExpectedIncome({ ...base, title: '' }))
    await rejects(() => createExpectedIncome({ ...base, expectedAmount: 0 }))
    await rejects(() => createExpectedIncome({ ...base, expectedDate: 'soon' }), 'date')
    expect(await db.receivables.count()).toBe(0)
  })
})

describe('the page summary, from real data', () => {
  it('adds up loans and expected income, and separates overdue from pending', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 9000000 })
    const bank = await addAccount({ name: 'BDO', type: 'savings' })
    const a = await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', expectedDate: '2026-12-31', accountId: cash })
    await createLoanReceivable({ borrower: 'Ben', amount: 200000, dateLent: '2026-08-01', expectedDate: '2026-10-01', accountId: cash })
    await createExpectedIncome({ title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15', accountId: bank })
    await collectLoan(a.receivableId, { amount: 400000, date: '2026-12-10', accountId: cash })
    const { receivables, txns } = await books()
    const s = summarizeReceivables(receivables, txns, '2026-12-14')
    expect(s.totalOutstanding).toBe(600000 + 200000 + 3000000)
    expect(s.overdue).toEqual({ count: 1, amount: 200000 })
    expect(s.pending).toEqual({ count: 1, amount: 600000 })
    expect(s.expectedIncome).toBe(3000000)
  })
})

describe('keeping it safe', () => {
  it('survives an app restart: close the database, reopen it, and every derived figure is the same', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    const { receivableId } = await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', expectedDate: '2026-12-31', accountId: cash })
    await collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: cash })
    const figures = async (d) => {
      const accounts = await d.accounts.toArray(), txns = await d.transactions.toArray(), r = await d.receivables.get(receivableId)
      return { cash: accountBalance(accounts[0], groupByAccount(txns).get(accounts[0].id)), owed: outstanding(r, txns), status: receivableStatus(r, txns, '2026-12-14') }
    }
    const before = await figures(db)

    db.close()
    const reopened = applySchema(new Dexie('pesolens'))
    await reopened.open()
    expect(await figures(reopened)).toEqual(before)
    expect(before).toEqual({ cash: 4300000, owed: 700000, status: 'partial' })
    reopened.close()
    await db.open()
  })

  it('removing sample data takes the sample receivables and their transactions, and leaves real ones alone', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
    const sampleAcc = await addAccount({ name: 'Sample cash', type: 'cash', openingBalance: 100000, isSample: 1 })
    await createLoanReceivable({ borrower: 'Real Ana', amount: 100000, dateLent: '2026-12-01', accountId: cash })
    await createLoanReceivable({ borrower: 'Sample Ben', amount: 50000, dateLent: '2026-12-01', accountId: sampleAcc, isSample: true })
    await createExpectedIncome({ title: 'Sample bonus', category: 'Performance Bonus', expectedAmount: 10000, expectedDate: '2027-01-01', accountId: sampleAcc, isSample: true })
    await clearSampleData()
    const { receivables, txns } = await books()
    expect(receivables.map((r) => r.borrower)).toEqual(['Real Ana'])
    expect(txns.length).toBe(1)
    expect(txns[0].receivableId).toBe(receivables[0].id)
  })

  it('erasing everything also erases receivables', async () => {
    const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 100 })
    await createLoanReceivable({ borrower: 'Ana', amount: 100, dateLent: '2026-12-01', accountId: cash })
    await deleteAllData()
    expect(await db.receivables.count()).toBe(0)
  })
})
