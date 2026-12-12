import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from 'recharts'
import {
  TrendingUp, TrendingDown, Wallet, PiggyBank, ArrowRight, Upload, Sparkles, ArrowLeftRight, Lightbulb,
} from 'lucide-react'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, categoryHex } from '../state/store.jsx'
import { accountBalance, isLiability } from '../db/db.js'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, inMonth, spendingByCategory,
  monthlyTrend, availableMonths, buildInsights,
} from '../lib/analytics.js'
import { findTransferCandidates } from '../lib/transfers.js'
import { formatPeso, formatPesoCompact } from '../lib/money.js'
import { formatDate, currentMonthKey, formatMonth, addMonths } from '../lib/format.js'
import { Card, Button, EmptyState, Spinner, CatDot, Badge } from '../components/ui.jsx'
import { categoryColor } from '../state/store.jsx'
import OnboardingTour from '../components/Onboarding.jsx'

export default function Dashboard() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const subs = useSubscriptions()
  const policies = useInsurancePolicies()
  const loans = useLoans()

  const months = useMemo(() => {
    const m = availableMonths(txns || [])
    const cur = currentMonthKey()
    if (!m.includes(cur)) m.unshift(cur)
    return m
  }, [txns])
  const [month, setMonth] = useState(null)
  const activeMonth = month || months[0] || currentMonthKey()
  const prevMonth = addMonths(activeMonth, -1)

  const txnsByAccount = useMemo(() => {
    const map = new Map()
    for (const t of txns || []) {
      if (!map.has(t.accountId)) map.set(t.accountId, [])
      map.get(t.accountId).push(t)
    }
    return map
  }, [txns])

  if (accounts === null || txns === null) return <Spinner />

  const hasData = txns.length > 0
  const monthTx = inMonth(txns, activeMonth)
  const prevTx = inMonth(txns, prevMonth)

  const income = totalIncome(monthTx)
  const expenses = totalExpenses(monthTx)
  const net = netCashFlow(monthTx)
  const rate = savingsRate(monthTx)
  const prevExpenses = totalExpenses(prevTx)

  const available = accounts
    .filter((a) => !isLiability(a.type))
    .reduce((s, a) => s + accountBalance(a, txnsByAccount.get(a.id) || []), 0)

  const byCategory = spendingByCategory(monthTx).slice(0, 8)
  const trend = monthlyTrend(txns, activeMonth, 6)
  const insights = buildInsights(txns, activeMonth, prevMonth, subs || [], { policies: policies || [], loans: loans || [], accounts, txns, month: activeMonth })
  const recent = txns.slice(0, 6)
  const transferCount = findTransferCandidates(txns, { dayTolerance: 2 }).length

  const expenseDelta = prevExpenses > 0 ? Math.round(((expenses - prevExpenses) / prevExpenses) * 100) : null

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Dashboard</h1>
          <p>Your money at a glance — {formatMonth(activeMonth)}.</p>
        </div>
        {hasData && months.length > 0 && (
          <select style={{ width: 'auto' }} value={activeMonth} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
          </select>
        )}
      </div>

      {!hasData ? (
        <FirstRun hasAccounts={accounts.length > 0} />
      ) : (
        <>
          {transferCount > 0 && (
            <div className="banner info mb">
              <ArrowLeftRight size={18} />
              <span>We spotted {transferCount} possible transfer{transferCount === 1 ? '' : 's'} between your accounts.{' '}
                <Link to="/transactions">Reconcile them</Link> so they aren't counted as spending.</span>
            </div>
          )}

          {/* Stat tiles */}
          <div className="grid cols-4 mb">
            <div className="card stat"><span className="label"><TrendingUp size={15} color="var(--good)" /> Money In</span><span className="value pos">{formatPeso(income)}</span></div>
            <div className="card stat"><span className="label"><TrendingDown size={15} color="var(--warn)" /> Money Out</span>
              <span className="value">{formatPeso(expenses)}</span>
              {expenseDelta !== null && <span className={`delta ${expenseDelta > 0 ? 'up' : 'down'}`}>{expenseDelta > 0 ? '▲' : '▼'} {Math.abs(expenseDelta)}% vs last month</span>}
            </div>
            <div className="card stat"><span className="label"><Wallet size={15} /> Net this month</span><span className={`value ${net >= 0 ? 'pos' : 'neg'}`}>{formatPeso(net, { sign: true })}</span></div>
            <div className="card stat"><span className="label"><PiggyBank size={15} /> Available balance</span><span className="value">{formatPeso(available)}</span>
              <span className="delta" style={{ color: 'var(--muted)' }}>Savings rate {rate}%</span>
            </div>
          </div>

          <div className="grid cols-2 mb">
            {/* Spending by category */}
            <Card title="Where your money went" action={<Link className="small" to="/reports">Details</Link>}>
              {byCategory.length === 0 ? (
                <EmptyState title="No spending this month" />
              ) : (
                <div className="row" style={{ gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ width: 170, height: 170, flex: 'none' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={byCategory} dataKey="amount" nameKey="category" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={2}>
                          {byCategory.map((d) => <Cell key={d.category} fill={categoryHex(d.category)} />)}
                        </Pie>
                        <Tooltip formatter={(v) => formatPeso(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    {byCategory.map((d) => (
                      <div key={d.category} className="row between" style={{ padding: '5px 0' }}>
                        <span className="row small" style={{ gap: 8 }}><CatDot color={categoryColor(d.category)} />{d.category}</span>
                        <span className="small nowrap" style={{ fontWeight: 600 }}>{formatPeso(d.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            {/* Monthly trend */}
            <Card title="Money In vs Money Out (6 months)">
              <div style={{ width: '100%', height: 210 }}>
                <ResponsiveContainer>
                  <BarChart data={trend} margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                    <XAxis dataKey="month" tickFormatter={(m) => formatMonth(m).slice(0, 3)} fontSize={11} stroke="var(--muted)" />
                    <YAxis tickFormatter={(v) => formatPesoCompact(v)} fontSize={11} stroke="var(--muted)" width={54} />
                    <Tooltip formatter={(v) => formatPeso(v)} labelFormatter={formatMonth} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="income" name="Money In" fill="#16a394" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expenses" name="Money Out" fill="#1d4e7a" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid cols-2">
            {/* Recent transactions */}
            <Card title="Recent activity" action={<Link className="small" to="/transactions">See all</Link>}>
              {recent.map((t) => (
                <div key={t.id} className="row between" style={{ padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                  <div>
                    <div style={{ fontWeight: 550, fontSize: 14 }}>{t.description}</div>
                    <div className="small muted">{formatDate(t.date)} · {t.type === 'transfer' ? 'Transfer' : t.category}</div>
                  </div>
                  <span className={`amt ${t.amount > 0 ? 'in' : 'out'}`}>{formatPeso(t.amount, { sign: true })}</span>
                </div>
              ))}
            </Card>

            {/* Insights */}
            <Card title={<span className="row" style={{ gap: 7 }}><Lightbulb size={16} color="var(--chart-3)" /> Helpful insights</span>}>
              {insights.length === 0 ? (
                <p className="muted small">Import more transactions to unlock insights about your spending.</p>
              ) : (
                insights.map((ins, i) => (
                  <div key={i} className={`insight ${ins.tone}`}><span className="dot" />{ins.text}</div>
                ))
              )}
            </Card>
          </div>
        </>
      )}
    </>
  )
}

function FirstRun({ hasAccounts }) {
  const [showTour, setShowTour] = useState(false)
  return (
    <>
      <Card className="pad-lg">
        <EmptyState icon={<Sparkles size={26} />} title="Welcome to PesoLens 👋">
          Let's get your money in one place. It takes three quick steps — and everything stays on your device.
        </EmptyState>
        <div className="grid cols-3">
          <Step n={1} title="Add your accounts" done={hasAccounts} to="/accounts" cta="Add account">
            GCash, Maya, your bank, cash — wherever your money is.
          </Step>
          <Step n={2} title="Import a statement" to="/receipts?tab=statements" cta="Import now">
            Bring in your transactions from a CSV, Excel or PDF export.
          </Step>
          <Step n={3} title="See where it goes" to="/reports" cta="Explore">
            Your spending, budgets and recurring payments, all organized.
          </Step>
        </div>
        <div className="divider" />
        <div className="row between wrap" style={{ gap: 10 }}>
          <Button variant="ghost" onClick={() => setShowTour(true)}>Take a quick tour</Button>
          <span className="small muted">No sign-up needed. You can also load sample data from <Link to="/settings">Settings</Link> to explore first.</span>
        </div>
      </Card>
      {showTour && <OnboardingTour onClose={() => setShowTour(false)} />}
    </>
  )
}

function Step({ n, title, children, to, cta, done }) {
  return (
    <div className="card">
      <div className="row between">
        <Badge tone={done ? 'good' : 'teal'}>{done ? '✓ Done' : `Step ${n}`}</Badge>
      </div>
      <h4 style={{ margin: '10px 0 6px' }}>{title}</h4>
      <p className="small muted" style={{ minHeight: 40 }}>{children}</p>
      <Link to={to}><Button variant="primary" size="sm" block>{cta} <ArrowRight size={14} /></Button></Link>
    </div>
  )
}
