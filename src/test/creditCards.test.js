import { describe, it, expect } from '../testkit/expect.js'
import { lastPaymentDate, paidThisMonth, nextDueDate, cardStatus, cardNeedsAttention } from '../lib/creditCards.js'

describe('lastPaymentDate', () => {
  it('is the most recent money-in transaction date', () => {
    const txns = [
      { date: '2026-10-05', amount: 500000 },  // payment
      { date: '2026-12-05', amount: 300000 },  // payment, most recent
      { date: '2026-11-20', amount: -120000 }, // purchase, ignored
    ]
    expect(lastPaymentDate(txns)).toBe('2026-12-05')
  })

  it('is null when there are no payments', () => {
    const txns = [{ date: '2026-11-20', amount: -120000 }]
    expect(lastPaymentDate(txns)).toBeNull()
  })

  it('is null for an empty or missing list', () => {
    expect(lastPaymentDate([])).toBeNull()
    expect(lastPaymentDate(undefined)).toBeNull()
  })
})

describe('paidThisMonth', () => {
  it('is true when the last payment landed this month', () => {
    const txns = [{ date: '2026-12-05', amount: 300000 }]
    expect(paidThisMonth(txns, '2026-12-10')).toBe(true)
  })

  it('is false when the last payment was an earlier month', () => {
    const txns = [{ date: '2026-11-05', amount: 300000 }]
    expect(paidThisMonth(txns, '2026-12-10')).toBe(false)
  })

  it('is false with no payments at all', () => {
    expect(paidThisMonth([], '2026-12-10')).toBe(false)
  })
})

describe('nextDueDate', () => {
  it('is this month\'s occurrence when the due day has not passed yet', () => {
    expect(nextDueDate(28, '2026-12-10')).toBe('2026-12-28')
  })

  it('rolls over to next month once the due day has passed', () => {
    expect(nextDueDate(5, '2026-12-10')).toBe('2027-01-05')
  })

  it('is today\'s date when the due day is today', () => {
    expect(nextDueDate(10, '2026-12-10')).toBe('2026-12-10')
  })

  it('clamps to the real last day of a shorter month', () => {
    expect(nextDueDate(31, '2027-02-01')).toBe('2027-02-28')
  })

  it('is null when no due day is set', () => {
    expect(nextDueDate(null, '2026-12-10')).toBeNull()
    expect(nextDueDate(0, '2026-12-10')).toBeNull()
  })
})

describe('cardStatus', () => {
  it('is "none" when there is no balance owed, regardless of payment history', () => {
    const txns = [{ date: '2026-09-01', amount: 300000 }]
    expect(cardStatus(0, txns, 15, '2026-12-10').status).toBe('none')
    expect(cardStatus(-500, txns, 15, '2026-12-10').status).toBe('none')
  })

  it('is "paid" when a balance is owed but this month\'s payment already landed', () => {
    const txns = [{ date: '2026-12-05', amount: 300000 }]
    const r = cardStatus(150000, txns, 28, '2026-12-10')
    expect(r.status).toBe('paid')
    expect(r.lastPaymentDate).toBe('2026-12-05')
  })

  it('is "overdue" when the recurring due day has already passed this month, unpaid', () => {
    const r = cardStatus(150000, [], 5, '2026-12-10')
    expect(r.status).toBe('overdue')
    expect(r.dueDate).toBe('2026-12-05') // the date that passed, not next month's
  })

  it('is "due" when the due day hasn\'t passed yet this month, unpaid', () => {
    const r = cardStatus(150000, [], 28, '2026-12-10')
    expect(r.status).toBe('due')
    expect(r.dueDate).toBe('2026-12-28')
  })

  it('is "due" with no due day set and no payment history at all', () => {
    const r = cardStatus(150000, [], null, '2026-12-10')
    expect(r.status).toBe('due')
    expect(r.dueDate).toBeNull()
  })
})

describe('cardNeedsAttention', () => {
  it('is true for both "due" and "overdue"', () => {
    expect(cardNeedsAttention(150000, [], 28, '2026-12-10')).toBe(true) // due
    expect(cardNeedsAttention(150000, [], 5, '2026-12-10')).toBe(true)  // overdue
  })

  it('is false once paid this month, or once there is no balance', () => {
    expect(cardNeedsAttention(150000, [{ date: '2026-12-05', amount: 300000 }], 28, '2026-12-10')).toBe(false)
    expect(cardNeedsAttention(0, [], 28, '2026-12-10')).toBe(false)
  })
})
