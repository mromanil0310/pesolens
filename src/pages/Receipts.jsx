import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Images, FileArchive, ScanText, RotateCcw, Trash2, AlertTriangle, ReceiptText } from 'lucide-react'
import { db } from '../db/db.js'
import { ensureCashWallet } from '../db/quickAdd.js'
import { addImages, processQueue, retryReceipt, removeReceipt, deleteReceiptImage, saveReceipt, attachReceipt, queueCounts, isReading, subscribeReading } from '../db/receipts.js'
import { recognize, closeOcr } from '../lib/ocrEngine.js'
import { possibleDuplicates } from '../lib/receiptReview.js'
import { readImagesFromZip } from '../lib/zip.js'
import { suggestCategory } from '../lib/categorize.js'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, UNCATEGORIZED } from '../lib/categories.js'
import { useAccounts, useTransactions, useRules, useToast } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

const STATUS = {
  queued: ['Waiting', ''], processing: ['Reading…', 'navy'], review: ['Check and save', 'teal'],
  failed: ['Could not read', 'warn'], saved: ['Saved', 'good'],
}

function useObjectUrl(blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) { setUrl(''); return undefined }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

function Thumb({ blob, name }) {
  const url = useObjectUrl(blob)
  return url ? <img className="thumb" src={url} alt={name} /> : <span className="thumb empty-thumb"><ReceiptText size={18} /></span>
}

