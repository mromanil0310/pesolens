import { useState, useRef, useMemo, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Upload, FileSpreadsheet, FileText, FileType2, Check, AlertTriangle, ArrowRight, ArrowLeft, Copy, RotateCcw, Lock } from 'lucide-react'
import { db, createAccount, getMeta, setMeta } from '../db/db.js'
import { useAccounts, useToast, useCategories } from '../state/store.jsx'
import { parseFile } from '../lib/parsers.js'
import { INSTITUTIONS, autoMap, draftRows, normalizeRow, parsePdfLine, canSkipMapping } from '../lib/importAdapters.js'
import { IMPORT_SOURCE_KEY, rememberSource, initialSource, accountFor } from '../lib/importSource.js'
import { prepareImport, commitImport } from '../db/importService.js'
import { formatPeso } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Card, Button, Field, EmptyState, Badge, Spinner } from '../components/ui.jsx'
import { useNavigate } from 'react-router-dom'
import { amountTone } from '../lib/analytics.js'
import { applyCategory, categoryChoices } from '../lib/categorize.js'

const FIELD_LABELS = {
  date: 'Date',
  description: 'Description',
  amount: 'Amount (single column)',
  debit: 'Money Out / Debit',
  credit: 'Money In / Credit',
  reference: 'Reference No.',
}

