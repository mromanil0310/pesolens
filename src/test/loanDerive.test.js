// loanDerive.test.js — a loan's "installments paid" is DERIVED from the payments recorded against it, plus one
// number frozen at the moment tracking began (`paidBeforeTracking`). It is never a counter that code bumps.
// Slice 3b-ii: this replaces the stored `monthsPaid` counter, and must keep every existing loan's figures.
import { describe, it, expect } from '../testkit/expect.js'
import {
  trackedInstallments, installmentsPaidOf, deriveLoans, backfillPaidBeforeTracking, loanFigures,
  remainingAmount, nextDueDate, loanInstallmentKey, isPaidOff, monthsRemaining, loanStatus, paidBeforeTrackingFromEntry,
} from '../lib/loans.js'

const TODAY = '2026-12-15'
const pay = (loanId, dueFor, amount, extra = {}) => ({ loanId, dueFor, amount: -amount, date: '2026-12-01', type: 'expense', ...extra })
const legacyPay = (loanId, amount = 100000) => ({ loanId, amount: -amount, date: '2026-11-01', type: 'expense' })

const base = { originalAmount: 1200000, monthlyDue: 100000, startDate: '2026-10-05', endDate: '2027-10-05' }

describe('trackedInstallments — what the recorded payments account for', () => {
  const loan = { id: 1, ...base }

  it('counts an installment once its payments reach its amount, and not before', () => {
    expect(trackedInstallments(loan, [pay(1, '2026-10-05', 40000)])).toEqual({ completed: 0, legacy: 0, total: 0 })
    expect(trackedInstallments(loan, [pay(1, '2026-10-05', 40000), pay(1, '2026-10-05', 60000)]).total).toBe(1)
  })

  it('counts installments, not pesos: paying double against one installment is still one', () => {
    expect(trackedInstallments(loan, [pay(1, '2026-10-05', 250000)]).total).toBe(1)
  })

  it('counts each completed installment separately', () => {
    const rows = [pay(1, '2026-10-05', 100000), pay(1, '2026-11-05', 100000), pay(1, '2026-12-05', 30000)]
    expect(trackedInstallments(loan, rows)).toEqual({ completed: 2, legacy: 0, total: 2 })
  })

  it('counts a payment recorded before installments were tracked by date (no dueFor) as one month, on its own', () => {
    expect(trackedInstallments(loan, [legacyPay(1), legacyPay(1)])).toEqual({ completed: 0, legacy: 2, total: 2 })
  })

  it('counts completed installments of an unscheduled loan (keys like "#3") too', () => {
    const unscheduled = { id: 2, originalAmount: 600000, monthlyDue: 100000 }
    expect(trackedInstallments(unscheduled, [pay(2, '#3', 100000)]).completed).toBe(1)
  })

  it('uses an adjusted amount: an installment lowered to what was already paid is complete', () => {
    const adjusted = { ...loan, adjustments: { '2026-12-05': 60000 } }
    expect(trackedInstallments(adjusted, [pay(1, '2026-12-05', 60000)]).total).toBe(1)
    expect(trackedInstallments(loan, [pay(1, '2026-12-05', 60000)]).total).toBe(0)
  })

  it("ignores another loan's payments and non-payment rows", () => {
    expect(trackedInstallments(loan, [pay(2, '2026-10-05', 100000), { amount: -100000, date: '2026-10-05' }]).total).toBe(0)
  })
})

describe('installmentsPaidOf — frozen number + what the payments add', () => {
  const loan = { id: 1, ...base, paidBeforeTracking: 2 }

  it('is the frozen number when nothing is recorded', () => {
    expect(installmentsPaidOf(loan, [])).toBe(2)
  })

  it('goes up when a payment completes an installment and comes back down when it is removed', () => {
    const rows = [pay(1, '2026-12-05', 100000)]
    expect(installmentsPaidOf(loan, rows)).toBe(3)
    expect(installmentsPaidOf(loan, [])).toBe(2)
  })

  it('a part payment does not move it', () => {
    expect(installmentsPaidOf(loan, [pay(1, '2026-12-05', 40000)])).toBe(2)
  })

  it('removing a payment recorded the old way takes its month back (as deleting it always did)', () => {
    const withLegacy = { id: 1, ...base, paidBeforeTracking: 1 }
    expect(installmentsPaidOf(withLegacy, [legacyPay(1)])).toBe(2)
    expect(installmentsPaidOf(withLegacy, [])).toBe(1)
  })

  it('a negative frozen number is legitimate (the user set months paid below their recorded payments); only the total is clamped', () => {
    const lowered = { id: 1, ...base, paidBeforeTracking: -1 }
    expect(installmentsPaidOf(lowered, [legacyPay(1), legacyPay(1)])).toBe(1)
    expect(installmentsPaidOf(lowered, [])).toBe(0)
  })
})

