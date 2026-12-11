import { useState, useRef, useEffect } from 'react'
import {
  Shield, Database, Download, Upload, Trash2, Tag, Sparkles, History, Plus, X,
  FileSpreadsheet, AlertTriangle, Info, HardDriveDownload, Wand2, ArrowLeftRight,
} from 'lucide-react'
import { db, clearSampleData, deleteAllData } from '../db/db.js'
import {
  useCategories, useRules, useImportBatches, useAccounts, useTransactions, useMeta, useToast,
} from '../state/store.jsx'
import { loadSampleData } from '../db/seed.js'
import { createBackup, readBackup, restoreBackup } from '../lib/backup.js'
import { undoImportBatch } from '../db/importService.js'
import { createExport, pendingExportCount } from '../db/transferExport.js'
import { previewTransfer, importTransfer } from '../db/transferImport.js'
import { exportTransactionsCSV, exportTransactionsExcel, downloadBlob } from '../lib/exportData.js'
import { formatDate } from '../lib/format.js'
import { Card, Button, Field, Modal, Spinner, Badge } from '../components/ui.jsx'

export default function Settings() {
  const categories = useCategories()
  const rules = useRules()
  const batches = useImportBatches()
  const accounts = useAccounts()
  const txns = useTransactions()
  const sampleLoaded = useMeta('sampleLoaded', false)
  const toast = useToast()
  const restoreRef = useRef()

  const [newCat, setNewCat] = useState('')
  const [newCatKind, setNewCatKind] = useState('expense')
  const [backupPw, setBackupPw] = useState('')
  const [confirmModal, setConfirmModal] = useState(null) // {title, body, action, danger}
  const [restorePreview, setRestorePreview] = useState(null)
  const [transferPw, setTransferPw] = useState('')
  const [pendingTransferCount, setPendingTransferCount] = useState(null)
  const [transferImportState, setTransferImportState] = useState(null)
  const transferFileRef = useRef()

  async function refreshPendingTransferCount() {
    setPendingTransferCount(await pendingExportCount())
  }
  useEffect(() => { refreshPendingTransferCount() }, [txns])

  if (categories === null || accounts === null || txns === null) return <Spinner />

  // ---- Categories ----
  async function addCategory() {
    const name = newCat.trim()
    if (!name) return
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) return toast.push('That category already exists.', 'warn')
    await db.categories.add({ name, kind: newCatKind, system: 0, createdAt: Date.now() })
    setNewCat('')
    toast.push('Category added.', 'good')
  }
  async function deleteCategory(c) {
    const used = await db.transactions.where('category').equals(c.name).count()
    if (used > 0) return toast.push(`Can't delete — ${used} transaction${used === 1 ? '' : 's'} use this category.`, 'warn')
    await db.categories.delete(c.id)
    toast.push('Category deleted.', 'good')
  }

  async function deleteRule(id) { await db.rules.delete(id); toast.push('Rule removed.', 'good') }

  // ---- Backup ----
  async function doBackup() {
    const { blob, encrypted, ext } = await createBackup(backupPw || null)
    const stamp = new Date().toISOString().slice(0, 10)
    downloadBlob(blob, `pesolens-backup-${stamp}.${ext}`)
    toast.push(encrypted ? 'Encrypted backup saved.' : 'Backup saved.', 'good')
  }

  async function onRestoreFile(file) {
    if (!file) return
    const text = await file.text()
    try {
      const payload = await readBackup(text) // try without password first
      setRestorePreview({ payload })
    } catch (err) {
      if (err.code === 'password') {
        setRestorePreview({ fileText: text, needsPassword: true })
      } else {
        toast.push(err.message, 'danger')
      }
    }
  }

  // ---- Two-device transfer ----
  async function doTransferExport(full = false) {
    try {
      const { blob, recordCount, accountCount } = await createExport(transferPw, { full })
      const stamp = new Date().toISOString().slice(0, 10)
      downloadBlob(blob, `pesolens-transfer-${stamp}.peso`)
      toast.push(`Sent ${recordCount} transaction${recordCount === 1 ? '' : 's'} across ${accountCount} account${accountCount === 1 ? '' : 's'}.`, 'good')
      await refreshPendingTransferCount()
    } catch (err) {
      if (err.code === 'empty') toast.push(err.message, 'warn')
      else toast.push(err.message || 'Could not build the transfer file.', 'danger')
    }
  }

  async function onTransferFile(file) {
    if (!file) return
    const text = await file.text()
    setTransferImportState({ fileText: text, preview: null, error: null })
  }

  // ---- Export ----
  function exportCsv() {
    if (txns.length === 0) return toast.push('No transactions to export.', 'warn')
    exportTransactionsCSV(txns, accounts); toast.push('Exported CSV.', 'good')
  }
  async function exportXlsx() {
    if (txns.length === 0) return toast.push('No transactions to export.', 'warn')
    await exportTransactionsExcel(txns, accounts); toast.push('Exported Excel.', 'good')
  }

  const customCats = categories.filter((c) => !c.system)

  return (
    <>
      <div className="page-head"><h1>Settings</h1><p>Manage your data, categories and privacy — all stored on this device.</p></div>

      {/* Sample data */}
      <Card title={<span className="row" style={{ gap: 7 }}><Sparkles size={16} color="var(--teal-600)" /> Sample data</span>} className="mb">
        {sampleLoaded ? (
          <div className="row between wrap" style={{ gap: 10 }}>
            <p className="small muted" style={{ margin: 0 }}>Sample data is loaded so you can explore. It's clearly labelled and never mixed with your real records.</p>
            <Button variant="danger" onClick={() => setConfirmModal({
              title: 'Remove sample data?', body: 'This removes only the demo accounts and transactions. Your own imported data stays.',
              action: async () => { await clearSampleData(); toast.push('Sample data removed.', 'good') },
            })}>Remove sample data</Button>
          </div>
        ) : (
          <div className="row between wrap" style={{ gap: 10 }}>
            <p className="small muted" style={{ margin: 0 }}>Want to see how PesoLens looks with data? Load a demo dataset of a typical Filipino professional. You can remove it anytime.</p>
            <Button variant="primary" onClick={async () => { await loadSampleData(); toast.push('Sample data loaded.', 'good') }}>Load sample data</Button>
          </div>
        )}
      </Card>

      {/* Backup & restore */}
      <Card title={<span className="row" style={{ gap: 7 }}><HardDriveDownload size={16} /> Backup & restore</span>} className="mb">
        <div className="banner info mb"><Info size={18} /><span>Browser storage can be cleared if you wipe browsing data or lose this device. <b>Back up regularly</b> and keep the file somewhere safe.</span></div>
        <div className="inline-fields" style={{ alignItems: 'flex-end' }}>
          <Field label="Backup password (optional, recommended)" hint="Encrypts your backup with AES-256. Without it, the backup is plain readable JSON.">
            <input type="password" value={backupPw} onChange={(e) => setBackupPw(e.target.value)} placeholder="Choose a password" />
          </Field>
          <div className="field"><label>&nbsp;</label><Button variant="primary" onClick={doBackup}><Download size={16} /> Download backup</Button></div>
        </div>
        <div className="divider" />
        <div className="row between wrap" style={{ gap: 10 }}>
          <div><div style={{ fontWeight: 600 }}>Restore from a backup</div><p className="small muted" style={{ margin: '3px 0 0' }}>This replaces your current data. We verify the file first.</p></div>
          <input ref={restoreRef} type="file" accept=".json,.pesobak,application/json,application/octet-stream" style={{ display: 'none' }} onChange={(e) => onRestoreFile(e.target.files[0])} />
          <Button variant="ghost" onClick={() => restoreRef.current?.click()}><Upload size={16} /> Choose backup file</Button>
        </div>
      </Card>

      {/* Two-device transfer */}
      <Card title={<span className="row" style={{ gap: 7 }}><ArrowLeftRight size={16} /> Transfer between your devices</span>} className="mb">
        <p className="small muted" style={{ marginTop: -6 }}>
          Send transactions from this device to another one you own (e.g. your phone to your laptop) as an
          encrypted <code>.peso</code> file — no account, no cloud, just a file you move yourself (AirDrop, a
          cable, a USB drive). Re-sending the same file, or importing it twice, never creates duplicates.
        </p>
        <div className="inline-fields" style={{ alignItems: 'flex-end' }}>
          <Field label="Transfer password" hint="Required — the receiving device needs this to read the file.">
            <input type="password" value={transferPw} onChange={(e) => setTransferPw(e.target.value)} placeholder="Choose a password" />
          </Field>
          <div className="field">
            <label>&nbsp;</label>
            <Button variant="primary" disabled={!transferPw || !pendingTransferCount} onClick={() => doTransferExport(false)}>
              <Download size={16} /> Send {pendingTransferCount ? `(${pendingTransferCount})` : ''}
            </Button>
          </div>
        </div>
        {pendingTransferCount === 0 && (
          <p className="small muted">Everything on this device has already been sent. <button className="link-btn" onClick={() => transferPw && doTransferExport(true)} disabled={!transferPw}>Send everything again</button> if the other device never got it.</p>
        )}
        <div className="divider" />
        <div className="row between wrap" style={{ gap: 10 }}>
          <div><div style={{ fontWeight: 600 }}>Receive a transfer</div><p className="small muted" style={{ margin: '3px 0 0' }}>Adds the sent transactions here — never replaces or clears anything.</p></div>
          <input ref={transferFileRef} type="file" accept=".peso,application/octet-stream" style={{ display: 'none' }} onChange={(e) => { onTransferFile(e.target.files[0]); e.target.value = '' }} />
          <Button variant="ghost" onClick={() => transferFileRef.current?.click()}><Upload size={16} /> Choose .peso file</Button>
        </div>
      </Card>

      {/* Export */}
      <Card title={<span className="row" style={{ gap: 7 }}><FileSpreadsheet size={16} /> Export your records</span>} className="mb">
        <div className="row between wrap" style={{ gap: 10 }}>
          <p className="small muted" style={{ margin: 0 }}>Download all your transactions to open in Excel or Google Sheets. {txns.length} transaction{txns.length === 1 ? '' : 's'} total.</p>
          <div className="row" style={{ gap: 8 }}>
            <Button variant="ghost" onClick={exportCsv}><Download size={16} /> CSV</Button>
            <Button variant="ghost" onClick={exportXlsx}><FileSpreadsheet size={16} /> Excel</Button>
          </div>
        </div>
      </Card>

      {/* Categories */}
      <Card title={<span className="row" style={{ gap: 7 }}><Tag size={16} /> Categories</span>} className="mb">
        <div className="inline-fields" style={{ alignItems: 'flex-end' }}>
          <Field label="New category"><input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="e.g. Pets, Gym" onKeyDown={(e) => e.key === 'Enter' && addCategory()} /></Field>
          <Field label="Type"><select value={newCatKind} onChange={(e) => setNewCatKind(e.target.value)}><option value="expense">Expense</option><option value="income">Income</option></select></Field>
          <div className="field"><label>&nbsp;</label><Button variant="primary" onClick={addCategory}><Plus size={16} /> Add</Button></div>
        </div>
        {customCats.length > 0 && (
          <>
            <div className="small muted mb">Your custom categories:</div>
            <div className="chips">
              {customCats.map((c) => (
                <span key={c.id} className="chip" style={{ cursor: 'default' }}>{c.name}
                  <button className="icon-btn" style={{ padding: 2, marginLeft: 4 }} onClick={() => deleteCategory(c)} aria-label={`Delete ${c.name}`}><X size={13} /></button>
                </span>
              ))}
            </div>
          </>
        )}
        <p className="small muted mt">Built-in categories can't be removed. A category in use can't be deleted until its transactions are recategorized.</p>
      </Card>

      {/* Rules */}
      <Card title={<span className="row" style={{ gap: 7 }}><Wand2 size={16} /> Auto-categorization rules</span>} className="mb">
        <p className="small muted" style={{ marginTop: -6 }}>Rules you created (by ticking "Remember…" when editing a transaction). They run on your device only.</p>
        {(rules || []).length === 0 ? (
          <p className="small muted">No custom rules yet. PesoLens still uses built-in rules for common Philippine merchants.</p>
        ) : (
          <div className="table-wrap"><table className="data"><thead><tr><th>When description contains</th><th>Category</th><th></th></tr></thead>
            <tbody>{rules.map((r) => (
              <tr key={r.id}><td>"{r.match}"</td><td>{r.category}</td><td style={{ textAlign: 'right' }}><button className="icon-btn" onClick={() => deleteRule(r.id)} aria-label="Delete rule"><Trash2 size={15} /></button></td></tr>
            ))}</tbody></table></div>
        )}
      </Card>

      {/* Import history */}
      <Card title={<span className="row" style={{ gap: 7 }}><History size={16} /> Import history</span>} className="mb">
        {(batches || []).length === 0 ? (
          <p className="small muted">No imports yet.</p>
        ) : (
          <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>Source</th><th>File</th><th>Count</th><th></th></tr></thead>
            <tbody>{batches.map((b) => (
              <tr key={b.id}>
                <td className="small nowrap">{formatDate(new Date(b.importedAt).toISOString().slice(0, 10))}</td>
                <td className="small">{b.source}</td>
                <td className="small muted">{b.fileName || '—'}</td>
                <td className="small">{b.count}</td>
                <td style={{ textAlign: 'right' }}>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmModal({
                    title: 'Undo this import?', body: `This removes the ${b.count} transaction${b.count === 1 ? '' : 's'} added in this import.`,
                    action: async () => { await undoImportBatch(b.id); toast.push('Import undone.', 'good') },
                  })}>Undo</Button>
                </td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Card>

      {/* Privacy */}
      <Card title={<span className="row" style={{ gap: 7 }}><Shield size={16} color="var(--teal-600)" /> Your privacy</span>} className="mb">
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-soft)', fontSize: 14, lineHeight: 1.7 }}>
          <li>All your data is stored <b>only in this browser</b>, using IndexedDB on your device.</li>
          <li>There is <b>no account, no cloud sync, no server</b>. Nothing you import is uploaded anywhere.</li>
          <li>Statement files are read in your browser and never transmitted.</li>
          <li>Backups are <b>optional</b> and, when you set a password, <b>encrypted with AES-256</b> (key derived via PBKDF2, 250,000 rounds).</li>
          <li>IndexedDB itself is <b>not encrypted at rest</b> — anyone with access to this device and browser profile could read it. For sensitive use, keep your device locked and your backups encrypted.</li>
          <li>Clearing your browser data, or uninstalling, will erase your records — so keep backups.</li>
        </ul>
      </Card>

      {/* Danger zone */}
      <Card title={<span className="row" style={{ gap: 7, color: 'var(--danger)' }}><AlertTriangle size={16} /> Danger zone</span>}>
        <div className="row between wrap" style={{ gap: 10 }}>
          <p className="small muted" style={{ margin: 0 }}>Permanently delete <b>everything</b> — all accounts, transactions, budgets and settings on this device. This cannot be undone.</p>
          <Button variant="danger" onClick={() => setConfirmModal({
            title: 'Delete ALL data?', danger: true,
            body: 'This permanently erases every account, transaction, budget, rule and subscription stored in this browser. This cannot be undone. Consider downloading a backup first.',
            confirmText: 'Delete everything',
            action: async () => { await deleteAllData(); toast.push('All data deleted.', 'good') },
          })}><Trash2 size={16} /> Delete all data</Button>
        </div>
      </Card>

      <p className="small muted" style={{ textAlign: 'center', marginTop: 24 }}>PesoLens v1.0 · A free, open, privacy-first money organizer · Works offline</p>

      {confirmModal && <ConfirmModal {...confirmModal} onClose={() => setConfirmModal(null)} />}
      {restorePreview && (
        <RestoreModal preview={restorePreview}
          onClose={() => setRestorePreview(null)}
          onDone={(counts) => { setRestorePreview(null); toast.push(`Restored ${counts.transactions || 0} transactions.`, 'good') }} />
      )}
      {transferImportState && (
        <TransferImportModal state={transferImportState}
          onClose={() => setTransferImportState(null)}
          onDone={(summary) => {
            setTransferImportState(null)
            const parts = [`Added ${summary.insertedTransactions} transaction${summary.insertedTransactions === 1 ? '' : 's'}`]
            if (summary.insertedAccounts) parts.push(`${summary.insertedAccounts} new account${summary.insertedAccounts === 1 ? '' : 's'}`)
            if (summary.skippedDuplicate) parts.push(`${summary.skippedDuplicate} already here`)
            toast.push(parts.join(', ') + '.', 'good')
          }} />
      )}
    </>
  )
}

function ConfirmModal({ title, body, action, danger, confirmText = 'Confirm', onClose }) {
  const [busy, setBusy] = useState(false)
  async function run() { setBusy(true); try { await action() } finally { setBusy(false); onClose() } }
  return (
    <Modal title={title} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} onClick={run} disabled={busy}>{busy ? 'Working…' : confirmText}</Button></>}>
      <p style={{ margin: 0 }}>{body}</p>
    </Modal>
  )
}

