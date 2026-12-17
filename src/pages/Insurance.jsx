import { useState, useMemo } from 'react'
import { Shield, Plus, Trash2, Pencil, Wallet } from 'lucide-react'
import { db } from '../db/db.js'
import { useTransactions, useInsurancePolicies, useAccounts, useToast } from '../state/store.jsx'
import { INSURANCE_TYPES, INSURANCE_FREQUENCIES, policyDueSchedule, nearestDue, totalDueInMonth, annualCost } from '../lib/insurance.js'
import AdjustInstallmentModal from '../components/AdjustInstallmentModal.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO, currentMonthKey } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge, Figure } from '../components/ui.jsx'
import { DueBadge, DueCard, NeedsAttention, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'
import { buildDueItems, attentionCount, KIND_INSURANCE } from '../lib/dues.js'

const TYPE_TONE = { life: 'teal', health: 'good', car: 'navy', other: '' }
const typeLabel = (v) => INSURANCE_TYPES.find((t) => t.value === v)?.label || v
const freqLabel = (v) => INSURANCE_FREQUENCIES.find((f) => f[0] === v)?.[1] || v

export default function Insurance() {
  const txns = useTransactions()
  const policies = useInsurancePolicies()
  const accounts = useAccounts()
  const toast = useToast()
  const [editing, setEditing] = useState(null)
  const [payingDue, setPayingDue] = useState(null) // { policy, due } or null
  const [adjusting, setAdjusting] = useState(null) // { policy, due } or null

  const rows = useMemo(() => {
    if (!policies || !txns) return []
    return policies.map((p) => {
      const schedule = policyDueSchedule(p, txns)
      return { ...p, schedule, due: nearestDue(schedule) }
    })
  }, [policies, txns])

  if (policies === null || txns === null || accounts === null) return <Spinner />

  const dueThisMonth = totalDueInMonth(policies, currentMonthKey())
  const annualTotal = policies.reduce((a, p) => a + annualCost(p.premiumAmount, p.frequency), 0)
  // Counted when a premium is overdue, or due this month and not paid. Next month's does not count yet.
  const dueItems = buildDueItems({ policies, txns })
  const dueSoonCount = attentionCount(dueItems, KIND_INSURANCE)
  const accountName = new Map((accounts || []).map((a) => [a.id, a.name]))

  async function remove(id) { await db.insurancePolicies.delete(id); toast.push('Insurance policy removed.', 'good') }

  return (
    <>
      <DuesTabs />
      <div className="page-head row between wrap">
        <div><h1>Insurance</h1><p>Life, health, car and other policies, with premiums linked to dues.</p></div>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add policy</Button>
      </div>

      {policies.length > 0 && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">Due this month</span><Figure text={formatPeso(Math.round(dueThisMonth))} /></div>
          <div className="card stat"><span className="label">Per year</span><Figure text={formatPeso(Math.round(annualTotal))} /></div>
          <NeedsAttention count={dueSoonCount} singular="policy" plural="policies" />
        </div>
      )}

      <Card title="Your insurance policies">
        {rows.length === 0 ? (
          <EmptyState icon={<Shield size={26} />} title="No insurance tracked yet"
            action={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add your first policy</Button>}>
            Add a Life, Health, Car or other policy with its premium and billing schedule. PesoLens will match your actual payments to each due date.
          </EmptyState>
        ) : (
          <div className="grid cols-2">
            {rows.map((r) => (
              <DueCard key={r.id} name={r.name} onEdit={() => setEditing(r)}
                before={<Badge tone={TYPE_TONE[r.type] ?? ''}>{typeLabel(r.type)}</Badge>}
                subtitle={(r.provider || r.policyNumber) && `${r.provider || ''}${r.provider && r.policyNumber ? ' · ' : ''}${r.policyNumber ? `Policy #${r.policyNumber}` : ''}`}
                amount={formatPeso(r.due?.amount ?? r.premiumAmount)}
                tone={r.due ? (r.due.status === 'paid' ? 'good' : 'danger') : undefined}
                amountNote={`${freqLabel(r.frequency)}${r.accountId ? ` · ${accountName.get(r.accountId) || 'Unknown account'}` : ''}`}
                status={r.due ? <DueBadge item={r.due} /> : <span className="small muted">No due dates yet.</span>}
                actions={r.due && r.due.status !== 'paid' && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setAdjusting({ policy: r, due: r.due })}>
                      <Pencil size={14} /> Adjust
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPayingDue({ policy: r, due: r.due })}>
                      <Wallet size={14} /> Record payment
                    </Button>
                  </>
                )}
                notes={[r.due?.transaction && `Matched to "${r.due.transaction.description}" on ${formatDate(r.due.transaction.date)}.`]} />
            ))}
          </div>
        )}
      </Card>
      <p className="small muted mt">A due date counts as paid when you use Record payment, or when a transaction categorized "Insurance" is near it in date and amount. PesoLens never invents a payment.</p>

      {editing && (
        <PolicyModal policy={editing === 'new' ? null : editing} accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }} />
      )}
      {adjusting && (
        <AdjustInstallmentModal name={adjusting.policy.name} dueDate={adjusting.due.dueDate}
          usual={adjusting.policy.premiumAmount} current={adjusting.due.amount}
          onClose={() => setAdjusting(null)}
          onSave={async (cents) => {
            const next = { ...adjusting.policy.adjustments }
            if (cents === null) delete next[adjusting.due.dueDate]
            else next[adjusting.due.dueDate] = cents
            await db.insurancePolicies.update(adjusting.policy.id, { adjustments: next })
            setAdjusting(null)
            toast.push('Amount for this due updated.', 'good')
          }} />
      )}
      {payingDue && (
        <RecordDueModal accounts={accounts}
          item={{ kind: 'insurance', sourceId: payingDue.policy.id, name: payingDue.policy.name, accountId: payingDue.policy.accountId || null, ...payingDue.due }}
          onClose={() => setPayingDue(null)}
          onSaved={(msg) => { setPayingDue(null); toast.push(msg, 'good') }} />
      )}
    </>
  )
}

