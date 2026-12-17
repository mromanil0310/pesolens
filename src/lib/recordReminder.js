// recordReminder.js — a nudge to record money in and out. Most people forget small spending by the
// evening, so the app asks at a time the user picks (every day, or once a week).
//
// Pure: it works from the settings, the clock and what was recorded. Nothing here is sent anywhere — there is
// no server, no email and no text message; the pop-up is raised on this device by the app itself
// (see reminderNotify.js).

export const REMINDER_KEY = 'recordReminder'
export const REMINDER_DISMISSED_KEY = 'recordReminderDismissedFor'
export const REMINDER_NOTIFIED_KEY = 'recordReminderNotifiedFor'

// A pop-up is only raised close to its time. Later than this, the in-app reminder covers it, so opening the app in
// the morning does not shout about last night.
export const NOTIFY_WINDOW_MS = 2 * 60 * 60 * 1000

export const DEFAULT_REMINDER = { enabled: false, frequency: 'daily', time: '20:00', weekday: 0 }

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Settings as stored may be missing or hand-edited; always return something usable. */
export function normalizeReminder(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: r.enabled === true,
    frequency: r.frequency === 'weekly' ? 'weekly' : 'daily',
    time: typeof r.time === 'string' && TIME.test(r.time) ? r.time : DEFAULT_REMINDER.time,
    weekday: Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6 ? r.weekday : DEFAULT_REMINDER.weekday,
  }
}

const hm = (time) => time.split(':').map(Number)

/** Local date at `time` on the calendar day `base` falls on, shifted by `days` calendar days (DST-safe). */
function slot(base, time, days = 0) {
  const [h, m] = hm(time)
  const d = new Date(base)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m, 0, 0).getTime()
}

/** The most recent scheduled moment at or before `now`. */
export function latestDue(settings, now) {
  const s = normalizeReminder(settings)
  const today = slot(now, s.time)
  if (s.frequency === 'daily') return today <= now ? today : slot(now, s.time, -1)
  const back = (new Date(now).getDay() - s.weekday + 7) % 7
  const candidate = slot(now, s.time, -back)
  return candidate <= now ? candidate : slot(now, s.time, -back - 7)
}

/** The scheduled moment before `due` — the start of the period that `due` closes. */
function slotBefore(settings, due) {
  const s = normalizeReminder(settings)
  return slot(due, s.time, s.frequency === 'daily' ? -1 : -7)
}

/** The first scheduled moment strictly after `now`. */
export function nextReminderAt(settings, now) {
  const s = normalizeReminder(settings)
  return slot(latestDue(s, now), s.time, s.frequency === 'daily' ? 1 : 7)
}

/**
 * Should the in-app reminder show right now? Returns `{ dueAt }` or null.
 *   - off → null
 *   - something real was recorded since the previous slot → null (no nagging the people who already did)
 *   - dismissed for this slot ("Not today") → null
 * Sample records never count as having recorded something.
 */
export function reminderDue({ settings, now, txns, meta = {} }) {
  const s = normalizeReminder(settings)
  if (!s.enabled) return null
  const dueAt = latestDue(s, now)
  if (meta.dismissedFor && meta.dismissedFor >= dueAt) return null
  const since = slotBefore(s, dueAt)
  const recorded = (txns || []).some((t) => !t.isSample && (t.createdAt || 0) >= since)
  return recorded ? null : { dueAt }
}

/** Should a pop-up be raised right now? Same rules, plus: only near its time, and only once per slot. */
export function notificationDue({ settings, now, txns, meta = {} }) {
  const r = reminderDue({ settings, now, txns, meta })
  if (!r) return null
  if (now - r.dueAt > NOTIFY_WINDOW_MS) return null
  if (meta.notifiedFor && meta.notifiedFor >= r.dueAt) return null
  return r
}

/** Plain wording; never an amount, an account or a name — a pop-up can show on a locked screen. */
export function reminderText(frequency) {
  return frequency === 'weekly'
    ? 'Time to record this week’s money in and out.'
    : 'Time to record today’s money in and out.'
}

export function describeSchedule(settings) {
  const s = normalizeReminder(settings)
  const [h, m] = hm(s.time)
  const clock = new Date(2000, 0, 1, h, m).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })
  return s.frequency === 'weekly' ? `every ${WEEKDAYS[s.weekday]} at ${clock}` : `every day at ${clock}`
}