function RestoreModal({ preview, onClose, onDone }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [payload, setPayload] = useState(preview.payload || null)
  const [busy, setBusy] = useState(false)

  async function unlock() {
    setBusy(true)
    try {
      const p = await readBackup(preview.fileText, password)
      setPayload(p)
    } catch (err) { toast.push(err.message, 'danger') } finally { setBusy(false) }
  }
  async function restore() {
    setBusy(true)
    try { const counts = await restoreBackup(payload); onDone(counts) }
    catch (err) { toast.push(err.message || 'Restore failed.', 'danger') } finally { setBusy(false) }
  }

  if (preview.needsPassword && !payload) {
    return (
      <Modal title="Encrypted backup" onClose={onClose}
        footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={unlock} disabled={busy}>Unlock</Button></>}>
        <Field label="Backup password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && unlock()} /></Field>
      </Modal>
    )
  }

  const c = payload.counts || {}
  const data = payload.data || {}
  const kept = [!data.loans && 'loans', !data.insurancePolicies && 'insurance policies'].filter(Boolean)
  return (
    <Modal title="Restore this backup?" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={restore} disabled={busy}>{busy ? 'Restoring…' : 'Replace my data'}</Button></>}>
      <div className="banner warn mb"><AlertTriangle size={18} /><span>This will <b>replace your current data</b> with the backup's contents.</span></div>
      <p className="small muted">Backup created: {payload.createdAt ? formatDate(payload.createdAt.slice(0, 10)) : 'unknown'}</p>
      <div className="small">Contains: <b>{c.accounts || 0}</b> accounts, <b>{c.transactions || 0}</b> transactions, <b>{c.budgets || 0}</b> budgets, <b>{c.subscriptions || 0}</b> subscriptions{data.insurancePolicies && <>, <b>{c.insurancePolicies || 0}</b> insurance policies</>}{data.loans && <>, <b>{c.loans || 0}</b> loans</>}.</div>
      {kept.length > 0 && <p className="small muted">This backup has no {kept.join(' or ')}, so the ones on this device will be kept.</p>}
    </Modal>
  )
}

