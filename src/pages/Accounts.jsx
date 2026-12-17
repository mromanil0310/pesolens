import { useState, useMemo } from 'react'
import { Plus, Wallet, Pencil, Landmark, Smartphone, PiggyBank, Banknote, Merge } from 'lucide-react'
import { ACCOUNT_TYPES } from '../db/db.js'
import { isLiability, balances, availableFunds, groupByAccount } from '../lib/ledger.js'
import { useAccounts, useTransactions, useToast, useMeta } from '../state/store.jsx'
import { formatPeso } from '../lib/money.js'
import { findAccountMergeCandidates, groupId, ACCOUNT_MERGE_DISMISSED_KEY } from '../lib/accountDuplicates.js'
import { Card, Button, EmptyState, Spinner, Figure } from '../components/ui.jsx'
import AccountModal from '../components/AccountModal.jsx'
import AccountMergeReview from '../components/AccountMergeReview.jsx'

const TYPE_ICON = { cash: Banknote, ewallet: Smartphone, savings: PiggyBank, checking: Landmark, other: Wallet }

// Accounts is where the money you HAVE lives: cash, wallets and savings. Debts (credit cards, loans, subscriptions
// and insurance) are on Financial Dues, and money you expect is on Receivables.
export default function Accounts() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // account object or 'new'
  const [mergingDuplicates, setMergingDuplicates] = useState(false)
  const dismissedMergeIds = useMeta(ACCOUNT_MERGE_DISMISSED_KEY, [])
  const held = useMemo(() => (accounts || []).filter((a) => !isLiability(a.type)), [accounts])
  const mergeCandidateCount = useMemo(() => {
    const dismissedSet = new Set(dismissedMergeIds)
    return findAccountMergeCandidates(held).filter((g) => !dismissedSet.has(groupId(g))).length
  }, [held, dismissedMergeIds])

  const txnsByAccount = useMemo(() => groupByAccount(txns), [txns])

  if (accounts === null || txns === null) return <Spinner />

  const balanceOf = balances(accounts, txns)
  const list = held.map((a) => ({
    ...a,
    balance: balanceOf.get(a.id),
    count: (txnsByAccount.get(a.id) || []).length,
  }))
  const totalAssets = availableFunds(accounts, txns)

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Accounts</h1>
          <p>Your cash, wallets and savings — each with its own running balance.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {mergeCandidateCount > 0 && (
            <Button variant="ghost" onClick={() => setMergingDuplicates(true)}><Merge size={16} /> Merge duplicates ({mergeCandidateCount})</Button>
          )}
          <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add account</Button>
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Wallet size={26} />} title="No accounts yet"
            action={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add your first account</Button>}>
            Start by adding where your money lives — GCash, Maya, your bank, or cash.
            Then import a statement or add transactions to see your balance.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid cols-3 mb">
            <Card className="stat"><span className="label">Available (cash, wallets &amp; savings)</span><Figure text={formatPeso(totalAssets)} /></Card>
          </div>
          <AccountList title="Cash, wallets & savings" list={list} onEdit={setEditing} />
        </>
      )}

      {editing && (
        <AccountModal
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }}
        />
      )}
      {mergingDuplicates && <AccountMergeReview onClose={() => setMergingDuplicates(false)} />}
    </>
  )
}

function AccountList({ title, list, onEdit }) {
  return (
    <div className="grid cols-2">
      <h2 style={{ gridColumn: '1 / -1' }} className="card-title">{title}</h2>
      {list.map((a) => {
        const Icon = TYPE_ICON[a.type] || Wallet
        return (
          <Card key={a.id}>
            <div className="row between">
              <div className="row">
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--teal-50)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} /></div>
                <div>
                  <div className="row-title">{a.name}</div>
                  <div className="small muted">{a.institution || ACCOUNT_TYPES.find((t) => t.value === a.type)?.label} · {a.count} transaction{a.count === 1 ? '' : 's'}{a.isSample ? ' · Sample' : ''}</div>
                </div>
              </div>
              <button className="icon-btn" onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`}><Pencil size={17} /></button>
            </div>
            <div className="divider" />
            <div className="row between wrap">
              <span className="muted small">Current balance</span>
              <span className="value sm" style={{ color: 'var(--heading)' }}>{formatPeso(a.balance)}</span>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
