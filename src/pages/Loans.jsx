import { useState, useMemo } from 'react'
import { HandCoins, Plus, Trash2, Pencil, CalendarClock, CheckCircle2, AlertTriangle, Wallet } from 'lucide-react'
import { db, ACCOUNT_TYPES } from '../db/db.js'
import { accountBalance, groupByAccount } from '../lib/ledger.js'
import { useLoans, useAccounts, useTransactions, useToast } from '../state/store.jsx'
import { remainingAmount, isPaidOff, nextDueDate, loanStatus, monthsRemaining, needsAttention, installmentFor, lastLoanPayment, loanDue, trackedInstallments, paidBeforeTrackingFromEntry } from '../lib/loans.js'
import AdjustInstallmentModal from '../components/AdjustInstallmentModal.jsx'
import { buildDueItems, summarizeDues, attentionCount, KIND_LOAN } from '../lib/dues.js'
import { DueBadge, DueCard, NeedsAttention, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'
import AccountModal from '../components/AccountModal.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge, Figure } from '../components/ui.jsx'

// A debt that was added as an account (type "Loan / Debt") is no longer on Accounts, which holds only money you
// have. It is listed here, with the other things you owe, and edited with the same form.
const DEBT_TYPES = ACCOUNT_TYPES.filter((t) => t.value === 'loan')

export default function Loans() {
  const loans = useLoans()
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const [editing, setEditing] = useState(null)
  const [payingLoan, setPayingLoan] = useState(null)
  const [adjusting, setAdjusting] = useState(null) // a loan row
  const [editingDebt, setEditingDebt] = useState(null) // a loan-type account

  const txnsByAccount = useMemo(() => groupByAccount(txns), [txns])

  const rows = useMemo(() => {
    if (!loans) return []
    return loans.map((l) => ({
      ...l, remaining: remainingAmount(l), paidOff: isPaidOff(l),
      due: nextDueDate(l), status: loanStatus(l), monthsLeft: monthsRemaining(l),
      dueItem: loanDue(l, txns || []), tracked: trackedInstallments(l, txns || []).total,
    }))
  }, [loans, txns])

  const debtRows = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((a) => a.type === 'loan').map((a) => ({ ...a, balance: accountBalance(a, txnsByAccount.get(a.id) || []) }))
  }, [accounts, txnsByAccount])

  if (loans === null || accounts === null || txns === null) return <Spinner />

  // "Due this month" is what is still unpaid among this month's loan installments — the same figure the Financial
  // Dues page shows for loans, from the same code (src/lib/dues.js).
  const dueItems = buildDueItems({ loans, txns })
  const monthlyDue = summarizeDues(dueItems).thisMonth.remaining
  const totalRemaining = rows.reduce((a, r) => a + r.remaining, 0)
  const needingAttention = attentionCount(dueItems, KIND_LOAN)
  const accountName = new Map((accounts || []).map((a) => [a.id, a.name]))

  async function remove(id) { await db.loans.delete(id); toast.push('Loan removed.', 'good') }

  return (
    <>
      <DuesTabs />
      <div className="page-head row between wrap">
        <div><h1>Loans</h1><p>Personal loans, auto loans and other debts you pay back in fixed installments.</p></div>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add loan</Button>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">Total remaining</span><Figure text={formatPeso(totalRemaining)} /></div>
          <div className="card stat"><span className="label">Due this month</span><Figure text={formatPeso(monthlyDue)} /></div>
          <NeedsAttention count={needingAttention} singular="loan" />
        </div>
      )}

      <Card title="Your loans">
        {rows.length === 0 ? (
          <EmptyState icon={<HandCoins size={26} />} title="No loans tracked yet"
            action={<Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add your first loan</Button>}>
            Add a personal loan, auto loan or other fixed-installment debt, and PesoLens will track the remaining balance for you.
          </EmptyState>
        ) : (
          <div className="grid cols-2">
            {rows.map((r) => {
              const last = lastLoanPayment(r, txns)
              return (
                <DueCard key={r.id} name={r.name} onEdit={() => setEditing(r)}
                  subtitle={r.lender}
                  amount={formatPeso(r.remaining)} tone={needsAttention(r) ? 'danger' : 'good'}
                  amountNote={`remaining · ${formatPeso(r.monthlyDue)}/mo`}
                  detail={`${r.installmentsPaid} installment${r.installmentsPaid === 1 ? '' : 's'} paid${r.monthsLeft ? ` · ${r.monthsLeft} to go` : ''}${r.accountId ? ` · ${accountName.get(r.accountId) || 'Unknown account'}` : ''}`}
                  status={r.paidOff ? (
                    <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Paid off</Badge>
                  ) : r.dueItem && r.due ? (
                    <DueBadge item={r.dueItem} />
                  ) : (
                    <span className="small muted">No due date set.</span>
                  )}
                  actions={!r.paidOff && (
                    <>
                      {r.due && (
                        <Button size="sm" variant="ghost" onClick={() => setAdjusting(r)}>
                          <Pencil size={14} /> Adjust
                        </Button>
                      )}
                      {r.dueItem && (
                        <Button size="sm" variant="ghost" onClick={() => setPayingLoan(r)}>
                          <Wallet size={14} /> Record payment
                        </Button>
                      )}
                    </>
                  )}
                  notes={[
                    r.due && installmentFor(r, r.due) !== r.monthlyDue && `This installment was adjusted to ${formatPeso(installmentFor(r, r.due))}.`,
                    last && `Last payment ${formatPeso(Math.abs(last.amount))} on ${formatDate(last.date)}.`,
                  ]} />
              )
            })}
          </div>
        )}
      </Card>
      <p className="small muted mt">Remaining is a simplified estimate: Loaned Amount minus (Monthly Due × Installments Paid). It is not an interest or amortization schedule, so your lender's figure may differ.</p>

      {debtRows.length > 0 && (
        <>
          <Card title="Other debts" className="mt">
            <div className="grid cols-2">
              {debtRows.map((a) => (
                <DueCard key={a.id} name={a.name} onEdit={() => setEditingDebt(a)}
                  subtitle={a.institution}
                  amount={formatPeso(Math.max(0, a.balance))} tone={a.balance > 0 ? 'danger' : 'good'}
                  amountNote="owed" />
              ))}
            </div>
          </Card>
          <p className="small muted mt">These were added as accounts. They are kept here, with what else you owe, and not on Accounts.</p>
        </>
      )}

      {editing && (
        <LoanModal loan={editing === 'new' ? null : editing} accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }} />
      )}
      {payingLoan && (
        <RecordDueModal accounts={accounts}
          item={{ kind: 'loan', sourceId: payingLoan.id, name: payingLoan.name, accountId: payingLoan.accountId || null, ...payingLoan.dueItem }}
          onClose={() => setPayingLoan(null)}
          onSaved={(msg) => { setPayingLoan(null); toast.push(msg, 'good') }} />
      )}
      {adjusting && (
        <AdjustInstallmentModal name={adjusting.name} dueDate={adjusting.due}
          usual={adjusting.monthlyDue} current={installmentFor(adjusting, adjusting.due)}
          onClose={() => setAdjusting(null)}
          onSave={async (cents) => {
            const next = { ...adjusting.adjustments }
            if (cents === null) delete next[adjusting.due]
            else next[adjusting.due] = cents
            await db.loans.update(adjusting.id, { adjustments: next })
            setAdjusting(null)
            toast.push('Amount for this installment updated.', 'good')
          }} />
      )}
      {editingDebt && (
        <AccountModal account={editingDebt} types={DEBT_TYPES}
          onClose={() => setEditingDebt(null)}
          onSaved={(msg) => { setEditingDebt(null); toast.push(msg, 'good') }} />
      )}
    </>
  )
}

