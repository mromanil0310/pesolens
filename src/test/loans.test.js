import { describe, it, expect } from '../testkit/expect.js'
import { remainingAmount, isPaidOff, nextDueDate, loanStatus, monthsRemaining, needsAttention } from '../lib/loans.js'

describe('remainingAmount', () => {
  it('is the original amount minus monthly due times months paid', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 10 }
    expect(remainingAmount(loan)).toBe(500000 - 120000)
  })

  it('never goes negative, even if over-paid', () => {
    const loan = { originalAmount: 10000, monthlyDue: 12000, monthsPaid: 5 }
    expect(remainingAmount(loan)).toBe(0)
  })

  it('is the full original amount when nothing has been paid', () => {
    expect(remainingAmount({ originalAmount: 500000, monthlyDue: 12000, monthsPaid: 0 })).toBe(500000)
  })
})

describe('isPaidOff', () => {
  it('is false while a balance remains', () => {
    expect(isPaidOff({ originalAmount: 500000, monthlyDue: 12000, monthsPaid: 10 })).toBe(false)
  })
  it('is true once months paid covers the full amount', () => {
    expect(isPaidOff({ originalAmount: 120000, monthlyDue: 12000, monthsPaid: 10 })).toBe(true)
  })
})

describe('nextDueDate', () => {
  it('steps forward one month per month already paid', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 3, startDate: '2026-01-15' }
    expect(nextDueDate(loan)).toBe('2026-04-15')
  })

  it('is null once the loan is paid off', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, monthsPaid: 10, startDate: '2026-01-15' }
    expect(nextDueDate(loan)).toBeNull()
  })

  it('is null without a start date', () => {
    expect(nextDueDate({ originalAmount: 500000, monthlyDue: 12000, monthsPaid: 0 })).toBeNull()
  })

  it('is null once the next installment would fall after the payment end date', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 3, startDate: '2026-01-15', endDate: '2026-03-01' }
    expect(nextDueDate(loan)).toBeNull()
  })
})

describe('loanStatus', () => {
  it('is paid-off once the balance is cleared', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, monthsPaid: 10, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-06-01')).toBe('paid-off')
  })

  it('is overdue when the next due date has passed', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 3, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-05-01')).toBe('overdue') // next due 2026-04-15
  })

  it('is upcoming when the next due date is still ahead', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 3, startDate: '2026-01-15' }
    expect(loanStatus(loan, '2026-04-01')).toBe('upcoming') // next due 2026-04-15
  })
})

describe('needsAttention', () => {
  it('is false once the loan is paid off', () => {
    const loan = { originalAmount: 120000, monthlyDue: 12000, monthsPaid: 10, startDate: '2026-01-15' }
    expect(needsAttention(loan, '2026-06-01')).toBe(false)
  })

  it('is true when the next due date has already passed, even from an earlier month', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 3, startDate: '2026-01-15' } // next due 2026-04-15
    expect(needsAttention(loan, '2026-12-10')).toBe(true)
  })

  it('is true when the next due date falls within the current month, even if the day has not arrived yet', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 10, startDate: '2026-02-28' } // next due 2026-12-28
    expect(needsAttention(loan, '2026-12-10')).toBe(true)
  })

  it('is false when the next due date is in a later month', () => {
    const loan = { originalAmount: 500000, monthlyDue: 12000, monthsPaid: 11, startDate: '2026-02-12' } // next due 2027-01-12
    expect(needsAttention(loan, '2026-12-10')).toBe(false)
  })

  it('is false without a due date to anchor from', () => {
    expect(needsAttention({ originalAmount: 500000, monthlyDue: 12000, monthsPaid: 0 }, '2026-12-10')).toBe(false)
  })
})

describe('monthsRemaining', () => {
  it('rounds a partial month up', () => {
    // remaining 25000, monthlyDue 12000 -> 2.08 months -> 3
    const loan = { originalAmount: 145000, monthlyDue: 12000, monthsPaid: 10 }
    expect(monthsRemaining(loan)).toBe(3)
  })

  it('is zero once paid off', () => {
    expect(monthsRemaining({ originalAmount: 120000, monthlyDue: 12000, monthsPaid: 10 })).toBe(0)
  })
})
