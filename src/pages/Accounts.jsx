import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Wallet, Pencil, Trash2, Landmark, Smartphone, PiggyBank, CreditCard, Banknote, HandCoins, Merge, Repeat, Shield } from 'lucide-react'
import { db, createAccount, accountBalance, isLiability, ACCOUNT_TYPES } from '../db/db.js'
import { deleteAccountWithTransactions } from '../db/transferService.js'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, useToast, useMeta } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { findAccountMergeCandidates, groupId, ACCOUNT_MERGE_DISMISSED_KEY } from '../lib/accountDuplicates.js'
import { monthlyCost as subscriptionMonthlyCost, subscriptionDue } from '../lib/subscriptions.js'
import { policyDueSchedule, nearestDue } from '../lib/insurance.js'
import { isPaidOff as loanIsPaidOff, remainingAmount, nextDueDate, installmentFor, needsAttention } from '../lib/loans.js'
import { cardStatus } from '../lib/creditCards.js'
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

  // Credit cards are managed on the Loans & Credit Cards page now, not here —
  // a literal "loan"-type account (distinct from the Loans feature's own
  // records) is the only thing left in this editable liabilities list.
  const otherLiabilities = liabilities.filter((a) => a.type !== 'credit')

  // Subscriptions, insurance, loans and credit cards shown as recurring
  // obligations. Each shows what is due for the current period and whether it
  // has been paid; a loan's remaining balance is listed separately. A credit
  // card has no fixed monthly due, so it shows its balance.
  const subscriptionItems = subscriptions.filter((s) => s.status === 'confirmed').map((s) => {
    const due = subscriptionDue(s, txns)
    return {
      id: s.id, name: s.name, subtitle: s.isSample ? 'Sample' : 'Subscription',
      label: 'Monthly due', owed: Math.round(subscriptionMonthlyCost(s.amount, s.frequency)), paid: due?.status === 'paid',
    }
  })
  const insuranceItems = insurancePolicies.map((p) => {
    const due = nearestDue(policyDueSchedule(p, txns))
    return {
      id: p.id, name: p.name, subtitle: p.provider || 'Insurance',
      label: p.frequency === 'monthly' ? 'Monthly due' : 'Amount per due', owed: due?.amount ?? p.premiumAmount, paid: due?.status === 'paid',
    }
  })
  const loanAndCardItems = [
    ...loans.map((l) => {
      const done = loanIsPaidOff(l)
      const dueDate = nextDueDate(l)
      return {
        id: `loan-${l.id}`, name: l.name, subtitle: l.lender || (done ? 'Paid off' : 'Loan'),
        label: 'Monthly due', owed: done ? 0 : installmentFor(l, dueDate) || 0, paid: !needsAttention(l),
        note: done ? null : `Remaining (estimate) ${formatPeso(remainingAmount(l))}`,
      }
    }),
    ...withBalances.filter((a) => a.type === 'credit').map((a) => {
      const { status } = cardStatus(a.balance, txnsByAccount.get(a.id) || [], a.dueDay)
      return {
        id: `card-${a.id}`, name: a.name, subtitle: a.institution || 'Credit Card',
        label: 'Amount owed', owed: a.balance, paid: status === 'paid' || status === 'none',
      }
    }),
  ]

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
          {otherLiabilities.length > 0 && <div className="mt" />}
          {otherLiabilities.length > 0 && <AccountList title="Other liabilities" list={otherLiabilities} onEdit={setEditing} liability />}
          {subscriptionItems.length > 0 && <div className="mt" />}
          {subscriptionItems.length > 0 && (
            <ObligationList title="Subscriptions" icon={Repeat} list={subscriptionItems} onOpen={() => navigate('/subscriptions')} />
          )}
          {insuranceItems.length > 0 && <div className="mt" />}
          {insuranceItems.length > 0 && (
            <ObligationList title="Insurance" icon={Shield} list={insuranceItems} onOpen={() => navigate('/insurance')} />
          )}
          {loanAndCardItems.length > 0 && <div className="mt" />}
          {loanAndCardItems.length > 0 && (
            <ObligationList title="Loans & Credit Cards" icon={HandCoins} list={loanAndCardItems} onOpen={() => navigate('/loans')} />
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
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--teal-50)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} /></div>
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
              <span className="value sm" style={{ fontSize: 20, fontWeight: 700, color: liability && a.balance > 0 ? 'var(--danger)' : 'var(--heading)' }}>{formatPeso(a.balance)}</span>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

/**
 * Subscriptions, insurance and loans, shown in the same card layout as real
 * accounts, with what is due now (green once paid). These aren't real accounts, so a card opens that obligation's own detail page (where it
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
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'var(--teal-50)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} /></div>
              <div>
                <div style={{ fontWeight: 650 }}>{item.name}</div>
                <div className="small muted">{item.subtitle}</div>
              </div>
            </div>
          </div>
          <div className="divider" />
          <div className="row between">
            <span className="muted small">{item.label}{item.paid && item.owed > 0 ? ' · paid' : ''}</span>
            <span className="value sm" style={{ fontSize: 20, fontWeight: 700, color: item.owed <= 0 ? 'var(--heading)' : item.paid ? 'var(--good)' : 'var(--danger)' }}>{formatPeso(item.owed)}</span>
          </div>
          {item.note && <div className="small muted mt-sm">{item.note}</div>}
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
    const count = await deleteAccountWithTransactions(account.id)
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
