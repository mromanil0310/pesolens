import BackupNudge from '../components/BackupNudge.jsx'
import { useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from 'recharts'
import {
  TrendingUp, TrendingDown, PiggyBank, ArrowRight, Upload, Sparkles, ArrowLeftRight, Lightbulb, Scale,
} from 'lucide-react'
import { useChartPalette } from '../state/useTheme.js'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, categoryHex } from '../state/store.jsx'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, inMonth, spendingByCategory,
  monthlyTrend, availableMonths, buildInsights, amountTone,
} from '../lib/analytics.js'
import { findTransferCandidates } from '../lib/transfers.js'
import { formatPeso, formatPesoCompact } from '../lib/money.js'
import { movementLabel } from '../lib/receivables.js'
import { formatDate, currentMonthKey, formatMonth, addMonths, monthPhrase, previousMonthLabel } from '../lib/format.js'
import { Card, Button, EmptyState, Spinner, CatDot, Badge, ChartFrame } from '../components/ui.jsx'
import { summarizeCategories, summarizeTrend } from '../lib/chartSummary.js'
import {
  topCategories, DASHBOARD_TOP_CATEGORIES, balanceAsOf, netPositionAsOf, monthActivity, monthEndISO, uncategorizedSpending, categorizeLink,
  spendingTrend, trendLabel,
} from '../lib/dashboardFigures.js'
import { transactionsLink } from '../lib/txnFilters.js'
import { reportsLink, resolveMonth } from '../lib/monthLinks.js'
import { tipStyle, CHART_TEXT } from '../lib/chartStyle.js'
import { categoryColor } from '../state/store.jsx'
import OnboardingTour from '../components/Onboarding.jsx'

/** One amount in the summary strip. It never wraps: the style shrinks it to its box by the length of the text. */
function SummaryFigure({ text, tone = '' }) {
  return <span className="figure"><span className={`value ${tone}`} style={{ '--chars': text.length }}>{text}</span></span>
}

