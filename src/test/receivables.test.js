import { describe, it, expect } from '../testkit/expect.js'
import {
  KIND_DISBURSEMENT, KIND_COLLECTION, collectedAmount, receivedAmount, outstanding, receivableStatus,
  collectionError, receiptError, summarizeReceivables, STATUS_LABEL, movementLabel, isReceivableRow,
} from '../lib/receivables.js'
import { availableFunds, netWorth } from '../lib/ledger.js'
import { findDuplicateGroups } from '../lib/duplicates.js'

// Receivables are money the user EXPECTS. They never touch an account balance: only the real
// transactions linked to them (a disbursement out, a collection or an income receipt in) do.

const TODAY = '2026-12-14'
const loan = { id: 1, kind: 'loan', borrower: 'Ana', amount: 1000000, dateLent: '2026-11-01', expectedDate: '2026-12-31' }
const row = (over) => ({ accountId: 1, date: '2026-11-01', amount: 0, receivableId: 1, ...over })
const lend = (amt, rid = 1) => row({ receivableId: rid, kind: KIND_DISBURSEMENT, amount: -amt })
const collect = (amt, over = {}) => row({ kind: KIND_COLLECTION, amount: amt, ...over })

describe('receivables — loan outstanding is principal minus collections', () => {
  it('nothing collected: all of it is outstanding', () => {
    expect(collectedAmount(loan, [lend(1000000)])).toBe(0)
    expect(outstanding(loan, [lend(1000000)])).toBe(1000000)
  })

  it('partial then full collection', () => {
    const txns = [lend(1000000), collect(300000), collect(200000)]
    expect(collectedAmount(loan, txns)).toBe(500000)
    expect(outstanding(loan, txns)).toBe(500000)
    expect(outstanding(loan, [...txns, collect(500000)])).toBe(0)
  })

  it('counts only collection rows linked to THIS receivable', () => {
    const txns = [lend(1000000), collect(100000), collect(900000, { receivableId: 2 }), row({ kind: 'expense', amount: 5000 })]
    expect(collectedAmount(loan, txns)).toBe(100000)
  })

  it('a disbursement is never counted as collected', () => {
    expect(collectedAmount(loan, [lend(1000000)])).toBe(0)
  })

  it('never goes negative, even if the data is over-collected', () => {
    expect(outstanding(loan, [collect(1500000)])).toBe(0)
  })

  it('does not mutate its inputs', () => {
    const txns = [lend(1000000), collect(1)]
    const copy = JSON.stringify([loan, txns])
    outstanding(loan, txns); receivableStatus(loan, txns, TODAY)
    expect(JSON.stringify([loan, txns])).toBe(copy)
  })
})

describe('receivables — loan status: Pending · Partially Collected · Fully Collected · Overdue', () => {
  it('pending before the expected date with nothing collected', () => {
    expect(receivableStatus(loan, [lend(1000000)], TODAY)).toBe('pending')
  })

  it('partially collected before the expected date', () => {
    expect(receivableStatus(loan, [lend(1000000), collect(1)], TODAY)).toBe('partial')
  })

  it('fully collected, even if the expected date has passed', () => {
    expect(receivableStatus(loan, [collect(1000000)], '2027-02-01')).toBe('collected')
  })

  it('overdue once the expected date has passed and money is still owed, partly collected or not', () => {
    expect(receivableStatus(loan, [lend(1000000)], '2027-01-01')).toBe('overdue')
    expect(receivableStatus(loan, [collect(400000)], '2027-01-01')).toBe('overdue')
  })

  it('the expected date itself is not yet overdue; with no expected date it is never overdue', () => {
    expect(receivableStatus(loan, [], '2026-12-31')).toBe('pending')
    expect(receivableStatus({ ...loan, expectedDate: null }, [], '2030-01-01')).toBe('pending')
  })

  it('every status has a plain label', () => {
    for (const s of ['pending', 'partial', 'collected', 'overdue', 'expected', 'received', 'cancelled']) expect(typeof STATUS_LABEL[s]).toBe('string')
    expect(STATUS_LABEL.partial).toBe('Partially Collected')
    expect(STATUS_LABEL.collected).toBe('Fully Collected')
  })
})

