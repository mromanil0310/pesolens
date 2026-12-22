import { usePersisted, NOT_PERSISTED_NOTE } from '../../components/BackupNudge.jsx'
import ThemePicker from '../../components/ThemePicker.jsx'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { setMeta } from '../../db/db.js'
import { createBackup } from '../../lib/backup.js'
import { downloadBlob } from '../../lib/exportData.js'
import { useMeta, useToast } from '../../state/store.jsx'
import { todayISO } from '../../lib/format.js'
import { Card, Button, Field } from '../../components/ui.jsx'
import ModeCard from '../../components/ModeCard.jsx'
import InstallHelp from '../../components/InstallHelp.jsx'
import ReminderSettings from '../../components/ReminderSettings.jsx'
import { formatVersion } from '../../lib/appVersion.js'

// Build-time globals injected by Vite's `define` (see vite.config.js). In a
// non-Vite runtime (tests, SSR) they are undefined and formatVersion treats
// them as missing fields.
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : undefined
const BUILD_HASH = typeof __BUILD_HASH__ === 'string' ? __BUILD_HASH__ : undefined
const BUILD_DATE = typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : undefined

export default function MobileSettings() {
  const keepImages = useMeta('keepReceiptImages', false)
  const persisted = usePersisted()
  const toast = useToast()
  const [password, setPassword] = useState('')

  async function backup() {
    const { blob, ext, encrypted } = await createBackup(password || null)
    downloadBlob(blob, `pesolens-backup-${todayISO()}.${ext}`)
    toast.push(encrypted ? 'Encrypted backup saved.' : 'Backup saved.', 'good')
  }

  return (
    <>
      <div className="page-head"><h1>Settings</h1></div>
      <Card title="Appearance" className="mb">
        <ThemePicker />
      </Card>

      <ModeCard mode="mobile" />

      <Card title="Receipt photos" className="mb">
        <label className="check-row">
          <input type="checkbox" checked={Boolean(keepImages)} onChange={(e) => setMeta('keepReceiptImages', e.target.checked)} />
          <span>Keep photos after saving the expense<span className="small muted">Off by default. Photos use space on this device and are not part of backups.</span></span>
        </label>
      </Card>

      <Card title="Backup" className="mb">
        <p className="small muted" style={{ marginTop: -6 }}>Your records exist only on this phone until you send or back them up.{persisted === false && <> {NOT_PERSISTED_NOTE}</>}</p>
        <Field label="Password (recommended)" hint="Encrypts the file. It can’t be recovered if you forget it.">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button variant="ghost" onClick={backup}><Download size={16} /> Download backup</Button>
      </Card>

      <ReminderSettings />

      <InstallHelp />

      <Card title="Your privacy">
        <p className="small muted" style={{ margin: 0 }}>
          Records and photos stay in this browser. Nothing is uploaded, and there is no account.
          The local database itself is not encrypted, so keep your phone locked.
        </p>
      </Card>

      <p className="small muted" style={{ textAlign: 'center', marginTop: 16 }}>
        PesoLens {formatVersion({ version: APP_VERSION, hash: BUILD_HASH, date: BUILD_DATE })}
      </p>
    </>
  )
}
