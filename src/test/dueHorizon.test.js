// dueHorizon.test.js — Financial Dues looks one month ahead and no further. A due months away only makes the
// "Coming up" figure, the calendar and the by-type totals look bigger than what you can act on. Overdue dues, dues in
// the current month and anything up to the same date next month stay; dues beyond that wait until they are near.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { dueHorizon, withinHorizon, summarizeDues, calendarGroups, KIND_INSURANCE, KIND_SUBSCRIPTION } from '../lib/dues.js'

const page = readFileSync(fileURLToPath(new URL('../pages/Dues.jsx', import.meta.url)), 'utf8')

const TODAY = '2026-12-15'
const due = (name, dueDate, extra = {}) => ({
  key: `${name}-${dueDate}`, kind: KIND_INSURANCE, name, dueDate,
  amount: 100000, paid: 0, remaining: 100000, status: 'upcoming', payments: [], ...extra,
})

describe('dueHorizon — the last day Financial Dues looks at', () => {
  it('is the same date next month', () => {
    expect(dueHorizon('2026-12-15')).toBe('2027-01-15')
  })
  it('crosses the year', () => {
    expect(dueHorizon('2026-12-31')).toBe('2027-01-31')
  })
  it('clamps to the last day of a shorter month, leap years included', () => {
    expect(dueHorizon('2027-01-31')).toBe('2027-02-28')
    expect(dueHorizon('2028-01-31')).toBe('2028-02-29')
    expect(dueHorizon('2026-10-31')).toBe('2026-11-30')
  })
})

describe('withinHorizon — what Financial Dues keeps', () => {
  it('keeps a due on the horizon day and drops one the day after', () => {
    const kept = withinHorizon([due('on', '2027-01-15'), due('after', '2027-01-16')], TODAY)
    expect(kept.map((i) => i.name)).toEqual(['on'])
  })

  it('drops the dues months away (the sample\'s February due) and keeps the near ones', () => {
    const items = [due('Jan 10', '2027-01-10'), due('Jan 20', '2027-01-20'), due('Feb 10', '2027-02-10')]
    expect(withinHorizon(items, TODAY).map((i) => i.name)).toEqual(['Jan 10'])
  })

  it('keeps everything overdue, however old', () => {
    const items = [due('old', '2026-06-01', { status: 'overdue' }), due('yesterday', '2026-12-14', { status: 'overdue' })]
    expect(withinHorizon(items, TODAY).length).toBe(2)
  })

  it('keeps everything in the current month, including a due already paid', () => {
    const items = [due('paid', '2026-12-02', { status: 'paid', paid: 100000, remaining: 0 }), due('end of month', '2026-12-31')]
    expect(withinHorizon(items, TODAY).length).toBe(2)
  })

  it('keeps a due with no date (a card without a due day), since it is owed now', () => {
    expect(withinHorizon([due('card', null)], TODAY).length).toBe(1)
  })

  it('does not change the list it is given, or the items in it', () => {
    const items = [due('a', '2027-03-01'), due('b', '2026-12-20')]
    const before = JSON.stringify(items)
    withinHorizon(items, TODAY)
    expect(JSON.stringify(items)).toBe(before)
  })

  it('handles empty and missing input', () => {
    expect(withinHorizon([], TODAY)).toEqual([])
    expect(withinHorizon(null, TODAY)).toEqual([])
  })

  it('moves with the date: the same February due comes into view a month before', () => {
    const feb = due('Feb 10', '2027-02-10')
    expect(withinHorizon([feb], '2027-01-09').length).toBe(0)
    expect(withinHorizon([feb], '2027-01-10').length).toBe(1)
  })
})

describe('the totals and the calendar only see what is kept', () => {
  const items = [
    due('overdue', '2026-12-01', { status: 'overdue', kind: KIND_SUBSCRIPTION, amount: 50000, remaining: 50000 }),
    due('Dec 20', '2026-12-20'),
    due('Jan 10', '2027-01-10'),
    due('Jan 20', '2027-01-20'),
    due('Feb 10', '2027-02-10'),
  ]
  const kept = withinHorizon(items, TODAY)

  it('"Coming up" no longer counts the far dues', () => {
    expect(summarizeDues(items, TODAY).upcoming).toEqual({ count: 4, amount: 400000 }) // Dec 20, Jan 10, Jan 20 and Feb 10
    expect(summarizeDues(kept, TODAY).upcoming).toEqual({ count: 2, amount: 200000 })
  })

  it('the by-type totals drop them too', () => {
    expect(summarizeDues(kept, TODAY).byKind[KIND_INSURANCE]).toEqual({ count: 2, amount: 200000 })
  })

  it('overdue and this month are unchanged', () => {
    const a = summarizeDues(items, TODAY), b = summarizeDues(kept, TODAY)
    expect(b.overdue).toEqual(a.overdue)
    expect(b.thisMonth).toEqual(a.thisMonth)
    expect(b.outstanding).toBe(a.outstanding)
  })

  it('the calendar lists nothing beyond the horizon', () => {
    const dates = calendarGroups(kept, { from: TODAY, to: dueHorizon(TODAY) }).map((g) => g.date)
    expect(dates).toEqual(['2026-12-01', '2026-12-20', '2027-01-10'])
  })
})

describe('the Financial Dues page uses it', () => {
  it('filters the items with withinHorizon, before totals and calendar are built', () => {
    expect(page.includes('withinHorizon(')).toBe(true)
    expect(page.indexOf('withinHorizon(') < page.indexOf('summarizeDues(')).toBe(true)
  })
  it('has no fixed 60-day window left, and says what it shows', () => {
    expect(page.includes('CALENDAR_DAYS')).toBe(false)
    expect(page.includes('formatDate(dueHorizon(today))')).toBe(true)
  })
})