export default function Dashboard() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const subs = useSubscriptions()
  const palette = useChartPalette()
  const policies = useInsurancePolicies()
  const loans = useLoans()

  const months = useMemo(() => {
    const m = availableMonths(txns || [])
    const cur = currentMonthKey()
    if (!m.includes(cur)) m.unshift(cur)
    return m
  }, [txns])
  // The month lives in the address (?month=2026-11), so Details → back returns to the same month.
  const [params, setParams] = useSearchParams()
  const activeMonth = resolveMonth(params.get('month'), months) || months[0] || currentMonthKey()
  const setMonth = (m) => setParams(m === months[0] ? {} : { month: m }, { replace: true })
  const prevMonth = addMonths(activeMonth, -1)

  if (accounts === null || txns === null) return <Spinner />

  const hasData = txns.length > 0
  const monthTx = inMonth(txns, activeMonth)
  const prevTx = inMonth(txns, prevMonth)

  const income = totalIncome(monthTx)
  const expenses = totalExpenses(monthTx)
  const net = netCashFlow(monthTx)
  const rate = savingsRate(monthTx)
  const prevExpenses = totalExpenses(prevTx)

  // Money you hold at the end of the month being viewed (not always "today").
  const available = balanceAsOf(accounts, txns, activeMonth)
  const position = netPositionAsOf(accounts, txns, activeMonth)
  const isCurrentMonth = activeMonth === currentMonthKey()

  // The five biggest categories, and every other peso of Money Out in one "Other" row so the list still adds up.
  const byCategory = topCategories(spendingByCategory(monthTx), DASHBOARD_TOP_CATEGORIES)
  const uncategorized = uncategorizedSpending(monthTx)
  const trend = monthlyTrend(txns, activeMonth, 6)
  const insights = buildInsights(txns, activeMonth, prevMonth, subs || [], { policies: policies || [], loans: loans || [], accounts, txns, month: activeMonth })
  const recent = monthActivity(txns, activeMonth, 6)
  const transferCount = findTransferCandidates(txns, { dayTolerance: 2 }).length

  const spendTrend = spendingTrend(expenses, prevExpenses)

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Dashboard</h1>
          <p>Your money at a glance — {formatMonth(activeMonth)}.</p>
        </div>
        {hasData && (
          <div className="row" style={{ gap: 10 }}>
            {months.length > 0 && (
              <select aria-label="Show month" style={{ width: 'auto' }} value={activeMonth} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
              </select>
            )}
            <Link to="/receipts?tab=statements" className="btn primary"><Upload size={16} /> Import a statement</Link>
          </div>
        )}
      </div>

      {!hasData ? (
        <FirstRun hasAccounts={accounts.length > 0} />
      ) : (
        <>
          <BackupNudge mode="desktop" />

          {transferCount > 0 && (
            <div className="banner info mb">
              <ArrowLeftRight size={18} />
              <span>We spotted {transferCount} possible transfer{transferCount === 1 ? '' : 's'} between your accounts.{' '}
                <Link to="/transactions">Reconcile them</Link> so they aren't counted as spending.</span>
            </div>
          )}

          {/* This month at a glance: the net result leads, the pieces sit beside it */}
          <div className="card summary mb">
            <div className="lead">
              <span className="label">Net {monthPhrase(activeMonth)}</span>
              <SummaryFigure text={formatPeso(net, { sign: true })} tone={net >= 0 ? 'pos' : 'neg'} />
              <span className="note">Savings rate {rate}%</span>
            </div>
            <div>
              <span className="label"><span className="metric-icon in"><TrendingUp size={15} /></span> Money In</span>
              <SummaryFigure text={formatPeso(income)} />
            </div>
            <div>
              <span className="label"><span className="metric-icon out"><TrendingDown size={15} /></span> Money Out</span>
              <SummaryFigure text={formatPeso(expenses)} />
              {spendTrend && <span className={`delta ${spendTrend.direction}`}>{trendLabel(spendTrend, previousMonthLabel(activeMonth))}</span>}
            </div>
            <div>
              <span className="label"><span className="metric-icon"><PiggyBank size={15} /></span> Available balance</span>
              <SummaryFigure text={formatPeso(available)} />
              {!isCurrentMonth && <span className="note">As of {formatDate(monthEndISO(activeMonth))}</span>}
            </div>
            <div>
              <span className="label"><span className="metric-icon"><Scale size={15} /></span> Net position</span>
              <SummaryFigure text={formatPeso(position.net)} tone={position.net < 0 ? 'neg' : ''} />
              <span className="note">{position.owed > 0 ? `After ${formatPeso(position.owed)} owed` : 'Nothing owed'}</span>
            </div>
          </div>

          <div className="grid cols-2 mb">
            {/* Spending by category */}
            <Card title="Where your money went" action={<Link className="small" to={reportsLink(activeMonth)}>Details</Link>}>
              {byCategory.length === 0 ? (
                <EmptyState title={`No spending ${monthPhrase(activeMonth)}`} />
              ) : (
                <div className="row" style={{ gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
                  <ChartFrame label="Spending by category" summary={summarizeCategories(byCategory)} style={{ width: 170, height: 170, flex: 'none', position: 'relative' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={byCategory} dataKey="amount" nameKey="category" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={2}>
                          {byCategory.map((d) => <Cell key={d.category} fill={d.isOther ? palette.neutral : categoryHex(d.category)} />)}
                        </Pie>
                        <Tooltip formatter={(v) => formatPeso(v)} contentStyle={tipStyle} itemStyle={{ color: 'var(--ink)' }} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-total" aria-hidden="true">
                      <span className="small muted">Money Out</span>
                      <b>{formatPeso(expenses, { decimals: 0 })}</b>
                    </div>
                  </ChartFrame>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    {byCategory.map((d) => (
                      <div key={d.category} className="cat-row">
                        <span className="row small wrap" style={{ gap: '2px 8px' }}>
                          <CatDot color={d.isOther ? palette.neutral : categoryColor(d.category)} />{d.category}
                          {d.isOther && <span className="muted">({d.count} more)</span>}
                          {d.category === 'Uncategorized' && uncategorized.count > 0 && (
                            <Link className="link-btn" to={categorizeLink(activeMonth)}
                              aria-label={`Categorize ${uncategorized.count} uncategorized ${uncategorized.count === 1 ? 'transaction' : 'transactions'} in ${formatMonth(activeMonth)}`}>
                              Categorize {uncategorized.count}
                            </Link>
                          )}
                        </span>
                        <span className="small nowrap strong">{formatPeso(d.amount)}</span>
                        <div className="share"><span style={{ width: `${expenses > 0 ? Math.min(100, (d.amount / expenses) * 100) : 0}%`, background: d.isOther ? palette.neutral : categoryHex(d.category) }} /></div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            {/* Monthly trend */}
            <Card title="Money In vs Money Out (6 months)">
              <ChartFrame label="Money In versus Money Out, last 6 months" summary={summarizeTrend(trend)} style={{ width: '100%', height: 210 }}>
                <ResponsiveContainer>
                  <BarChart data={trend} margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                    <XAxis dataKey="month" tickFormatter={(m) => formatMonth(m).slice(0, 3)} fontSize={CHART_TEXT} stroke="var(--muted)" />
                    <YAxis tickFormatter={(v) => formatPesoCompact(v)} fontSize={CHART_TEXT} stroke="var(--muted)" width={54} />
                    <Tooltip formatter={(v) => formatPeso(v)} labelFormatter={formatMonth} contentStyle={tipStyle} labelStyle={{ color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} cursor={{ fill: 'var(--surface-2)' }} />
                    <Legend wrapperStyle={{ fontSize: CHART_TEXT }} />
                    <Bar dataKey="income" name="Money In" fill={palette.moneyIn} radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expenses" name="Money Out" fill={palette.moneyOut} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartFrame>
            </Card>
          </div>

          <div className="grid cols-2">
            {/* Recent transactions */}
            <Card title={isCurrentMonth ? 'Recent activity' : `Activity in ${formatMonth(activeMonth)}`}
              action={<Link className="small" to={transactionsLink({ from: `${activeMonth}-01`, to: monthEndISO(activeMonth) })}>See all</Link>}>
              {recent.length === 0 && <EmptyState title={`No activity in ${formatMonth(activeMonth)}`} />}
              {recent.map((t) => (
                <div key={t.id} className="tx-row">
                  <div>
                    <div className="row-title t-ui">{t.description}</div>
                    <div className="small muted">{formatDate(t.date)} · {t.type === 'transfer' ? (movementLabel(t) || 'Transfer') : t.category}</div>
                  </div>
                  <span className={`amt ${amountTone(t)}`}>{formatPeso(t.amount, { sign: true })}</span>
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
      <Link to={to} className="btn primary sm block">{cta} <ArrowRight size={14} /></Link>
    </div>
  )
}
