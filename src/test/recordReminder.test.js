// recordReminder.test.js — the "record your money" reminder. Pure scheduling rules (no network, no server):
// when the next reminder is, whether to speak now, and when NOT to nag.
import { describe, it, expect } from '../testkit/expect.js'
import {
  DEFAULT_REMINDER, normalizeReminder, latestDue, nextReminderAt, reminderDue, notificationDue, reminderText,
  NOTIFY_WINDOW_MS,
} from '../lib/recordReminder.js'

// Local-time helper so the tests hold in any time zone.
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const daily = { enabled: true, frequency: 'daily', time: '20:00', weekday: 0 }
const weekly = { enabled: true, frequency: 'weekly', time: '09:30', weekday: 0 } // Sundays

describe('normalizeReminder', () => {
  it('is off by default, at 8 pm every day', () => {
    expect(DEFAULT_REMINDER).toEqual({ enabled: false, frequency: 'daily', time: '20:00', weekday: 0 })
    expect(normalizeReminder(null)).toEqual(DEFAULT_REMINDER)
    expect(normalizeReminder(undefined)).toEqual(DEFAULT_REMINDER)
  })

  it('keeps good values and repairs bad ones', () => {
    expect(normalizeReminder({ enabled: true, frequency: 'weekly', time: '07:05', weekday: 3 }))
      .toEqual({ enabled: true, frequency: 'weekly', time: '07:05', weekday: 3 })
    const bad = normalizeReminder({ enabled: 'yes', frequency: 'hourly', time: '25:99', weekday: 9 })
    expect(bad.enabled).toBe(false)
    expect(bad.frequency).toBe('daily')
    expect(bad.time).toBe('20:00')
    expect(bad.weekday).toBe(0)
  })
})

describe('latestDue and nextReminderAt', () => {
  it('daily: before the time it is still yesterday’s slot, after it is today’s', () => {
    expect(latestDue(daily, at(2026, 12, 17, 19, 59))).toBe(at(2026, 12, 16, 20, 0))
    expect(latestDue(daily, at(2026, 12, 17, 20, 0))).toBe(at(2026, 12, 17, 20, 0))
    expect(latestDue(daily, at(2026, 12, 17, 23, 0))).toBe(at(2026, 12, 17, 20, 0))
  })

  it('daily: the next reminder is always in the future', () => {
    expect(nextReminderAt(daily, at(2026, 12, 17, 19, 0))).toBe(at(2026, 12, 17, 20, 0))
    expect(nextReminderAt(daily, at(2026, 12, 17, 20, 0))).toBe(at(2026, 12, 18, 20, 0))
  })

  it('weekly: lands on the chosen weekday (2026-12-20 is a Sunday)', () => {
    expect(new Date(at(2026, 12, 20)).getDay()).toBe(0)
    expect(latestDue(weekly, at(2026, 12, 17, 12, 0))).toBe(at(2026, 12, 13, 9, 30))
    expect(latestDue(weekly, at(2026, 12, 20, 9, 30))).toBe(at(2026, 12, 20, 9, 30))
    expect(nextReminderAt(weekly, at(2026, 12, 17, 12, 0))).toBe(at(2026, 12, 20, 9, 30))
  })

  it('crosses a month and a year end', () => {
    expect(latestDue(daily, at(2027, 1, 1, 8, 0))).toBe(at(2026, 12, 31, 20, 0))
    expect(nextReminderAt(daily, at(2026, 12, 31, 21, 0))).toBe(at(2027, 1, 1, 20, 0))
  })
})

describe('reminderDue — when the in-app reminder shows', () => {
  const now = at(2026, 12, 17, 21, 0) // an hour after the 8 pm slot
  const real = (createdAt) => [{ id: 1, isSample: 0, createdAt }]

  it('says nothing while the reminder is off', () => {
    expect(reminderDue({ settings: { ...daily, enabled: false }, now, txns: [], meta: {} })).toBe(null)
  })

  it('speaks once the slot has passed and nothing was recorded since the last one', () => {
    const r = reminderDue({ settings: daily, now, txns: real(at(2026, 12, 15, 10)), meta: {} })
    expect(r.dueAt).toBe(at(2026, 12, 17, 20, 0))
  })

  it('does not nag someone who already recorded in this period', () => {
    // Recorded yesterday evening after 8 pm — that counts for "today’s" reminder.
    expect(reminderDue({ settings: daily, now, txns: real(at(2026, 12, 16, 22, 0)), meta: {} })).toBe(null)
    expect(reminderDue({ settings: daily, now, txns: real(at(2026, 12, 17, 12, 0)), meta: {} })).toBe(null)
  })

  it('sample data never counts as having recorded something', () => {
    const sample = [{ id: 1, isSample: 1, createdAt: at(2026, 12, 17, 12, 0) }]
    expect(reminderDue({ settings: daily, now, txns: sample, meta: {} }).dueAt).toBe(at(2026, 12, 17, 20, 0))
  })

  it('a new person with no records is still reminded', () => {
    expect(reminderDue({ settings: daily, now, txns: [], meta: {} }).dueAt).toBe(at(2026, 12, 17, 20, 0))
  })

  it('stays quiet after “Not today”, and speaks again at the next slot', () => {
    const dismissedFor = at(2026, 12, 17, 20, 0)
    expect(reminderDue({ settings: daily, now, txns: [], meta: { dismissedFor } })).toBe(null)
    const tomorrow = at(2026, 12, 18, 20, 30)
    expect(reminderDue({ settings: daily, now: tomorrow, txns: [], meta: { dismissedFor } }).dueAt).toBe(at(2026, 12, 18, 20, 0))
  })

  it('weekly: one recording during the week is enough', () => {
    const sundayNoon = at(2026, 12, 20, 12, 0)
    expect(reminderDue({ settings: weekly, now: sundayNoon, txns: real(at(2026, 12, 16, 8, 0)), meta: {} })).toBe(null)
    expect(reminderDue({ settings: weekly, now: sundayNoon, txns: real(at(2026, 12, 9, 8, 0)), meta: {} }).dueAt).toBe(at(2026, 12, 20, 9, 30))
  })
})

describe('notificationDue — the pop-up, only while the app is open', () => {
  const dueAt = at(2026, 12, 17, 20, 0)
  const args = (now, meta = {}, txns = []) => ({ settings: daily, now, txns, meta })

  it('fires right at the time, once', () => {
    expect(notificationDue(args(dueAt + 20_000)).dueAt).toBe(dueAt)
    expect(notificationDue(args(dueAt + 20_000, { notifiedFor: dueAt }))).toBe(null)
  })

  it('does not fire hours late — the in-app reminder covers that', () => {
    expect(notificationDue(args(dueAt + NOTIFY_WINDOW_MS + 60_000))).toBe(null)
    expect(reminderDue(args(dueAt + NOTIFY_WINDOW_MS + 60_000)).dueAt).toBe(dueAt)
  })

  it('does not fire for someone who already recorded or said “Not today”', () => {
    expect(notificationDue(args(dueAt + 20_000, {}, [{ isSample: 0, createdAt: dueAt - 3_600_000 }]))).toBe(null)
    expect(notificationDue(args(dueAt + 20_000, { dismissedFor: dueAt }))).toBe(null)
  })
})

describe('reminderText', () => {
  it('is plain and carries no amounts or account names', () => {
    expect(reminderText('daily')).toBe('Time to record today’s money in and out.')
    expect(reminderText('weekly')).toBe('Time to record this week’s money in and out.')
    expect(/[\d₱]/.test(reminderText('daily') + reminderText('weekly'))).toBe(false)
  })
})
