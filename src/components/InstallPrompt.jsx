import { useLiveQuery } from 'dexie-react-hooks'
import { Smartphone } from 'lucide-react'
import { db, setMeta } from '../db/db.js'
import { detectPlatform, installStatus, installPromptText, SNOOZE_MS } from '../lib/installPrompt.js'

/** Whether the app is running in its installed, standalone form (not inside a browser tab). */
function isInstalled() {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true
  if (window.navigator?.standalone) return true   // iOS Safari pins this on an added-to-Home-Screen app
  return false
}

/**
 * A quiet, platform-aware invitation to add PesoLens to the Home Screen (iPhone),
 * install it (Android), or dock it (desktop). Hidden when already installed, when
 * the platform can't be identified, or while a dismissal is still in effect. The
 * same help text still lives in Settings for anyone who wants to look it up later.
 */
export default function InstallPrompt() {
  const meta = useLiveQuery(async () => {
    const row = await db.meta.get('installPromptSnoozedUntil')
    return { snoozedUntil: row?.value }
  }, [], null)

  if (!meta) return null
  const platform = detectPlatform(typeof navigator === 'undefined' ? '' : navigator.userAgent || '')
  const env = { installed: isInstalled(), platform }
  const status = installStatus({ now: Date.now(), env, meta })
  if (!status) return null

  const text = installPromptText(status.platform)
  return (
    <div className="banner info mb nudge" role="status">
      <Smartphone size={18} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div><strong>{text.headline}</strong></div>
        <div className="small" style={{ marginTop: 2 }}>{text.why}</div>
        <ol className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          {text.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
          <button type="button" className="link-btn small" onClick={() => setMeta('installPromptSnoozedUntil', Date.now() + SNOOZE_MS)}>Not now</button>
        </div>
      </div>
    </div>
  )
}
