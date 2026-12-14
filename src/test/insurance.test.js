import { describe, it, expect } from '../testkit/expect.js'
import {
  INSURANCE_TYPES, dueDatesInRange, matchDuesToPayments, policyDueSchedule, nearestDue,
  monthlyCost, annualCost, dueInMonth, totalDueInMonth,
} from '../lib/insurance.js'

describe('insurance policy types', () => {
  it('covers Life, Health, Car and a catch-all Other', () => {
    const values = INSURANCE_TYPES.map((t) => t.value)
    expect(values).toContain('life')
    expect(values).toContain('health')
    expect(values).toContain('car')
    expect(values).toContain('other')
  })
})

describe('monthlyCost / annualCost', () => {
  it('monthly premium is itself, annualized ×12', () => {
    expect(monthlyCost(100000, 'monthly')).toBe(100000)
    expect(annualCost(100000, 'monthly')).toBe(1200000)
  })
  it('quarterly premium is divided by 3 a month, ×4 a year', () => {
    expect(monthlyCost(300000, 'quarterly')).toBe(100000)
    expect(annualCost(300000, 'quarterly')).toBe(1200000)
  })
  it('annual premium is divided by 12 a month, itself a year', () => {
    expect(monthlyCost(1200000, 'annual')).toBe(100000)
    expect(annualCost(1200000, 'annual')).toBe(1200000)
  })
})

describe('dueDatesInRange', () => {
  it('walks forward monthly from the start date, inclusive of the range', () => {
    const policy = { startDate: '2026-01-10', frequency: 'monthly' }
    const dues = dueDatesInRange(policy, '2026-01-01', '2026-04-01')
    expect(dues).toEqual(['2026-01-10', '2026-02-10', '2026-03-10'])
  })

  it('skips forward to the first due on/after `from`, even if start date is long past', () => {
    const policy = { startDate: '2020-01-10', frequency: 'monthly' }
    const dues = dueDatesInRange(policy, '2026-01-01', '2026-02-01')
    expect(dues).toEqual(['2026-01-10'])
  })

  it('annual frequency steps by year', () => {
    const policy = { startDate: '2025-06-15', frequency: 'annual' }
    const dues = dueDatesInRange(policy, '2025-01-01', '2027-01-01')
    expect(dues).toEqual(['2025-06-15', '2026-06-15'])
  })

  it('returns nothing without a start date', () => {
    expect(dueDatesInRange({ frequency: 'monthly' }, '2026-01-01', '2026-02-01')).toEqual([])
  })

  it('stops generating dues past an optional end date', () => {
    const policy = { startDate: '2026-01-10', frequency: 'monthly', endDate: '2026-02-15' }
    const dues = dueDatesInRange(policy, '2026-01-01', '2026-04-01')
    expect(dues).toEqual(['2026-01-10', '2026-02-10'])
  })

  it('returns nothing when the range starts after the end date', () => {
    const policy = { startDate: '2026-01-10', frequency: 'monthly', endDate: '2026-02-15' }
    expect(dueDatesInRange(policy, '2026-03-01', '2026-04-01')).toEqual([])
  })

  it('an end date that is still ahead of the range has no effect', () => {
    const policy = { startDate: '2026-01-10', frequency: 'monthly', endDate: '2030-01-01' }
    const dues = dueDatesInRange(policy, '2026-01-01', '2026-03-01')
    expect(dues).toEqual(['2026-01-10', '2026-02-10'])
  })
})

describe('matchDuesToPayments', () => {
  const policy = { id: 1, premiumAmount: 120000, frequency: 'monthly', accountId: 7 }

  it('matches a same-amount Insurance transaction near the due date as paid', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-03-11', amount: -120000, category: 'Insurance', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-03-10'], txns, { today: '2026-03-15' })
    expect(result[0].status).toBe('paid')
    expect(result[0].transaction.id).toBe('a')
  })

  it('ignores a transaction in a different account when the policy names one', () => {
    const txns = [{ id: 'a', accountId: 9, date: '2026-03-21', amount: -120000, category: 'Insurance', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-03-20'], txns, { today: '2026-03-15' })
    expect(result[0].status).toBe('upcoming')
    expect(result[0].transaction).toBeNull()
  })

  it('ignores a transaction not categorized Insurance, even if amount/date match', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-03-11', amount: -120000, category: 'Shopping', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-03-10'], txns, { today: '2026-03-15' })
    expect(result[0].transaction).toBeNull()
  })

  it('ignores a transfer even if it is amount/date/category-shaped like a match', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-03-11', amount: -120000, category: 'Insurance', type: 'transfer' }]
    const result = matchDuesToPayments(policy, ['2026-03-10'], txns, { today: '2026-03-15' })
    expect(result[0].transaction).toBeNull()
  })

  it('rejects an amount more than 10% off the premium', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-03-10', amount: -150000, category: 'Insurance', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-03-10'], txns, { today: '2026-03-15' })
    expect(result[0].transaction).toBeNull()
  })

  it('rejects a payment too far from the due date', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-04-05', amount: -120000, category: 'Insurance', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-03-10'], txns, { today: '2026-03-15' })
    expect(result[0].transaction).toBeNull()
  })

  it('never uses the same transaction for two different dues', () => {
    const txns = [{ id: 'a', accountId: 7, date: '2026-03-10', amount: -120000, category: 'Insurance', type: 'expense' }]
    const result = matchDuesToPayments(policy, ['2026-02-10', '2026-03-10'], txns, { today: '2026-03-15' })
    const matched = result.filter((r) => r.transaction)
    expect(matched.length).toBe(1)
  })

  it('an unmatched past due is overdue; an unmatched future due is upcoming', () => {
    const result = matchDuesToPayments(policy, ['2026-03-01', '2026-04-01'], [], { today: '2026-03-15' })
    expect(result[0].status).toBe('overdue')
    expect(result[1].status).toBe('upcoming')
  })
})

