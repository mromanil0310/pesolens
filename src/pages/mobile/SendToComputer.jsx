import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Lock, Share2, Download } from 'lucide-react'
import { exportCandidates, unreadReceipts, planExport, createExport } from '../../db/transferExport.js'
import { downloadBlob } from '../../lib/exportData.js'
import { transferFileName } from '../../lib/transferFormat.js'
import { useAccounts, useToast } from '../../state/store.jsx'
import { formatPeso } from '../../lib/money.js'
import { formatDate } from '../../lib/format.js'
import { Card, Button, Field, Spinner } from '../../components/ui.jsx'

const fileSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)
const LARGE_FILE = 20 * 1024 * 1024

export default function SendToComputer({ embedded = false }) {
  const [full, setFull] = useState(false)
  const candidates = useLiveQuery(() => exportCandidates({ full }), [full], null)
  const unread = useLiveQuery(() => unreadReceipts(), [], null)
  const accounts = useAccounts()
  const toast = useToast()
  const [excluded, setExcluded] = useState(() => new Set())
  const [includeImages, setIncludeImages] = useState(false)
  const [includeUnread, setIncludeUnread] = useState(false)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)

  const chosen = useMemo(() => (candidates || []).filter((t) => !excluded.has(t.id)), [candidates, excluded])

  if (candidates === null || unread === null || accounts === null) return <Spinner />

  const accountName = (id) => accounts.find((a) => a.id === id)?.name || 'Account'
  const toggle = (id) => setExcluded((now) => {
    const next = new Set(now)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const nothing = chosen.length === 0 && !(includeUnread && unread.length)
  const mismatch = again !== '' && password !== again

  async function create() {
    setBusy(true)
    setFiles([])
    try {
      const parts = await planExport({ ids: chosen.map((t) => t.id), includeImages, includeUnread, full })
      const made = []
      const sentAt = new Date()
      for (const [i, part] of parts.entries()) {
        const result = await createExport(password, { full, ids: part.ids, receiptIds: part.receiptIds })
        made.push({ ...result, name: transferFileName(sentAt, { part: i + 1, of: parts.length }) })
        setFiles([...made])
      }
      setPassword('')
      setAgain('')
    } catch (err) {
      toast.push(err.message || 'Could not make the file.', err.code === 'empty' ? 'warn' : 'danger')
    } finally {
      setBusy(false)
    }
  }

  async function share(file) {
    const wrapped = new File([file.blob], file.name, { type: 'application/octet-stream' })
    try {
      await navigator.share({ files: [wrapped] })
    } catch (err) {
      if (err.name !== 'AbortError') downloadBlob(file.blob, file.name)
    }
  }
  const canShare = (file) => Boolean(navigator.canShare?.({ files: [new File([], file.name, { type: 'application/octet-stream' })] }))

  return (
    <>
      {!embedded && (
        <div className="page-head">
          <h1>Send to computer</h1>
          <p>Make a locked file and move it yourself (AirDrop, cable or USB drive). Nothing is uploaded.</p>
        </div>
      )}

      {files.length > 0 && (
        <Card title={files.length > 1 ? `Your ${files.length} files` : 'Your file'} className="mb">
          {files.map((f) => (
            <div key={f.batchId} className="entry-row">
              <div>
                <div style={{ fontWeight: 600 }}>{f.name}</div>
                <div className="small muted">
                  {f.recordCount} record{f.recordCount === 1 ? '' : 's'}{f.imageCount ? ` · ${f.imageCount} picture${f.imageCount === 1 ? '' : 's'}` : ''} · {fileSize(f.blob.size)}
                  {f.blob.size > LARGE_FILE ? ' · large file, a cable or USB drive works best' : ''}
                </div>
              </div>
              {canShare(f) && <Button size="sm" variant="primary" onClick={() => share(f)}><Share2 size={14} /> Share</Button>}
              <Button size="sm" variant="ghost" onClick={() => downloadBlob(f.blob, f.name)}><Download size={14} /> Save</Button>
            </div>
          ))}
          <p className="small muted mt">Save or share before leaving this screen. On your computer, open From phone and choose {files.length > 1 ? 'each file' : 'the file'}.</p>
        </Card>
      )}

      <Card title={`Records to send (${chosen.length})`} className="mb">
        {candidates.length === 0 ? (
          <p className="small muted">Nothing new to send.</p>
        ) : (
          <>
            <div className="row between mb">
              <button className="link-btn" type="button" onClick={() => setExcluded(new Set())}>Select all</button>
              <button className="link-btn" type="button" onClick={() => setExcluded(new Set(candidates.map((t) => t.id)))}>Select none</button>
            </div>
            <div className="pick-list">
              {candidates.map((t) => (
                <label key={t.id} className="entry-row pick">
                  <input type="checkbox" checked={!excluded.has(t.id)} onChange={() => toggle(t.id)} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{t.description || t.category}</div>
                    <div className="small muted">{formatDate(t.date)} · {accountName(t.accountId)}</div>
                  </div>
                  <span className="nowrap">{formatPeso(t.amount)}</span>
                </label>
              ))}
            </div>
          </>
        )}
        <label className="check-row mt">
          <input type="checkbox" checked={full} onChange={(e) => { setFull(e.target.checked); setExcluded(new Set()) }} />
          <span>Include records already sent<span className="small muted">Use this if a file never arrived. Importing twice never makes duplicates.</span></span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={includeImages} onChange={(e) => setIncludeImages(e.target.checked)} />
          <span>Include kept receipt pictures<span className="small muted">Makes the file much bigger.</span></span>
        </label>
        {unread.length > 0 && (
          <label className="check-row">
            <input type="checkbox" checked={includeUnread} onChange={(e) => setIncludeUnread(e.target.checked)} />
            <span>Send {unread.length} picture{unread.length === 1 ? '' : 's'} not yet saved<span className="small muted">Your computer reads and checks them instead.</span></span>
          </label>
        )}
      </Card>

      <Card title={<span className="row" style={{ gap: 7 }}><Lock size={16} /> Lock the file</span>}>
        <Field label="Transfer password" hint="You'll type it again on the computer. It is not stored anywhere.">
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Repeat the password" hint={mismatch ? 'The two passwords do not match.' : undefined}>
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
        <Button variant="primary" block disabled={busy || nothing || !password || password !== again} onClick={create}>
          {busy ? 'Locking…' : 'Make the file'}
        </Button>
      </Card>
    </>
  )
}