function TransferImportModal({ state, onClose, onDone }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [preview, setPreview] = useState(state.preview)
  const [busy, setBusy] = useState(false)

  async function unlock() {
    setBusy(true)
    try {
      const p = await previewTransfer(state.fileText, password)
      setPreview(p)
    } catch (err) {
      toast.push(err.message || 'Could not read this file.', 'danger')
    } finally {
      setBusy(false)
    }
  }

  async function commit() {
    setBusy(true)
    try {
      const summary = await importTransfer(state.fileText, password)
      onDone(summary)
    } catch (err) {
      toast.push(err.message || 'Import failed.', 'danger')
    } finally {
      setBusy(false)
    }
  }

  if (!preview) {
    return (
      <Modal title="Receive a transfer" onClose={onClose}
        footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={unlock} disabled={busy || !password}>{busy ? 'Reading…' : 'Unlock'}</Button></>}>
        <Field label="Transfer password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus onKeyDown={(e) => e.key === 'Enter' && password && unlock()} /></Field>
      </Modal>
    )
  }

  return (
    <Modal title="Add these transactions?" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={commit} disabled={busy}>{busy ? 'Adding…' : 'Add to this device'}</Button></>}>
      <p className="small muted">Sent {preview.header.createdAt ? formatDate(preview.header.createdAt.slice(0, 10)) : 'recently'}.</p>
      <div className="small">Contains: <b>{preview.transactionCount}</b> transaction{preview.transactionCount === 1 ? '' : 's'} across <b>{preview.accountCount}</b> account{preview.accountCount === 1 ? '' : 's'}.</div>
      <p className="small muted mt">This only ADDS new records — anything already on this device (including from a previous transfer) is left exactly as it is.</p>
    </Modal>
  )
}
