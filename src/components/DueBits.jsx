// DueBits.jsx — the pieces every page that shows a due shares: the status badge, the "Record payment" window, and
// the card an item sits in. One of each, so a Subscriptions page, an Insurance page, a Loans page and the Financial
// Dues page can never word, save or lay out a payment differently.
import { useState } from 'react'
import { CalendarClock, CheckCircle2, AlertTriangle, CircleDashed, Pencil } from 'lucide-react'
import { recordDuePayment, DueError } from '../db/dueService.js'
import { attentionLabel } from '../lib/dues.js'
import { useToast } from '../state/store.jsx'
import { isLiability } from '../lib/ledger.js'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Button, Field, Modal, Badge, Card } from './ui.jsx'

/**
 * The "Needs attention" figure at the top of Subscriptions, Insurance, Loans and Credit Cards: the same label, the same
 * wording ("Nothing due" or "2 loans") and the same colour, so the four pages read alike. `count` is how many of the
 * page's items need attention; `singular` and `plural` name them.
 */
export function NeedsAttention({ count, singular, plural }) {
  return (
    <div className="card stat">
      <span className="label">Needs attention</span>
      <span className="value" style={{ color: count > 0 ? 'var(--warn)' : 'var(--good)' }}>{attentionLabel(count, singular, plural)}</span>
    </div>
  )
}

/**
 * One item on Subscriptions, Insurance, Loans or Credit Cards, always in this order:
 *   name (+ a pencil to edit it) · who or where · the amount, with a short note beside it · one line of detail ·
 *   the due badge on the left and the actions on the right · any closing notes.
 * `tone` colours the amount: 'good' (settled or fine) or 'danger' (needs attention); leave it out for no colour.
 * Everything but `name` and `amount` is optional, so a card never shows an empty row. Without `onEdit` there is no
 * pencil (a receivable is never edited, only paid).
 */
export function DueCard({ name, before, after, subtitle, amount, tone, amountNote, detail, status, actions, notes, onEdit }) {
  const color = tone === 'good' ? 'var(--good)' : tone === 'danger' ? 'var(--danger)' : undefined
  return (
    <Card>
      <div className="row between">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {before}<span className="row-title">{name}</span>{after}
        </div>
        {onEdit && <button className="icon-btn" onClick={onEdit} aria-label={`Edit ${name}`}><Pencil size={16} /></button>}
      </div>
      {subtitle && <div className="small muted mt-sm">{subtitle}</div>}
      <div className="row between mt-sm" style={{ alignItems: 'flex-end' }}>
        <span className="value sm" style={{ color }}>{amount}</span>
        {amountNote && <span className="small muted">{amountNote}</span>}
      </div>
      {detail && <div className="small muted mt-sm">{detail}</div>}
      {(status || actions) && (
        <div className="mt-sm row between" style={{ flexWrap: 'wrap', gap: 8 }}>
          {status || <span />}
          {actions && <div className="row" style={{ gap: 6 }}>{actions}</div>}
        </div>
      )}
      {(notes || []).filter(Boolean).map((n, i) => <div key={i} className="small muted mt-sm">{n}</div>)}
    </Card>
  )
}

/**
 * Paid / Overdue / Part paid / Due, from a due item (see src/lib/dues.js).
 * A part-paid due says how much is left, so the amount to pay is never a guess.
 */
export function DueBadge({ item, showDate = true }) {
  const left = item.remaining > 0 && item.paid > 0 ? ` · ${formatPeso(item.remaining)} left` : ''
  if (item.status === 'paid') {
    return <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Paid{item.paidOn || item.dueDate ? ` ${formatDate(item.paidOn || item.dueDate)}` : ''}</Badge>
  }
  if (item.status === 'overdue') {
    return <Badge tone="warn"><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Overdue{showDate && item.dueDate ? ` since ${formatDate(item.dueDate)}` : ''}{left}</Badge>
  }
  if (item.status === 'partial') {
    return <Badge><CircleDashed size={13} style={{ verticalAlign: -2 }} /> Part paid · {formatPeso(item.remaining)} left</Badge>
  }
  return <Badge><CalendarClock size={13} style={{ verticalAlign: -2 }} /> {item.dueDate ? (showDate ? `Due ${formatDate(item.dueDate)}` : 'Upcoming') : 'Not paid yet'}</Badge>
}

const KIND_NOUN = { subscription: 'subscription', insurance: 'premium', loan: 'installment', card: 'statement' }

/**
 * Record a payment toward one due. `item` needs { kind, sourceId, name, dueDate, amount, paid, remaining, accountId }.
 * The amount starts at what is still owed but can be changed: less is a part payment (the due stays open, showing
 * what is left), more covers a late fee or interest. Saving posts a real transaction — see dueService.js.
 */
export function RecordDueModal({ item, accounts, onClose, onSaved }) {
  const toast = useToast()
  const payers = (accounts || []).filter((a) => !isLiability(a.type) && !a.archived)
  const owe = item.remaining > 0 ? item.remaining : item.amount
  const [amount, setAmount] = useState(String(toPesos(owe)))
  const [date, setDate] = useState(todayISO())
  const [accountId, setAccountId] = useState(String(payers.find((a) => a.id === item.accountId)?.id || payers[0]?.id || ''))
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter how much was paid.', 'warn')
    if (!accountId) return toast.push('Choose which account paid this.', 'warn')
    setSaving(true)
    try {
      await recordDuePayment({
        kind: item.kind, sourceId: item.sourceId, dueDate: item.dueDate || todayISO(),
        amount: cents, date, accountId: Number(accountId), notes,
      })
      onSaved(cents < owe ? 'Part payment recorded.' : 'Payment recorded.')
    } catch (err) {
      setSaving(false)
      toast.push(err instanceof DueError ? err.message : 'Could not save that payment. Nothing was changed.', 'warn')
    }
  }

  return (
    <Modal title="Record payment" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={saving}>Save</Button></>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        For {item.name}'s {KIND_NOUN[item.kind] || 'payment'}{item.dueDate ? ` due ${formatDate(item.dueDate)}` : ''}.
        {' '}{item.paid > 0 ? `${formatPeso(item.paid)} is already paid, ${formatPeso(item.remaining)} is left.` : `${formatPeso(item.amount)} is due.`}
        {' '}You can pay part of it now — it stays open until it is all paid.
      </p>
      {item.minimumDue > 0 && <p className="small muted">The minimum due on the statement is {formatPeso(item.minimumDue)}.</p>}
      <div className="inline-fields">
        <Field label="Amount paid (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date paid"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Paid from account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        {payers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select></Field>
      <Field label="Notes (optional)"><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. includes a late fee" /></Field>
    </Modal>
  )
}