function PolicyModal({ policy, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [type, setType] = useState(policy?.type || 'life')
  const [name, setName] = useState(policy?.name || '')
  const [provider, setProvider] = useState(policy?.provider || '')
  const [policyNumber, setPolicyNumber] = useState(policy?.policyNumber || '')
  const [premium, setPremium] = useState(policy ? String(toPesos(policy.premiumAmount)) : '')
  const [frequency, setFrequency] = useState(policy?.frequency || 'monthly')
  const [startDate, setStartDate] = useState(policy?.startDate || todayISO())
  const [endDate, setEndDate] = useState(policy?.endDate || '')
  const [accountId, setAccountId] = useState(policy?.accountId ? String(policy.accountId) : '')
  const [notes, setNotes] = useState(policy?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name for this policy.', 'warn')
    const cents = toCentavos(premium)
    if (cents <= 0) return toast.push('Enter the premium amount.', 'warn')
    if (!startDate) return toast.push('Pick the first due date.', 'warn')
    if (endDate && endDate < startDate) return toast.push('End date can\'t be before the first due date.', 'warn')
    const record = {
      type, name: name.trim(), provider: provider.trim(), policyNumber: policyNumber.trim(),
      premiumAmount: cents, frequency, startDate, endDate: endDate || null, accountId: accountId ? Number(accountId) : null,
      notes: notes.trim(),
    }
    if (policy) {
      await db.insurancePolicies.update(policy.id, record)
      onSaved('Insurance policy updated.')
    } else {
      await db.insurancePolicies.add({ ...record, isSample: 0, createdAt: Date.now() })
      onSaved('Insurance policy added.')
    }
  }
  async function remove() { await db.insurancePolicies.delete(policy.id); onSaved('Insurance policy removed.') }

  return (
    <Modal title={policy ? 'Edit insurance policy' : 'Add insurance policy'} onClose={onClose}
      footer={<>
        {policy && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>{policy ? 'Save' : 'Add'}</Button>
      </>}>
      <div className="inline-fields">
        <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value)}>
          {INSURANCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select></Field>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sun Life Term Life" autoFocus /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Provider (optional)"><input value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="e.g. Sun Life" /></Field>
        <Field label="Policy number (optional)"><input value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Premium (₱)"><input inputMode="decimal" value={premium} onChange={(e) => setPremium(e.target.value)} placeholder="1200" /></Field>
        <Field label="Billed"><select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
          {INSURANCE_FREQUENCIES.map((f) => <option key={f[0]} value={f[0]}>{f[1]}</option>)}
        </select></Field>
      </div>
      <div className="inline-fields">
        <Field label="First due date" hint="Used to work out every later due date."><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
        <Field label="End date (optional)" hint="Leave blank for a policy that renews indefinitely."><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Paid from account (optional)"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Any account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></Field>
      </div>
      <Field label="Notes (optional)"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  )
}
