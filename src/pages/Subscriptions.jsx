import { useState, useMemo } from 'react'
import { Repeat, Plus, Check, X, Trash2, Wallet } from 'lucide-react'
import { db } from '../db/db.js'
import { useTransactions, useSubscriptions, useAccounts, useToast } from '../state/store.jsx'
import { detectSubscriptions, annualizedCost, totalMonthlyCost, subscriptionDue } from '../lib/subscriptions.js'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { todayISO } from '../lib/format.js'
import { buildDueItems, attentionCount, KIND_SUBSCRIPTION } from '../lib/dues.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge, Figure } from '../components/ui.jsx'
import { DueBadge, DueCard, NeedsAttention, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'

const FREQ = [['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Monthly'], ['quarterly', 'Every 3 months'], ['semiannual', 'Every 6 months'], ['annual', 'Yearly']]

const freqLabel = (v) => FREQ.find((f) => f[0] === v)?.[1] || v

export default function Subscriptions() {
  const txns = useTransactions()
  const subs = useSubscriptions()
  const accounts = useAccounts()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // null | 'new' | a subscription row
  const [payingDue, setPayingDue] = useState(null) // a subscription row, or null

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
  const cancelled = subs.filter((s) => s.status === 'cancelled')
  const monthlyTotal = totalMonthlyCost(rows)
  const annualTotal = rows.reduce((a, s) => a + annualizedCost(s.amount, s.frequency), 0)
  // Counted when overdue, or due this month and not paid. A yearly plan due in August does not count yet.
  const dueItems = buildDueItems({ subscriptions: subs, txns })
  const needsAttentionCount = attentionCount(dueItems, KIND_SUBSCRIPTION)
  const accountName = new Map((accounts || []).map((a) => [a.id, a.name]))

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
      <DuesTabs />
      <div className="page-head row between wrap">
        <div><h1>Subscriptions</h1><p>Recurring payments PesoLens found, plus ones you add yourself.</p></div>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add manually</Button>
      </div>

      {rows.length > 0 && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">Monthly cost</span><Figure text={formatPeso(Math.round(monthlyTotal))} /></div>
          <div className="card stat"><span className="label">Per year</span><Figure text={formatPeso(annualTotal)} /></div>
          <NeedsAttention count={needsAttentionCount} singular="subscription" />
        </div>
      )}

      <Card title="Your subscriptions">
        {rows.length === 0 ? (
          <EmptyState icon={<Repeat size={24} />} title="No subscriptions tracked yet">
            {suggestions.length > 0 ? 'Confirm one of the suggestions below, or add a subscription manually.' : 'Import more transactions and PesoLens will spot recurring payments, or add one yourself.'}
          </EmptyState>
        ) : (
          <div className="grid cols-2">
            {rows.map((s) => (
              <DueCard key={s.id} name={s.name} onEdit={() => setEditing(s)}
                after={s.isSample ? <Badge>Sample</Badge> : null}
                subtitle={s.accountId ? `Paid from ${accountName.get(s.accountId) || 'an account that was removed'}` : null}
                amount={formatPeso(s.amount)}
                tone={s.due ? (s.due.status === 'paid' ? 'good' : 'danger') : undefined}
                amountNote={freqLabel(s.frequency)}
                detail={`${formatPeso(annualizedCost(s.amount, s.frequency))} per year`}
                status={s.due ? <DueBadge item={s.due} /> : <span className="small muted">No due date set.</span>}
                actions={s.due && s.due.status !== 'paid' && (
                  <Button size="sm" variant="ghost" onClick={() => setPayingDue(s)}>
                    <Wallet size={14} /> Record payment
                  </Button>
                )} />
            ))}
          </div>
        )}
      </Card>
      {cancelled.length > 0 && (
        <Card title="Cancelled" className="mt">
          {cancelled.map((s) => (
            <div key={s.id} className="entry-row">
              <div>{s.name} <span className="small muted">· {formatPeso(s.amount)}</span></div>
              <Button size="sm" variant="ghost" onClick={async () => {
                await db.subscriptions.update(s.id, { status: 'confirmed' })
                toast.push(`${s.name} is active again.`, 'good')
              }}>Reactivate</Button>
            </div>
          ))}
        </Card>
      )}
      {suggestions.length > 0 && (
        <Card title={<span>Possible subscriptions <Badge tone="warn">{suggestions.length} to review</Badge></span>} className="mt">
          <p className="small muted" style={{ marginTop: -6 }}>These look recurring. Confirm the real ones — PesoLens won't assume every repeat is a subscription.</p>
          {suggestions.map((s) => (
            <div key={`${s.merchantKey}-${s.amount}`} className="suggest-row">
              <div>
                <div className="row-title">{s.name}</div>
                <div className="small muted">{formatPeso(s.amount)} · {freqLabel(s.frequency)} · seen {s.count}× · ~{formatPeso(annualizedCost(s.amount, s.frequency))}/yr</div>
              </div>
              <div className="suggest-actions">
                <Button size="sm" onClick={() => confirm(s)}><Check size={14} /> It's a subscription</Button>
                <Button size="sm" variant="ghost" onClick={() => ignore(s)}><X size={14} /> No</Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <p className="small muted mt">A due date counts as paid when a matching transaction is found — recorded here with Record payment, or from the same merchant at about the same amount. PesoLens only matches, it never invents a payment.</p>

      {editing && (
        <SubModal sub={editing === 'new' ? null : editing} accounts={accounts || []}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }} />
      )}
      {payingDue && (
        <RecordDueModal accounts={accounts || []}
          item={{ kind: 'subscription', sourceId: payingDue.id, name: payingDue.name, accountId: payingDue.accountId || null, ...payingDue.due }}
          onClose={() => setPayingDue(null)}
          onSaved={(msg) => { setPayingDue(null); toast.push(msg, 'good') }} />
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
  const [accountId, setAccountId] = useState(String((sub ? sub.accountId : accounts[0]?.id) || ''))
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name.', 'warn')
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter an amount.', 'warn')
    if (sub) {
      await db.subscriptions.update(sub.id, { name: name.trim(), amount: cents, frequency, nextDate, accountId: accountId ? Number(accountId) : null })
      onSaved('Subscription updated.')
    } else {
      await db.subscriptions.add({
        name: name.trim(), merchantKey: `manual-${name.trim().toLowerCase()}`, amount: cents, frequency,
        nextDate, category: 'Subscriptions', accountId: accountId ? Number(accountId) : null, status: 'confirmed', count: 0,
        isSample: 0, createdAt: Date.now(),
      })
      onSaved('Subscription added.')
    }
  }
  async function remove() { await db.subscriptions.delete(sub.id); onSaved('Subscription removed.') }
  async function cancelSubscription() {
    await db.subscriptions.update(sub.id, { status: 'cancelled' })
    onSaved('Marked as cancelled. Its past payments stay in your records.')
  }

  return (
    <Modal title={sub ? 'Edit subscription' : 'Add subscription'} onClose={onClose}
      footer={<>
        {sub && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        {sub && <Button variant="ghost" onClick={cancelSubscription}>I cancelled it</Button>}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button variant="primary" onClick={save}>{sub ? 'Save' : 'Add'}</Button>
      </>}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Netflix" autoFocus /></Field>
      <div className="inline-fields">
        <Field label="Amount (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="549" /></Field>
        <Field label="Frequency"><select value={frequency} onChange={(e) => setFrequency(e.target.value)}>{FREQ.map((f) => <option key={f[0]} value={f[0]}>{f[1]}</option>)}</select></Field>
      </div>
      <div className="inline-fields">
        <Field label="Next payment date"><input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></Field>
        <Field label="Paid from account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Not set</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></Field>
      </div>
    </Modal>
  )
}