export default function Receipts({ desktop = false, embedded = false }) {
  const sz = desktop ? ' sm' : ''
  const receipts = useLiveQuery(() => db.receipts.orderBy('createdAt').reverse().toArray(), [], null)
  const accounts = useAccounts()
  const txns = useTransactions()
  const rules = useRules()
  const toast = useToast()
  // Reading carries on if you leave this page, so ask the queue rather than remember it here.
  const reading = useSyncExternalStore(subscribeReading, isReading)
  const [reviewing, setReviewing] = useState(null) // receipt id
  const [viewing, setViewing] = useState(null) // saved receipt

  useEffect(() => { if (!desktop) ensureCashWallet() }, [desktop])

  const counts = useMemo(() => queueCounts(receipts || []), [receipts])

  if (receipts === null || accounts === null || txns === null || rules === null) return <Spinner />

  async function read() {
    try {
      const result = await processQueue(recognize)
      if (!result.busy) await closeOcr()
    } catch (err) {
      toast.push(err.message || 'Could not start the text reader.', 'danger')
    }
  }

  async function add(files) {
    if (!files.length) return
    try {
      const { repeats } = await addImages(files)
      if (repeats) toast.push(`${repeats} picture${repeats === 1 ? ' was' : 's were'} added before. Check before saving.`, 'warn')
      await read()
    } catch (err) {
      toast.push(err.name === 'QuotaExceededError' ? 'This device is out of storage space.' : err.message || 'Could not add the pictures.', 'danger')
    }
  }

  async function addZip(file) {
    if (!file) return
    try {
      const { images, skipped } = await readImagesFromZip(file)
      if (skipped.length) toast.push(`Skipped ${skipped.length}: ${skipped.slice(0, 2).map((s) => `${s.name} (${s.reason})`).join(', ')}`, 'warn', 6000)
      if (!images.length) return toast.push('No pictures found in that ZIP.', 'warn')
      await add(images)
    } catch (err) {
      toast.push(err.message || 'Could not read that ZIP.', 'danger')
    }
  }

  const picker = (handle) => (e) => {
    const files = [...e.target.files]
    e.target.value = ''
    handle(files)
  }
  const open = receipts.filter((r) => r.status !== 'saved' && r.status !== 'sent')
  const sent = receipts.filter((r) => r.status === 'sent')
  const archive = receipts.filter((r) => r.status === 'saved' && r.image)
  const current = receipts.find((r) => r.id === reviewing)

  return (
    <>
      {!embedded && (
        <div className="page-head">
          <h1>{desktop ? 'Receipt Inbox' : 'Scan'}</h1>
          <p>Receipts and GCash, Maya or bank screenshots are read on this device. Nothing is saved until you check it.</p>
        </div>
      )}

      {/* Compact on the desktop inbox, to match the Statements tab; full size on the phone, where this is the main action. */}
      <div className="row wrap mb">
        {!desktop && (
          <label className={`btn primary${sz}`}><Camera size={18} /> Take photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={picker(add)} />
          </label>
        )}
        <label className={`btn ${desktop ? 'primary' : 'ghost'}${sz}`}><Images size={18} /> Choose pictures
          <input type="file" accept="image/*" multiple className="sr-only" onChange={picker(add)} />
        </label>
        {desktop && (
          <label className={`btn primary${sz}`}><FileArchive size={18} /> Import ZIP
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={picker((f) => addZip(f[0]))} />
          </label>
        )}
        {counts.waiting > 0 && !reading && <Button size={desktop ? 'sm' : undefined} onClick={read}><ScanText size={18} /> Read {counts.waiting} waiting</Button>}
      </div>

      {counts.total > 0 && (
        <p className="small muted" role="status">
          {reading ? 'Reading pictures… you can use other pages meanwhile — just keep PesoLens open. ' : ''}
          {counts.total} total · {counts.processed} processed · {counts.ready} to check ({counts.needsCheck} with unsure fields) · {counts.failed} failed · {counts.saved} saved
        </p>
      )}

      <Card title="To check" className="mb">
        {open.length === 0 ? (
          <EmptyState icon={<ScanText size={24} />} title="Nothing waiting">Add a photo or screenshot to start.</EmptyState>
        ) : open.map((r) => (
          <div key={r.id} className="entry-row">
            <Thumb blob={r.image} name={r.name} />
            <div>
              <div className="row-title">{r.draft?.merchant || r.name}</div>
              <div className="small muted">
                <Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge>
                {r.draft?.amount ? ` ${formatPeso(r.draft.amount)}` : ''}
                {r.duplicate ? ' · same picture added before' : ''}
                {r.error ? ` · ${r.error}` : ''}
              </div>
            </div>
            {r.status === 'review' && <Button size="sm" variant="primary" onClick={() => setReviewing(r.id)}>Check</Button>}
            {r.status === 'failed' && (
              <>
                <Button size="sm" onClick={async () => { await retryReceipt(r.id); read() }}><RotateCcw size={14} /> Retry</Button>
                <Button size="sm" variant="ghost" onClick={() => setReviewing(r.id)}>Type it in</Button>
              </>
            )}
            <button className="icon-btn" aria-label={`Remove ${r.name}`} onClick={() => removeReceipt(r.id)}><Trash2 size={17} /></button>
          </div>
        ))}
      </Card>

      {sent.length > 0 && (
        <Card title="Sent to your computer" className="mb">
          <p className="small muted" style={{ marginTop: -6 }}>Once they have arrived there, you can remove them here.</p>
          {sent.map((r) => (
            <div key={r.id} className="entry-row">
              <Thumb blob={r.image} name={r.name} />
              <div>{r.name}</div>
              <button className="icon-btn" aria-label={`Remove ${r.name}`} onClick={() => removeReceipt(r.id)}><Trash2 size={17} /></button>
            </div>
          ))}
        </Card>
      )}

      {archive.length > 0 && (
        <Card title="Saved pictures">
          {archive.map((r) => {
            const t = txns.find((x) => x.uid === r.txnUid)
            return (
              <div key={r.id} className="entry-row">
                <Thumb blob={r.image} name={r.name} />
                <div>
                  <div className="row-title">{t ? t.description : 'Entry deleted'}</div>
                  <div className="small muted">{t ? `${formatDate(t.date)} · ${formatPeso(t.amount)}` : r.name}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setViewing(r)}>View</Button>
                <button className="icon-btn" aria-label={`Delete picture ${r.name}`} onClick={() => deleteReceiptImage(r.id)}><Trash2 size={17} /></button>
              </div>
            )
          })}
        </Card>
      )}

      {current && (
        <ReviewModal key={current.id} receipt={current} accounts={accounts} txns={txns} rules={rules}
          onClose={() => setReviewing(null)}
          onSaved={(day) => { setReviewing(null); toast.push(`Saved under ${formatDate(day)}.`, 'good') }} />
      )}
      {viewing && (
        <Modal title="Picture" onClose={() => setViewing(null)}><FullImage blob={viewing.image} name={viewing.name} /></Modal>
      )}
    </>
  )
}

