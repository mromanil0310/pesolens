// format.js — date and misc formatting helpers.

/** True when (y, m, d) is a real calendar date. m is 1–12, d is 1–31. */
export function isValidYMD(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Normalize many date string formats into an ISO date (YYYY-MM-DD). Returns null if unparseable OR not a real calendar date (e.g. 2026-02-31). */
export function parseDate(input) {
  if (!input) return null
  if (input instanceof Date && !isNaN(input)) return toISODate(input)
  const s = String(input).trim()
  if (!s) return null

  // Already ISO (YYYY-MM-DD or with time).
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (!isValidYMD(y, mo, d)) return null
    return `${m[1]}-${pad(mo)}-${pad(d)}`
  }

  // DD/MM/YYYY or MM/DD/YYYY or DD-MM-YYYY etc.
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/)
  if (m) {
    let [, a, b, y] = m
    if (y.length === 2) y = '20' + y
    // Disambiguate day vs month: a value > 12 can only be the day. When both
    // parts are <= 12 the date is genuinely ambiguous, and PesoLens defaults to
    // DD/MM/YYYY (common on Philippine statements). The import preview shows the
    // parsed date so the user can catch a mis-read before confirming.
    let day, month
    if (Number(a) > 12) { day = a; month = b }        // a can't be a month
    else if (Number(b) > 12) { month = a; day = b }   // b can't be a month
    else { day = a; month = b }                        // ambiguous → DD/MM
    if (!isValidYMD(Number(y), Number(month), Number(day))) return null
    return `${y}-${pad(month)}-${pad(day)}`
  }

  // Textual: "Jan 5, 2026", "5 January 2026", "05-Jan-2026"
  const d = new Date(s)
  if (!isNaN(d)) return toISODate(d)
  return null
}

function pad(n) {
  return String(n).padStart(2, '0')
}

export function toISODate(date) {
  const y = date.getFullYear()
  const m = pad(date.getMonth() + 1)
  const d = pad(date.getDate())
  return `${y}-${m}-${d}`
}

/** Human-friendly date, e.g. "Mar 5, 2026". */
export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso + 'T00:00:00')
  if (isNaN(d)) return iso
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
}

/** Month key (YYYY-MM) from an ISO date. */
export function monthKey(iso) {
  return iso ? iso.slice(0, 7) : ''
}

/** "March 2026" from a YYYY-MM month key. */
export function formatMonth(key) {
  if (!key) return ''
  const [y, m] = key.split('-')
  const d = new Date(Number(y), Number(m) - 1, 1)
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'long' })
}

export function todayISO() {
  return toISODate(new Date())
}

export function currentMonthKey() {
  return todayISO().slice(0, 7)
}

/** Return YYYY-MM for the month `n` months before the given month key. */
/**
 * How to refer to a month in a sentence: "this month" only for the current month, otherwise its name
 * ("in November 2026"), so a label can never describe the wrong month.
 */
export function monthPhrase(key, now = currentMonthKey()) {
  return key === now ? 'this month' : `in ${formatMonth(key)}`
}

/** The month before `key`, as it should read in a comparison: "last month" only when `key` is the current month. */
export function previousMonthLabel(key, now = currentMonthKey()) {
  return key === now ? 'last month' : formatMonth(addMonths(key, -1))
}

export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Days between two ISO dates (absolute). */
export function daysBetween(isoA, isoB) {
  const a = new Date(isoA + 'T00:00:00')
  const b = new Date(isoB + 'T00:00:00')
  return Math.abs(Math.round((a - b) / 86400000))
}

// ---- Timezone-safe, date-only arithmetic -----------------------------------
// These operate purely on YYYY-MM-DD in UTC, so results never shift by a day in
// timezones like Asia/Manila (UTC+8) where local midnight is the previous UTC
// date. Use these instead of local Date + toISOString for calendar math.

/** Last day number (28–31) of month `m` (1–12) in year `y`. */
export function lastDayOfMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Add `n` days to an ISO date. Returns YYYY-MM-DD. */
export function addDaysISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

/** Add `n` months to an ISO date, clamping the day to the target month's last valid day (Jan 31 + 1mo → Feb 28/29). */
export function addMonthsISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12 + 12) % 12 + 1
  const nd = Math.min(d, lastDayOfMonth(ny, nm))
  return `${ny}-${pad(nm)}-${pad(nd)}`
}

/** Add `n` years to an ISO date, clamping Feb 29 to Feb 28 in non-leap years. */
export function addYearsISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const ny = y + n
  const nd = Math.min(d, lastDayOfMonth(ny, m))
  return `${ny}-${pad(m)}-${pad(nd)}`
}