describe('policyDueSchedule + nearestDue', () => {
  it('builds a schedule around today and picks the closest due date to it', () => {
    const policy = { startDate: '2025-06-10', frequency: 'monthly', premiumAmount: 100000 }
    const schedule = policyDueSchedule(policy, [], { monthsBack: 2, monthsAhead: 1, today: '2026-03-15' })
    // Expect roughly Jan 10, Feb 10, Mar 10, Apr 10 within the window.
    expect(schedule.some((d) => d.dueDate === '2026-03-10')).toBe(true)
    const near = nearestDue(schedule, '2026-03-15')
    expect(near.dueDate).toBe('2026-03-10')
  })

  it('nearestDue returns null for an empty schedule', () => {
    expect(nearestDue([], '2026-03-15')).toBeNull()
  })
})

describe('dueInMonth — what is actually billed in a calendar month', () => {
  const quarterly = { startDate: '2026-12-26', frequency: 'quarterly', premiumAmount: 1250000 }

  it('a quarterly premium shows only in its due months', () => {
    expect(dueInMonth(quarterly, '2026-12')).toBe(1250000)
    expect(dueInMonth(quarterly, '2027-01')).toBe(0)
    expect(dueInMonth(quarterly, '2027-02')).toBe(0)
    expect(dueInMonth(quarterly, '2027-03')).toBe(1250000)
  })

  it('a monthly premium shows every month', () => {
    const monthly = { startDate: '2026-05-10', frequency: 'monthly', premiumAmount: 100000 }
    expect(['2026-12', '2027-01', '2027-02'].map((m) => dueInMonth(monthly, m))).toEqual([100000, 100000, 100000])
  })

  it('a yearly premium shows once a year', () => {
    const annual = { startDate: '2026-03-15', frequency: 'annual', premiumAmount: 1200000 }
    expect(dueInMonth(annual, '2027-02')).toBe(0)
    expect(dueInMonth(annual, '2027-03')).toBe(1200000)
    expect(dueInMonth(annual, '2027-04')).toBe(0)
  })

  it('uses an adjusted installment, and nothing after the end date', () => {
    const adjusted = { ...quarterly, adjustments: { '2027-03-26': 1300000 }, endDate: '2027-04-30' }
    expect(dueInMonth(adjusted, '2027-03')).toBe(1300000)
    expect(dueInMonth(adjusted, '2027-06')).toBe(0)
  })

  it('totalDueInMonth adds every policy', () => {
    const monthly = { startDate: '2026-05-10', frequency: 'monthly', premiumAmount: 100000 }
    expect(totalDueInMonth([quarterly, monthly], '2027-01')).toBe(100000)
    expect(totalDueInMonth([quarterly, monthly], '2027-03')).toBe(1350000)
  })
})

describe('matchDuesToPayments — partial and split payments against one due', () => {
  const policy = { id: 3, name: 'Sun Life', startDate: '2026-12-01', frequency: 'monthly', premiumAmount: 200000, accountId: 1 }
  const paid = (amount, date, due) => ({ id: Math.random(), date, amount: -amount, category: 'Insurance', type: 'expense', accountId: 1, insuranceId: 3, insuranceDue: due })

  it('two payments for the same due are added together, not overwritten', () => {
    const [d] = matchDuesToPayments(policy, ['2026-12-01'], [paid(80000, '2026-12-02', '2026-12-01'), paid(120000, '2026-12-05', '2026-12-01')], { today: '2026-12-15' })
    expect(d.paid).toBe(200000)
    expect(d.remaining).toBe(0)
    expect(d.status).toBe('paid')
    expect(d.payments.length).toBe(2)
  })

  it('a payment smaller than the premium leaves the due unpaid, with the remainder shown', () => {
    const [d] = matchDuesToPayments(policy, ['2026-12-20'], [paid(80000, '2026-12-02', '2026-12-20')], { today: '2026-12-15' })
    expect(d.status).toBe('partial')
    expect(d.paid).toBe(80000)
    expect(d.remaining).toBe(120000)
  })

  it('a past-due premium that is only part paid is overdue, with the remainder shown', () => {
    const [d] = matchDuesToPayments(policy, ['2026-12-01'], [paid(80000, '2026-12-02', '2026-12-01')], { today: '2026-12-15' })
    expect(d.status).toBe('overdue')
    expect(d.remaining).toBe(120000)
  })

  it('an adjusted premium for one due is what that due is measured against', () => {
    const adjusted = { ...policy, adjustments: { '2026-12-01': 250000 } }
    const [d] = matchDuesToPayments(adjusted, ['2026-12-01'], [paid(200000, '2026-12-02', '2026-12-01')], { today: '2026-12-15' })
    expect(d.amount).toBe(250000)
    expect(d.status).toBe('overdue')
    expect(d.remaining).toBe(50000)
  })

  it('every due carries paid, remaining and payments, even when untouched', () => {
    const [d] = matchDuesToPayments(policy, ['2027-01-01'], [], { today: '2026-12-15' })
    expect(d.status).toBe('upcoming')
    expect(d.paid).toBe(0)
    expect(d.remaining).toBe(200000)
    expect(d.payments).toEqual([])
  })
})
