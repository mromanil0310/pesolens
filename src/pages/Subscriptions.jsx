import { useState, useMemo } from 'react'
import { Repeat, Plus, Check, X, Trash2, CalendarClock } from 'lucide-react'
import { db } from '../db/db.js'
import { useTransactions, useSubscriptions, useAccounts, useToast } from '../state/store.jsx'
import { detectSubscriptions, annualizedCost } from '../lib/subscriptions.js'
import { formatPeso, toCentavos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

const FREQ = [['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly'], ['annual', 'Yearly']]

export default function Subscriptions() {
  const txns = useTransactions()
  const subs = useSubscriptions()
  const accounts = useAccounts()
  const toast = useToast()
  const [adding, setAdding] = useState(false)

  const detected = useMemo(() => detectSubscriptions(txns || []), [txns])

  if (txns === null || subs === null) return <Spinner />

  // Map stored subs by merchantKey to know which detections are already handled.
  const handled = new Map(subs.map((s) => [s.merchantKey, s]))
  const suggestions = detected.filter((d) => {
    const existing = handled.get(d.merchantKey)
    return !existing // only show detections we haven't confirmed/ignored
  })
  const confirmed = subs.filter((s) => s.status === 'confirmed')
  const monthlyTotal = confirmed.reduce((a, s) => a + (s.frequency === 'annual' ? s.amount / 12 : s.frequency === 'weekly' ? s.amount * 4.33 : s.frequency === 'biweekly' ? s.amount * 2.17 : s.amount), 0)
  const annualTotal = confirmed.reduce((a, s) => a + annualizedCost(s.amount, s.frequency), 0)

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
  async function remove(id) { await db.subscriptions.delete(id); toast.push('Removed.', 'good') }

  return (
    <>
      <div className="page-head row between wrap">
        <div><h1>Subscriptions</h1><p>Recurring payments PesoLens found, plus ones you add yourself.</p></div>
        <Button variant="primary" onClick={() => setAdding(true)}><Plus size={18} /> Add manually</Button>
      </div>

      {confirmed.length > 0 && (
        <div className="grid cols-2 mb">
          <div className="card stat"><span className="label">About per month</span><span className="value">{formatPeso(Math.round(monthlyTotal))}</span></div>
          <div className="card stat"><span className="label">Per year</span><span className="value">{formatPeso(annualTotal)}</span></div>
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
        {confirmed.length === 0 ? (
          <EmptyState icon={<Repeat size={24} />} title="No subscriptions tracked yet">
            {suggestions.length > 0 ? 'Confirm one of the suggestions above, or add a subscription manually.' : 'Import more transactions and PesoLens will spot recurring payments, or add one yourself.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Name</th><th>Amount</th><th>Frequency</th><th>Next payment</th><th>Per year</th><th></th></tr></thead>
              <tbody>
                {confirmed.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 550 }}>{s.name}{s.isSample ? ' ' : ''}{s.isSample ? <Badge>Sample</Badge> : null}</td>
                    <td className="amt">{formatPeso(s.amount)}</td>
                    <td><Badge>{FREQ.find((f) => f[0] === s.frequency)?.[1] || s.frequency}</Badge></td>
                    <td className="small nowrap"><CalendarClock size={13} style={{ verticalAlign: -2 }} /> {s.nextDate ? formatDate(s.nextDate) : '—'}</td>
                    <td className="amt">{formatPeso(annualizedCost(s.amount, s.frequency))}</td>
                    <td style={{ textAlign: 'right' }}><button className="icon-btn" onClick={() => remove(s.id)} aria-label="Remove"><Trash2 size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {adding && <SubModal accounts={accounts || []} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); toast.push('Subscription added.', 'good') }} />}
    </>
  )
}

function SubModal({ accounts, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [frequency, setFrequency] = useState('monthly')
  const [nextDate, setNextDate] = useState(todayISO())

  async function save() {
    if (!name.trim()) return toast.push('Enter a name.', 'warn')
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter an amount.', 'warn')
    await db.subscriptions.add({
      name: name.trim(), merchantKey: `manual-${name.trim().toLowerCase()}`, amount: cents, frequency,
      nextDate, category: 'Subscriptions', accountId: accounts[0]?.id || null, status: 'confirmed', count: 0,
      isSample: 0, createdAt: Date.now(),
    })
    onSaved()
  }

  return (
    <Modal title="Add subscription" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Netflix" autoFocus /></Field>
      <div className="inline-fields">
        <Field label="Amount (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="549" /></Field>
        <Field label="Frequency"><select value={frequency} onChange={(e) => setFrequency(e.target.value)}>{FREQ.map((f) => <option key={f[0]} value={f[0]}>{f[1]}</option>)}</select></Field>
      </div>
      <Field label="Next payment date"><input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></Field>
    </Modal>
  )
}