describe('receivables — expected income (13th Month Pay, Performance Bonus)', () => {
  const bonus = { id: 2, kind: 'income', title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15' }
  const receipt = (amt, over = {}) => row({ receivableId: 2, kind: 'income', amount: amt, ...over })

  it('is Expected until something arrives, with the whole amount outstanding', () => {
    expect(receivableStatus(bonus, [], TODAY)).toBe('expected')
    expect(receivedAmount(bonus, [])).toBe(0)
    expect(outstanding(bonus, [])).toBe(3000000)
  })

  it('Partially Received, then Received once the expected amount has arrived', () => {
    expect(receivableStatus(bonus, [receipt(1000000)], TODAY)).toBe('partial_income')
    expect(outstanding(bonus, [receipt(1000000)])).toBe(2000000)
    expect(receivableStatus(bonus, [receipt(1000000), receipt(2000000)], TODAY)).toBe('received')
  })

  it('an actual amount different from expected is allowed; closing it settles the rest', () => {
    const closed = { ...bonus, closedAt: '2026-12-15' }
    expect(receivedAmount(closed, [receipt(2500000)])).toBe(2500000)
    expect(receivableStatus(closed, [receipt(2500000)], TODAY)).toBe('received')
    expect(outstanding(closed, [receipt(2500000)])).toBe(0)
  })

  it('Cancelled: nothing outstanding, but receipts already posted still count as received', () => {
    const cancelled = { ...bonus, cancelledAt: '2026-12-10' }
    expect(receivableStatus(cancelled, [receipt(1000000)], TODAY)).toBe('cancelled')
    expect(outstanding(cancelled, [receipt(1000000)])).toBe(0)
    expect(receivedAmount(cancelled, [receipt(1000000)])).toBe(1000000)
  })

  it('counts only income rows linked to this receivable', () => {
    expect(receivedAmount(bonus, [receipt(100), receipt(999, { receivableId: 9 }), row({ receivableId: 2, kind: KIND_COLLECTION, amount: 5 })])).toBe(100)
  })
})

describe('receivables — validation of a new collection or receipt', () => {
  it('a collection must be a positive whole number of centavos no larger than what is outstanding', () => {
    expect(collectionError(loan, [lend(1000000)], 250000)).toBeNull()
    expect(collectionError(loan, [lend(1000000)], 1000000)).toBeNull()
    expect(typeof collectionError(loan, [lend(1000000)], 0)).toBe('string')
    expect(typeof collectionError(loan, [lend(1000000)], -5)).toBe('string')
    expect(typeof collectionError(loan, [lend(1000000)], 12.5)).toBe('string')
    expect(typeof collectionError(loan, [lend(1000000)], 1000001)).toBe('string')
    expect(typeof collectionError(loan, [lend(1000000), collect(900000)], 100001)).toBe('string')
    expect(typeof collectionError(loan, [collect(1000000)], 1)).toBe('string')
  })

  it('an income receipt must be positive, whole centavos, and not on a cancelled item', () => {
    const bonus = { id: 2, kind: 'income', expectedAmount: 100, expectedDate: null }
    expect(receiptError(bonus, 5000)).toBeNull()
    expect(receiptError(bonus, 99999999)).toBeNull()
    expect(typeof receiptError(bonus, 0)).toBe('string')
    expect(typeof receiptError(bonus, 1.5)).toBe('string')
    expect(typeof receiptError({ ...bonus, cancelledAt: '2026-12-01' }, 5000)).toBe('string')
  })
})

describe('receivables — summary for the page', () => {
  const bonus = { id: 2, kind: 'income', title: '13th Month Pay', category: '13th Month Pay', expectedAmount: 3000000, expectedDate: '2026-12-15' }
  const perf = { id: 3, kind: 'income', title: 'Performance Bonus', category: 'Performance Bonus', expectedAmount: 500000, expectedDate: '2027-03-01' }
  const late = { id: 4, kind: 'loan', borrower: 'Ben', amount: 200000, dateLent: '2026-08-01', expectedDate: '2026-10-01' }
  const txns = [
    lend(1000000), collect(400000),
    row({ receivableId: 4, kind: KIND_DISBURSEMENT, amount: -200000 }),
  ]
  const all = [loan, bonus, perf, late]

  it('totals what is owed to you, split by what each part is', () => {
    const s = summarizeReceivables(all, txns, TODAY)
    expect(s.totalOutstanding).toBe(600000 + 3000000 + 500000 + 200000)
    expect(s.loansOutstanding).toBe(800000)
    expect(s.expectedIncome).toBe(3500000)
  })

  it('separates overdue from pending collections (loans only)', () => {
    const s = summarizeReceivables(all, txns, TODAY)
    expect(s.overdue).toEqual({ count: 1, amount: 200000 })
    expect(s.pending).toEqual({ count: 1, amount: 600000 })
  })

  it('breaks the total down by category', () => {
    const s = summarizeReceivables(all, txns, TODAY)
    const by = Object.fromEntries(s.byCategory.map((c) => [c.category, c.amount]))
    expect(by['Loans you lent']).toBe(800000)
    expect(by['13th Month Pay']).toBe(3000000)
    expect(by['Performance Bonus']).toBe(500000)
  })

  it('leaves out fully collected, fully received and cancelled items', () => {
    const done = [{ ...loan }, { ...bonus, cancelledAt: '2026-12-01' }, { ...perf, closedAt: '2026-12-01' }]
    const s = summarizeReceivables(done, [collect(1000000), row({ receivableId: 3, kind: 'income', amount: 500000 })], TODAY)
    expect(s.totalOutstanding).toBe(0)
    expect(s.byCategory).toEqual([])
  })

  it('nothing at all gives zeros', () => {
    const s = summarizeReceivables([], [], TODAY)
    expect(s.totalOutstanding).toBe(0)
    expect(s.overdue).toEqual({ count: 0, amount: 0 })
    expect(summarizeReceivables(undefined, undefined, TODAY).totalOutstanding).toBe(0)
  })
})

describe('receivables — the §2 / §5 invariants, against the real ledger', () => {
  const cash = { id: 1, type: 'cash', openingBalance: 5000000 }

  it('lending moves value from cash to a receivable; cash + outstanding is unchanged and net worth of the books drops by the amount lent', () => {
    const txns = [lend(1000000)]
    expect(availableFunds([cash], txns)).toBe(4000000)
    expect(outstanding(loan, txns)).toBe(1000000)
    expect(availableFunds([cash], txns) + outstanding(loan, txns)).toBe(5000000)
  })

  it('collecting principal brings cash back and shrinks the receivable by the same amount: not income', () => {
    const before = [lend(1000000)]
    const after = [...before, collect(300000)]
    expect(availableFunds([cash], after) - availableFunds([cash], before)).toBe(300000)
    expect(outstanding(loan, before) - outstanding(loan, after)).toBe(300000)
    expect(availableFunds([cash], after) + outstanding(loan, after)).toBe(5000000)
  })

  it('an expected amount does not change any balance until something is actually received', () => {
    const bonus = { id: 2, kind: 'income', expectedAmount: 3000000, expectedDate: '2026-12-15' }
    expect(availableFunds([cash], [])).toBe(5000000)
    expect(netWorth([cash], [])).toBe(5000000)
    expect(outstanding(bonus, [])).toBe(3000000)
  })
})

describe('receivables — how their transactions are labelled and kept apart', () => {
  it('a lend reads "Lent" and a collection reads "Collected"; anything else has no special label', () => {
    expect(movementLabel(lend(100))).toBe('Lent')
    expect(movementLabel(collect(100))).toBe('Collected')
    expect(movementLabel({ kind: 'income', receivableId: 2, amount: 5 })).toBeNull()
    expect(movementLabel({ type: 'transfer', amount: 5 })).toBeNull()
    expect(movementLabel(undefined)).toBeNull()
  })

  it('a row belongs to a receivable when it carries a receivableId', () => {
    expect(isReceivableRow(lend(100))).toBe(true)
    expect(isReceivableRow({ amount: 5 })).toBe(false)
    expect(isReceivableRow({ receivableId: null })).toBe(false)
    expect(isReceivableRow(undefined)).toBe(false)
  })
})

describe('receivables — duplicate detection leaves receivable rows alone', () => {
  it('two equal collections on the same day are two real payments, not a duplicate to delete', () => {
    const a = collect(50000, { id: 1, date: '2026-12-10', type: 'transfer', category: 'Money Collected', description: 'Collected from Ana' })
    const b = collect(50000, { id: 2, date: '2026-12-10', type: 'transfer', category: 'Money Collected', description: 'Collected from Ana' })
    expect(findDuplicateGroups([a, b])).toEqual([])
  })

  it('but ordinary duplicates are still found', () => {
    const x = { id: 1, accountId: 1, date: '2026-12-10', amount: -300, category: 'Food', description: 'Coffee', type: 'expense' }
    expect(findDuplicateGroups([x, { ...x, id: 2 }]).length).toBe(1)
  })
})
