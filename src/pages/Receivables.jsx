// Receivables — money you EXPECT to receive. It is kept apart from your account balances on purpose:
// nothing here changes a balance until money actually arrives (a repayment, or a bonus being paid).
// All the arithmetic lives in src/lib/receivables.js; every change goes through src/db/receivableService.js.
import { useMemo, useState } from 'react'
import { Plus, HandCoins, CalendarClock } from 'lucide-react'
import { useAccounts, useTransactions, useReceivables, useToast } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { isLiability } from '../lib/ledger.js'
import {
  KIND_LOAN, KIND_COLLECTION, EXPECTED_INCOME_CATEGORIES, STATUS_LABEL,
  outstanding, collectedAmount, receivedAmount, receivableStatus, summarizeReceivables,
} from '../lib/receivables.js'
import {
  createLoanReceivable, collectLoan, createExpectedIncome, receiveIncome, cancelExpectedIncome, ReceivableError,
} from '../db/receivableService.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

const TONE = {
  pending: 'teal', partial: 'warn', collected: 'good', overdue: 'warn',
  expected: 'teal', partial_income: 'warn', received: 'good', cancelled: 'transfer',
}

export default function Receivables() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const receivables = useReceivables()
  const toast = useToast()
  const [modal, setModal] = useState(null) // { type: 'lend' | 'income' | 'collect' | 'receive', receivable? }

  const today = todayISO()
  const accountName = useMemo(() => new Map((accounts || []).map((a) => [a.id, a.name])), [accounts])
  const rowsByReceivable = useMemo(() => {
    const map = new Map()
    for (const t of txns || []) {
      if (t.receivableId == null) continue
      if (!map.has(t.receivableId)) map.set(t.receivableId, [])
      map.get(t.receivableId).push(t)
    }
    return map
  }, [txns])

  if (accounts === null || txns === null || receivables === null) return <Spinner />

  const fundingAccounts = accounts.filter((a) => !a.archived && !isLiability(a.type))
  const summary = summarizeReceivables(receivables, txns, today)
  const loans = receivables.filter((r) => r.kind === KIND_LOAN)
  const income = receivables.filter((r) => r.kind !== KIND_LOAN)
  const done = (message) => { setModal(null); toast.push(message, 'good') }

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Receivables</h1>
          <p>Money you expect to receive. It is not part of your account balances until it actually arrives.</p>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <Button variant="ghost" onClick={() => setModal({ type: 'income' })} disabled={fundingAccounts.length === 0}>
            <CalendarClock size={16} /> Add expected income
          </Button>
          <Button variant="primary" onClick={() => setModal({ type: 'lend' })} disabled={fundingAccounts.length === 0}>
            <Plus size={18} /> Lend money
          </Button>
        </div>
      </div>

      {fundingAccounts.length === 0 && (
        <Card className="mb"><EmptyState title="Add an account first">Lending money and receiving income both need a cash or bank account.</EmptyState></Card>
      )}

      <div className="grid cols-4 mb">
        <Card className="stat"><span className="label">Total you are owed</span><span className="value">{formatPeso(summary.totalOutstanding)}</span></Card>
        <Card className="stat"><span className="label">Expected income</span><span className="value">{formatPeso(summary.expectedIncome)}</span></Card>
        <Card className="stat"><span className="label">Pending collections</span><span className="value">{formatPeso(summary.pending.amount)}</span><span className="small muted">{summary.pending.count} loan{summary.pending.count === 1 ? '' : 's'}</span></Card>
        <Card className="stat"><span className="label">Overdue collections</span><span className="value">{formatPeso(summary.overdue.amount)}</span><span className="small muted">{summary.overdue.count} loan{summary.overdue.count === 1 ? '' : 's'}</span></Card>
      </div>

      {summary.byCategory.length > 0 && (
        <Card title="Where it comes from" className="mb">
          <ul className="item-list">
            {summary.byCategory.map((c) => (
              <li key={c.category} className="item item-stack">
                <span className="item-top"><span className="item-title">{c.category}</span><span className="amt">{formatPeso(c.amount)}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Loans you lent" className="mb">
        {loans.length === 0
          ? <EmptyState title="No loans yet">When you lend money, record it here so you can see who still owes you.</EmptyState>
          : (
            <ul className="item-list">
              {loans.map((r) => {
                const rows = rowsByReceivable.get(r.id) || []
                const status = receivableStatus(r, rows, today)
                const owed = outstanding(r, rows)
                const collections = rows.filter((t) => t.kind === KIND_COLLECTION).sort((a, b) => (a.date < b.date ? 1 : -1))
                return (
                  <li key={r.id} className="item item-stack">
                    <span className="item-top">
                      <span className="item-title">{r.borrower}{r.isSample ? ' ' : ''}{r.isSample ? <Badge>Sample</Badge> : null}</span>
                      <span className="amt">{formatPeso(owed)}</span>
                    </span>
                    <span className="item-meta">
                      Lent {formatPeso(r.amount)} on {formatDate(r.dateLent)} from {accountName.get(r.accountId) || 'an account'}
                      {r.expectedDate ? ` · expected back ${formatDate(r.expectedDate)}` : ''}
                    </span>
                    <span className="item-tags">
                      <Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>
                      {collectedAmount(r, rows) > 0 && <span className="small muted">{formatPeso(collectedAmount(r, rows))} collected</span>}
                    </span>
                    {r.notes && <span className="item-meta">{r.notes}</span>}
                    {collections.length > 0 && (
                      <details className="small">
                        <summary>Collection history ({collections.length})</summary>
                        <ul className="item-list">
                          {collections.map((t) => (
                            <li key={t.id} className="item-meta">{formatDate(t.date)} · {formatPeso(t.amount)} into {accountName.get(t.accountId) || 'an account'}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {owed > 0 && (
                      <span><Button variant="ghost" onClick={() => setModal({ type: 'collect', receivable: r, owed })}><HandCoins size={16} /> Record repayment</Button></span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
      </Card>

      <Card title="Expected income" className="mb">
        {income.length === 0
          ? <EmptyState title="Nothing expected">Add a 13th month pay or bonus you are waiting for. It only counts as income once it is received.</EmptyState>
          : (
            <ul className="item-list">
              {income.map((r) => {
                const rows = rowsByReceivable.get(r.id) || []
                const status = receivableStatus(r, rows, today)
                const owed = outstanding(r, rows)
                const received = receivedAmount(r, rows)
                return (
                  <li key={r.id} className="item item-stack">
                    <span className="item-top">
                      <span className="item-title">{r.title}{r.isSample ? ' ' : ''}{r.isSample ? <Badge>Sample</Badge> : null}</span>
                      <span className="amt">{formatPeso(owed)}</span>
                    </span>
                    <span className="item-meta">
                      Expected {formatPeso(r.expectedAmount)} on {formatDate(r.expectedDate)} into {accountName.get(r.accountId) || 'an account'}
                    </span>
                    <span className="item-tags">
                      <Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>
                      {received > 0 && <span className="small muted">{formatPeso(received)} received</span>}
                    </span>
                    {r.notes && <span className="item-meta">{r.notes}</span>}
                    {owed > 0 && (
                      <span className="row wrap" style={{ gap: 8 }}>
                        <Button variant="ghost" onClick={() => setModal({ type: 'receive', receivable: r, owed })}>Mark received</Button>
                        <Button variant="ghost" onClick={async () => {
                          try { await cancelExpectedIncome(r.id, todayISO()); toast.push('Marked as cancelled.', 'good') }
                          catch (e) { toast.push(e instanceof ReceivableError ? e.message : 'Could not cancel that.', 'warn') }
                        }}>Cancel</Button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
      </Card>

      {modal?.type === 'lend' && <LendModal accounts={fundingAccounts} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'income' && <ExpectedIncomeModal accounts={fundingAccounts} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'collect' && <CollectModal receivable={modal.receivable} owed={modal.owed} accounts={fundingAccounts} onClose={() => setModal(null)} onDone={done} />}
      {modal?.type === 'receive' && <ReceiveModal receivable={modal.receivable} owed={modal.owed} accounts={fundingAccounts} onClose={() => setModal(null)} onDone={done} />}
    </>
  )
}

/** Runs a service call; shows a plain-language message when the service refuses, and stays open. */
function useSubmit(onDone, successMessage) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return {
    busy,
    async run(action) {
      setBusy(true)
      try { await action(); onDone(successMessage) }
      catch (e) { toast.push(e instanceof ReceivableError ? e.message : 'Something went wrong. Nothing was saved.', 'warn') }
      finally { setBusy(false) }
    },
  }
}

function AccountSelect({ accounts, value, onChange, label }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </Field>
  )
}

function LendModal({ accounts, onClose, onDone }) {
  const [borrower, setBorrower] = useState('')
  const [amount, setAmount] = useState('')
  const [dateLent, setDateLent] = useState(todayISO())
  const [expectedDate, setExpectedDate] = useState('')
  const [accountId, setAccountId] = useState(String(accounts[0]?.id ?? ''))
  const [notes, setNotes] = useState('')
  const { busy, run } = useSubmit(onDone, 'Loan recorded. The money was taken out of the account.')
  return (
    <Modal title="Lend money" onClose={onClose}
      footer={<>
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={() => run(() => createLoanReceivable({
          borrower, amount: toCentavos(amount), dateLent, expectedDate: expectedDate || null, accountId: Number(accountId), notes: notes.trim(),
        }))}>Record loan</Button>
      </>}>
      <p className="small muted">This takes the money out of the account you choose and keeps track of who owes you. It is not counted as an expense.</p>
      <div className="inline-fields">
        <Field label="Who did you lend to?"><input value={borrower} onChange={(e) => setBorrower(e.target.value)} placeholder="e.g. Ana" autoFocus /></Field>
        <Field label="Amount (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5000" /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Date lent"><input type="date" value={dateLent} onChange={(e) => setDateLent(e.target.value)} /></Field>
        <Field label="Expected back by (optional)"><input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
      </div>
      <AccountSelect label="Money came out of" accounts={accounts} value={accountId} onChange={setAccountId} />
      <Field label="Notes (optional)"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  )
}

function CollectModal({ receivable, owed, accounts, onClose, onDone }) {
  const [amount, setAmount] = useState(String(toPesos(owed)))
  const [date, setDate] = useState(todayISO())
  const [accountId, setAccountId] = useState(String(receivable.accountId && accounts.some((a) => a.id === receivable.accountId) ? receivable.accountId : accounts[0]?.id ?? ''))
  const { busy, run } = useSubmit(onDone, 'Repayment recorded. The money was added to the account.')
  return (
    <Modal title={`Repayment from ${receivable.borrower}`} onClose={onClose}
      footer={<>
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={() => run(() => collectLoan(receivable.id, { amount: toCentavos(amount), date, accountId: Number(accountId) }))}>Record repayment</Button>
      </>}>
      <p className="small muted">Still owed: {formatPeso(owed)}. A repayment adds money back to the account. It is not new income.</p>
      <div className="inline-fields">
        <Field label="Amount received (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date received"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <AccountSelect label="Money went into" accounts={accounts} value={accountId} onChange={setAccountId} />
    </Modal>
  )
}

function ExpectedIncomeModal({ accounts, onClose, onDone }) {
  const [category, setCategory] = useState(EXPECTED_INCOME_CATEGORIES[0])
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [expectedDate, setExpectedDate] = useState(todayISO())
  const [accountId, setAccountId] = useState(String(accounts[0]?.id ?? ''))
  const { busy, run } = useSubmit(onDone, 'Saved. It does not change your balance until it arrives.')
  return (
    <Modal title="Add expected income" onClose={onClose}
      footer={<>
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={() => run(() => createExpectedIncome({
          title: title.trim() || category, category, expectedAmount: toCentavos(amount), expectedDate, accountId: Number(accountId),
        }))}>Save</Button>
      </>}>
      <p className="small muted">Something you are waiting for, like a 13th month pay or a bonus. It only counts as income, and only changes a balance, once it is received.</p>
      <Field label="What is it?">
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {EXPECTED_INCOME_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Name (optional)" hint="Leave blank to use the type above."><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="inline-fields">
        <Field label="Expected amount (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Expected on"><input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
      </div>
      <AccountSelect label="It will go into" accounts={accounts} value={accountId} onChange={setAccountId} />
    </Modal>
  )
}

function ReceiveModal({ receivable, owed, accounts, onClose, onDone }) {
  const [amount, setAmount] = useState(String(toPesos(owed)))
  const [date, setDate] = useState(todayISO())
  const [final, setFinal] = useState(true)
  const [accountId, setAccountId] = useState(String(accounts.some((a) => a.id === receivable.accountId) ? receivable.accountId : accounts[0]?.id ?? ''))
  const { busy, run } = useSubmit(onDone, 'Received. It was added to the account as income.')
  return (
    <Modal title={`Received: ${receivable.title}`} onClose={onClose}
      footer={<>
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy} onClick={() => run(() => receiveIncome(receivable.id, { amount: toCentavos(amount), date, accountId: Number(accountId), final }))}>Record</Button>
      </>}>
      <p className="small muted">Expected: {formatPeso(receivable.expectedAmount)}. What you enter here is added to the account and counted as income.</p>
      <div className="inline-fields">
        <Field label="Amount received (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date received"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <AccountSelect label="Money went into" accounts={accounts} value={accountId} onChange={setAccountId} />
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} />
        <span className="small">That is everything I will receive for this</span>
      </label>
    </Modal>
  )
}
