// recurring.test.js — recorded payments stay linked to their due, whatever the
// amount, and unpaid installments can be adjusted.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { deleteTransaction, deleteTransactions } from '../db/transferService.js'
import { loadDerivedLoans } from '../db/loanService.js'
import { matchDuesToPayments, premiumFor } from '../lib/insurance.js'
import { installmentFor, lastLoanPayment } from '../lib/loans.js'

const policy = { id: 5, premiumAmount: 100000, adjustments: { '2026-12-01': 130000 } }
const paid = (extra) => ({ id: 1, amount: -130000, date: '2026-12-20', category: 'Insurance', type: 'expense', ...extra })

afterEach(async () => {
  await deleteAllData()
})

describe('insurance installments', () => {
  it('uses the adjusted amount for that month only', () => {
    expect(premiumFor(policy, '2026-12-01')).toBe(130000)
    expect(premiumFor(policy, '2027-01-01')).toBe(100000)
  })

  it('counts a recorded payment for its own due, however large or late', () => {
    const txns = [paid({ amount: -190000, insuranceId: 5, insuranceDue: '2026-11-01' })]
    const [nov, dec] = matchDuesToPayments(policy, ['2026-11-01', '2026-12-01'], txns, { today: '2026-12-25' })
    expect([nov.status, dec.status]).toEqual(['paid', 'overdue'])
  })

  it('never lends a payment recorded for one policy to another', () => {
    const txns = [paid({ amount: -100000, date: '2026-12-01', insuranceId: 6, insuranceDue: '2026-12-01' })]
    const [due] = matchDuesToPayments({ id: 5, premiumAmount: 100000 }, ['2026-12-01'], txns, { today: '2026-12-02' })
    expect(due.status).toBe('overdue')
    expect(due.transaction).toBe(null)
  })

  it('still matches an unlinked payment against the adjusted amount', () => {
    const [due] = matchDuesToPayments(policy, ['2026-12-01'], [paid({ date: '2026-12-03' })], { today: '2026-12-25' })
    expect(due.status).toBe('paid')
    expect(due.amount).toBe(130000)
  })
})

describe('loan installments', () => {
  const loan = { monthlyDue: 500000, adjustments: { '2026-12-15': 520000 } }

  it('uses an adjustment for the installment it was set on', () => {
    expect(installmentFor(loan, '2026-12-15')).toBe(520000)
    expect(installmentFor(loan, '2027-01-15')).toBe(500000)
  })

  it('finds the latest recorded payment for a loan', () => {
    const txns = [{ loanId: 1, date: '2026-10-01', amount: -1 }, { loanId: 1, date: '2026-11-01', amount: -2 }, { loanId: 2, date: '2026-12-01', amount: -3 }]
    expect(lastLoanPayment({ id: 1 }, txns).amount).toBe(-2)
  })

  it('takes the month back when its recorded payment is deleted', async () => {
    // Three were paid, one of them is the payment recorded below, so two were paid before tracking.
    const loanId = await db.loans.add({ name: 'Car', monthlyDue: 500000, paidBeforeTracking: 2 })
    const id = await db.transactions.add({ accountId: 1, date: '2026-12-01', amount: -500000, loanId })
    expect((await loadDerivedLoans()).find((l) => l.id === loanId).installmentsPaid).toBe(3)
    await deleteTransaction(await db.transactions.get(id))
    expect((await loadDerivedLoans()).find((l) => l.id === loanId).installmentsPaid).toBe(2)
  })
})

describe('removing several duplicates at once', () => {
  it('works as one step and takes back loan months', async () => {
    const loanId = await db.loans.add({ name: 'Car', monthlyDue: 1, paidBeforeTracking: 1 })
    await db.transactions.bulkAdd([{ id: 1, accountId: 1, date: '2026-12-01', amount: -1, loanId }, { id: 2, accountId: 1, date: '2026-12-01', amount: -1 }])
    expect((await loadDerivedLoans()).find((l) => l.id === loanId).installmentsPaid).toBe(2)
    await deleteTransactions(await db.transactions.toArray())
    expect(await db.transactions.count()).toBe(0)
    expect((await loadDerivedLoans()).find((l) => l.id === loanId).installmentsPaid).toBe(1)
  })
})
