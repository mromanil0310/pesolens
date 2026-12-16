import { describe, it, expect } from '../testkit/expect.js'
import { remainingAmount, isPaidOff, nextDueDate, loanStatus, monthsRemaining, needsAttention, installmentPaid, loanDue, installmentComplete, loanInstallmentKey } from '../lib/loans.js'

describe('remainingAmount', () => {
  it('is the original amount minus monthly due times months paid', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 10 }
    expect(remainingAmount(loan)).toBe(500000 - 120000)
  })

  it('never goes negative, even if over-paid', () => {
    const loan = { originalAmount: 10000, monthlyDue: 12000, installmentsPaid: 5 }
    expect(remainingAmount(loan)).toBe(0)
  })

  it('is the full original amount when nothing has been paid', () => {
    expect(remainingAmount({ originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 0 })).toBe(500000)
  })
})

describe('isPaidOff', () => {
  it('is false while a balance remains', () => {
    expect(isPaidOff({ originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 10 })).toBe(false)
  })
  it('is true once months paid covers the full amount', () => {
    expect(isPaidOff({ originalAmount: 120000, monthlyDue: 12000, installmentsPaid: 10 })).toBe(true)
  })
})

describe('nextDueDate', () => {
  it('steps forward one month per month already paid', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 3, startDate: '2026-01-15' }
    expect(nextDueDate(loan)).toBe('2026-04-15')
  })

  it('is null once the loan is paid off', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, installmentsPaid: 10, startDate: '2026-01-15' }
    expect(nextDueDate(loan)).toBeNull()
  })

  it('is null without a start date', () => {
    expect(nextDueDate({ originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 0 })).toBeNull()
  })

  it('is null once the next installment would fall after the payment end date', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 3, startDate: '2026-01-15', endDate: '2026-03-01' }
    expect(nextDueDate(loan)).toBeNull()
  })
})

describe('loanStatus', () => {
  it('is paid-off once the balance is cleared', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, installmentsPaid: 10, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-06-01')).toBe('paid-off')
  })

  it('is overdue when the next due date has passed', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 3, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-05-01')).toBe('overdue') // next due 2026-04-15
  })

  it('is upcoming when the next due date is still ahead', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 3, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-04-01')).toBe('upcoming') // next due 2026-04-15
  })
})

describe('needsAttention', () => {
  it('is false once the loan is paid off', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, installmentsPaid: 10, startDate: '2026-01-15' }
    expect(needsAttention(loan, '2026-06-01')).toBe(false)
  })

  it('is true when the next due date has already passed, even from an earlier month', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 3, startDate: '2026-01-15' } // next due 2026-04-15
    expect(needsAttention(loan, '2026-12-10')).toBe(true)
  })

  it('is true when the next due date falls within the current month, even if the day has not arrived yet', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 10, startDate: '2026-02-28' } // next due 2026-12-28
    expect(needsAttention(loan, '2026-12-10')).toBe(true)
  })

  it('is false when the next due date is in a later month', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 11, startDate: '2026-02-12' } // next due 2027-01-12
    expect(needsAttention(loan, '2026-12-10')).toBe(false)
  })

  it('is false without a due date to anchor from', () => {
    expect(needsAttention({ originalAmount: 500000, monthlyDue: 12000, installmentsPaid: 0 }, '2026-12-10')).toBe(false)
  })
})

describe('monthsRemaining', () => {
  it('rounds a partial month up', () => {
    // remaining 25000, monthlyDue 12000 -> 2.08 months -> 3
    const loan = { originalAmount: 145000, monthlyDue: 12000, installmentsPaid: 10 }
    expect(monthsRemaining(loan)).toBe(3)
  })

  it('is zero once paid off', () => {
    expect(monthsRemaining({ originalAmount: 120000, monthlyDue: 12000, installmentsPaid: 10 })).toBe(0)
  })
})

describe('loan installments — partial payments', () => {
  const loan = { id: 4, originalAmount: 1200000, monthlyDue: 100000, installmentsPaid: 2, startDate: '2026-10-05', endDate: '2027-10-05' }
  const pay = (amount, dueFor, extra = {}) => ({ id: Math.random(), loanId: 4, amount: -amount, date: '2026-12-06', dueFor, ...extra })

  it('the next installment is the one after the months already paid', () => {
    expect(nextDueDate(loan)).toBe('2026-12-05')
  })

  it('installmentPaid adds only the payments recorded against that due', () => {
    const txns = [pay(40000, '2026-12-05'), pay(30000, '2026-12-05'), pay(100000, '2026-11-05'), pay(500, '2026-12-05', { loanId: 9 })]
    expect(installmentPaid(loan, txns, '2026-12-05')).toBe(70000)
  })

  it('a payment from before this change (no due date on it) is not counted against any due', () => {
    expect(installmentPaid(loan, [{ id: 1, loanId: 4, amount: -100000, date: '2026-11-06' }], '2026-12-05')).toBe(0)
  })

  it('installmentComplete is true only once the payments reach the installment', () => {
    expect(installmentComplete(loan, [pay(99999, '2026-12-05')], '2026-12-05')).toBe(false)
    expect(installmentComplete(loan, [pay(60000, '2026-12-05'), pay(40000, '2026-12-05')], '2026-12-05')).toBe(true)
  })

  it('an adjusted installment is what completeness is measured against', () => {
    const adjusted = { ...loan, adjustments: { '2026-12-05': 120000 } }
    expect(installmentComplete(adjusted, [pay(100000, '2026-12-05')], '2026-12-05')).toBe(false)
  })

  it('loanDue reports the next installment with what is paid and what is left', () => {
    const due = loanDue(loan, [pay(40000, '2026-12-05')], { today: '2026-12-15' })
    expect(due.dueDate).toBe('2026-12-05')
    expect(due.amount).toBe(100000)
    expect(due.paid).toBe(40000)
    expect(due.remaining).toBe(60000)
    expect(due.status).toBe('overdue') // the 5th has passed
  })

  it('loanDue is null for a loan that is paid off', () => {
    expect(loanDue({ ...loan, installmentsPaid: 12 }, [], { today: '2026-12-15' })).toBeNull()
  })

  it('a part payment does not move the remaining balance; only a completed installment does', () => {
    expect(remainingAmount(loan)).toBe(1000000)
  })
})

describe('a loan with no first due date (no schedule)', () => {
  const loan = { id: 5, originalAmount: 600000, monthlyDue: 100000, installmentsPaid: 2 }

  it('is keyed by which installment is next, since there is no date to name it', () => {
    expect(loanInstallmentKey(loan)).toBe('#3')
    expect(loanInstallmentKey({ ...loan, startDate: '2026-10-05' })).toBe('2026-12-05')
  })

  it('still has a due: no date, never overdue, with its payments counted', () => {
    const txns = [{ loanId: 5, amount: -30000, dueFor: '#3' }, { loanId: 5, amount: -100000, dueFor: '#2' }]
    const due = loanDue(loan, txns, { today: '2026-12-15' })
    expect(due.dueDate).toBeNull()
    expect(due.installmentKey).toBe('#3')
    expect(due.status).toBe('partial')
    expect(due.paid).toBe(30000)
    expect(due.remaining).toBe(70000)
  })

  it('a paid-off loan with no schedule has no due', () => {
    expect(loanDue({ ...loan, installmentsPaid: 6 }, [], { today: '2026-12-15' })).toBeNull()
  })

  it('a scheduled loan names its installment by date', () => {
    const due = loanDue({ ...loan, startDate: '2026-10-05' }, [], { today: '2026-12-15' })
    expect(due.installmentKey).toBe('2026-12-05')
  })
})
