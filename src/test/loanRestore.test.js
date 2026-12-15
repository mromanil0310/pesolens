// loanRestore.test.js — restoring a backup written BEFORE installments were derived brings loan rows back that
// have a stored months-paid counter and no frozen number. Restoring must freeze it, or the loan would lose every
// installment its payments don't account for. A backup written after (with the number) must come back untouched.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { restoreBackup } from '../lib/backup.js'
import { loadDerivedLoans } from '../db/loanService.js'
import { remainingAmount } from '../lib/loans.js'

afterEach(async () => { await deleteAllData() })

const account = { id: 1, name: 'BDO', type: 'savings', openingBalance: 5000000, uid: 'a1', isSample: 0, archived: 0, institution: '' }
const loan = { id: 7, name: 'Car loan', originalAmount: 1200000, monthlyDue: 100000, startDate: '2026-10-05', endDate: '2027-10-05', isSample: 0 }
const txn = (extra) => ({ accountId: 1, type: 'expense', category: 'Debt Payments', date: '2026-12-06', amount: -100000, isSample: 0, reviewed: 1, description: 'Car loan installment', ...extra })

describe('restoring a backup that has loans', () => {
  it('an older backup (a months-paid counter, no frozen number) keeps the months it showed: they are frozen on restore', async () => {
    await restoreBackup({
      counts: {},
      data: {
        accounts: [account],
        loans: [{ ...loan, monthsPaid: 4 }],
        transactions: [txn({ id: 1, uid: 't1', loanId: 7, dueFor: '2026-12-05' })], // one of the four is this payment
      },
    })
    const stored = await db.loans.get(7)
    expect(stored.paidBeforeTracking).toBe(3)
    expect(stored.monthsPaid).toBe(4)                   // the old counter is kept as it was
    const [l] = await loadDerivedLoans()
    expect(l.installmentsPaid).toBe(4)
    expect(remainingAmount(l)).toBe(800000)
  })

  it('an older backup with a payment recorded the old way (no due date) also keeps its months, and loses the month if the payment is removed', async () => {
    await restoreBackup({
      counts: {},
      data: {
        accounts: [account],
        loans: [{ ...loan, monthsPaid: 2 }],
        transactions: [txn({ id: 1, uid: 't1', loanId: 7 })],
      },
    })
    expect((await loadDerivedLoans())[0].installmentsPaid).toBe(2)
    await db.transactions.delete(1)
    expect((await loadDerivedLoans())[0].installmentsPaid).toBe(1)
  })

  it('a backup that already has the frozen number comes back exactly as written', async () => {
    await restoreBackup({
      counts: {},
      data: { accounts: [account], loans: [{ ...loan, paidBeforeTracking: -1, monthsPaid: 2 }], transactions: [txn({ id: 1, uid: 't1', loanId: 7 }), txn({ id: 2, uid: 't2', loanId: 7, date: '2026-11-06' })] },
    })
    expect((await db.loans.get(7)).paidBeforeTracking).toBe(-1)
    expect((await loadDerivedLoans())[0].installmentsPaid).toBe(1)
  })

  it('a backup with no loans table leaves this device\'s loans alone (they are an optional table)', async () => {
    await db.loans.add({ ...loan, paidBeforeTracking: 3 })
    await restoreBackup({ counts: {}, data: { accounts: [account], transactions: [] } })
    expect((await db.loans.toArray())[0].paidBeforeTracking).toBe(3)
  })
})
