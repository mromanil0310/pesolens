import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Wallet, Pencil, Trash2, Landmark, Smartphone, PiggyBank, CreditCard, Banknote, HandCoins, Merge, Repeat, Shield } from 'lucide-react'
import { db, createAccount, accountBalance, isLiability, ACCOUNT_TYPES } from '../db/db.js'
import { unpairedFields } from '../db/transferService.js'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, useToast, useMeta } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { findAccountMergeCandidates, groupId, ACCOUNT_MERGE_DISMISSED_KEY } from '../lib/accountDuplicates.js'
import { monthlyCost as subscriptionMonthlyCost } from '../lib/subscriptions.js'
import { monthlyCost as insuranceMonthlyCost } from '../lib/insurance.js'
import { isPaidOff as loanIsPaidOff } from '../lib/loans.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'
import AccountMergeReview from '../components/AccountMergeReview.jsx'

const TYPE_ICON = { cash: Banknote, ewallet: Smartphone, savings: PiggyBank, checking: Landmark, credit: CreditCard, loan: HandCoins, other: Wallet }

export default function Accounts() {
  const navigate = useNavigate()
  const accounts = useAccounts()
  const txns = useTransactions()
  const subscriptions = useSubscriptions()
  const insurancePolicies = useInsurancePolicies()
  const loans = useLoans()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // account object or 'new'
  const [mergingDuplicates, setMergingDuplicates] = useState(false)
  const dismissedMergeIds = useMeta(ACCOUNT_MERGE_DISMISSED_KEY, [])
  const mergeCandidateCount = useMemo(() => {
    const dismissedSet = new Set(dismissedMergeIds)
    return findAccountMergeCandidates(accounts || []).filter((g) => !dismissedSet.has(groupId(g))).length
  }, [accounts, dismissedMergeIds])

  const txnsByAccount = useMemo(() => {
    const map = new Map()
    for (const t of txns || []) {
      if (!map.has(t.accountId)) map.set(t.accountId, [])
      map.get(t.accountId).push(t)
    }
    return map
  }, [txns])

  if (accounts === null || txns === null || subscriptions === null || insurancePolicies === null || loans === null) return <Spinner />

  const withBalances = accounts.map((a) => ({
    ...a,
    balance: accountBalance(a, txnsByAccount.get(a.id) || []),
    count: (txnsByAccount.get(a.id) || []).length,
  }))

  const assets = withBalances.filter((a) => !isLiability(a.type))
  const liabilities = withBalances.filter((a) => isLiability(a.type))
  const totalAssets = assets.reduce((s, a) => s + a.balance, 0)
  const totalLiabilities = liabilities.reduce((s, a) => s + a.balance, 0)
  const netWorth = totalAssets - totalLiabilities

  // Subscriptions, insurance and loans shown as recurring obligations, in the
  // same account-list format as real accounts — their "amount owed" is the
  // current monthly due, not a running balance (see requirements doc).
  const subscriptionItems = subscriptions.filter((s) => s.status === 'confirmed').map((s) => ({
    id: s.id, name: s.name, subtitle: s.isSample ? 'Sample' : 'Subscription', owed: Math.round(subscriptionMonthlyCost(s.amount, s.frequency)),
  }))
  const insuranceItems = insurancePolicies.map((p) => ({
    id: p.id, name: p.name, subtitle: p.provider || 'Insurance', owed: Math.round(insuranceMonthlyCost(p.premiumAmount, p.frequency)),
  }))
  const loanItems = loans.map((l) => ({
    id: l.id, name: l.name, subtitle: l.lender || (loanIsPaidOff(l) ? 'Paid off' : 'Loan'), owed: loanIsPaidOff(l) ? 0 : (l.monthlyDue || 0),
  }))

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Accounts</h1>
          <p>Your wallets, banks, cash and cards — each with its own running balance.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {mergeCandidateCount > 0 && (
            <Button variant="ghost" onClick={() => setMergingDuplicates(true)}><Merge size={16} /> Merge duplicates ({mergeCandidateCount})</Button>
          )}
          <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add account</Button>
        </div>
      </div>

      {accounts.length === 0 ? (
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
            <Card className="stat"><span className="label">Available (cash & savings)</span><span className="value">{formatPeso(totalAssets)}</span></Card>
            <Card className="stat"><span className="label">What you owe (cards & loans)</span><span className="value" style={{ color: totalLiabilities > 0 ? 'var(--danger)' : undefined }}>{formatPeso(totalLiabilities)}</span></Card>
            <Card className="stat"><span className="label">Net position</span><span className={`value ${netWorth >= 0 ? 'pos' : 'neg'}`}>{formatPeso(netWorth)}</span></Card>
          </div>

          <AccountList title="Cash, wallets & savings" list={assets} onEdit={setEditing} />
          {liabilities.length > 0 && <div className="mt" />}
          {liabilities.length > 0 && <AccountList title="Credit cards & loans" list={liabilities} onEdit={setEditing} liability />}
          {subscriptionItems.length > 0 && <div className="mt" />}
          {subscriptionItems.length > 0 && (
            <ObligationList title="Subscriptions" icon={Repeat} list={subscriptionItems} onOpen={() => navigate('/subscriptions')} />
          )}
          {insuranceItems.length > 0 && <div className="mt" />}
          {insuranceItems.length > 0 && (
            <ObligationList title="Insurance" icon={Shield} list={insuranceItems} onOpen={() => navigate('/insurance')} />
          )}
          {loanItems.length > 0 && <div className="mt" />}
          {loanItems.length > 0 && (
            <ObligationList title="Loans" icon={HandCoins} list={loanItems} onOpen={() => navigate('/loans')} />
          )}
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

function AccountList({ title, list, onEdit, liability }) {
  return (
    <div className="grid cols-2">
      <div style={{ gridColumn: '1 / -1' }} className="card-title">{title}</div>
      {list.map((a) => {
        const Icon = TYPE_ICON[a.type] || Wallet
        return (
          <Card key={a.id}>
            <div className="row between">
              <div className="row">
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--teal-50)', color: 'var(--teal-600)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} /></div>
                <div>
                  <div style={{ fontWeight: 650 }}>{a.name}</div>
                  <div className="small muted">{a.institution || ACCOUNT_TYPES.find((t) => t.value === a.type)?.label} · {a.count} transaction{a.count === 1 ? '' : 's'}{a.isSample ? ' · Sample' : ''}</div>
                </div>
              </div>
              <button className="icon-btn" onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`}><Pencil size={17} /></button>
            </div>
            <div className="divider" />
            <div className="row between">
              <span className="muted small">{liability ? 'Amount owed' : 'Current balance'}</span>
              <span className="value sm" style={{ fontSize: 20, fontWeight: 700, color: liability && a.balance > 0 ? 'var(--danger)' : 'var(--navy-900)' }}>{formatPeso(a.balance)}</span>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

/**
 * Subscriptions, insurance and loans, shown in the same card layout as real
 * accounts — "amount owed" is each item's current monthly due. These aren't
 * real accounts, so a card opens that obligation's own detail page (where it
 * can be edited/managed) instead of an inline edit modal.
 */
function ObligationList({ title, icon: Icon, list, onOpen }) {
  return (
    <div className="grid cols-2">
      <div style={{ gridColumn: '1 / -1' }} className="card-title">{title}</div>
      {list.map((item) => (
        <Card key={item.id} onClick={onOpen} style={{ cursor: 'pointer' }}>
          <div className="row between">
            <div className="row">
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--teal-50)', color: 'var(--teal-600)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} /></div>
              <div>
                <div style={{ fontWeight: 650 }}>{item.name}</div>
                <div className="small muted">{item.subtitle}</div>
              </div>
            </div>
          </div>
          <div className="divider" />
          <div className="row between">
            <span className="muted small">Amount owed</span>
            <span className="value sm" style={{ fontSize: 20, fontWeight: 700, color: item.owed > 0 ? 'var(--danger)' : 'var(--navy-900)' }}>{formatPeso(item.owed)}</span>
          </div>
        </Card>
      ))}
    </div>
  )
}

function AccountModal({ account, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(account?.name || '')
  const [institution, setInstitution] = useState(account?.institution || '')
  const [type, setType] = useState(account?.type || 'ewallet')
  const [opening, setOpening] = useState(account ? String(toPesos(account.openingBalance)) : '')
  const [notes, setNotes] = useState(account?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const liability = isLiability(type)

  async function save() {
    if (!name.trim()) return toast.push('Please give the account a name.', 'warn')
    const data = { name: name.trim(), institution: institution.trim(), type, openingBalance: toCentavos(opening), notes }
    if (account) {
      await db.accounts.update(account.id, data)
      onSaved('Account updated.')
    } else {
      await createAccount(data)
      onSaved('Account added.')
    }
  }

  async function remove() {
    const owned = await db.transactions.where('accountId').equals(account.id).toArray()
    const count = owned.length
    // Transfers linking this account to another: the partner lives on a surviving
    // account and must be unpaired, or it stays wrongly excluded from totals by a
    // dangling transferGroupId once this account's side is gone (QA-DEF-0002).
    const groupIds = [...new Set(owned.map((t) => t.transferGroupId).filter(Boolean))]
    await db.transaction('rw', db.accounts, db.transactions, async () => {
      await db.transactions.where('accountId').equals(account.id).delete()
      await db.accounts.delete(account.id)
      for (const gid of groupIds) {
        const partners = await db.transactions.where('transferGroupId').equals(gid).toArray()
        for (const p of partners) await db.transactions.update(p.id, unpairedFields(p))
      }
    })
    onSaved(`Account deleted${count ? ` with ${count} transaction${count === 1 ? '' : 's'}` : ''}.`)
  }

  return (
    <Modal title={account ? 'Edit account' : 'Add account'} onClose={onClose}
      footer={
        <>
          {account && !account.isSample && (confirmDelete
            ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
            : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{account ? 'Save changes' : 'Add account'}</Button>
        </>
      }>
      <Field label="Account name" id="acc-name">
        <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. GCash, BDO Savings, Cash" autoFocus />
      </Field>
      <div className="inline-fields">
        <Field label="Type" id="acc-type">
          <select id="acc-type" value={type} onChange={(e) => setType(e.target.value)}>
            {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Institution (optional)" id="acc-inst">
          <input id="acc-inst" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. BDO, Maya" />
        </Field>
      </div>
      <Field label={liability ? 'Amount currently owed (₱)' : 'Opening balance (₱)'} id="acc-open"
        hint={liability ? 'How much you owe on this card/loan right now.' : 'The balance before any transactions you track here. Leave 0 if unsure.'}>
        <input id="acc-open" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00" />
      </Field>
      <Field label="Notes (optional)" id="acc-notes">
        <textarea id="acc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {account?.isSample && <div className="banner sample">This is sample data. Remove all sample data from Settings.</div>}
    </Modal>
  )
}
