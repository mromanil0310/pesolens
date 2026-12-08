import { useState, useMemo } from 'react'
import { Plus, Search, ReceiptText, Pencil, Trash2, Check, Filter, X, ArrowLeftRight } from 'lucide-react'
import TransferReconcile from '../components/TransferReconcile.jsx'
import { findTransferCandidates } from '../lib/transfers.js'
import { db, dedupeHash } from '../db/db.js'
import { unpairTransfer } from '../db/transferService.js'
import { useAccounts, useTransactions, useCategories, useRules, useToast, categoryColor } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { deriveType } from '../lib/categorize.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge, CatDot } from '../components/ui.jsx'

const PAGE = 40

export default function Transactions() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const categories = useCategories()
  const toast = useToast()

  const [q, setQ] = useState('')
  const [account, setAccount] = useState('all')
  const [category, setCategory] = useState('all')
  const [type, setType] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState(null)
  const [showFilters, setShowFilters] = useState(false)
  const [reconciling, setReconciling] = useState(false)

  const accountName = useMemo(() => new Map((accounts || []).map((a) => [a.id, a.name])), [accounts])
  const transferCount = useMemo(() => findTransferCandidates(txns || [], { dayTolerance: 2 }).length, [txns])

  const filtered = useMemo(() => {
    if (!txns) return []
    const needle = q.trim().toLowerCase()
    return txns.filter((t) => {
      if (account !== 'all' && t.accountId !== Number(account)) return false
      if (category !== 'all' && t.category !== category) return false
      if (type !== 'all' && t.type !== type) return false
      if (from && t.date < from) return false
      if (to && t.date > to) return false
      if (needle) {
        const hay = `${t.description} ${t.category} ${t.notes || ''} ${t.reference || ''}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [txns, q, account, category, type, from, to])

  if (accounts === null || txns === null) return <Spinner />

  const totalIn = filtered.filter((t) => t.amount > 0 && t.type !== 'transfer').reduce((s, t) => s + t.amount, 0)
  const totalOut = filtered.filter((t) => t.amount < 0 && t.type !== 'transfer').reduce((s, t) => s + Math.abs(t.amount), 0)
  const activeFilters = [account !== 'all', category !== 'all', type !== 'all', from, to].filter(Boolean).length
  const visible = filtered.slice(0, limit)

  function clearFilters() { setAccount('all'); setCategory('all'); setType('all'); setFrom(''); setTo('') }

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Transactions</h1>
          <p>Every transaction from all your accounts in one place.</p>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          {transferCount > 0 && (
            <Button variant="ghost" onClick={() => setReconciling(true)}><ArrowLeftRight size={16} /> Reconcile transfers ({transferCount})</Button>
          )}
          <Button variant="primary" onClick={() => setEditing('new')} disabled={accounts.length === 0}><Plus size={18} /> Add transaction</Button>
        </div>
      </div>
      {reconciling && <TransferReconcile onClose={() => setReconciling(false)} />}

      {accounts.length === 0 ? (
        <Card><EmptyState icon={<ReceiptText size={26} />} title="Add an account first">
          Create an account on the Accounts page, then import a statement or add transactions here.
        </EmptyState></Card>
      ) : (
        <>
          <Card className="mb">
            <div className="row wrap" style={{ gap: 10 }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                <Search size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--muted)' }} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description, category, notes…" style={{ paddingLeft: 34 }} />
              </div>
              <Button variant={showFilters || activeFilters ? 'navy' : 'ghost'} onClick={() => setShowFilters((s) => !s)}>
                <Filter size={16} /> Filters{activeFilters ? ` (${activeFilters})` : ''}
              </Button>
            </div>
            {showFilters && (
              <div className="mt">
                <div className="inline-fields">
                  <Field label="Account"><select value={account} onChange={(e) => setAccount(e.target.value)}>
                    <option value="all">All accounts</option>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select></Field>
                  <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="all">All categories</option>
                    {(categories || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select></Field>
                  <Field label="Type"><select value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="all">All types</option>
                    <option value="income">Money In</option>
                    <option value="expense">Money Out</option>
                    <option value="transfer">Transfers</option>
                  </select></Field>
                </div>
                <div className="inline-fields">
                  <Field label="From date"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                  <Field label="To date"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                  <div className="field" style={{ justifyContent: 'flex-end' }}>
                    <label>&nbsp;</label>
                    <Button variant="ghost" onClick={clearFilters}><X size={16} /> Clear filters</Button>
                  </div>
                </div>
              </div>
            )}
          </Card>

          <div className="row between wrap small muted mb" style={{ padding: '0 4px' }}>
            <span>{filtered.length} transaction{filtered.length === 1 ? '' : 's'}</span>
            <span>Money In <b style={{ color: 'var(--good)' }}>{formatPeso(totalIn)}</b> · Money Out <b>{formatPeso(totalOut)}</b></span>
          </div>

          <Card style={{ padding: 0 }}>
            {filtered.length === 0 ? (
              <EmptyState icon={<Search size={24} />} title="No matching transactions">Try clearing your search or filters.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Date</th><th>Description</th><th>Category</th><th>Account</th><th style={{ textAlign: 'right' }}>Amount</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((t) => (
                      <tr key={t.id}>
                        <td className="nowrap muted small">{formatDate(t.date)}</td>
                        <td>
                          <div style={{ fontWeight: 550 }}>{t.description}</div>
                          {t.notes && <div className="small muted">{t.notes}</div>}
                          {!t.reviewed && t.category === 'Uncategorized' && <Badge tone="warn">Needs review</Badge>}
                        </td>
                        <td>
                          {t.type === 'transfer'
                            ? <Badge tone="transfer">Transfer</Badge>
                            : <span className="row" style={{ gap: 7 }}><CatDot color={categoryColor(t.category)} /><span className="small">{t.category}</span></span>}
                        </td>
                        <td className="small muted nowrap">{accountName.get(t.accountId) || '—'}</td>
                        <td style={{ textAlign: 'right' }}>
                          <span className={`amt ${t.amount > 0 ? 'in' : 'out'}`}>{formatPeso(t.amount, { sign: true })}</span>
                        </td>
                        <td className="nowrap" style={{ textAlign: 'right' }}>
                          <button className="icon-btn" onClick={() => setEditing(t)} aria-label="Edit"><Pencil size={16} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {limit < filtered.length && (
            <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
              <Button variant="ghost" onClick={() => setLimit((l) => l + PAGE)}>Show more ({filtered.length - limit} remaining)</Button>
            </div>
          )}
        </>
      )}

      {editing && (
        <TxnModal
          txn={editing === 'new' ? null : editing}
          accounts={accounts}
          categories={categories || []}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }}
        />
      )}
    </>
  )
}

function TxnModal({ txn, accounts, categories, onClose, onSaved }) {
  const toast = useToast()
  const rules = useRules()
  const isNew = !txn
  const [date, setDate] = useState(txn?.date || todayISO())
  const [desc, setDesc] = useState(txn?.description || '')
  const [accountId, setAccountId] = useState(txn?.accountId || accounts[0]?.id)
  const [direction, setDirection] = useState(txn ? (txn.type === 'transfer' ? 'transfer' : txn.amount >= 0 ? 'in' : 'out') : 'out')
  const [amount, setAmount] = useState(txn ? String(Math.abs(toPesos(txn.amount))) : '')
  const [category, setCategory] = useState(txn?.category || 'Uncategorized')
  const [notes, setNotes] = useState(txn?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [makeRule, setMakeRule] = useState(false)

  const incomeCats = categories.filter((c) => c.kind === 'income')
  const expenseCats = categories.filter((c) => c.kind === 'expense')

  async function save() {
    const cents = toCentavos(amount)
    if (!date) return toast.push('Please pick a date.', 'warn')
    if (cents === 0) return toast.push('Please enter an amount.', 'warn')
    const signed = direction === 'out' ? -Math.abs(cents) : Math.abs(cents)
    const isTransfer = direction === 'transfer'
    const finalCategory = isTransfer ? 'Internal Transfer' : category
    const type = deriveType({ amount: signed, category: finalCategory, isTransfer })
    const record = {
      date, postingDate: date, description: desc.trim() || '(no description)',
      amount: signed, category: finalCategory, type, notes: notes.trim(), accountId: Number(accountId),
    }
    if (isNew) {
      await db.transactions.add({
        ...record, originalDescription: record.description, originalAmount: signed, merchant: '',
        currency: 'PHP', reference: '', importSource: 'Manual', importBatchId: null,
        transferGroupId: null, dedupeHash: dedupeHash({ accountId: record.accountId, date, amount: signed, description: record.description }),
        reviewed: 1, isSample: 0, createdAt: Date.now(),
      })
    } else {
      const update = { ...record, reviewed: 1 }
      // If this transaction was part of a confirmed transfer and the user is
      // changing it to a normal Money In/Out, break the pair: clear our own
      // linkage and restore the partner(s) so neither side is left wrongly
      // excluded from totals by a dangling transferGroupId (QA-DEF-0002).
      if (!isTransfer && txn.transferGroupId) {
        await unpairTransfer(txn.transferGroupId, { exceptId: txn.id })
        update.transferGroupId = null
      }
      await db.transactions.update(txn.id, update)
    }
    // Optionally remember a rule for this merchant → category.
    if (makeRule && !isTransfer && desc.trim()) {
      const key = desc.trim().toLowerCase().split(/\s{2,}|-/)[0].trim().slice(0, 30)
      if (key.length >= 3) {
        const existing = (rules || []).find((r) => r.match === key)
        if (existing) await db.rules.update(existing.id, { category: finalCategory })
        else await db.rules.add({ match: key, category: finalCategory, createdAt: Date.now() })
      }
    }
    onSaved(isNew ? 'Transaction added.' : 'Transaction updated.')
  }

  async function remove() {
    // Deleting one side of a confirmed transfer must restore the other side to a
    // normal income/expense, not leave it marked as a transfer (QA-DEF-0002).
    if (txn.transferGroupId) await unpairTransfer(txn.transferGroupId, { exceptId: txn.id })
    await db.transactions.delete(txn.id)
    onSaved('Transaction deleted.')
  }

  async function markReviewed() {
    await db.transactions.update(txn.id, { reviewed: 1 })
    onSaved('Marked as reviewed.')
  }

  return (
    <Modal title={isNew ? 'Add transaction' : 'Edit transaction'} onClose={onClose}
      footer={
        <>
          {!isNew && !txn.isSample && (confirmDelete
            ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
            : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
          {!isNew && !txn.reviewed && <Button variant="ghost" onClick={markReviewed}><Check size={16} /> Mark reviewed</Button>}
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{isNew ? 'Add' : 'Save'}</Button>
        </>
      }>
      <div className="chips mb">
        {[['out', 'Money Out'], ['in', 'Money In'], ['transfer', 'Transfer']].map(([v, l]) => (
          <button key={v} className={`chip ${direction === v ? 'active' : ''}`} onClick={() => setDirection(v)}>{l}</button>
        ))}
      </div>
      <div className="inline-fields">
        <Field label="Date" id="t-date"><input id="t-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Amount (₱)" id="t-amt"><input id="t-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus /></Field>
      </div>
      <Field label="Description" id="t-desc"><input id="t-desc" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. SM Supermarket groceries" /></Field>
      <div className="inline-fields">
        <Field label="Account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></Field>
        {direction !== 'transfer' && (
          <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)}>
            <optgroup label={direction === 'in' ? 'Income' : 'Expenses'}>
              {(direction === 'in' ? incomeCats : expenseCats).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </optgroup>
            <option value="Uncategorized">Uncategorized</option>
          </select></Field>
        )}
      </div>
      <Field label="Notes (optional)" id="t-notes"><textarea id="t-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {direction !== 'transfer' && desc.trim() && (
        <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={makeRule} onChange={(e) => setMakeRule(e.target.checked)} />
          Remember: always categorize "{desc.trim().slice(0, 24)}…" as {category}
        </label>
      )}
    </Modal>
  )
}
