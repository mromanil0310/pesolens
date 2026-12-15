import { useState, useMemo } from 'react'
import { HandCoins, CreditCard, Plus, Trash2, Pencil, CalendarClock, CheckCircle2, AlertTriangle, Wallet } from 'lucide-react'
import { db, createAccount, ACCOUNT_TYPES } from '../db/db.js'
import { accountBalance, groupByAccount, cardsOwing, openingBalanceFor } from '../lib/ledger.js'
import { deleteAccountWithTransactions } from '../db/transferService.js'
import { useLoans, useAccounts, useTransactions, useToast } from '../state/store.jsx'
import { remainingAmount, isPaidOff, nextDueDate, loanStatus, monthsRemaining, needsAttention, installmentFor, lastLoanPayment, loanDue, trackedInstallments, paidBeforeTrackingFromEntry } from '../lib/loans.js'
import AdjustInstallmentModal from '../components/AdjustInstallmentModal.jsx'
import { cardStatus } from '../lib/creditCards.js'
import { buildDueItems, cardDueItem, summarizeDues } from '../lib/dues.js'
import { DueBadge, DueCard, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'
import AccountModal from '../components/AccountModal.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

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
  const [editingCard, setEditingCard] = useState(null) // account object or 'new'
  const [payingCard, setPayingCard] = useState(null)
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

  const cardRows = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((a) => a.type === 'credit').map((a) => {
      const accTxns = txnsByAccount.get(a.id) || []
      const balance = accountBalance(a, accTxns)
      return { ...a, balance, ...cardStatus(balance, accTxns, a.dueDay), item: cardDueItem(a, balance, accTxns) }
    })
  }, [accounts, txnsByAccount])

  const debtRows = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((a) => a.type === 'loan').map((a) => ({ ...a, balance: accountBalance(a, txnsByAccount.get(a.id) || []) }))
  }, [accounts, txnsByAccount])

  if (loans === null || accounts === null || txns === null) return <Spinner />

  const cardsOwed = cardsOwing(accounts, txns).total
  // "Due this month" is what is still unpaid among this month's loan installments and card dues — the same figure
  // the Financial Dues page shows, from the same code (src/lib/dues.js).
  const monthlyDue = summarizeDues(buildDueItems({
    loans, txns,
    cards: cardRows.map((c) => ({ account: c, balance: c.balance, txns: txnsByAccount.get(c.id) || [] })),
  })).thisMonth.remaining
  const totalRemaining = rows.reduce((a, r) => a + r.remaining, 0) + cardsOwed
  const loansNeedingAttention = rows.filter((r) => needsAttention(r)).length
  const cardsNeedingAttention = cardRows.filter((c) => c.status === 'due' || c.status === 'overdue').length
  const needsAttentionCount = loansNeedingAttention + cardsNeedingAttention
  const needsAttentionLabel = () => {
    const parts = []
    if (cardsNeedingAttention > 0) parts.push(`${cardsNeedingAttention} credit card${cardsNeedingAttention === 1 ? '' : 's'}`)
    if (loansNeedingAttention > 0) parts.push(`${loansNeedingAttention} loan${loansNeedingAttention === 1 ? '' : 's'}`)
    return parts.length ? parts.join(', ') : 'Nothing due'
  }
  const accountName = new Map((accounts || []).map((a) => [a.id, a.name]))
  const payableAccounts = (accounts || []).filter((a) => a.type !== 'credit')

  async function remove(id) { await db.loans.delete(id); toast.push('Loan removed.', 'good') }

  return (
    <>
      <DuesTabs />
      <div className="page-head row between wrap">
        <div><h1>Loans &amp; Credit Cards</h1><p>Personal loans, auto loans, credit cards and other debts.</p></div>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="primary" onClick={() => setEditingCard('new')}><Plus size={18} /> Add credit card</Button>
          <Button variant="primary" onClick={() => setEditing('new')}><Plus size={18} /> Add loan</Button>
        </div>
      </div>

      {(rows.length > 0 || cardRows.length > 0) && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">Total remaining</span><span className="value">{formatPeso(totalRemaining)}</span></div>
          <div className="card stat"><span className="label">Due this month</span><span className="value">{formatPeso(monthlyDue)}</span></div>
          <div className="card stat"><span className="label">Needs attention</span><span className="value" style={{ color: needsAttentionCount ? 'var(--warn)' : 'var(--good)' }}>{needsAttentionLabel()}</span></div>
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

      <Card title="Your credit cards" className="mt">
        {cardRows.length === 0 ? (
          <EmptyState icon={<CreditCard size={26} />} title="No credit cards tracked yet"
            action={<Button variant="primary" onClick={() => setEditingCard('new')}><Plus size={18} /> Add your first credit card</Button>}>
            Add a credit card and its current balance, and record a payment each month to keep it up to date.
          </EmptyState>
        ) : (
          <div className="grid cols-2">
            {cardRows.map((c) => (
              <DueCard key={c.id} name={c.name} onEdit={() => setEditingCard(c)}
                subtitle={c.institution}
                amount={formatPeso(Math.max(0, c.balance))} tone={(c.status === 'due' || c.status === 'overdue') ? 'danger' : 'good'}
                amountNote="owed"
                status={c.status === 'none' || !c.item ? (
                  <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> No balance owed</Badge>
                ) : (
                  <DueBadge item={c.item} />
                )}
                actions={c.item && c.item.status !== 'paid' && (
                  <Button size="sm" variant="ghost" onClick={() => setPayingCard(c)}>
                    <Wallet size={14} /> Record payment
                  </Button>
                )}
                notes={[c.item?.statementDate && `Statement ${formatDate(c.item.statementDate)}: ${formatPeso(c.item.amount)}${c.item.minimumDue ? ` · minimum ${formatPeso(c.item.minimumDue)}` : ''}.`]} />
            ))}
          </div>
        )}
      </Card>
      <p className="small muted mt">A credit card's amount owed is edited directly — it varies month to month with how the card is used — and recording a payment there marks it paid for that month.</p>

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
      {editingCard && (
        <CreditCardModal card={editingCard === 'new' ? null : editingCard} txnsByAccount={txnsByAccount}
          onClose={() => setEditingCard(null)}
          onSaved={(msg) => { setEditingCard(null); toast.push(msg, 'good') }} />
      )}
      {payingCard && (
        <RecordDueModal accounts={payableAccounts} item={{ ...payingCard.item, accountId: null }}
          onClose={() => setPayingCard(null)}
          onSaved={(msg) => { setPayingCard(null); toast.push(msg, 'good') }} />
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

/**
 * A credit card is a liability account (db.accounts, type 'credit') — this
 * just edits it with the loan-style fields, minus a loan amount or schedule.
 * Typing an amount owed recalibrates the account's opening balance so its
 * computed balance (openingBalance minus net transactions, same as anywhere
 * else in the app) comes out to exactly what was typed, taking into account
 * whatever transactions already exist on the account.
 */
function CreditCardModal({ card, txnsByAccount, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(card?.name || '')
  const [institution, setInstitution] = useState(card?.institution || '')
  const [owed, setOwed] = useState(card ? String(toPesos(accountBalance(card, txnsByAccount.get(card.id) || []))) : '')
  const [dueDay, setDueDay] = useState(card?.dueDay ? String(card.dueDay) : '')
  const [statementDate, setStatementDate] = useState(card?.statementDate || '')
  const [statementBalance, setStatementBalance] = useState(card?.statementBalance ? String(toPesos(card.statementBalance)) : '')
  const [minimumDue, setMinimumDue] = useState(card?.minimumDue ? String(toPesos(card.minimumDue)) : '')
  const [notes, setNotes] = useState(card?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name for this card.', 'warn')
    const desiredBalance = toCentavos(owed)
    const openingBalance = openingBalanceFor({ type: 'credit' }, txnsByAccount.get(card?.id) || [], desiredBalance)
    const parsedDueDay = dueDay ? Math.max(1, Math.min(31, Math.round(Number(dueDay)))) : null
    if (statementBalance && !statementDate) return toast.push('Add the date of the statement too.', 'warn')
    const data = {
      name: name.trim(), institution: institution.trim(), notes: notes.trim(), openingBalance, dueDay: parsedDueDay,
      // The latest statement, if you want a payment measured against it. Optional; never changes what the card owes.
      statementDate: statementDate || null, statementBalance: statementBalance ? toCentavos(statementBalance) : null,
      minimumDue: minimumDue ? toCentavos(minimumDue) : null,
    }
    if (card) {
      await db.accounts.update(card.id, data)
      onSaved('Credit card updated.')
    } else {
      await createAccount({ ...data, type: 'credit' })
      onSaved('Credit card added.')
    }
  }
  async function remove() {
    const count = await deleteAccountWithTransactions(card.id)
    onSaved(`Credit card deleted${count ? ` with ${count} transaction${count === 1 ? '' : 's'}` : ''}.`)
  }

  return (
    <Modal title={card ? 'Edit credit card' : 'Add credit card'} onClose={onClose}
      footer={<>
        {card && !card.isSample && (confirmDelete
          ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
          : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>{card ? 'Save' : 'Add'}</Button>
      </>}>
      <div className="inline-fields">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. BPI Credit Card" autoFocus /></Field>
        <Field label="Institution (optional)"><input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. BPI" /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Amount owed right now (₱)" hint="Varies month to month — update it as your statement changes, or let a recorded payment bring it down.">
          <input inputMode="decimal" value={owed} onChange={(e) => setOwed(e.target.value)} placeholder="0.00" />
        </Field>
        <Field label="Due day of month (optional)" hint="Recurring — which day it's due each month.">
          <input inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} placeholder="e.g. 15" />
        </Field>
      </div>
      <div className="inline-fields">
        <Field label="Latest statement date (optional)" hint="Payments made on or after this date count toward the statement.">
          <input type="date" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} />
        </Field>
        <Field label="Statement balance (₱, optional)">
          <input inputMode="decimal" value={statementBalance} onChange={(e) => setStatementBalance(e.target.value)} placeholder="0.00" />
        </Field>
      </div>
      <Field label="Minimum due (₱, optional)"><input inputMode="decimal" value={minimumDue} onChange={(e) => setMinimumDue(e.target.value)} placeholder="0.00" /></Field>
      <Field label="Notes (optional)"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {card?.isSample && <div className="banner sample">This is sample data. Remove all sample data from Settings.</div>}
    </Modal>
  )
}