function FullImage({ blob, name }) {
  const url = useObjectUrl(blob)
  return url ? <img src={url} alt={name} className="full-image" /> : null
}

function ReviewModal({ receipt, accounts, txns, rules, onClose, onSaved }) {
  const toast = useToast()
  const draft = receipt.draft || { uncertain: ['amount', 'date', 'merchant'], confidence: 0 }
  const usable = accounts.filter((a) => !a.archived)
  const hinted = draft.accountHint && usable.find((a) => `${a.name} ${a.institution}`.toLowerCase().includes(draft.accountHint.toLowerCase()))

  const [type, setType] = useState('expense')
  const [amount, setAmount] = useState(draft.amount ? String(toPesos(draft.amount)) : '')
  const [date, setDate] = useState(draft.date || '')
  const [merchant, setMerchant] = useState(draft.merchant || '')
  const [reference, setReference] = useState(draft.reference || '')
  const [category, setCategory] = useState(() => {
    const found = suggestCategory({ description: draft.merchant || '', amount: -(draft.amount || 1) }, rules).category
    return found === UNCATEGORIZED ? 'Other Expenses' : found
  })
  const [accountId, setAccountId] = useState(String((hinted || usable.find((a) => a.type === 'cash') || usable[0])?.id || ''))
  const [busy, setBusy] = useState(false)

  const matches = possibleDuplicates({ amount: toCentavos(amount), date, reference }, txns)
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const chosenCategory = categories.includes(category) ? category : categories[categories.length - 1]
  const check = (field) => (draft.uncertain.includes(field) ? 'Please check this against the picture.' : undefined)

  async function save() {
    setBusy(true)
    try {
      const result = await saveReceipt(receipt.id, {
        amount, type, date, accountId, merchant, reference, category: chosenCategory,
        description: merchant, notes: draft.time ? `Time on receipt: ${draft.time}` : '',
      })
      if (result.error) return toast.push(result.error, 'warn')
      onSaved(date)
    } finally {
      setBusy(false)
    }
  }

  async function attach(t) {
    const result = await attachReceipt(receipt.id, t.uid)
    if (result.error) return toast.push(result.error, 'warn')
    onSaved(t.date)
  }

  return (
    <Modal title="Check before saving" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Later</Button><Button variant="primary" onClick={save} disabled={busy}>{matches.length ? 'Save anyway' : 'Save'}</Button></>}>
      <FullImage blob={receipt.image} name={receipt.name} />
      {matches.length > 0 && (
        <div className="banner warn mb"><AlertTriangle size={18} />
          <div>
            Possibly already recorded. Attach the picture to it instead of saving a second entry:
            {matches.slice(0, 3).map((t) => (
              <div key={t.uid} className="row between mt" style={{ gap: 8 }}>
                <span>{t.description || t.category}, {formatPeso(t.amount)} on {formatDate(t.date)}</span>
                <Button size="sm" onClick={() => attach(t)} disabled={busy}>Attach</Button>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="chips mb">
        {[['expense', 'Money Out'], ['income', 'Money In']].map(([id, label]) => (
          <button type="button" key={id} className={`chip ${type === id ? 'active' : ''}`} onClick={() => setType(id)}>{label}</button>
        ))}
      </div>
      <div className="inline-fields">
        <Field label="Total paid (₱)" hint={check('amount')}><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Date" hint={check('date')}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Paid to / merchant" hint={check('merchant')}><input value={merchant} onChange={(e) => setMerchant(e.target.value)} /></Field>
      <div className="inline-fields">
        <Field label="Category"><select value={chosenCategory} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></Field>
      </div>
      <Field label="Reference number"><input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      {usable.length === 0 && <p className="small muted">Add an account first, on the Accounts screen.</p>}
    </Modal>
  )
}