describe('deriveLoans — what every page reads', () => {
  it('adds installmentsPaid without touching the stored fields or the input', () => {
    const stored = [{ id: 1, ...base, paidBeforeTracking: 2, monthsPaid: 99 }]
    const frozen = JSON.stringify(stored)
    const out = deriveLoans(stored, [pay(1, '2026-12-05', 100000)])
    expect(out[0].installmentsPaid).toBe(3)
    expect(out[0].paidBeforeTracking).toBe(2)
    expect(out[0].monthsPaid).toBe(99) // the old counter is kept as it was, and never read
    expect(JSON.stringify(stored)).toBe(frozen)
  })

  it('makes the usual loan figures follow the payments', () => {
    const [l] = deriveLoans([{ id: 1, ...base, paidBeforeTracking: 2 }], [pay(1, '2026-12-05', 100000)])
    expect(remainingAmount(l)).toBe(900000)
    expect(nextDueDate(l)).toBe('2027-01-05')
    expect(loanInstallmentKey(l)).toBe('2027-01-05')
    expect(monthsRemaining(l)).toBe(9)
    expect(isPaidOff(l)).toBe(false)
  })

  it('a loan row that was never backfilled keeps showing what it showed before, rather than dropping months', () => {
    const [l] = deriveLoans([{ id: 1, ...base, monthsPaid: 4 }], [])
    expect(l.installmentsPaid).toBe(4)
    expect(remainingAmount(l)).toBe(800000)
  })

  it('a helper given a loan nobody derived reads zero paid, never the old stored counter', () => {
    expect(remainingAmount({ ...base, monthsPaid: 4 })).toBe(1200000)
  })
})

describe('backfillPaidBeforeTracking — freezes the number once, so no figure moves', () => {
  it('writes stored months paid minus what the payments already account for', () => {
    const loans = [{ id: 1, ...base, monthsPaid: 3 }]
    const rows = [pay(1, '2026-10-05', 100000), pay(1, '2026-11-05', 100000)]
    expect(backfillPaidBeforeTracking(loans, rows)).toEqual([{ id: 1, paidBeforeTracking: 1 }])
  })

  it('leaves a loan that already has the number alone', () => {
    expect(backfillPaidBeforeTracking([{ id: 1, ...base, monthsPaid: 3, paidBeforeTracking: 3 }], [])).toEqual([])
  })

  it('treats a missing stored counter as zero', () => {
    expect(backfillPaidBeforeTracking([{ id: 1, ...base }], [])).toEqual([{ id: 1, paidBeforeTracking: 0 }])
  })

  it('does not drift: applying it, then paying more, only adds the new payment', () => {
    const loan = { id: 1, ...base, monthsPaid: 3 }
    const rows = [pay(1, '2026-10-05', 100000)]
    const [patch] = backfillPaidBeforeTracking([loan], rows)
    const frozen = { ...loan, ...patch }
    expect(installmentsPaidOf(frozen, rows)).toBe(3) // the same as the stored counter said
    expect(installmentsPaidOf(frozen, [...rows, pay(1, '2026-11-05', 100000)])).toBe(4) // one more, not zero more
  })
})

