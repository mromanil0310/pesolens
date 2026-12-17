import { useState, useMemo, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { isReceivableRow, movementLabel } from '../lib/receivables.js'
import { parseTransactionFilters } from '../lib/txnFilters.js'
import { Plus, Search, ReceiptText, Pencil, Trash2, Check, Filter, X, ArrowLeftRight, Copy } from 'lucide-react'
import TransferReconcile from '../components/TransferReconcile.jsx'
import { findTransferCandidates } from '../lib/transfers.js'
import { db, dedupeHash } from '../db/db.js'
import { unpairTransfer, transferLegs, MANUAL_TRANSFER_PREFIX, deleteTransaction } from '../db/transferService.js'
import DuplicateReview from '../components/DuplicateReview.jsx'
import { findDuplicateGroups, groupId, DUPLICATE_TRANSACTIONS_DISMISSED_KEY } from '../lib/duplicates.js'
import { useAccounts, useTransactions, useCategories, useRules, useToast, useMeta, categoryColor } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { deriveType } from '../lib/categorize.js'
import { ruleKeyFor, planBulkCategory } from '../lib/bulkCategory.js'
import { applyBulkCategory } from '../db/bulkCategory.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge, CatDot, Peso } from '../components/ui.jsx'
import { amountTone } from '../lib/analytics.js'

const PAGE = 40

export default function Transactions() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const categories = useCategories()
  const toast = useToast()
  const navigate = useNavigate()

  // Lent / collected / expected-income rows are managed on the Receivables page: editing one here would
  // quietly change what a borrower owes. Everything else opens the editor as before.
  function openEditor(t) {
    if (isReceivableRow(t)) {
      toast.push('This belongs to a receivable. Manage it on the Receivables page.')
      navigate('/receivables')
      return
    }
    setEditing(t)
  }

  // Another page can open this one already filtered (e.g. Dashboard → "Categorize 3").
  const [params] = useSearchParams()
  const urlFilters = useMemo(() => parseTransactionFilters(params.toString()), [params])
  const hasUrlFilters = Object.keys(urlFilters).length > 0

  const [q, setQ] = useState('')
  const [account, setAccount] = useState('all')
  const [category, setCategory] = useState(urlFilters.category || 'all')
  const [type, setType] = useState(urlFilters.type || 'all')
  const [from, setFrom] = useState(urlFilters.from || '')
  const [to, setTo] = useState(urlFilters.to || '')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState(null)
  const [showFilters, setShowFilters] = useState(hasUrlFilters)
  const [reconciling, setReconciling] = useState(false)
  const [reviewingDuplicates, setReviewingDuplicates] = useState(false)
  const [needsOnly, setNeedsOnly] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [bulkCategory, setBulkCategory] = useState('')
  const [bulkRemember, setBulkRemember] = useState(true)

  // Arriving via a link while this page is already open: apply the new filters too.
  useEffect(() => {
    if (!hasUrlFilters) return
    setCategory(urlFilters.category || 'all')
    setType(urlFilters.type || 'all')
    setFrom(urlFilters.from || '')
    setTo(urlFilters.to || '')
    setShowFilters(true)
    setLimit(PAGE)
  }, [urlFilters, hasUrlFilters])

  const accountName = useMemo(() => new Map((accounts || []).map((a) => [a.id, a.name])), [accounts])
  const transferCount = useMemo(() => findTransferCandidates(txns || [], { dayTolerance: 2 }).length, [txns])
  const dismissedDuplicateIds = useMeta(DUPLICATE_TRANSACTIONS_DISMISSED_KEY, [])
  const duplicateCount = useMemo(() => {
    const dismissedSet = new Set(dismissedDuplicateIds)
    return findDuplicateGroups(txns || []).filter((g) => !dismissedSet.has(groupId(g))).length
  }, [txns, dismissedDuplicateIds])

  const filtered = useMemo(() => {
    if (!txns) return []
    const needle = q.trim().toLowerCase()
    return txns.filter((t) => {
      if (account !== 'all' && t.accountId !== Number(account)) return false
      if (category !== 'all' && (t.category || 'Uncategorized') !== category) return false
      if (type !== 'all' && t.type !== type) return false
      if (needsOnly && !(!t.reviewed && t.category === 'Uncategorized')) return false
      if (from && t.date < from) return false
      if (to && t.date > to) return false
      if (needle) {
        const hay = `${t.description} ${t.category} ${t.notes || ''} ${t.reference || ''}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
  }, [txns, q, account, category, type, from, to, needsOnly])
  const needsReviewCount = useMemo(() => (txns || []).filter((t) => !t.reviewed && t.category === 'Uncategorized').length, [txns])

  if (accounts === null || txns === null) return <Spinner />

  const totalIn = filtered.filter((t) => t.amount > 0 && t.type !== 'transfer').reduce((s, t) => s + t.amount, 0)
  const totalOut = filtered.filter((t) => t.amount < 0 && t.type !== 'transfer').reduce((s, t) => s + Math.abs(t.amount), 0)
  const activeFilters = [account !== 'all', category !== 'all', type !== 'all', from, to].filter(Boolean).length
  const visible = filtered.slice(0, limit)

  function clearFilters() { setAccount('all'); setCategory('all'); setType('all'); setFrom(''); setTo(''); setNeedsOnly(false) }

  // Bulk edit: only rows that are both ticked and still shown count.
  const selectedRows = filtered.filter((t) => selected.has(t.id))
  const allVisibleTicked = visible.length > 0 && visible.every((t) => selected.has(t.id))
  function toggleRow(id) { setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n }) }
  function toggleVisible() { setSelected((s) => { const n = new Set(s); visible.forEach((t) => (allVisibleTicked ? n.delete(t.id) : n.add(t.id))); return n }) }
  async function applyBulk() {
    const plan = planBulkCategory(selectedRows, bulkCategory, { remember: bulkRemember })
    await applyBulkCategory(plan)
    setSelected(new Set()); setBulkCategory('')
    toast.push(`Set ${plan.updates.length} transaction${plan.updates.length === 1 ? '' : 's'} to ${bulkCategory}.${plan.skippedTransfers ? ` ${plan.skippedTransfers} transfer${plan.skippedTransfers === 1 ? ' was' : 's were'} left alone.` : ''}${plan.rules.length && bulkRemember ? ' Remembered for next time.' : ''}`, 'good')
  }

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
          {duplicateCount > 0 && (
            <Button variant="ghost" onClick={() => setReviewingDuplicates(true)}><Copy size={16} /> Review duplicates ({duplicateCount})</Button>
          )}
          <Button variant="primary" onClick={() => setEditing('new')} disabled={accounts.length === 0}><Plus size={18} /> Add transaction</Button>
        </div>
      </div>
      {reconciling && <TransferReconcile onClose={() => setReconciling(false)} />}
      {reviewingDuplicates && <DuplicateReview onClose={() => setReviewingDuplicates(false)} />}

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
                <input aria-label="Search transactions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description, category, notes…" style={{ paddingLeft: 34 }} />
              </div>
              {needsReviewCount > 0 && (
                <button type="button" className={`chip ${needsOnly ? 'active' : ''}`} onClick={() => { setNeedsOnly((v) => !v); setLimit(PAGE) }}>
                  Needs a category ({needsReviewCount})
                </button>
              )}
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

          {selectedRows.length > 0 && (
            <div className="card bulkbar mb" role="region" aria-label="Edit selected transactions">
              <b>{selectedRows.length} selected</b>
              {filtered.length > selectedRows.length && (
                <button type="button" className="link-btn small" onClick={() => setSelected(new Set(filtered.map((t) => t.id)))}>Select all {filtered.length}</button>
              )}
              <select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} aria-label="Category for selected" style={{ width: 'auto', minWidth: 190 }}>
                <option value="">Set category…</option>
                {(categories || []).filter((c) => c.kind !== 'transfer').map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <label className="check-row small" style={{ alignItems: 'center' }}>
                <input type="checkbox" className="sel-box" checked={bulkRemember} onChange={(e) => setBulkRemember(e.target.checked)} aria-label="Remember for similar descriptions" />
                Remember for similar descriptions
              </label>
              <span className="spacer" />
              <Button variant="primary" size="sm" onClick={applyBulk} disabled={!bulkCategory}>Apply</Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          )}

          <Card style={{ padding: 0 }}>
            {filtered.length === 0 ? (
              <EmptyState icon={<Search size={24} />} title="No matching transactions">Try clearing your search or filters.</EmptyState>
            ) : (
              <>
              <div className="narrow-only">
                <label className="item-selectall">
                  <input type="checkbox" className="sel-box" checked={allVisibleTicked} onChange={toggleVisible} />
                  Select all shown
                </label>
                <ul className="item-list">
                  {visible.map((t) => (
                    <TxnItem key={t.id} t={t} selected={selected.has(t.id)} onToggle={() => toggleRow(t.id)}
                      onEdit={() => openEditor(t)} accountLabel={accountName.get(t.accountId) || '—'} />
                  ))}
                </ul>
              </div>
              <div className="table-wrap wide-only">
                <table className="data">
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}><input type="checkbox" className="sel-box" checked={allVisibleTicked} onChange={toggleVisible} aria-label="Select all shown" /></th><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th className="col-amt">Amount</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((t) => (
                      <tr key={t.id} className={selected.has(t.id) ? 'selected' : ''}>
                        <td><input type="checkbox" className="sel-box" checked={selected.has(t.id)} onChange={() => toggleRow(t.id)} aria-label={`Select ${t.description}`} /></td>
                        <td className="nowrap muted small">{formatDate(t.date)}</td>
                        <td>
                          <div className="row-title">{t.description}</div>
                          {t.notes && <div className="small muted">{t.notes}</div>}
                          {!t.reviewed && t.category === 'Uncategorized' && <Badge tone="warn">Needs review</Badge>}
                        </td>
                        <td>
                          {t.type === 'transfer'
                            ? <Badge tone="transfer">{movementLabel(t) || 'Transfer'}</Badge>
                            : <span className="row" style={{ gap: 7 }}><CatDot color={categoryColor(t.category)} /><span className="small">{t.category}</span></span>}
                        </td>
                        <td className="small muted nowrap">{accountName.get(t.accountId) || '—'}</td>
                        <td className="col-amt">
                          <span className={`amt ${amountTone(t)}`}><Peso text={formatPeso(t.amount, { sign: true })} /></span>
                        </td>
                        <td className="nowrap" style={{ textAlign: 'right' }}>
                          <button className="icon-btn" onClick={() => openEditor(t)} aria-label="Edit"><Pencil size={16} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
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
          txns={txns || []}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }}
        />
      )}
    </>
  )
}

/**
 * One transaction as a compact row for narrow screens (replaces the wide
 * table there). The same data and actions as the table row: tick to select,
 * tap the row to edit. The tick has its own 44px tap area.
 */
function TxnItem({ t, selected, onToggle, onEdit, accountLabel }) {
  return (
    <li className={`item ${selected ? 'selected' : ''}`}>
      <label className="item-pick">
        <input type="checkbox" className="sel-box" checked={selected} onChange={onToggle} aria-label={`Select ${t.description}`} />
      </label>
      <button type="button" className="item-main" onClick={onEdit} aria-label={`Edit ${t.description}`}>
        <span className="item-top">
          <span className="item-title">{t.description}</span>
          <span className={`amt ${amountTone(t)}`}><Peso text={formatPeso(t.amount, { sign: true })} /></span>
        </span>
        <span className="item-meta">{formatDate(t.date)} · {accountLabel}</span>
        <span className="item-tags">
          {t.type === 'transfer'
            ? <Badge tone="transfer">{movementLabel(t) || 'Transfer'}</Badge>
            : <span className="row" style={{ gap: 7 }}><CatDot color={categoryColor(t.category)} /><span className="small">{t.category}</span></span>}
          {!t.reviewed && t.category === 'Uncategorized' && <Badge tone="warn">Needs review</Badge>}
        </span>
        {t.notes && <span className="item-meta">{t.notes}</span>}
      </button>
    </li>
  )
}

// A manually-entered transfer is a PAIR of linked transactions (one per
// account). When editing one leg, find its sibling from the already-loaded
// transaction list rather than a separate query.
function findSibling(txn, txns) {
  if (!txn?.transferGroupId) return null
  return (txns || []).find((t) => t.transferGroupId === txn.transferGroupId && t.id !== txn.id) || null
}

// Sensible starting From/To accounts for the transfer fields, whether we're
// adding a brand-new transfer, editing one side of an existing pair, or
// completing a legacy single-leg transfer that predates this fix.
function initialTransferAccounts(txn, sibling, accounts) {
  const fallbackTo = accounts.find((a) => a.id !== accounts[0]?.id)?.id ?? accounts[0]?.id
  if (!txn) return { from: accounts[0]?.id, to: fallbackTo }
  const thisIsOut = (txn.amount || 0) < 0
  const otherId = sibling ? sibling.accountId : (accounts.find((a) => a.id !== txn.accountId)?.id ?? txn.accountId)
  return thisIsOut ? { from: txn.accountId, to: otherId } : { from: otherId, to: txn.accountId }
}

function TxnModal({ txn, accounts, categories, txns, onClose, onSaved }) {
  const toast = useToast()
  const rules = useRules()
  const isNew = !txn
  const sibling = useMemo(() => findSibling(txn, txns), [txn, txns])
  const [date, setDate] = useState(txn?.date || todayISO())
  const [desc, setDesc] = useState(txn?.description || '')
  const [accountId, setAccountId] = useState(txn?.accountId || accounts[0]?.id)
  const [direction, setDirection] = useState(txn ? (txn.type === 'transfer' ? 'transfer' : txn.amount >= 0 ? 'in' : 'out') : 'out')
  const [amount, setAmount] = useState(txn ? String(Math.abs(toPesos(txn.amount))) : '')
  const [category, setCategory] = useState(txn?.category || 'Uncategorized')
  const [notes, setNotes] = useState(txn?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [makeRule, setMakeRule] = useState(false)
  const initTransfer = useMemo(() => initialTransferAccounts(txn, sibling, accounts), []) // seed once
  const [fromAccountId, setFromAccountId] = useState(initTransfer.from)
  const [toAccountId, setToAccountId] = useState(initTransfer.to)

  const incomeCats = categories.filter((c) => c.kind === 'income')
  const expenseCats = categories.filter((c) => c.kind === 'expense')
  const canTransfer = accounts.length >= 2

  async function save() {
    const cents = toCentavos(amount)
    if (!date) return toast.push('Please pick a date.', 'warn')
    if (cents === 0) return toast.push('Please enter an amount.', 'warn')
    const isTransfer = direction === 'transfer'

    if (isTransfer) {
      if (!canTransfer) return toast.push('Add another account first — a transfer needs two.', 'warn')
      if (Number(fromAccountId) === Number(toAccountId)) return toast.push('Pick two different accounts for the transfer.', 'warn')
      // A Fund Transfer moves money between two of the user's OWN accounts: it
      // must create/update BOTH legs — money out of "From", money in to "To" —
      // so each account's balance reflects the move, not just one side of it.
      const groupId = txn?.transferGroupId || `${MANUAL_TRANSFER_PREFIX}${Date.now()}`
      const { out, in: inLeg } = transferLegs({
        groupId, date, description: desc.trim(), notes: notes.trim(),
        amountCentavos: cents, fromAccountId, toAccountId,
      })
      const asNewRow = (leg) => ({
        ...leg, originalDescription: leg.description, originalAmount: leg.amount, merchant: '',
        currency: 'PHP', reference: '', importSource: 'Manual', importBatchId: null, isSample: 0, createdAt: Date.now(),
        dedupeHash: dedupeHash({ accountId: leg.accountId, date, amount: leg.amount, description: leg.description }),
      })
      await db.transaction('rw', db.transactions, async () => {
        if (isNew) {
          await db.transactions.add(asNewRow(out))
          await db.transactions.add(asNewRow(inLeg))
        } else {
          await db.transactions.update(txn.id, out)
          if (sibling) await db.transactions.update(sibling.id, inLeg)
          else await db.transactions.add(asNewRow(inLeg))
        }
      })
      onSaved(isNew ? 'Transfer added — both accounts updated.' : 'Transfer updated.')
      return
    }

    const signed = direction === 'out' ? -Math.abs(cents) : Math.abs(cents)
    const finalCategory = category
    const type = deriveType({ amount: signed, category: finalCategory, isTransfer: false })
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
      if (txn.transferGroupId) {
        await unpairTransfer(txn.transferGroupId, { exceptId: txn.id })
        update.transferGroupId = null
      }
      await db.transactions.update(txn.id, update)
    }
    // Optionally remember a rule for this merchant → category.
    if (makeRule && desc.trim()) {
      const key = ruleKeyFor(desc)
      if (key) {
        const existing = (rules || []).find((r) => r.match === key)
        if (existing) await db.rules.update(existing.id, { category: finalCategory })
        else await db.rules.add({ match: key, category: finalCategory, createdAt: Date.now() })
      }
    }
    onSaved(isNew ? 'Transaction added.' : 'Transaction updated.')
  }

  async function remove() {
    const { deletedTransferPair } = await deleteTransaction(txn)
    onSaved(deletedTransferPair ? 'Transfer deleted.' : 'Transaction deleted.')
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
          <button key={v} className={`chip ${direction === v ? 'active' : ''}`}
            disabled={v === 'transfer' && !canTransfer}
            title={v === 'transfer' && !canTransfer ? 'Add another account first — a transfer needs two.' : undefined}
            onClick={() => setDirection(v)}>{l}</button>
        ))}
      </div>
      <div className="inline-fields">
        <Field label="Date" id="t-date"><input id="t-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Amount (₱)" id="t-amt"><input id="t-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus /></Field>
      </div>
      <Field label="Description" id="t-desc"><input id="t-desc" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={direction === 'transfer' ? 'e.g. Pay off credit card' : 'e.g. SM Supermarket groceries'} /></Field>
      {direction === 'transfer' ? (
        <div className="inline-fields">
          <Field label="From account (money out)"><select value={fromAccountId} onChange={(e) => setFromAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></Field>
          <Field label="To account (money in)"><select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></Field>
        </div>
      ) : (
        <div className="inline-fields">
          <Field label="Account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></Field>
          <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)}>
            <optgroup label={direction === 'in' ? 'Income' : 'Expenses'}>
              {(direction === 'in' ? incomeCats : expenseCats).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </optgroup>
            <option value="Uncategorized">Uncategorized</option>
          </select></Field>
        </div>
      )}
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
