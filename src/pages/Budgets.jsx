import { useState, useMemo } from 'react'
import { Plus, Target, Trash2, Pencil, AlertTriangle, CheckCircle2, Lock } from 'lucide-react'
import { db } from '../db/db.js'
import { useTransactions, useCategories, useBudgets, useSubscriptions, useInsurancePolicies, useLoans, useAccounts, useToast, categoryColor } from '../state/store.jsx'
import { inMonth, spendingByCategory } from '../lib/analytics.js'
import { effectiveLimit, isLockedBudgetCategory, isAutoBudgetCategory, isLimitLocked, AUTO_BUDGET_PAGE_NAME } from '../lib/budgets.js'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { currentMonthKey, formatMonth } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Progress, CatDot, Badge } from '../components/ui.jsx'

export default function Budgets() {
  const txns = useTransactions()
  const categories = useCategories()
  const budgets = useBudgets()
  const subs = useSubscriptions()
  const policies = useInsurancePolicies()
  const loans = useLoans()
  const accounts = useAccounts()
  const toast = useToast()
  const [editing, setEditing] = useState(null)

  const month = currentMonthKey()
  const spentByCat = useMemo(() => {
    const map = new Map()
    if (txns) spendingByCategory(inMonth(txns, month)).forEach((r) => map.set(r.category, r.amount))
    return map
  }, [txns, month])

  if (txns === null || categories === null || budgets === null || subs === null || policies === null || loans === null || accounts === null) return <Spinner />

  const rows = budgets.map((b) => {
    const limit = effectiveLimit(b, subs, policies, loans, accounts, txns)
    const spent = spentByCat.get(b.category) || 0
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0
    return { ...b, limit, spent, remaining: limit - spent, pct }
  }).sort((a, b) => b.pct - a.pct)

  const totalBudget = rows.reduce((s, r) => s + r.limit, 0)
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0)
  const overCount = rows.filter((r) => r.spent > r.limit).length
  const usedCats = new Set(budgets.map((b) => b.category))
  const expenseCats = categories.filter((c) => c.kind === 'expense' && !usedCats.has(c.name))

  return (
    <>
      <div className="page-head row between wrap">
        <div><h1>Budgets</h1><p>Set monthly spending limits and track them — {formatMonth(month)}.</p></div>
        <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Set a budget</Button>
      </div>

      {budgets.length === 0 ? (
        <Card><EmptyState icon={<Target size={26} />} title="No budgets yet"
          action={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Set your first budget</Button>}>
          Pick a category — like Food or Transportation — and set a monthly limit. PesoLens will track your actual spending against it.
        </EmptyState></Card>
      ) : (
        <>
          <div className="grid cols-3 mb">
            <div className="card stat"><span className="label">Total budgeted</span><span className="value">{formatPeso(totalBudget)}</span></div>
            <div className="card stat"><span className="label">Spent so far</span><span className="value">{formatPeso(totalSpent)}</span></div>
            <div className="card stat"><span className="label">Over budget</span><span className="value" style={{ color: overCount ? 'var(--danger)' : 'var(--good)' }}>{overCount} categor{overCount === 1 ? 'y' : 'ies'}</span></div>
          </div>

          <div className="grid cols-2">
            {rows.map((r) => {
              const over = r.spent > r.limit
              const near = !over && r.pct >= 80
              return (
                <Card key={r.id}>
                  <div className="row between">
                    <span className="row" style={{ gap: 8, fontWeight: 650 }}>
                      <CatDot color={categoryColor(r.category)} />{r.category}
                      {isLockedBudgetCategory(r.category) && <Badge tone="navy"><Lock size={11} style={{ verticalAlign: -1 }} /> Fixed</Badge>}
                    </span>
                    <div className="row" style={{ gap: 2 }}>
                      <button className="icon-btn" onClick={() => setEditing(r)} aria-label="Edit"><Pencil size={16} /></button>
                    </div>
                  </div>
                  <div className="row between mt-sm" style={{ alignItems: 'flex-end' }}>
                    <span className="value sm" style={{ fontSize: 19, fontWeight: 700 }}>{formatPeso(r.spent)}</span>
                    <span className="small muted">of {formatPeso(r.limit)}</span>
                  </div>
                  <div className="mt-sm"><Progress value={r.spent} max={r.limit} /></div>
                  <div className="row between mt-sm small">
                    <span className={over ? '' : 'muted'} style={{ color: over ? 'var(--danger)' : near ? 'var(--warn)' : undefined, fontWeight: over || near ? 600 : 400 }}>
                      {over ? <><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Over by {formatPeso(r.spent - r.limit)}</>
                        : near ? `${r.pct}% used — getting close`
                        : <><CheckCircle2 size={13} style={{ verticalAlign: -2, color: 'var(--good)' }} /> {formatPeso(r.remaining)} left</>}
                    </span>
                    <span className="muted">{r.pct}%</span>
                  </div>
                  {r.category === 'Debt Payments' && (
                    <div className="small muted mt-sm">Loans + credit card balances owed.</div>
                  )}
                </Card>
              )
            })}
          </div>
          <p className="small muted mt">Spending shown is for {formatMonth(month)} and excludes transfers between your own accounts.</p>
        </>
      )}

      {editing && (
        <BudgetModal budget={editing === 'new' ? null : editing} availableCats={expenseCats}
          allCats={categories.filter((c) => c.kind === 'expense')}
          subs={subs} policies={policies} loans={loans} accounts={accounts} txns={txns}
          onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); toast.push(m, 'good') }} />
      )}
    </>
  )
}

