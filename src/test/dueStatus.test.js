import { describe, it, expect } from '../testkit/expect.js'
import { dueStatus, sumPaid } from '../lib/dueStatus.js'

const TODAY = '2026-12-15'

describe('dueStatus — one rule for every kind of due', () => {
  it('is upcoming when nothing is paid and the date has not passed', () => {
    expect(dueStatus({ dueDate: '2026-12-20', amount: 100000, paid: 0 }, TODAY))
      .toEqual({ status: 'upcoming', paid: 0, remaining: 100000 })
  })

  it('is overdue when nothing is paid and the date has passed', () => {
    expect(dueStatus({ dueDate: '2026-12-10', amount: 100000, paid: 0 }, TODAY).status).toBe('overdue')
  })

  it('is due today, not overdue, on the due date itself', () => {
    expect(dueStatus({ dueDate: TODAY, amount: 100000, paid: 0 }, TODAY).status).toBe('upcoming')
  })

  it('is partial when some of it is paid and the date has not passed', () => {
    expect(dueStatus({ dueDate: '2026-12-20', amount: 100000, paid: 40000 }, TODAY))
      .toEqual({ status: 'partial', paid: 40000, remaining: 60000 })
  })

  it('stays overdue when only part of a past-due amount was paid, and says what is left', () => {
    expect(dueStatus({ dueDate: '2026-12-10', amount: 100000, paid: 40000 }, TODAY))
      .toEqual({ status: 'overdue', paid: 40000, remaining: 60000 })
  })

  it('is paid once the payments reach the amount, exactly or more', () => {
    expect(dueStatus({ dueDate: '2026-12-10', amount: 100000, paid: 100000 }, TODAY).status).toBe('paid')
    const over = dueStatus({ dueDate: '2026-12-10', amount: 100000, paid: 120000 }, TODAY)
    expect(over.status).toBe('paid')
    expect(over.remaining).toBe(0)
  })

  it('is paid, with nothing left, when the amount itself is zero', () => {
    expect(dueStatus({ dueDate: '2026-12-10', amount: 0, paid: 0 }, TODAY))
      .toEqual({ status: 'paid', paid: 0, remaining: 0 })
  })
})

describe('sumPaid', () => {
  it('adds up the size of money-out payments, in whole centavos', () => {
    expect(sumPaid([{ amount: -40000 }, { amount: -60050 }])).toBe(100050)
  })

  it('counts a card payment received (money in) by its size too', () => {
    expect(sumPaid([{ amount: 25000 }])).toBe(25000)
  })

  it('is 0 for nothing', () => {
    expect(sumPaid([])).toBe(0)
    expect(sumPaid(undefined)).toBe(0)
  })
})
