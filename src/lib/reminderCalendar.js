// reminderCalendar.js — the same "time to record" reminder as a calendar file (.ics).
//
// A browser cannot wake a closed web app on a schedule, but the phone's or computer's own calendar can ring any time.
// This builds a repeating event with an alarm, entirely on this device, for the user to add to that calendar.
// Nothing is uploaded or sent, and the text carries no financial data.

import { normalizeReminder, nextReminderAt, reminderText } from './recordReminder.js'

export const REMINDER_ICS_NAME = 'pesolens-reminder.ics'
export const REMINDER_ICS_TYPE = 'text/calendar;charset=utf-8'

// One fixed id: adding the file again updates the event instead of stacking a second copy.
const UID = 'record-reminder@pesolens'
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const EVENT_MINUTES = 15

const pad = (n) => String(n).padStart(2, '0')

/** Local wall-clock time with no zone ("floating"), so it rings at the same hour wherever the phone goes. */
function local(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`
}

function utc(ms) {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
}

const escapeText = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')

/** Lines may not be longer than 75 characters; the rest continues on the next line after one space. */
function fold(line) {
  if (line.length <= 75) return line
  const out = [line.slice(0, 75)]
  for (let i = 75; i < line.length; i += 74) out.push(' ' + line.slice(i, i + 74))
  return out.join('\r\n')
}

/**
 * @param settings  the reminder settings (frequency, time, weekday)
 * @param opts.now  the clock, for the first occurrence and the stamp
 * @param opts.appUrl  optional: the address of this app, so tapping the event can open it
 */
export function buildReminderIcs(settings, { now = Date.now(), appUrl } = {}) {
  const s = normalizeReminder(settings)
  const start = nextReminderAt(s, now)
  const rule = s.frequency === 'weekly' ? `FREQ=WEEKLY;BYDAY=${DAY_CODES[s.weekday]}` : 'FREQ=DAILY'

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PesoLens//Record reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${UID}`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${local(start)}`,
    `DTEND:${local(start + EVENT_MINUTES * 60 * 1000)}`,
    `RRULE:${rule}`,
    'SUMMARY:Record my money in and out',
    `DESCRIPTION:${escapeText(`${reminderText(s.frequency)} Open PesoLens to add it.`)}`,
    ...(appUrl ? [`URL:${appUrl}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Record my money in and out',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}
