import { useState } from 'react'
import { Upload, ShieldCheck } from 'lucide-react'
import { previewTransfer, importTransfer } from '../db/transferImport.js'
import SendToComputer from './mobile/SendToComputer.jsx'
import { useAccounts, useToast } from '../state/store.jsx'
import { formatPeso } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Card, Button, Field, Spinner, Badge } from '../components/ui.jsx'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function ImportFromPhone() {
  const accounts = useAccounts()
  const toast = useToast()
  const [file, setFile] = useState(null) // {name, text}
  const [password, setPassword] = useState('')
  const [preview, setPreview] = useState(null)
  const [accountMap, setAccountMap] = useState({})
  const [skipped, setSkipped] = useState(() => new Set())
  const [summary, setSummary] = useState(null)
  const [busy, setBusy] = useState(false)

  if (accounts === null) return <Spinner />

  function reset() {
    setFile(null); setPassword(''); setPreview(null); setAccountMap({}); setSkipped(new Set())
  }

  async function choose(picked) {
    if (!picked) return
    reset()
    setSummary(null)
    setFile({ name: picked.name, text: await picked.text() })
  }

  async function look(map) {
    setBusy(true)
    try {
      setPreview(await previewTransfer(file.text, password, { accountMap: map }))
    } catch (err) {
      toast.push(err.message || 'Could not read this file.', 'danger')
    } finally {
      setBusy(false)
    }
  }

  async function commit() {
    setBusy(true)
    try {
      const chosen = Object.fromEntries(preview.accounts.map((a) => [a.uid, a.target]))
      setSummary(await importTransfer(file.text, password, { accountMap: chosen, skipUids: [...skipped] }))
      reset()
    } catch (err) {
      toast.push(err.message || 'Import failed. Nothing was added.', 'danger')
    } finally {
      setBusy(false)
    }
  }

  const fresh = preview ? preview.transactions.filter((t) => !t.alreadyHere) : []
  const adding = fresh.filter((t) => !skipped.has(t.uid)).length
  const targets = accounts.filter((a) => !a.isSample)
  const toggle = (uid) => setSkipped((now) => {
    const next = new Set(now)
    if (!next.delete(uid)) next.add(uid)
    return next
  })

  return (
    <>
      <div className="page-head">
        <h1>Import from phone</h1>
        <p>Open the locked <code>.peso</code> file you made on your phone. It only adds records — nothing here is replaced or deleted.</p>
      </div>

      {summary && (
        <div className="banner info mb" role="status"><ShieldCheck size={18} />
          <span>
            Added {plural(summary.insertedTransactions, 'transaction')}
            {summary.insertedAccounts ? `, ${plural(summary.insertedAccounts, 'new account')}` : ''}
            {summary.insertedReceipts ? `, ${plural(summary.insertedReceipts, 'picture')} (see Receipt Inbox)` : ''}.
            {summary.skippedDuplicate ? ` ${summary.skippedDuplicate} were already here.` : ''}
            {summary.skippedByChoice ? ` ${summary.skippedByChoice} left out as you chose.` : ''}
            {summary.skippedInvalid ? ` ${summary.skippedInvalid} could not be read and were not added.` : ''}
          </span>
        </div>
      )}

      <Card className="mb">
        <label className="btn ghost"><Upload size={16} /> Choose .peso file
          <input type="file" accept=".peso,application/octet-stream" className="sr-only" onChange={(e) => { choose(e.target.files[0]); e.target.value = '' }} />
        </label>
        {file && !preview && (
          <form className="mt" onSubmit={(e) => { e.preventDefault(); look({}) }}>
            <p className="small muted">{file.name}</p>
            <Field label="Transfer password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></Field>
            <Button variant="primary" type="submit" disabled={busy || !password}>{busy ? 'Reading…' : 'Open file'}</Button>
          </form>
        )}
      </Card>

      {preview && (
        <>
          <Card title="Accounts" className="mb">
            {preview.accounts.length === 0 && <p className="small muted">This file has pictures only.</p>}
            {preview.accounts.map((a) => (
              <Field key={a.uid} label={`“${a.name}” on the phone goes into`}>
                <select
                  value={a.target} disabled={a.locked || busy}
                  onChange={(e) => {
                    const value = e.target.value === 'new' ? 'new' : Number(e.target.value)
                    const next = { ...accountMap, [a.uid]: value }
                    setAccountMap(next)
                    look(next)
                  }}
                >
                  <option value="new">A new account named “{a.name}”</option>
                  {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
            ))}
          </Card>

          <Card title={`Records (${adding} to add)`} className="mb">
            <p className="small muted" style={{ marginTop: -6 }}>
              Sent {preview.header.createdAt ? formatDate(new Date(preview.header.createdAt).toLocaleDateString('en-CA')) : 'recently'} · {plural(preview.transactionCount, 'record')}
              {preview.receiptCount ? ` · ${plural(preview.receiptCount, 'picture')}` : ''}. Untick anything you already have.
            </p>
            <div className="pick-list">
              {preview.transactions.map((t) => (
                <label key={t.uid} className="entry-row pick">
                  <input type="checkbox" disabled={t.alreadyHere} checked={!t.alreadyHere && !skipped.has(t.uid)} onChange={() => toggle(t.uid)} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{t.description || t.category}</div>
                    <div className="small muted">
                      {formatDate(t.date)} · {t.category}
                      {t.alreadyHere && <> <Badge>already here</Badge></>}
                      {t.possibleDuplicate && <> <Badge tone="warn">possible duplicate of {t.possibleDuplicate.description}, {formatDate(t.possibleDuplicate.date)}</Badge></>}
                    </div>
                  </div>
                  <span className="nowrap">{formatPeso(t.amount)}</span>
                </label>
              ))}
            </div>
          </Card>

          <div className="row wrap mb">
            <Button variant="primary" onClick={commit} disabled={busy || (adding === 0 && !preview.receiptCount)}>{busy ? 'Working…' : 'Add to this computer'}</Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>Cancel</Button>
          </div>
        </>
      )}

      <details className="mt">
        <summary>Send records from this computer to another device</summary>
        <div className="mt"><SendToComputer embedded /></div>
      </details>
    </>
  )
}