export default function Import({ embedded = false }) {
  const accounts = useAccounts()
  const toast = useToast()
  const navigate = useNavigate()
  const fileRef = useRef()

  const [step, setStep] = useState('source') // source | mapping | review | done
  const [institution, setInstitution] = useState('')
  const [accountId, setAccountId] = useState('')
  const [newAccountName, setNewAccountName] = useState('')
  const [file, setFile] = useState(null)
  const [parsed, setParsed] = useState(null)
  const [mapping, setMapping] = useState(null)
  const [prepared, setPrepared] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [pdfPassword, setPdfPassword] = useState('')
  const [summary, setSummary] = useState(null)

  // The bank and account used last time, so a monthly re-import starts at "choose file".
  const savedSource = useLiveQuery(() => getMeta(IMPORT_SOURCE_KEY, null), [], undefined)
  const sourceApplied = useRef(false)
  useEffect(() => {
    if (sourceApplied.current || savedSource === undefined || !accounts) return
    sourceApplied.current = true
    const start = initialSource(savedSource, accounts.filter((a) => !a.isSample))
    setInstitution(start.institution); setAccountId(start.accountId)
  }, [savedSource, accounts])

  if (accounts === null) return <Spinner />

  function reset() {
    // Keep the bank and account: "import another" is usually the same one.
    setStep('source'); setNewAccountName('')
    setFile(null); setParsed(null); setMapping(null); setPrepared([]); setSelected(new Set())
    setError(null); setPdfPassword(''); setSummary(null)
  }

  async function handleFile(f) {
    if (!f) return
    setError(null); setBusy(true); setFile(f)
    try {
      const result = await parseFile(f, { password: pdfPassword || undefined })
      setParsed(result)
      if (result.isPDF) {
        buildPdfReview(result)
      } else {
        const guess = autoMap(result.headers)
        setMapping(guess)
        // A recognised format with clean rows goes straight to review; "Adjust columns" is there if it's wrong.
        if (canSkipMapping(result, guess, institution)) await goToReview(result, guess)
        else setStep('mapping')
      }
    } catch (err) {
      if (err.code === 'password') setError('This PDF is locked. Enter its password below and choose the file again, or export an unlocked CSV/Excel instead.')
      else setError(err.message || 'Could not read this file.')
    } finally {
      setBusy(false)
    }
  }

  function buildPdfReview(result) {
    const drafts = result.rows.map((r) => parsePdfLine(r[0])).filter(Boolean)
    if (drafts.length === 0) {
      setError('No transactions could be read from this PDF. It may be a scanned image. Please export a CSV or Excel statement instead, or a text-based PDF.')
      setStep('source')
      return
    }
    finishPrepare(drafts, result)
  }

  async function goToReview(parsedArg = parsed, mappingArg = mapping) {
    setBusy(true)
    try {
      const drafts = draftRows(parsedArg.rows, mappingArg, institution)
      await finishPrepare(drafts, parsedArg)
    } finally {
      setBusy(false)
    }
  }

  async function finishPrepare(drafts, result) {
    const acctId = await ensureAccount()
    if (!acctId) { setBusy(false); return }
    const records = await prepareImport(drafts, acctId)
    setPrepared(records)
    // Default selection: everything valid and not a duplicate.
    const sel = new Set()
    records.forEach((r, i) => { if (r.valid && !r.duplicate) sel.add(i) })
    setSelected(sel)
    setStep('review')
  }

  async function ensureAccount() {
    if (accountId && accountId !== 'new') return Number(accountId)
    const name = newAccountName.trim() || INSTITUTIONS.find((i) => i.id === institution)?.label || 'Imported account'
    const inst = INSTITUTIONS.find((i) => i.id === institution)
    const id = await createAccount({ name, institution: inst?.label || '', type: inst?.type || 'other' })
    setAccountId(String(id))
    return id
  }

  async function confirmImport() {
    setBusy(true)
    try {
      const acctId = Number(accountId)
      const toImport = prepared.filter((_, i) => selected.has(i))
      const { inserted } = await commitImport(toImport, {
        accountId: acctId,
        source: INSTITUTIONS.find((i) => i.id === institution)?.label || file?.name || 'Import',
        fileName: file?.name || '',
        mapping: parsed?.isPDF ? { pdf: true } : mapping,
      })
      await setMeta(IMPORT_SOURCE_KEY, rememberSource(savedSource, institution, acctId))
      const needsReview = toImport.filter((r) => r.needsReview).length
      const unreadable = prepared.filter((r) => !r.valid).length
      setSummary({ inserted, skipped: prepared.length - toImport.length - unreadable, unreadable, needsReview })
      setStep('done')
      toast.push(`Imported ${inserted} transaction${inserted === 1 ? '' : 's'}.`, 'good')
    } catch (err) {
      setError(err.message || 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  const STEPS = [['source', 'Choose file'], ['mapping', 'Map columns'], ['review', 'Review'], ['done', 'Done']]
  const stepIndex = STEPS.findIndex((s) => s[0] === step)

  return (
    <>
      {!embedded && (
        <div className="page-head">
          <h1>Import Statements</h1>
          <p>Bring in transactions from GCash, Maya, banks and more. Files are read on your device only — nothing is uploaded.</p>
        </div>
      )}

      <div className="row wrap mb step-row" style={{ gap: 6 }}>
        {STEPS.map(([key, label], i) => (
          <Badge key={key} tone={i === stepIndex ? 'teal' : i < stepIndex ? 'good' : ''}>
            {i < stepIndex ? <Check size={13} /> : `${i + 1}.`} {label}
          </Badge>
        ))}
      </div>

      {error && <div className="banner warn mb"><AlertTriangle size={18} /><span>{error}</span></div>}

      {step === 'source' && (
        <Card className="pad-lg">
          <Field label="1. Which account is this statement from?">
            <select value={institution} onChange={(e) => { setInstitution(e.target.value); setAccountId(accountFor(savedSource, e.target.value, accounts.filter((a) => !a.isSample))); setError(null) }}>
              <option value="">Select institution…</option>
              {INSTITUTIONS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
            </select>
          </Field>

          {institution && (
            <Field label="2. Add to which PesoLens account?" hint="Pick an existing account or create a new one for this import.">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Select account…</option>
                {accounts.filter((a) => !a.isSample).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                <option value="new">➕ Create new account</option>
              </select>
            </Field>
          )}
          {accountId === 'new' && (
            <Field label="New account name" hint="Leave blank to use the institution name.">
              <input value={newAccountName} onChange={(e) => setNewAccountName(e.target.value)} placeholder={INSTITUTIONS.find((i) => i.id === institution)?.label || 'Account name'} />
            </Field>
          )}

          {institution && accountId && (
            <>
              <Field label="3. Choose your statement file" hint="Supported: CSV, Excel (.xlsx / .xls), and text-based PDF.">
                <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.xlsm,.pdf,.txt" style={{ display: 'none' }}
                  onChange={(e) => handleFile(e.target.files[0])} />
                <button type="button" className="dropzone" onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]) }}>
                  {busy ? <span className="muted">Reading file…</span> : (
                    <>
                      <Upload size={28} style={{ color: 'var(--accent-text)' }} />
                      <span className="strong" style={{ marginTop: 8 }}>Click to choose, or drop your file here</span>
                      <span className="small muted" style={{ marginTop: 4 }}>{file ? file.name : 'CSV, Excel or PDF'}</span>
                    </>
                  )}
                </button>
              </Field>
              <Field label="PDF password (only if your PDF is locked)">
                <div className="row" style={{ gap: 8 }}>
                  <Lock size={16} className="muted" />
                  <input type="password" value={pdfPassword} onChange={(e) => setPdfPassword(e.target.value)} placeholder="Leave blank for unlocked files" />
                </div>
              </Field>
            </>
          )}

          <div className="banner info mt"><FileSpreadsheet size={18} /><span><b>Tip:</b> CSV and Excel give the most reliable results. For bank apps, export your statement as CSV or Excel when possible.</span></div>
        </Card>
      )}

      {step === 'mapping' && parsed && (
        <MappingStep parsed={parsed} mapping={mapping} setMapping={setMapping}
          onBack={() => { setStep('source'); setParsed(null) }} onNext={() => goToReview()} busy={busy} institution={institution} />
      )}

      {step === 'review' && (
        <ReviewStep prepared={prepared} selected={selected} setSelected={setSelected}
          onCategory={(i, category) => setPrepared((list) => list.map((r, j) => (j === i ? applyCategory(r, category) : r)))}
          onBack={() => setStep(parsed?.isPDF ? 'source' : 'mapping')} onConfirm={confirmImport} busy={busy} isPdf={parsed?.isPDF} />
      )}

      {step === 'done' && summary && (
        <Card className="pad-lg">
          <EmptyState icon={<Check size={26} />} title={`Imported ${summary.inserted} transaction${summary.inserted === 1 ? '' : 's'}`}>
            {summary.skipped > 0 && `${summary.skipped} were skipped (duplicates or deselected). `}
            {summary.unreadable > 0 && `${summary.unreadable} couldn’t be read and ${summary.unreadable === 1 ? 'wasn’t' : 'weren’t'} imported. `}
            {summary.needsReview > 0 && `${summary.needsReview} need a category — review them on the Transactions page.`}
            {summary.needsReview === 0 && 'Everything was categorized automatically. '}
          </EmptyState>
          <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
            <Button variant="primary" onClick={() => navigate('/transactions')}>View transactions <ArrowRight size={16} /></Button>
            <Button variant="ghost" onClick={reset}><RotateCcw size={16} /> Import another</Button>
          </div>
        </Card>
      )}
    </>
  )
}

function MappingStep({ parsed, mapping, setMapping, onBack, onNext, busy, institution }) {
  const options = parsed.headers.map((h, i) => ({ i, label: h || `Column ${i + 1}` }))
  function setCol(field, value) { setMapping((m) => ({ ...m, [field]: value === '' ? -1 : Number(value) })) }

  const previewRows = useMemo(
    () => parsed.rows.slice(0, 6).map((r) => normalizeRow(r, mapping, institution)),
    [parsed, mapping, institution]
  )
  const okCount = previewRows.filter((r) => r.valid).length

  return (
    <>
      <Card className="mb">
        <h2 className="card-title">Match your statement's columns to PesoLens</h2>
        <p className="small muted" style={{ marginTop: -6 }}>We guessed these from your file's headers. Fix any that look wrong.</p>
        <div className="chips mb">
          <button className={`chip ${mapping.amountMode === 'single' ? 'active' : ''}`} onClick={() => setMapping((m) => ({ ...m, amountMode: 'single' }))}>One amount column</button>
          <button className={`chip ${mapping.amountMode === 'debitCredit' ? 'active' : ''}`} onClick={() => setMapping((m) => ({ ...m, amountMode: 'debitCredit' }))}>Separate In / Out columns</button>
        </div>
        <div className="inline-fields">
          {['date', 'description', 'reference'].map((f) => (
            <Field key={f} label={FIELD_LABELS[f] + (f === 'reference' ? ' (optional)' : '')}>
              <select value={mapping[f] >= 0 ? mapping[f] : ''} onChange={(e) => setCol(f, e.target.value)}>
                <option value="">— none —</option>
                {options.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
              </select>
            </Field>
          ))}
        </div>
        <div className="inline-fields">
          {(mapping.amountMode === 'single' ? ['amount'] : ['debit', 'credit']).map((f) => (
            <Field key={f} label={FIELD_LABELS[f]}>
              <select value={mapping[f] >= 0 ? mapping[f] : ''} onChange={(e) => setCol(f, e.target.value)}>
                <option value="">— none —</option>
                {options.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
              </select>
            </Field>
          ))}
        </div>
      </Card>

      <Card style={{ padding: 0 }} className="mb">
        <h2 style={{ padding: '14px 18px 0' }} className="card-title">Preview ({okCount} of {previewRows.length} rows read correctly)</h2>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Date</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {previewRows.map((r, i) => (
                <tr key={i}>
                  <td className="small nowrap">{r.date ? formatDate(r.date) : <span style={{ color: 'var(--danger)' }}>—</span>}</td>
                  <td className="small">{r.description}</td>
                  <td style={{ textAlign: 'right' }} className={`amt ${amountTone(r)}`}>{r.amount ? formatPeso(r.amount, { sign: true }) : '—'}</td>
                  <td>{r.valid ? <Badge tone="good"><Check size={12} /> OK</Badge> : <Badge tone="warn">{r.error}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="row between">
        <Button variant="ghost" onClick={onBack}><ArrowLeft size={16} /> Back</Button>
        <Button variant="primary" onClick={onNext} disabled={busy || okCount === 0}>Continue <ArrowRight size={16} /></Button>
      </div>
    </>
  )
}

function ReviewStep({ prepared, selected, setSelected, onCategory, onBack, onConfirm, busy, isPdf }) {
  const categories = useCategories()
  const [limit, setLimit] = useState(60)
  const stats = useMemo(() => ({
    total: prepared.length,
    valid: prepared.filter((r) => r.valid).length,
    duplicates: prepared.filter((r) => r.duplicate).length,
    needsReview: prepared.filter((r) => r.valid && !r.duplicate && r.needsReview).length,
    invalid: prepared.filter((r) => !r.valid).length,
  }), [prepared])

  function toggle(i) {
    setSelected((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  }
  function toggleAll(on) {
    setSelected(on ? new Set(prepared.map((_, i) => i).filter((i) => prepared[i].valid)) : new Set())
  }

  return (
    <>
      <div className="grid cols-4 mb">
        <Card className="stat"><span className="label">To import</span><span className="value">{selected.size}</span></Card>
        <Card className="stat"><span className="label">Duplicates found</span><span className="value">{stats.duplicates}</span></Card>
        <Card className="stat"><span className="label">Need a category</span><span className="value">{stats.needsReview}</span></Card>
        <Card className="stat"><span className="label">Unreadable</span><span className="value">{stats.invalid}</span></Card>
      </div>

      {isPdf && <div className="banner info mb"><FileType2 size={18} /><span>These were read from a PDF, so please double-check the amounts and whether each is Money In or Money Out. CSV/Excel imports are more precise.</span></div>}
      {stats.duplicates > 0 && <div className="banner info mb"><Copy size={18} /><span>{stats.duplicates} transaction{stats.duplicates === 1 ? ' looks' : 's look'} like duplicates of records you already have. They're unticked by default.</span></div>}

      <Card style={{ padding: 0 }} className="mb">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th><input type="checkbox" style={{ width: 'auto' }} checked={selected.size > 0 && selected.size === stats.valid} onChange={(e) => toggleAll(e.target.checked)} /></th>
                <th>Date</th><th>Description</th><th>Category</th><th style={{ textAlign: 'right' }}>Amount</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {prepared.slice(0, limit).map((r, i) => (
                <tr key={i} style={{ opacity: r.valid ? 1 : 0.5 }}>
                  <td><input type="checkbox" style={{ width: 'auto' }} disabled={!r.valid} checked={selected.has(i)} onChange={() => toggle(i)} /></td>
                  <td className="small nowrap">{r.date ? formatDate(r.date) : '—'}</td>
                  <td className="small">{r.description}</td>
                  <td className="small">
                    {r.type === 'transfer' ? <Badge tone="transfer">Transfer</Badge>
                      : r.valid && !r.duplicate && (r.needsReview || r.picked) ? (
                        <select aria-label={`Category for ${r.description}`} value={r.category} onChange={(e) => onCategory(i, e.target.value)}>
                          {categoryChoices(categories, r).map((name) => <option key={name} value={name}>{name}</option>)}
                        </select>
                      ) : r.category}
                  </td>
                  <td style={{ textAlign: 'right' }} className={`amt ${amountTone(r)}`}>{r.amount ? formatPeso(r.amount, { sign: true }) : '—'}</td>
                  <td>
                    {!r.valid ? <Badge tone="warn">{r.error}</Badge>
                      : r.duplicate ? <Badge>Duplicate</Badge>
                      : r.needsReview ? <Badge tone="warn">Review</Badge>
                      : <Badge tone="good"><Check size={12} /> Ready</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {limit < prepared.length && (
          <div className="row" style={{ justifyContent: 'center', padding: 12 }}>
            <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + 100)}>Show more ({prepared.length - limit} more)</Button>
          </div>
        )}
      </Card>

      <div className="row between">
        <Button variant="ghost" onClick={onBack}><ArrowLeft size={16} /> {isPdf ? 'Back' : 'Adjust columns'}</Button>
        <Button variant="primary" onClick={onConfirm} disabled={busy || selected.size === 0}>
          {busy ? 'Importing…' : `Import ${selected.size} transaction${selected.size === 1 ? '' : 's'}`} <Check size={16} />
        </Button>
      </div>
    </>
  )
}
