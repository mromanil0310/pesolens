// Financial Dues — money you OWE on a schedule: subscriptions, insurance, loans you owe and credit cards.
// It is kept apart from your account balances on purpose: nothing here changes a balance until you record an
// actual payment, and a due is never "paid" without one. All the arithmetic lives in src/lib/dues.js; every
// payment goes through src/db/dueService.js.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarClock, Wallet } from 'lucide-react'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, useToast } from '../state/store.jsx'
import { formatPeso } from '../lib/money.js'
import { formatDate, todayISO } from '../lib/format.js'
import { accountBalance, groupByAccount } from '../lib/ledger.js'
import { buildDueItems, withinHorizon, dueHorizon, nextDueByKind, summarizeDues, calendarGroups, KIND_LABEL, KINDS, KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN } from '../lib/dues.js'
import { Card, Button, EmptyState, Spinner, Badge } from '../components/ui.jsx'
import { DueBadge, DueCard, RecordDueModal } from '../components/DueBits.jsx'
import DuesTabs from '../components/DuesTabs.jsx'

// Where each kind of due is added and edited — the only four places Financial Dues links to.
const MANAGE = {
  [KIND_SUBSCRIPTION]: { to: '/subscriptions', label: 'Manage subscriptions' },
  [KIND_INSURANCE]: { to: '/insurance', label: 'Manage insurance' },
  [KIND_LOAN]: { to: '/loans', label: 'Manage loans' },
  [KIND_CARD]: { to: '/cards', label: 'Manage credit cards' },
}

export default function Dues() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const subscriptions = useSubscriptions()
  const policies = useInsurancePolicies()
  const loans = useLoans()
  const toast = useToast()
  const navigate = useNavigate()
  const [paying, setPaying] = useState(null) // a due item

  const today = todayISO()
  const items = useMemo(() => {
    if (!accounts || !txns || !subscriptions || !policies || !loans) return null
    const byAccount = groupByAccount(txns)
    const cards = accounts.filter((a) => a.type === 'credit' && !a.archived).map((a) => {
      const own = byAccount.get(a.id) || []
      return { account: a, balance: accountBalance(a, own), txns: own }
    })
    // Only what is overdue or due within the next month: a due further away only makes the totals look bigger.
    return withinHorizon(buildDueItems({ subscriptions, policies, loans, cards, txns }, { today }), today)
  }, [accounts, txns, subscriptions, policies, loans, today])

  if (items === null) return <Spinner />

  const summary = summarizeDues(items, today)
  const groups = calendarGroups(items, { from: today, to: dueHorizon(today) })
  const nothing = items.length === 0
  const nextDue = nextDueByKind(items, today)

  // One due, as the same card Insurance uses. The pencil opens the page where that kind of due is edited.
  const dueCard = (i, { undated = false } = {}) => (
    <DueCard key={i.key} name={i.name} onEdit={() => navigate(MANAGE[i.kind].to)}
      before={<Badge>{KIND_LABEL[i.kind]}</Badge>}
      // The due date is always on the card, in the same place, whatever the status; a card also shows its minimum.
      subtitle={undated ? 'No due date yet. Add a due day to see it on the calendar.' : [`Due ${formatDate(i.dueDate)}`, i.minimumDue ? `Minimum ${formatPeso(i.minimumDue)}` : null].filter(Boolean).join(' · ')}
      amount={formatPeso(i.remaining)} tone={i.status === 'overdue' ? 'danger' : undefined}
      amountNote={i.paid > 0 ? `of ${formatPeso(i.amount)} · ${formatPeso(i.paid)} paid` : 'to pay'}
      status={undated ? null : <DueBadge item={i} showDate={false} />}
      actions={<Button size="sm" variant="ghost" onClick={() => setPaying(i)}><Wallet size={14} /> Record payment</Button>}
      notes={[i.payments.length > 0 && (
        <details>
          <summary>Payments ({i.payments.length})</summary>
          <ul className="item-list">
            {[...i.payments].sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => (
              <li key={t.id} className="item-meta">{formatDate(t.date)} · {formatPeso(Math.abs(t.amount))}</li>
            ))}
          </ul>
        </details>
      )]} />
  )

  return (
    <>
      <DuesTabs />
      <div className="page-head row between wrap">
        <div>
          <h1>Financial Dues</h1>
          <p>Overdue or due by {formatDate(dueHorizon(today))}. Balances change only when you pay.</p>
        </div>
      </div>

      <div className="grid cols-4 mb">
        <Card className="stat"><span className="label">Overdue</span><span className="value" style={{ color: summary.overdue.amount ? 'var(--danger)' : undefined }}>{formatPeso(summary.overdue.amount)}</span><span className="small muted">{summary.overdue.count} due{summary.overdue.count === 1 ? '' : 's'}</span></Card>
        <Card className="stat"><span className="label">Due this month</span><span className="value">{formatPeso(summary.thisMonth.remaining)}</span><span className="small muted">{summary.thisMonth.paid > 0 ? `${formatPeso(summary.thisMonth.paid)} of ${formatPeso(summary.thisMonth.total)} paid` : `${summary.thisMonth.count} due${summary.thisMonth.count === 1 ? '' : 's'}`}</span></Card>
        <Card className="stat"><span className="label">Coming up</span><span className="value">{formatPeso(summary.upcoming.amount)}</span><span className="small muted">{summary.upcoming.count} due{summary.upcoming.count === 1 ? '' : 's'}</span></Card>
        <Card className="stat"><span className="label">Total outstanding</span><span className="value">{formatPeso(summary.outstanding)}</span><span className="small muted">overdue plus this month</span></Card>
      </div>

      {nothing ? (
        <Card className="mb">
          <EmptyState icon={<CalendarClock size={26} />} title="Nothing due yet">
            Add a subscription, an insurance policy, a loan you owe or a credit card and its dues will show up here.
          </EmptyState>
        </Card>
      ) : (
        <Card title="Payment calendar" className="mb">
          {groups.length === 0
            ? <p className="muted">Nothing left to pay between now and {formatDate(dueHorizon(today))}.</p>
            // Soonest first. Each card's badge says when it is due, or since when it is overdue.
            : <div className="grid cols-2">{groups.flatMap((g) => g.items).map((i) => dueCard(i))}</div>}
          {items.some((i) => !i.dueDate && i.remaining > 0) && (
            <>
              <h3 className="small muted" style={{ margin: '16px 0 8px' }}>No due date set</h3>
              <div className="grid cols-2">{items.filter((i) => !i.dueDate && i.remaining > 0).map((i) => dueCard(i, { undated: true }))}</div>
            </>
          )}
        </Card>
      )}

      <Card title="What you still owe, by type" className="mb">
        <div className="grid cols-2">
          {KINDS.map((k) => (
            <DueCard key={k} name={KIND_LABEL[k]}
              amount={formatPeso(summary.byKind[k].amount)}
              amountNote={`${summary.byKind[k].count} due${summary.byKind[k].count === 1 ? '' : 's'} still to pay`}
              detail={nextDue[k] ? `${nextDue[k].overdue ? 'Overdue since' : 'Next due'} ${formatDate(nextDue[k].date)}` : null}
              actions={<Link className="btn ghost sm" to={MANAGE[k].to}>{MANAGE[k].label}</Link>} />
          ))}
        </div>
      </Card>

      {paying && (
        <RecordDueModal item={paying} accounts={accounts}
          onClose={() => setPaying(null)}
          onSaved={(msg) => { setPaying(null); toast.push(msg, 'good') }} />
      )}
    </>
  )
}
