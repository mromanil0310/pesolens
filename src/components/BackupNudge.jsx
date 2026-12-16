import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ShieldAlert } from 'lucide-react'
import { db, setMeta } from '../db/db.js'
import { backupStatus, backupNudgeText, SNOOZE_MS } from '../lib/backupNudge.js'
import { useTransactions } from '../state/store.jsx'

/** true / false once the browser says whether it promised to keep our storage; null while unknown. */
export function usePersisted() {
  const [persisted, setPersisted] = useState(null)
  useEffect(() => {
    let alive = true
    navigator.storage?.persisted?.().then((p) => { if (alive) setPersisted(Boolean(p)) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return persisted
}

export const NOT_PERSISTED_NOTE = 'This browser hasn’t promised to keep your data. It can be cleared if the device is short on space or you don’t open the app for a while — so backing up matters even more.'

/**
 * A quiet, dismissible reminder to back up. Shows only when there is real data that
 * isn't in a backup (see lib/backupNudge.js), and goes away for a day when dismissed.
 */
export default function BackupNudge({ mode }) {
  const txns = useTransactions()
  const persisted = usePersisted()
  const meta = useLiveQuery(async () => {
    const [a, b, c] = await db.meta.bulkGet(['lastBackupAt', 'lastBackupTxnCount', 'backupNudgeSnoozedUntil'])
    return { lastBackupAt: a?.value, lastBackupTxnCount: b?.value, snoozedUntil: c?.value }
  }, [], null)

  if (!txns || !meta) return null
  const status = backupStatus({ now: Date.now(), mode, txns, meta })
  if (!status) return null

  return (
    <div className="banner warn mb nudge" role="status">
      <ShieldAlert size={18} />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div>{backupNudgeText(status, mode)}</div>
        {persisted === false && mode !== 'mobile' && (
          <details className="small" style={{ marginTop: 4 }}><summary>This browser may clear your data</summary>{NOT_PERSISTED_NOTE}</details>
        )}
        <div className="row wrap" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
          {mode === 'mobile' && <Link to="/send" className="btn primary sm">Send to computer</Link>}
          <Link to="/settings" className={`btn sm ${mode === 'mobile' ? 'ghost' : 'primary'}`}>Back up now</Link>
          <button type="button" className="link-btn small" onClick={() => setMeta('backupNudgeSnoozedUntil', Date.now() + SNOOZE_MS)}>Remind me tomorrow</button>
        </div>
      </div>
    </div>
  )
}
