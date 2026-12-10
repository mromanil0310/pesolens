import { useState, useMemo } from 'react'
import { Repeat, Plus, Check, X, Pencil, Trash2, CalendarClock, CheckCircle2, AlertTriangle } from 'lucide-react'
import { db } from '../db/db.js'
import { useTransactions, useSubscriptions, useAccounts, useToast } from '../state/store.jsx'
import { detectSubscriptions, annualizedCost, totalMonthlyCost, subscriptionDue } from '../lib/subscriptions.js'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

const FREQ = [['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly'], ['annual', 'Yearly']]

export default function Subscriptions() {
  const txns = useTransactions()
  const subs = useSubscriptions()
  const accounts = useAccounts()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // null | 'new' | a subscription row

  const detected = useMemo(() => detectSubscriptions(txns || []), [txns])
  const rows = useMemo(() => {
    if (!subs) return []
    return subs.filter((s) => s.status === 'confirmed').map((s) => ({ ...s, due: subscriptionDue(s, txns || []) }))
  }, [subs, txns])

  if (txns === null || subs === null) return <Spinner />

  // Map stored subs by merchantKey to know which detections are already handled.
  const handled = new Map(subs.map((s) => [s.merchantKey, s]))
  const suggestions = detected.filter((d) => {
    const existing = handled.get(d.merchantKey)
    return !existing // only show detections we haven't confirmed/ignored
  })
  const monthlyTotal = totalMonthlyCost(rows)
  const annualTotal = rows.reduce((a, s) => a + annualizedCost(s.amount, s.frequency), 0)
  const needsAttentionCount = rows.filter((r) => r.due && r.due.status !== 'paid').length

  async function confirm(s) {
    await db.subscriptions.add({
      name: s.name, merchantKey: s.merchantKey, amount: s.amount, frequency: s.frequency,
      nextDate: s.nextDate, category: s.category, accountId: s.accountId, status: 'confirmed',
      count: s.count, lastDate: s.lastDate, isSample: 0, createdAt: Date.now(),
    })
    toast.push(`${s.name} added to your subscriptions.`, 'good')
  }
  async function ignore(s) {
    await db.subscriptions.add({ name: s.name, merchantKey: s.merchantKey, amount: s.amount, frequency: s.frequency, status: 'ignored', isSample: 0, createdAt: Date.now() })
  }

  return (
    <>
      <div className="page-head row between wrap">
        <div><h1>Subscriptions</h1><p>Recurring payments PesoLens found, plus ones you add yourself.</p></div>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add manually</Button>
      </div>

      {rows.length > 0 && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">About per month</span><span className="value">{formatPeso(Math.round(monthlyTotal))}</span></div>
          <div className="card stat"><span className="label">Per year</span><span className="value">{formatPeso(annualTotal)}</span></div>
          <div className="card stat"><span className="label">Needs attention</span><span className="value" style={{ color: needsAttentionCount ? 'var(--warn)' : 'var(--good)' }}>{needsAttentionCount} subscription{needsAttentionCount === 1 ? '' : 's'}</span></div>
        </div>
      )}

      {suggestions.length > 0 && (
        <Card title={<span>Possible subscriptions <Badge tone="warn">{suggestions.length} to review</Badge></span>} className="mb">
          <p className="small muted" style={{ marginTop: -6 }}>These look recurring. Confirm the real ones — PesoLens won't assume every repeat is a subscription.</p>
          {suggestions.map((s) => (
            <div key={s.merchantKey} className="row between" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{s.name}</div>
                <div className="small muted">{formatPeso(s.amount)} · {FREQ.find((f) => f[0] === s.frequency)?.[1] || s.frequency} · seen {s.count}× · ~{formatPeso(annualizedCost(s.amount, s.frequency))}/yr</div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <Button size="sm" variant="primary" onClick={() => confirm(s)}><Check size={14} /> It's a subscription</Button>
                <Button size="sm" variant="ghost" onClick={() => ignore(s)}><X size={14} /> No</Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Card title="Your subscriptions">
        {rows.length === 0 ? (
          <EmptyState icon={<Repeat size={24} />} title="No subscriptions tracked yet">
            {suggestions.length > 0 ? 'Confirm one of the suggestions above, or add a subscription manually.' : 'Import more transactions and PesoLens will spot recurring payments, or add one yourself.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Name</th><th>Amount</th><th>Frequency</th><th>Status</th><th>Per year</th><th></th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 550 }}>{s.name}{s.isSample ? ' ' : ''}{s.isSample ? <Badge>Sample</Badge> : null}</td>
                    <td className="amt" style={{ color: s.due ? (s.due.status === 'paid' ? 'var(--good)' : 'var(--danger)') : undefined }}>{formatPeso(s.amount)}</td>
                    <td><Badge>{FREQ.find((f) => f[0] === s.frequency)?.[1] || s.frequency}</Badge></td>
                    <td className="small nowrap">
                      {s.due ? (
                        s.due.status === 'paid' ? (
                          <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Paid {formatDate(s.due.dueDate)}</Badge>
                        ) : s.due.status === 'overdue' ? (
                          <Badge tone="warn"><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Overdue since {formatDate(s.due.dueDate)}</Badge>
                        ) : (
                          <Badge><CalendarClock size={13} style={{ verticalAlign: -2 }} /> Due {formatDate(s.due.dueDate)}</Badge>
                        )
                      ) : <span className="muted">—</span>}
                    </td>
                    <td className="amt">{formatPeso(annualizedCost(s.amount, s.frequency))}</td>
                    <td style={{ textAlign: 'right' }}><button className="icon-btn" onClick={() => setEditing(s)} aria-label="Edit"><Pencil size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="small muted mt">A due date counts as paid when a transaction from the same merchant, near its amount and date, is found — PesoLens only matches, it never invents a payment.</p>

      {editing && (
        <SubModal sub={editing === 'new' ? null : editing} accounts={accounts || []}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }} />
      )}
    </>
  )
}

function SubModal({ sub, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(sub?.name || '')
  const [amount, setAmount] = useState(sub ? String(toPesos(sub.amount)) : '')
  const [frequency, setFrequency] = useState(sub?.frequency || 'monthly')
  const [nextDate, setNextDate] = useState(sub?.nextDate || todayISO())
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name.', 'warn')
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter an amount.', 'warn')
    if (sub) {
      await db.subscriptions.update(sub.id, { name: name.trim(), amount: cents, frequency, nextDate })
      onSaved('Subscription updated.')
    } else {
      await db.subscriptions.add({
        name: name.trim(), merchantKey: `manual-${name.trim().toLowerCase()}`, amount: cents, frequency,
        nextDate, category: 'Subscriptions', accountId: accounts[0]?.id || null, status: 'confirmed', count: 0,
        isSample: 0, createdAt: Date.now(),
      })
      onSaved('Subscription added.')
    }
  }
  async function remove() { await db.subscriptions.delete(sub.id); onSaved('Subscription removed.') }

  return (
    <Modal title={sub ? 'Edit subscription' : 'Add subscription'} onClose={onClose}
      footer={<>
        {sub && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>{sub ? 'Save' : 'Add'}</Button>
      </>}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Netflix" autoFocus /></Field>
      <div className="inline-fields">
        <Field label="Amount (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="549" /></Field>
        <Field label="Frequency"><select value={frequency} onChange={(e) => setFrequency(e.target.value)}>{FREQ.map((f) => <option key={f[0]} value={f[0]}>{f[1]}</option>)}</select></Field>
      </div>
      <Field label="Next payment date"><input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></Field>
    </Modal>
  )
}