function BudgetModal({ budget, availableCats, allCats, subs, policies, loans, accounts, txns, onClose, onSaved }) {
  const toast = useToast()
  const [category, setCategory] = useState(budget?.category || availableCats[0]?.name || '')
  const [limit, setLimit] = useState(budget ? String(toPesos(budget.limit)) : '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const auto = isAutoBudgetCategory(category)
  const locked = isLimitLocked(category, !!budget)
  const autoCents = auto ? effectiveLimit({ category }, subs, policies, loans, accounts, txns) : null
  const displayLimit = auto ? String(toPesos(autoCents)) : limit
  const pageName = AUTO_BUDGET_PAGE_NAME[category] || category

  async function save() {
    const cents = auto ? autoCents : toCentavos(limit)
    if (!category) return toast.push('Pick a category.', 'warn')
    // Insurance can legitimately be 0 in a month nothing is billed; only refuse when no policy exists.
    const nothingTracked = category === 'Insurance' ? policies.length === 0 : cents <= 0
    if (nothingTracked) {
      return toast.push(
        auto
          ? category === 'Debt Payments'
            ? 'No debt tracked yet — add a loan on the Loans page or a credit card on the Accounts page first.'
            : `No ${category.toLowerCase()} tracked yet — add one on the ${pageName} page first.`
          : 'Enter a monthly limit.',
        'warn'
      )
    }
    if (budget) {
      await db.budgets.update(budget.id, { category, limit: cents })
      onSaved('Budget updated.')
    } else {
      const existing = await db.budgets.where('category').equals(category).first()
      if (existing) { await db.budgets.update(existing.id, { limit: cents }) }
      else await db.budgets.add({ category, limit: cents, createdAt: Date.now() })
      onSaved('Budget set.')
    }
  }
  async function remove() { await db.budgets.delete(budget.id); onSaved('Budget removed.') }

  const hint = auto
    ? category === 'Debt Payments'
      ? 'Automatically set from your Loans page\'s monthly dues plus your credit cards\' balances owed (Accounts page) — change those there, not here.'
      : category === 'Insurance'
        ? 'Automatically set from the premiums due this month — a policy billed every 3 months only counts in the months it is due. Change a policy on the Insurance page to change this.'
        : `Automatically set from your current monthly dues — add, remove or edit one on the ${pageName} page to change this.`
    : locked
      ? "Rent is a fixed monthly commitment and can't be edited here — delete this budget and set it again if the amount genuinely changed."
      : 'PesoLens warns you as you approach and exceed this amount.'

  return (
    <Modal title={budget ? 'Edit budget' : 'Set a budget'} onClose={onClose}
      footer={<>
        {budget && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>Save</Button>
      </>}>
      <Field label="Category">
        <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={!!budget}>
          {(budget ? allCats : availableCats).map((c) => (
            <option key={c.id} value={c.name}>{c.name}{isLockedBudgetCategory(c.name) ? ' (fixed)' : ''}</option>
          ))}
        </select>
      </Field>
      <Field label="Monthly limit (₱)" hint={hint}>
        <input inputMode="decimal" value={displayLimit} onChange={(e) => setLimit(e.target.value)} placeholder="e.g. 8000" autoFocus={!locked} disabled={locked} />
      </Field>
    </Modal>
  )
}