// The whole point of the migration: for every kind of loan that exists in the wild, the figures after are the
// figures before. Each fixture is one way a stored counter can have come to be.
describe('every figure survives the backfill, for every shape of loan', () => {
  const fixtures = {
    'recorded the old way (no dueFor)': { loan: { id: 1, ...base, monthsPaid: 1 }, rows: [legacyPay(1)] },
    'part paid this month': { loan: { id: 2, ...base, monthsPaid: 2 }, rows: [pay(2, '2026-12-05', 40000)] },
    'completed this month': { loan: { id: 3, ...base, monthsPaid: 3 }, rows: [pay(3, '2026-12-05', 100000)] },
    'no first due date (#N keys)': { loan: { id: 4, originalAmount: 600000, monthlyDue: 100000, monthsPaid: 3 }, rows: [pay(4, '#3', 100000)] },
    'months paid typed in above the payments': { loan: { id: 5, ...base, monthsPaid: 5 }, rows: [pay(5, '2026-12-05', 100000)] },
    'months paid typed in below the legacy payments': { loan: { id: 6, ...base, monthsPaid: 1 }, rows: [legacyPay(6), legacyPay(6)] },
    'an adjusted installment': { loan: { id: 7, ...base, monthsPaid: 3, adjustments: { '2026-12-05': 60000 } }, rows: [pay(7, '2026-12-05', 60000)] },
    'paid off': { loan: { id: 8, ...base, monthsPaid: 12 }, rows: [] },
    'schedule has ended': { loan: { id: 9, ...base, startDate: '2025-01-05', endDate: '2025-06-05', monthsPaid: 5 }, rows: [] },
    'the sample loan (4 paid, no payments)': { loan: { id: 10, originalAmount: 3600000, monthlyDue: 300000, monthsPaid: 4, startDate: '2026-08-28', endDate: '2027-07-28', isSample: 1 }, rows: [] },
    'never started': { loan: { id: 11, ...base, monthsPaid: 0 }, rows: [] },
  }

  for (const [name, { loan, rows }] of Object.entries(fixtures)) {
    it(name, () => {
      // Before: the loan as the old code saw it — its stored counter was the months paid.
      const before = loanFigures({ ...loan, installmentsPaid: loan.monthsPaid || 0 }, TODAY)
      const [patch] = backfillPaidBeforeTracking([loan], rows)
      const [after] = deriveLoans([{ ...loan, ...patch }], rows)
      expect(after.installmentsPaid).toBe(loan.monthsPaid || 0)
      expect(loanFigures(after, TODAY)).toEqual(before)
    })
  }

  it('the figures include everything the migration gate compares', () => {
    const f = loanFigures({ id: 1, ...base, installmentsPaid: 2 }, TODAY)
    expect(Object.keys(f).sort()).toEqual(['installmentKey', 'monthsLeft', 'nextDue', 'paidOff', 'remaining', 'status'])
    expect(f.status).toBe(loanStatus({ ...base, installmentsPaid: 2 }, TODAY))
  })
})

// The loan form shows the TOTAL paid so far. What it saves is only the part PesoLens cannot see.
describe('paidBeforeTrackingFromEntry — what the loan form saves', () => {
  it('a new loan: whatever was paid before is the frozen number', () => {
    expect(paidBeforeTrackingFromEntry({ loan: null, entered: 3, tracked: 0 })).toEqual({ ok: true, value: 3 })
  })

  it('raising the total sets the frozen number to the total less what the payments already account for', () => {
    const loan = { paidBeforeTracking: 2, installmentsPaid: 3 }
    expect(paidBeforeTrackingFromEntry({ loan, entered: 6, tracked: 1 })).toEqual({ ok: true, value: 5 })
  })

  it('saving without changing the total leaves the frozen number alone — even a negative one — so a note never moves a balance', () => {
    const loan = { paidBeforeTracking: -1, installmentsPaid: 1 }
    expect(paidBeforeTrackingFromEntry({ loan, entered: 1, tracked: 2 })).toEqual({ ok: true, value: -1 })
  })

  it('refuses a total below what recorded payments account for: delete a payment to take one back', () => {
    const loan = { paidBeforeTracking: 2, installmentsPaid: 4 }
    expect(paidBeforeTrackingFromEntry({ loan, entered: 1, tracked: 2 })).toEqual({ ok: false, tracked: 2 })
  })

  it('a total equal to the tracked payments is allowed (nothing before tracking)', () => {
    const loan = { paidBeforeTracking: 2, installmentsPaid: 4 }
    expect(paidBeforeTrackingFromEntry({ loan, entered: 2, tracked: 2 })).toEqual({ ok: true, value: 0 })
  })

  it('a row with no frozen number yet freezes it as shown', () => {
    const loan = { monthsPaid: 4, installmentsPaid: 4 }
    expect(paidBeforeTrackingFromEntry({ loan, entered: 4, tracked: 1 })).toEqual({ ok: true, value: 3 })
  })
})
