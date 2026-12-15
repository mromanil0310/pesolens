// receivableAccount.test.js — a recorded payment is linked to the account its receivable is assigned to.
//
// A loan you lent is assigned the account the money came out of; expected income is assigned the account it will
// arrive in. Every repayment or receipt then goes into that same account. The rule lives in the service, not only
// on the page, so no screen (and no future code) can post it somewhere else. Runs the real service on real Dexie.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { createLoanReceivable, collectLoan, createExpectedIncome, receiveIncome, ReceivableError } from '../db/receivableService.js'
import { accountBalance } from '../lib/ledger.js'
import { outstanding } from '../lib/receivables.js'

afterEach(async () => { await deleteAllData() })

const addAccount = (data) => db.accounts.add({ institution: '', isSample: 0, archived: 0, openingBalance: 0, ...data })
const balanceOf = async (id) => accountBalance(await db.accounts.get(id), await db.transactions.where('accountId').equals(id).toArray())
const rejects = async (fn, text) => {
  let err = null
  try { await fn() } catch (e) { err = e }
  expect(err instanceof ReceivableError).toBe(true)
  if (text) expect(err.message.toLowerCase().includes(text)).toBe(true)
  return err
}

async function lent() {
  const cash = await addAccount({ name: 'Cash', type: 'cash', openingBalance: 5000000 })
  const gcash = await addAccount({ name: 'GCash', type: 'ewallet', openingBalance: 0 })
  const { receivableId } = await createLoanReceivable({ borrower: 'Ana', amount: 1000000, dateLent: '2026-12-01', accountId: cash })
  return { cash, gcash, receivableId }
}
async function expecting() {
  const bank = await addAccount({ name: 'BDO', type: 'savings', openingBalance: 100000 })
  const gcash = await addAccount({ name: 'GCash', type: 'ewallet', openingBalance: 0 })
  const { receivableId } = await createExpectedIncome({ title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15', accountId: bank })
  return { bank, gcash, receivableId }
}

describe('a repayment goes into the account the loan is assigned to', () => {
  it('with no account given, it is posted to the account the money was lent from', async () => {
    const { cash, receivableId } = await lent()
    const { transactionId } = await collectLoan(receivableId, { amount: 300000, date: '2026-12-10' })
    expect((await db.transactions.get(transactionId)).accountId).toBe(cash)
    expect(await balanceOf(cash)).toBe(4000000 + 300000)
  })

  it('naming that same account is fine', async () => {
    const { cash, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: cash })
    expect(await balanceOf(cash)).toBe(4300000)
  })

  it('naming a different account is refused, says which account it belongs to, and posts nothing', async () => {
    const { cash, gcash, receivableId } = await lent()
    const err = await rejects(() => collectLoan(receivableId, { amount: 300000, date: '2026-12-10', accountId: gcash }), 'assigned')
    expect(err.message.includes('Cash')).toBe(true)
    expect(await db.transactions.where('receivableId').equals(receivableId).count()).toBe(1) // only the original lend
    expect(await balanceOf(gcash)).toBe(0)
    expect(await balanceOf(cash)).toBe(4000000)
  })

  it('every repayment of one loan lands in that one account, and what is owed still falls', async () => {
    const { cash, gcash, receivableId } = await lent()
    await collectLoan(receivableId, { amount: 400000, date: '2026-12-05' })
    await collectLoan(receivableId, { amount: 100000, date: '2026-12-20' })
    const rows = (await db.transactions.where('receivableId').equals(receivableId).toArray()).filter((t) => t.kind === 'receivable_collection')
    expect(rows.map((t) => t.accountId)).toEqual([cash, cash])
    expect(await balanceOf(gcash)).toBe(0)
    expect(outstanding(await db.receivables.get(receivableId), await db.transactions.toArray())).toBe(500000)
  })
})

describe('expected income arrives in the account it is assigned to', () => {
  it('with no account given, it is posted to the receiving account, as income', async () => {
    const { bank, receivableId } = await expecting()
    const { transactionId } = await receiveIncome(receivableId, { amount: 3000000, date: '2026-12-15' })
    const row = await db.transactions.get(transactionId)
    expect(row.accountId).toBe(bank)
    expect(row.type).toBe('income')
    expect(await balanceOf(bank)).toBe(3100000)
  })

  it('a different account is refused and nothing is posted', async () => {
    const { bank, gcash, receivableId } = await expecting()
    await rejects(() => receiveIncome(receivableId, { amount: 3000000, date: '2026-12-15', accountId: gcash }), 'assigned')
    expect(await db.transactions.where('receivableId').equals(receivableId).count()).toBe(0)
    expect(await balanceOf(bank)).toBe(100000)
    expect(await balanceOf(gcash)).toBe(0)
  })

  it('a part receipt and the rest both go to the same account', async () => {
    const { bank, receivableId } = await expecting()
    await receiveIncome(receivableId, { amount: 1000000, date: '2026-12-15', final: false })
    await receiveIncome(receivableId, { amount: 2000000, date: '2026-12-20' })
    expect(await balanceOf(bank)).toBe(100000 + 3000000)
  })
})

describe('when the assigned account cannot take the money', () => {
  it('an archived account refuses with a plain message, and works again once it is back', async () => {
    const { cash, receivableId } = await lent()
    await db.accounts.update(cash, { archived: 1 })
    await rejects(() => collectLoan(receivableId, { amount: 100000, date: '2026-12-10' }), 'no longer available')
    await db.accounts.update(cash, { archived: 0 })
    await collectLoan(receivableId, { amount: 100000, date: '2026-12-10' })
    expect(await balanceOf(cash)).toBe(4100000)
  })

  it('an assigned account that was deleted refuses the same way, for income too', async () => {
    const { bank, receivableId } = await expecting()
    await db.accounts.delete(bank)
    await rejects(() => receiveIncome(receivableId, { amount: 100, date: '2026-12-15' }), 'no longer available')
  })

  it('a credit card or loan can never be the account a receivable pays into', async () => {
    const card = await addAccount({ name: 'Card', type: 'credit' })
    await rejects(() => createLoanReceivable({ borrower: 'Z', amount: 100, dateLent: '2026-12-01', accountId: card }), 'cash or bank')
    await rejects(() => createExpectedIncome({ title: 'Bonus', category: 'Performance Bonus', expectedAmount: 100, expectedDate: '2026-12-15', accountId: card }), 'cash or bank')
  })
})
