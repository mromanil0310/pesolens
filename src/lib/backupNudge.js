// backupNudge.js — when to remind the user to back up. Browser storage is the only
// copy of their records (and iOS Safari can clear a PWA's storage after about a week
// of not opening it), so a reminder matters more than any other safety feature.
//
// Pure: it looks at what exists and what was last saved, and says whether to speak.
// Nothing here is sent anywhere.

export const DAY_MS = 24 * 60 * 60 * 1000
export const SNOOZE_MS = DAY_MS

const NEVER_BACKED_UP_MIN = 5   // don't pester over the first couple of entries
const STALE_DAYS = 7
const MANY_NEW = 20

/**
 * Returns null when there is nothing to say, otherwise
 * `{ days, unprotected, never }`:
 *   unprotected — real records that are not in any backup (and, on a phone, not sent)
 *   days        — days since the last backup (desktop), or the age of the oldest
 *                 unprotected record (phone); null if there was never a backup
 *   never       — no backup has ever been made on this device
 *
 * meta: { lastBackupAt, lastBackupTxnCount, snoozedUntil }
 */
export function backupStatus({ now, mode, txns, meta = {} }) {
  const real = (txns || []).filter((t) => !t.isSample)
  if (real.length === 0) return null
  if (meta.snoozedUntil && meta.snoozedUntil > now) return null

  const lastBackupAt = meta.lastBackupAt || 0
  const never = !lastBackupAt

  if (mode === 'mobile') {
    // A phone's records are safe once they are on the computer (sent) or in a backup.
    const open = real.filter((t) => !t.exportedAt && (t.createdAt || 0) > lastBackupAt)
    if (open.length === 0) return null
    const oldest = Math.min(...open.map((t) => t.createdAt || now))
    const age = Math.max(0, Math.floor((now - oldest) / DAY_MS))
    const due = open.length >= NEVER_BACKED_UP_MIN || age >= STALE_DAYS
    return due ? { days: never ? null : age, unprotected: open.length, never } : null
  }

  const unprotected = never ? real.length : Math.max(0, real.length - (meta.lastBackupTxnCount ?? 0))
  if (unprotected === 0) return null
  const days = never ? null : Math.floor((now - lastBackupAt) / DAY_MS)
  const due = never ? unprotected >= NEVER_BACKED_UP_MIN : (days >= STALE_DAYS || unprotected >= MANY_NEW)
  return due ? { days, unprotected, never } : null
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

export function backupNudgeText({ days, unprotected, never }, mode) {
  if (mode === 'mobile') {
    return `${plural(unprotected, 'record', 'records')} on this phone ${unprotected === 1 ? 'hasn’t' : 'haven’t'} been sent or backed up. Send ${unprotected === 1 ? 'it' : 'them'} to your computer or back up.`
  }
  if (never) return `You haven’t backed up yet — ${plural(unprotected, 'record', 'records')} only exist in this browser.`
  const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return `Last backup: ${when} · ${plural(unprotected, 'new record', 'new records')} since. Back up now so you don’t lose ${unprotected === 1 ? 'it' : 'them'}.`
}
