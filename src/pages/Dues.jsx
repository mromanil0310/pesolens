// Financial Dues — money you OWE on a schedule: subscriptions, insurance, loans you owe and credit cards.
// It is kept apart from your account balances on purpose: nothing here changes a balance until you record an
// actual payment, and a due is never "paid" without one. All the arithmetic lives in src/lib/dues.js; every
// payment goes through src/db/dueService.js.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Wallet } from 'lucide-react'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, useToast } from '../state/store.jsx'
import { formatPeso } from '../lib/money.js'
import { formatDate, todayISO, addDaysISO } from '../lib/format.js'
import { accountBalance, groupByAccount } from '../lib/ledger.js'
import { buildDueItems, summarizeDues, calendarGroups, KIND_LABEL, KINDS, KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN } from '../lib/dues.js'
import { Card, Button, EmptyState, Spinner } from '../components/ui.jsx'
import { DueBadge, RecordDueModal } from '../components/DueBits.jsx'

// Where each kind of due is added and edited.
const MANAGE = {
  [KIND_SUBSCRIPTION]: { to: '/subscriptions', label: 'Manage subscriptions' },
  [KIND_INSURANCE]: { to: '/insurance', label: 'Manage insurance' },
  [KIND_LOAN]: { to: '/loans', label: 'Manage loans' },
  [KIND_CARD]: { to: '/loans', label: 'Manage credit cards' },
}
const CALENDAR_DAYS = 60

export default function Dues() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const subscriptions = useSubscriptions()
  const policies = useInsurancePolicies()
  const loans = useLoans()
  const toast = useToast()
  const [paying, setPaying] = useState(null) // a due item

  const today = todayISO()
  const items = useMemo(() => {
    if (!accounts || !txns || !subscriptions || !policies || !loans) return null
    const byAccount = groupByAccount(txns)
    const cards = accounts.filter((a) => a.type === 'credit' && !a.archived).map((a) => {
      const own = byAccount.get(a.id) || []
      return { account: a, balance: accountBalance(a, own), txns: own }
    })
    return buildDueItems({ subscriptions, policies, loans, cards, txns }, { today })
  }, [accounts, txns, subscriptions, policies, loans, today])

  if (items === null) return <Spinner />

  const summary = summarizeDues(items, today)
  const groups = calendarGroups(items, { from: today, to: addDaysISO(today, CALENDAR_DAYS) })
  const nothing = items.length === 0

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Financial Dues</h1>
          <p>What you owe and when. It is not taken out of your account balances until you record a payment.</p>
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
          {groups.length === 0 ? <p className="muted">Nothing left to pay in the next {CALENDAR_DAYS} days.</p> : groups.map((g) => (
            <section key={g.date} aria-label={formatDate(g.date)}>
              <h3 className="small muted" style={{ margin: '12px 0 4px' }}>{formatDate(g.date)}{g.overdue ? ' · overdue' : g.date === today ? ' · today' : ''}</h3>
              <ul className="item-list">
                {g.items.map((i) => (
                  <li key={i.key} className="item item-stack">
                    <span className="item-top">
                      <span className="item-title">{i.name}</span>
                      <span className="amt">{formatPeso(i.remaining)}</span>
                    </span>
                    <span className="item-meta">
                      {KIND_LABEL[i.kind]}{i.minimumDue ? ` · minimum ${formatPeso(i.minimumDue)}` : ''}{i.paid > 0 ? ` · ${formatPeso(i.paid)} paid so far` : ''}
                    </span>
                    <span className="item-tags"><DueBadge item={i} /></span>
                    <span className="item-actions">
                      <Button size="sm" variant="ghost" onClick={() => setPaying(i)}><Wallet size={14} /> Record payment</Button>
                    </span>
                    {i.payments.length > 0 && (
                      <details className="small">
                        <summary>Payments ({i.payments.length})</summary>
                        <ul className="item-list">
                          {[...i.payments].sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => (
                            <li key={t.id} className="item-meta">{formatDate(t.date)} · {formatPeso(Math.abs(t.amount))}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {items.some((i) => !i.dueDate && i.remaining > 0) && (
            <>
              <h3 className="small muted" style={{ margin: '12px 0 4px' }}>No due date set</h3>
              <ul className="item-list">
                {items.filter((i) => !i.dueDate && i.remaining > 0).map((i) => (
                  <li key={i.key} className="item item-stack">
                    <span className="item-top"><span className="item-title">{i.name}</span><span className="amt">{formatPeso(i.remaining)}</span></span>
                    <span className="item-meta">{KIND_LABEL[i.kind]} · add a due day to see it on the calendar</span>
                    <span className="item-actions"><Button size="sm" variant="ghost" onClick={() => setPaying(i)}><Wallet size={14} /> Record payment</Button></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      <Card title="What you still owe, by type" className="mb">
        <ul className="item-list">
          {KINDS.map((k) => (
            <li key={k} className="item item-stack">
              <span className="item-top">
                <span className="item-title">{KIND_LABEL[k]}</span>
                <span className="amt">{formatPeso(summary.byKind[k].amount)}</span>
              </span>
              <span className="item-meta">{summary.byKind[k].count} due{summary.byKind[k].count === 1 ? '' : 's'} still to pay</span>
              <span className="item-actions"><Link className="btn ghost sm" to={MANAGE[k].to}>{MANAGE[k].label}</Link></span>
            </li>
          ))}
        </ul>
      </Card>

      {paying && (
        <RecordDueModal item={paying} accounts={accounts}
          onClose={() => setPaying(null)}
          onSaved={(msg) => { setPaying(null); toast.push(msg, 'good') }} />
      )}
    </>
  )
}
