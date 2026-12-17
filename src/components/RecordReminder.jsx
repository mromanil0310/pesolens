import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bell } from 'lucide-react'
import { db, getMeta, setMeta } from '../db/db.js'
import {
  REMINDER_KEY, REMINDER_DISMISSED_KEY, REMINDER_NOTIFIED_KEY,
  normalizeReminder, reminderDue, notificationDue, reminderText,
} from '../lib/recordReminder.js'
import { reminderPermission, reminderRegistration, showReminder } from '../lib/reminderNotify.js'

const CHECK_EVERY_MS = 30 * 1000

/**
 * Quiet reminder to record money in and out, shown when the user's chosen time has passed and nothing was recorded
 * since. "Not today" hides it until the next slot. Off unless the user turned it on in Settings.
 */
export default function RecordReminder({ mode }) {
  const state = useLiveQuery(async () => {
    const [settings, dismissedFor] = await Promise.all([getMeta(REMINDER_KEY), getMeta(REMINDER_DISMISSED_KEY)])
    const s = normalizeReminder(settings)
    if (!s.enabled) return { settings: s, dismissedFor, txns: [] }
    // Only the newest real records matter: "did anything get recorded since the last slot?"
    const txns = await db.transactions.filter((t) => !t.isSample).toArray()
    return { settings: s, dismissedFor, txns }
  }, [], null)

  if (!state) return null
  const due = reminderDue({ settings: state.settings, now: Date.now(), txns: state.txns, meta: { dismissedFor: state.dismissedFor } })
  if (!due) return null

  return (
    <div className="banner info mb nudge" role="status">
      <Bell size={18} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div>{reminderText(state.settings.frequency)}</div>
        <div className="row wrap" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
          <Link to={mode === 'mobile' ? '/add' : '/transactions'} className="btn primary sm">
            {mode === 'mobile' ? 'Add an expense' : 'Add a transaction'}
          </Link>
          <button type="button" className="link-btn small" onClick={() => setMeta(REMINDER_DISMISSED_KEY, due.dueAt)}>Not today</button>
        </div>
      </div>
    </div>
  )
}

/**
 * Raises the "time to record" pop-up at the chosen time while PesoLens is open (even in the background).
 * Mount once, in the app shell. Does nothing unless the reminder is on and the browser has allowed notifications.
 */
export function useReminderTicker() {
  useEffect(() => {
    let busy = false
    async function check() {
      if (busy || reminderPermission() !== 'granted') return
      busy = true
      try {
        const [raw, dismissedFor, notifiedFor] = await Promise.all([
          getMeta(REMINDER_KEY), getMeta(REMINDER_DISMISSED_KEY), getMeta(REMINDER_NOTIFIED_KEY),
        ])
        const settings = normalizeReminder(raw)
        const meta = { dismissedFor, notifiedFor }
        const now = Date.now()
        // Cheap test first (time window, already told, dismissed); only then look at the records.
        if (!notificationDue({ settings, now, txns: [], meta })) return
        const txns = await db.transactions.filter((t) => !t.isSample).toArray()
        const due = notificationDue({ settings, now, txns, meta })
        if (!due) return
        const registration = await reminderRegistration()
        if (!registration) return
        await setMeta(REMINDER_NOTIFIED_KEY, due.dueAt) // before showing, so a second open tab does not repeat it
        await showReminder(registration, settings.frequency)
      } finally {
        busy = false
      }
    }
    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    const wake = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', wake)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', wake) }
  }, [])
}
