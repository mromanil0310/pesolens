// reminderCalendar.test.js — the "add to my calendar" file. A repeating event with an alarm, made on this device and
// handed to the phone's or computer's own calendar, which rings even when PesoLens is closed. Nothing is sent.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { buildReminderIcs, REMINDER_ICS_NAME } from '../lib/reminderCalendar.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const now = at(2026, 12, 17, 19, 0) // Thursday, an hour before the 8 pm slot
const daily = { enabled: true, frequency: 'daily', time: '20:00', weekday: 0 }
const weekly = { enabled: true, frequency: 'weekly', time: '09:30', weekday: 3 } // Wednesdays
const lines = (ics) => ics.split('\r\n')

describe('buildReminderIcs', () => {
  it('is a valid calendar file: CRLF lines, one event, one alarm', () => {
    const ics = buildReminderIcs(daily, { now })
    const l = lines(ics)
    expect(l[0]).toBe('BEGIN:VCALENDAR')
    expect(l.includes('VERSION:2.0')).toBe(true)
    expect(l.includes('BEGIN:VEVENT')).toBe(true)
    expect(l.includes('BEGIN:VALARM')).toBe(true)
    expect(l.includes('TRIGGER:PT0M')).toBe(true)
    expect(l.includes('ACTION:DISPLAY')).toBe(true)
    expect(l[l.length - 2]).toBe('END:VCALENDAR')
    expect(l[l.length - 1]).toBe('')
    expect(ics.includes('\n') && !/[^\r]\n/.test(ics)).toBe(true)
  })

  it('daily: repeats every day, starting at the next slot, in the device’s own time zone', () => {
    const l = lines(buildReminderIcs(daily, { now }))
    expect(l.includes('RRULE:FREQ=DAILY')).toBe(true)
    expect(l.includes('DTSTART:20261217T200000')).toBe(true) // floating local time: no Z, no zone
    expect(l.includes('DTEND:20261217T201500')).toBe(true)
  })

  it('weekly: repeats on the chosen weekday', () => {
    const l = lines(buildReminderIcs(weekly, { now }))
    expect(l.includes('RRULE:FREQ=WEEKLY;BYDAY=WE')).toBe(true)
    expect(l.includes('DTSTART:20261223T093000')).toBe(true) // the next Wednesday
    const sunday = lines(buildReminderIcs({ ...weekly, weekday: 0 }, { now }))
    expect(sunday.includes('RRULE:FREQ=WEEKLY;BYDAY=SU')).toBe(true)
  })

  it('uses the same id every time, so adding it again updates it instead of stacking copies', () => {
    const a = lines(buildReminderIcs(daily, { now })).find((x) => x.startsWith('UID:'))
    const b = lines(buildReminderIcs(weekly, { now: now + 86_400_000 })).find((x) => x.startsWith('UID:'))
    expect(a).toBe(b)
    expect(a.includes('pesolens')).toBe(true)
  })

  it('carries only plain wording: no amounts, accounts or names', () => {
    const l = lines(buildReminderIcs(daily, { now }))
    expect(l.includes('SUMMARY:Record my money in and out')).toBe(true)
    const text = l.filter((x) => /^(SUMMARY|DESCRIPTION)/.test(x)).join(' ')
    expect(text.includes('PesoLens')).toBe(true)
    expect(/[₱\d]/.test(text)).toBe(false)
  })

  it('can point at the app, and folds long lines to 75 characters', () => {
    const appUrl = 'https://example.test/' + 'a'.repeat(120)
    const ics = buildReminderIcs(daily, { now, appUrl })
    expect(lines(ics).every((x) => x.length <= 75)).toBe(true)
    expect(ics.replace(/\r\n /g, '').includes(`URL:${appUrl}`)).toBe(true)
  })

  it('names the file clearly', () => {
    expect(REMINDER_ICS_NAME).toBe('pesolens-reminder.ics')
  })
})

describe('wiring', () => {
  it('Settings offers it as a button, and says why it is worth having', () => {
    const card = read('../components/ReminderSettings.jsx')
    expect(card.includes('buildReminderIcs')).toBe(true)
    expect(card.includes('Add to my calendar')).toBe(true)
    expect(card.includes('even when PesoLens is closed')).toBe(true)
  })
})