function LoanModal({ loan, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(loan?.name || '')
  const [lender, setLender] = useState(loan?.lender || '')
  const [originalAmount, setOriginalAmount] = useState(loan ? String(toPesos(loan.originalAmount)) : '')
  const [monthlyDue, setMonthlyDue] = useState(loan ? String(toPesos(loan.monthlyDue)) : '')
  // The total shown is what has been paid in all: before PesoLens, plus the payments recorded here (`tracked`).
  const [paidSoFar, setPaidSoFar] = useState(loan ? String(loan.installmentsPaid || 0) : '0')
  const tracked = loan?.tracked || 0
  const [startDate, setStartDate] = useState(loan?.startDate || todayISO())
  const [endDate, setEndDate] = useState(loan?.endDate || '')
  const [accountId, setAccountId] = useState(loan?.accountId ? String(loan.accountId) : '')
  const [notes, setNotes] = useState(loan?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name for this loan.', 'warn')
    const originalCents = toCentavos(originalAmount)
    if (originalCents <= 0) return toast.push('Enter the original loaned amount.', 'warn')
    const monthlyCents = toCentavos(monthlyDue)
    if (monthlyCents <= 0) return toast.push('Enter the fixed monthly due.', 'warn')
    const entered = Math.max(0, Math.round(Number(paidSoFar) || 0))
    // What is saved is only the part PesoLens cannot see (src/lib/loans.js): the payments recorded here count by themselves.
    const entry = paidBeforeTrackingFromEntry({ loan, entered, tracked })
    if (!entry.ok) return toast.push(`${tracked} installment${tracked === 1 ? ' is' : 's are'} recorded here, so this cannot be lower than ${tracked}. Delete a payment to take one back.`, 'warn')
    const paidBeforeTracking = entry.value
    if (!endDate) return toast.push('Pick the payment end date.', 'warn')
    const record = {
      name: name.trim(), lender: lender.trim(), originalAmount: originalCents, monthlyDue: monthlyCents,
      paidBeforeTracking, startDate: startDate || null, endDate, accountId: accountId ? Number(accountId) : null,
      notes: notes.trim(),
    }
    if (loan) {
      await db.loans.update(loan.id, record)
      onSaved('Loan updated.')
    } else {
      await db.loans.add({ ...record, isSample: 0, createdAt: Date.now() })
      onSaved('Loan added.')
    }
  }
  async function remove() { await db.loans.delete(loan.id); onSaved('Loan removed.') }

  return (
    <Modal title={loan ? 'Edit loan' : 'Add loan'} onClose={onClose}
      footer={<>
        {loan && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>{loan ? 'Save' : 'Add'}</Button>
      </>}>
      <div className="inline-fields">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Car Loan" autoFocus /></Field>
        <Field label="Lender (optional)"><input value={lender} onChange={(e) => setLender(e.target.value)} placeholder="e.g. BPI Auto Loan" /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Original loaned amount (₱)"><input inputMode="decimal" value={originalAmount} onChange={(e) => setOriginalAmount(e.target.value)} placeholder="500000" /></Field>
        <Field label="Fixed monthly due (₱)"><input inputMode="decimal" value={monthlyDue} onChange={(e) => setMonthlyDue(e.target.value)} placeholder="12000" /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Installments paid so far" hint="Include what you paid before using PesoLens. Payments you record here are counted for you."><input inputMode="numeric" value={paidSoFar} onChange={(e) => setPaidSoFar(e.target.value)} placeholder="0" /></Field>
        <Field label="Payment end date"><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
      </div>
      <div className="inline-fields">
        <Field label="First due date (optional)" hint="Used to work out the next due date."><input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
        <Field label="Paid from account (optional)"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Any account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select></Field>
      </div>
      <Field label="Notes (optional)"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  )
}
