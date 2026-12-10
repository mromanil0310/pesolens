import { describe, it, expect } from '../testkit/expect.js'
import { lastPaymentDate, paidThisMonth, cardStatus, cardNeedsAttention } from '../lib/creditCards.js'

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

describe('cardStatus', () => {
  it('is "none" when there is no balance owed, regardless of payment history', () => {
    const txns = [{ date: '2026-09-01', amount: 300000 }]
    expect(cardStatus(0, txns, '2026-12-10').status).toBe('none')
    expect(cardStatus(-500, txns, '2026-12-10').status).toBe('none')
  })

  it('is "paid" when a balance is owed but this month\'s payment already landed', () => {
    const txns = [{ date: '2026-12-05', amount: 300000 }]
    const r = cardStatus(150000, txns, '2026-12-10')
    expect(r.status).toBe('paid')
    expect(r.lastPaymentDate).toBe('2026-12-05')
  })

  it('is "due" when a balance is owed and nothing has been paid this month', () => {
    const txns = [{ date: '2026-11-05', amount: 300000 }]
    const r = cardStatus(150000, txns, '2026-12-10')
    expect(r.status).toBe('due')
    expect(r.lastPaymentDate).toBe('2026-11-05')
  })

  it('is "due" with no payment history at all', () => {
    expect(cardStatus(150000, [], '2026-12-10').status).toBe('due')
  })
})

describe('cardNeedsAttention', () => {
  it('mirrors cardStatus: only "due" needs attention', () => {
    expect(cardNeedsAttention(150000, [], '2026-12-10')).toBe(true)
    expect(cardNeedsAttention(0, [], '2026-12-10')).toBe(false)
    expect(cardNeedsAttention(150000, [{ date: '2026-11-01', amount: 100 }], '2026-12-10')).toBe(true)
    expect(cardNeedsAttention(150000, [{ date: '2026-12-05', amount: 300000 }], '2026-12-10')).toBe(false)
  })
})
