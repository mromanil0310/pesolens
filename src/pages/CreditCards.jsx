import { useState, useMemo } from 'react'
import { CreditCard, Plus, Trash2, CheckCircle2, Wallet } from 'lucide-react'
import { db, createAccount } from '../db/db.js'
import { accountBalance, groupByAccount, cardsOwing, openingBalanceFor } from '../lib/ledger.js'
import { deleteAccountWithTransactions } from '../db/transferService.js'
import { useAccounts, useTransactions, useToast } from '../state/store.jsx'
import { cardStatus } from '../lib/creditCards.js'
import { buildDueItems, cardDueItem, summarizeDues } from '../lib/dues.js'
import { DueBadge, DueCard, NeedsAttention, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Card, Button, Field, Modal, EmptyState, Spinner, Badge } from '../components/ui.jsx'

// Credit cards are liability accounts (db.accounts, type 'credit'). Loans, which run down by fixed installments, are
// on their own page: a card's balance moves with use and is paid against a statement.
export default function CreditCards() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const [editingCard, setEditingCard] = useState(null) // account object or 'new'
  const [payingCard, setPayingCard] = useState(null)

  const txnsByAccount = useMemo(() => groupByAccount(txns), [txns])

  const cardRows = useMemo(() => {
    if (!accounts) return []
    return accounts.filter((a) => a.type === 'credit').map((a) => {
      const accTxns = txnsByAccount.get(a.id) || []
      const balance = accountBalance(a, accTxns)
      return { ...a, balance, ...cardStatus(balance, accTxns, a.dueDay), item: cardDueItem(a, balance, accTxns) }
    })
  }, [accounts, txnsByAccount])

  if (accounts === null || txns === null) return <Spinner />

  const cardsOwed = cardsOwing(accounts, txns).total
  // "Due this month" is what is still unpaid among this month's card dues — the same figure the Financial Dues
  // page shows for cards, from the same code (src/lib/dues.js).
  const monthlyDue = summarizeDues(buildDueItems({
    txns,
    cards: cardRows.map((c) => ({ account: c, balance: c.balance, txns: txnsByAccount.get(c.id) || [] })),
  })).thisMonth.remaining
  const needingAttention = cardRows.filter((c) => c.status === 'due' || c.status === 'overdue').length
  const payableAccounts = (accounts || []).filter((a) => a.type !== 'credit')

  return (
    <>
      <DuesTabs />
      <div className="page-head row between wrap">
        <div><h1>Credit Cards</h1><p>What you owe on each card, and the payments you make against it.</p></div>
        <div className="row" style={{ gap: 8 }}>
          <Button variant="primary" onClick={() => setEditingCard('new')}><Plus size={18} /> Add credit card</Button>
        </div>
      </div>

      {cardRows.length > 0 && (
        <div className="grid cols-3 mb">
          <div className="card stat"><span className="label">Total owed</span><span className="value">{formatPeso(cardsOwed)}</span></div>
          <div className="card stat"><span className="label">Due this month</span><span className="value">{formatPeso(monthlyDue)}</span></div>
          <NeedsAttention count={needingAttention} singular="credit card" />
        </div>
      )}

      <Card title="Your credit cards">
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

