import { useState, useMemo } from 'react'
import { HandCoins, CreditCard, Plus, Trash2, Pencil, CalendarClock, CheckCircle2, AlertTriangle, Wallet } from 'lucide-react'
import { db, dedupeHash, createAccount, accountBalance } from '../db/db.js'
import { deriveType } from '../lib/categorize.js'
import { transferLegs, MANUAL_TRANSFER_PREFIX, deleteAccountWithTransactions } from '../db/transferService.js'
import { useLoans, useAccounts, useTransactions, useToast } from '../state/store.jsx'
import { remainingAmount, isPaidOff, nextDueDate, loanStatus, monthsRemaining, totalMonthlyDue, needsAttention, installmentFor, lastLoanPayment } from '../lib/loans.js'
import AdjustInstallmentModal from '../components/AdjustInstallmentModal.jsx'
import { cardStatus, cardNeedsAttention } from '../lib/creditCards.js'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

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

  const txnsByAccount = useMemo(() => {
    const map = new Map()
    for (const t of txns || []) {
      if (!map.has(t.accountId)) map.set(t.accountId, [])
      map.get(t.accountId).push(t)
    }
    return map
  }, [txns])

  const rows = useMemo(() => {
    if (!loans) return []
    return loans.map((l) => ({
      ...l, remaining: remainingAmount(l), paidOff: isPaidOff(l),
      due: nextDueDate(l), status: loanStatus(l), monthsLeft: monthsRemaining(l),
    }))
  }, [loans])

  const cardRows = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((a) => a.type === 'credit').map((a) => {
      const accTxns = txnsByAccount.get(a.id) || []
      const balance = accountBalance(a, accTxns)
      return { ...a, balance, ...cardStatus(balance, accTxns, a.dueDay) }
    })
  }, [accounts, txnsByAccount])

  if (loans === null || accounts === null || txns === null) return <Spinner />

  const cardsOwed = cardRows.reduce((a, c) => a + Math.max(0, c.balance), 0)
  const monthlyDue = totalMonthlyDue(loans) + cardsOwed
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
            {rows.map((r) => (
              <Card key={r.id}>
                <div className="row between">
                  <span style={{ fontWeight: 650 }}>{r.name}</span>
                  <button className="icon-btn" onClick={() => setEditing(r)} aria-label="Edit"><Pencil size={16} /></button>
                </div>
                {r.lender && <div className="small muted mt-sm">{r.lender}</div>}
                <div className="row between mt-sm" style={{ alignItems: 'flex-end' }}>
                  <span className="value sm" style={{ fontSize: 19, fontWeight: 700, color: needsAttention(r) ? 'var(--danger)' : 'var(--good)' }}>{formatPeso(r.remaining)}</span>
                  <span className="small muted">remaining · {formatPeso(r.monthlyDue)}/mo</span>
                </div>
                <div className="small muted mt-sm">{r.monthsPaid} month{r.monthsPaid === 1 ? '' : 's'} paid{r.monthsLeft ? ` · ${r.monthsLeft} to go` : ''}{r.accountId ? ` · ${accountName.get(r.accountId) || 'Unknown account'}` : ''}</div>
                <div className="mt-sm row between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {r.paidOff ? (
                    <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Paid off</Badge>
                  ) : r.status === 'overdue' ? (
                    <Badge tone="warn"><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Overdue since {formatDate(r.due)}</Badge>
                  ) : r.due ? (
                    <Badge><CalendarClock size={13} style={{ verticalAlign: -2 }} /> Due {formatDate(r.due)}</Badge>
                  ) : (
                    <span className="small muted">No due date set.</span>
                  )}
                  {!r.paidOff && (
                    <div className="row" style={{ gap: 6 }}>
                      {r.due && (
                        <Button size="sm" variant="ghost" onClick={() => setAdjusting(r)}>
                          <Pencil size={14} /> Adjust
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setPayingLoan(r)}>
                        <Wallet size={14} /> Record payment
                      </Button>
                    </div>
                  )}
                </div>
                {r.due && installmentFor(r, r.due) !== r.monthlyDue && (
                  <div className="small muted mt-sm">This installment was adjusted to {formatPeso(installmentFor(r, r.due))}.</div>
                )}
                {lastLoanPayment(r, txns) && (
                  <div className="small muted mt-sm">Last payment {formatPeso(Math.abs(lastLoanPayment(r, txns).amount))} on {formatDate(lastLoanPayment(r, txns).date)}.</div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Card>
      <p className="small muted mt">Remaining is a simplified estimate: Loaned Amount minus (Monthly Due × Months Paid). It is not an interest or amortization schedule, so your lender's figure may differ.</p>

      <Card title="Your credit cards" className="mt">
        {cardRows.length === 0 ? (
          <EmptyState icon={<CreditCard size={26} />} title="No credit cards tracked yet"
            action={<Button variant="primary" onClick={() => setEditingCard('new')}><Plus size={18} /> Add your first credit card</Button>}>
            Add a credit card and its current balance, and record a payment each month to keep it up to date.
          </EmptyState>
        ) : (
          <div className="grid cols-2">
            {cardRows.map((c) => (
              <Card key={c.id}>
                <div className="row between">
                  <span style={{ fontWeight: 650 }}>{c.name}</span>
                  <button className="icon-btn" onClick={() => setEditingCard(c)} aria-label="Edit"><Pencil size={16} /></button>
                </div>
                {c.institution && <div className="small muted mt-sm">{c.institution}</div>}
                <div className="row between mt-sm" style={{ alignItems: 'flex-end' }}>
                  <span className="value sm" style={{ fontSize: 19, fontWeight: 700, color: (c.status === 'due' || c.status === 'overdue') ? 'var(--danger)' : 'var(--good)' }}>{formatPeso(Math.max(0, c.balance))}</span>
                  <span className="small muted">owed</span>
                </div>
                <div className="mt-sm row between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {c.status === 'none' ? (
                    <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> No balance owed</Badge>
                  ) : c.status === 'paid' ? (
                    <Badge tone="good"><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Paid {formatDate(c.lastPaymentDate)}</Badge>
                  ) : c.status === 'overdue' ? (
                    <Badge tone="warn"><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Overdue since {formatDate(c.dueDate)}</Badge>
                  ) : c.dueDate ? (
                    <Badge><CalendarClock size={13} style={{ verticalAlign: -2 }} /> Due {formatDate(c.dueDate)}</Badge>
                  ) : (
                    <Badge tone="warn"><AlertTriangle size={13} style={{ verticalAlign: -2 }} /> Not paid this month</Badge>
                  )}
                  {c.balance > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => setPayingCard(c)}>
                      <Wallet size={14} /> Record payment
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>
      <p className="small muted mt">A credit card's amount owed is edited directly — it varies month to month with how the card is used — and recording a payment there marks it paid for that month.</p>

      {editing && (
        <LoanModal loan={editing === 'new' ? null : editing} accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); toast.push(msg, 'good') }} />
      )}
      {payingLoan && (
        <RecordPaymentModal loan={payingLoan} accounts={accounts}
          onClose={() => setPayingLoan(null)}
          onSaved={() => { setPayingLoan(null); toast.push('Payment recorded.', 'good') }} />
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
      {editingCard && (
        <CreditCardModal card={editingCard === 'new' ? null : editingCard} txnsByAccount={txnsByAccount}
          onClose={() => setEditingCard(null)}
          onSaved={(msg) => { setEditingCard(null); toast.push(msg, 'good') }} />
      )}
      {payingCard && (
        <RecordCardPaymentModal card={payingCard} accounts={payableAccounts}
          onClose={() => setPayingCard(null)}
          onSaved={() => { setPayingCard(null); toast.push('Payment recorded.', 'good') }} />
      )}
    </>
  )
}

/**
 * Records an actual money-out transaction for a loan's next installment —
 * prefilled with the fixed monthly due but editable, so interest or other
 * charges can be folded into what's actually paid — and bumps "months paid"
 * by one, since this installment is now accounted for. "Months paid" stays
 * directly editable in LoanModal too, for backfilling history that predates
 * the app.
 */
function RecordPaymentModal({ loan, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [amount, setAmount] = useState(String(toPesos(loan.due ? installmentFor(loan, loan.due) : loan.monthlyDue)))
  const [date, setDate] = useState(todayISO())
  const [accountId, setAccountId] = useState(loan.accountId ? String(loan.accountId) : String(accounts[0]?.id || ''))
  const [notes, setNotes] = useState('')

  async function save() {
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter how much was paid.', 'warn')
    if (!accountId) return toast.push('Choose which account paid this.', 'warn')
    const signed = -Math.abs(cents)
    const description = `${loan.name} installment`
    await db.transaction('rw', db.transactions, db.loans, async () => {
      await db.transactions.add({
        date, postingDate: date, description, originalDescription: description, originalAmount: signed,
        amount: signed, category: 'Debt Payments', type: deriveType({ amount: signed, category: 'Debt Payments', isTransfer: false }),
        notes: notes.trim(), accountId: Number(accountId), merchant: '', currency: 'PHP', reference: '',
        importSource: 'Manual', importBatchId: null, transferGroupId: null,
        dedupeHash: dedupeHash({ accountId: Number(accountId), date, amount: signed, description }),
        reviewed: 1, isSample: 0, createdAt: Date.now(), loanId: loan.id,
      })
      await db.loans.update(loan.id, { monthsPaid: (loan.monthsPaid || 0) + 1 })
    })
    onSaved()
  }

  return (
    <Modal title="Record payment" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        For {loan.name}'s next installment. Fixed monthly due is {formatPeso(loan.monthlyDue)} —
        adjust the amount if interest or another charge applies. Saving marks one more month paid.
      </p>
      <div className="inline-fields">
        <Field label="Amount paid (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date paid"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Paid from account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select></Field>
      <Field label="Notes (optional)"><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. includes ₱200 interest" /></Field>
    </Modal>
  )
}

function LoanModal({ loan, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [name, setName] = useState(loan?.name || '')
  const [lender, setLender] = useState(loan?.lender || '')
  const [originalAmount, setOriginalAmount] = useState(loan ? String(toPesos(loan.originalAmount)) : '')
  const [monthlyDue, setMonthlyDue] = useState(loan ? String(toPesos(loan.monthlyDue)) : '')
  const [monthsPaid, setMonthsPaid] = useState(loan ? String(loan.monthsPaid || 0) : '0')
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
    const paid = Math.max(0, Math.round(Number(monthsPaid) || 0))
    if (!endDate) return toast.push('Pick the payment end date.', 'warn')
    const record = {
      name: name.trim(), lender: lender.trim(), originalAmount: originalCents, monthlyDue: monthlyCents,
      monthsPaid: paid, startDate: startDate || null, endDate, accountId: accountId ? Number(accountId) : null,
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
        <Field label="Months paid" hint="Remaining amount is recalculated from this automatically."><input inputMode="numeric" value={monthsPaid} onChange={(e) => setMonthsPaid(e.target.value)} placeholder="0" /></Field>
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
  const [notes, setNotes] = useState(card?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    if (!name.trim()) return toast.push('Enter a name for this card.', 'warn')
    const desiredBalance = toCentavos(owed)
    const net = (txnsByAccount.get(card?.id) || []).reduce((s, t) => s + (t.amount || 0), 0)
    const openingBalance = desiredBalance + net // balance = opening - net, so opening = balance + net
    const parsedDueDay = dueDay ? Math.max(1, Math.min(31, Math.round(Number(dueDay)))) : null
    const data = { name: name.trim(), institution: institution.trim(), notes: notes.trim(), openingBalance, dueDay: parsedDueDay }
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
      <Field label="Notes (optional)"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {card?.isSample && <div className="banner sample">This is sample data. Remove all sample data from Settings.</div>}
    </Modal>
  )
}

/**
 * Records a credit card payment as a real linked transfer — money out of the
 * paying account, money in to the card — the same mechanism a manual Fund
 * Transfer uses (Transactions page). That actually reduces the card's
 * computed balance and leaves a transaction trail, and the payment's date is
 * what marks the card "paid" for that month (see creditCards.js).
 */
function RecordCardPaymentModal({ card, accounts, onClose, onSaved }) {
  const toast = useToast()
  const [amount, setAmount] = useState(String(toPesos(Math.max(0, card.balance))))
  const [date, setDate] = useState(todayISO())
  const [accountId, setAccountId] = useState(String(accounts[0]?.id || ''))
  const [notes, setNotes] = useState('')

  async function save() {
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter how much was paid.', 'warn')
    if (!accountId) return toast.push('Choose which account paid this.', 'warn')
    const groupId = `${MANUAL_TRANSFER_PREFIX}${Date.now()}`
    const description = `${card.name} payment`
    const { out, in: inLeg } = transferLegs({
      groupId, date, description, notes: notes.trim(),
      amountCentavos: cents, fromAccountId: accountId, toAccountId: card.id,
    })
    const asNewRow = (leg) => ({
      ...leg, originalDescription: leg.description, originalAmount: leg.amount, merchant: '',
      currency: 'PHP', reference: '', importSource: 'Manual', importBatchId: null, isSample: 0, createdAt: Date.now(),
      dedupeHash: dedupeHash({ accountId: leg.accountId, date, amount: leg.amount, description: leg.description }),
    })
    await db.transaction('rw', db.transactions, async () => {
      await db.transactions.add(asNewRow(out))
      await db.transactions.add(asNewRow(inLeg))
    })
    onSaved()
  }

  return (
    <Modal title="Record payment" onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        For {card.name}. This moves money out of the account you paid from and reduces what you owe on the card.
      </p>
      <div className="inline-fields">
        <Field label="Amount paid (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date paid"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Paid from account"><select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select></Field>
      <Field label="Notes (optional)"><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. paid in full" /></Field>
    </Modal>
  )
}
