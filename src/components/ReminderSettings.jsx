import { useState } from 'react'
import { Bell, CalendarPlus } from 'lucide-react'
import { setMeta } from '../db/db.js'
import { useMeta, useToast } from '../state/store.jsx'
import {
  REMINDER_KEY, WEEKDAYS, normalizeReminder, describeSchedule, nextReminderAt,
} from '../lib/recordReminder.js'
import { buildReminderIcs, REMINDER_ICS_NAME, REMINDER_ICS_TYPE } from '../lib/reminderCalendar.js'
import { downloadBlob } from '../lib/exportData.js'
import { reminderPermission, requestReminderPermission, reminderRegistration, showReminder } from '../lib/reminderNotify.js'
import { Card, Button, Field } from './ui.jsx'

/**
 * Settings card for the "record your money" reminder. Used on the computer and on the phone.
 * The reminder lives on this device only: there is no email or text message, because that would need a server
 * and a phone number or address stored off the device.
 */
export default function ReminderSettings() {
  const raw = useMeta(REMINDER_KEY, null)
  const toast = useToast()
  const [permission, setPermission] = useState(() => reminderPermission())
  const s = normalizeReminder(raw)

  const save = (patch) => setMeta(REMINDER_KEY, { ...s, ...patch })

  async function toggle(on) {
    if (on) {
      // Asking must happen in answer to the tap, so it is done here and not later.
      const result = await requestReminderPermission()
      setPermission(result)
      if (result === 'denied') toast.push('Pop-ups are blocked for this site. The reminder will still show inside PesoLens.', 'warn')
    }
    await save({ enabled: on })
  }

  async function sendTest() {
    const result = await requestReminderPermission()
    setPermission(result)
    const registration = result === 'granted' ? await reminderRegistration() : null
    if (!registration) {
      toast.push(result === 'granted' ? 'Pop-ups work in the installed app. This preview has no service worker.' : 'Pop-ups are not allowed here, so there is nothing to test.', 'warn')
      return
    }
    await showReminder(registration, s.frequency)
  }

  function addToCalendar() {
    const appUrl = `${window.location.origin}${import.meta.env.BASE_URL}`
    downloadBlob(new Blob([buildReminderIcs(s, { appUrl })], { type: REMINDER_ICS_TYPE }), REMINDER_ICS_NAME)
    toast.push('Reminder file saved. Open it to add it to your calendar.', 'good')
  }

  return (
    <Card title={<span className="row" style={{ gap: 7 }}><Bell size={16} /> Reminders</span>} className="mb">
      <label className="check-row">
        <input type="checkbox" checked={s.enabled} onChange={(e) => toggle(e.target.checked)} />
        <span>Remind me to record my money in and out<span className="small muted">Nothing is sent: there is no email or text message, and no account. The reminder stays on this device.</span></span>
      </label>

      {s.enabled && (
        <>
          <div className="inline-fields" style={{ marginTop: 12 }}>
            <Field label="How often">
              <select value={s.frequency} onChange={(e) => save({ frequency: e.target.value })}>
                <option value="daily">Every day</option>
                <option value="weekly">Once a week</option>
              </select>
            </Field>
            {s.frequency === 'weekly' && (
              <Field label="On">
                <select value={s.weekday} onChange={(e) => save({ weekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </Field>
            )}
            <Field label="At">
              <input type="time" value={s.time} onChange={(e) => e.target.value && save({ time: e.target.value })} />
            </Field>
          </div>
          <p className="small muted" style={{ margin: '4px 0 0' }}>
            Reminding you {describeSchedule(s)}. Next: {new Date(nextReminderAt(s, Date.now())).toLocaleString('en-PH', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.
            It skips any time you have already recorded something since the last one.
          </p>
          <p className="small muted" style={{ margin: '8px 0 0' }}>
            {permission === 'granted' && <>The pop-up appears while PesoLens is open, even in the background. If it is closed, the reminder shows the next time you open it.</>}
            {permission === 'default' && <>Allow notifications to get a pop-up while PesoLens is open. Without it, the reminder shows inside the app.</>}
            {permission === 'denied' && <>Pop-ups are blocked for this site in your browser settings. The reminder still shows inside PesoLens.</>}
            {permission === 'unsupported' && <>This browser can’t show pop-ups here (on iPhone, add PesoLens to the Home Screen first). The reminder still shows inside PesoLens.</>}
          </p>
          {permission !== 'unsupported' && permission !== 'denied' && (
            <div style={{ marginTop: 10 }}><Button variant="ghost" size="sm" onClick={sendTest}>Send a test</Button></div>
          )}
          <div className="divider" />
          <div className="row between wrap" style={{ gap: 10 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div className="row-title">Also ring from your calendar</div>
              <p className="small muted" style={{ margin: '3px 0 0' }}>Your phone’s or computer’s own calendar can alert you even when PesoLens is closed. This makes a small file on this device with the same schedule. Nothing is sent.</p>
            </div>
            <Button variant="ghost" onClick={addToCalendar}><CalendarPlus size={16} /> Add to my calendar</Button>
          </div>
        </>
      )}
    </Card>
  )
}
