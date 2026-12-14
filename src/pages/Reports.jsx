import { useState, useMemo, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from 'recharts'
import { Download, FileSpreadsheet, BarChart3 } from 'lucide-react'
import { useChartPalette } from '../state/useTheme.js'
import { useAccounts, useTransactions, useSubscriptions, useInsurancePolicies, useLoans, categoryHex, categoryColor } from '../state/store.jsx'
import {
  totalIncome, totalExpenses, netCashFlow, savingsRate, spendingByCategory, spendingByAccount,
  incomeByCategory, monthlyTrend, availableMonths,
} from '../lib/analytics.js'
import { annualizedCost } from '../lib/subscriptions.js'
import { totalDueInMonth, annualCost, INSURANCE_FREQUENCIES } from '../lib/insurance.js'
import { isPaidOff, totalMonthlyDue, remainingAmount } from '../lib/loans.js'
import { creditCardsOwing } from '../lib/budgets.js'
import { accountBalance } from '../db/db.js'
import { formatPeso, formatPesoCompact, toPesos } from '../lib/money.js'
import { formatMonth, currentMonthKey, todayISO } from '../lib/format.js'
import { parseReportRange, rangeMonth, dashboardLink } from '../lib/monthLinks.js'
import { exportRowsCSV, exportReportExcel } from '../lib/exportData.js'
import { Card, Button, Field, EmptyState, Spinner, CatDot, Badge, ChartFrame } from '../components/ui.jsx'
import { summarizeTrend } from '../lib/chartSummary.js'
import { tipStyle, CHART_TEXT } from '../lib/chartStyle.js'


export default function Reports() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const subs = useSubscriptions()
  const palette = useChartPalette()
  const policies = useInsurancePolicies()
  const loans = useLoans()

  const allMonths = useMemo(() => availableMonths(txns || []).reverse(), [txns])
  const defaultFrom = allMonths[0] ? `${allMonths[0]}-01` : `${currentMonthKey()}-01`
  // A range in the address (e.g. from the Dashboard's Details link) sets the page's range, on arrival
  // and whenever the address changes. Editing the date boxes afterwards only changes this page.
  const [params] = useSearchParams()
  const query = params.toString()
  const urlRange = useMemo(() => parseReportRange(`?${query}`), [query])
  const [from, setFrom] = useState(urlRange.from || '')
  const [to, setTo] = useState(urlRange.to || '')
  useEffect(() => { setFrom(urlRange.from || ''); setTo(urlRange.to || '') }, [urlRange])

  const rangeFrom = from || defaultFrom
  const rangeTo = to || todayISO()

  const inRange = useMemo(
    () => (txns || []).filter((t) => t.date >= rangeFrom && t.date <= rangeTo),
    [txns, rangeFrom, rangeTo]
  )

  if (accounts === null || txns === null || policies === null || loans === null) return <Spinner />

  if (txns.length === 0) {
    return (
      <>
        <div className="page-head"><h1>Reports</h1><p>Understand your income, spending and savings over time.</p></div>
        <Card><EmptyState icon={<BarChart3 size={26} />} title="Nothing to report yet">Import some transactions and your reports will appear here.</EmptyState></Card>
      </>
    )
  }

  const income = totalIncome(inRange)
  const expenses = totalExpenses(inRange)
  const net = netCashFlow(inRange)
  const rate = savingsRate(inRange)
  const byCat = spendingByCategory(inRange)
  const byAcct = spendingByAccount(inRange, accounts)
  const byIncome = incomeByCategory(inRange)
  const trend = monthlyTrend(txns, currentMonthKey(), 12)
  const confirmedSubs = (subs || []).filter((s) => s.status === 'confirmed')
  const recurringMonthly = confirmedSubs.reduce((a, s) => a + (s.frequency === 'annual' ? s.amount / 12 : s.frequency === 'weekly' ? s.amount * 4.33 : s.frequency === 'biweekly' ? s.amount * 2.17 : s.amount), 0)
  const recurringAnnual = confirmedSubs.reduce((a, s) => a + annualizedCost(s.amount, s.frequency), 0)

  // Insurance — what is billed this month, and the yearly total.
  const insuranceDue = totalDueInMonth(policies, currentMonthKey())
  const insuranceAnnual = policies.reduce((a, p) => a + annualCost(p.premiumAmount, p.frequency), 0)
  const freqLabel = (f) => (INSURANCE_FREQUENCIES.find(([v]) => v === f) || [f, f])[1]

  // Loans & credit cards — installments plus what the cards currently owe.
  const activeLoans = loans.filter((l) => !isPaidOff(l))
  const cardsOwing = creditCardsOwing(accounts, txns)
  const owingCards = accounts.filter((a) => a.type === 'credit')
    .map((a) => ({ ...a, owed: Math.max(0, accountBalance(a, txns.filter((t) => t.accountId === a.id))) }))
    .filter((a) => a.owed > 0)
  const debtDue = totalMonthlyDue(activeLoans) + cardsOwing.total
  const debtRemaining = activeLoans.reduce((a, l) => a + remainingAmount(l), 0) + cardsOwing.total // same total as the Loans & Cards page

  // Year-to-date
  const year = todayISO().slice(0, 4)
  const ytd = (txns || []).filter((t) => t.date.startsWith(year))

  function exportCSV() {
    const rows = byCat.map((c) => ({ Category: c.category, 'Amount (PHP)': toPesos(c.amount).toFixed(2) }))
    exportRowsCSV(rows, `pesolens-spending-${rangeFrom}_to_${rangeTo}.csv`)
  }
  async function exportExcel() {
    await exportReportExcel([
      { name: 'Summary', rows: [
        { Metric: 'Money In', 'Amount (PHP)': toPesos(income).toFixed(2) },
        { Metric: 'Money Out', 'Amount (PHP)': toPesos(expenses).toFixed(2) },
        { Metric: 'Net cash flow', 'Amount (PHP)': toPesos(net).toFixed(2) },
        { Metric: 'Savings rate (%)', 'Amount (PHP)': rate },
      ] },
      { name: 'By Category', rows: byCat.map((c) => ({ Category: c.category, 'Amount (PHP)': toPesos(c.amount).toFixed(2) })) },
      { name: 'By Account', rows: byAcct.map((a) => ({ Account: a.name, 'Amount (PHP)': toPesos(a.amount).toFixed(2) })) },
      { name: 'Income', rows: byIncome.map((c) => ({ Source: c.category, 'Amount (PHP)': toPesos(c.amount).toFixed(2) })) },
      { name: 'Monthly Trend', rows: trend.map((m) => ({ Month: formatMonth(m.month), 'Money In': toPesos(m.income).toFixed(2), 'Money Out': toPesos(m.expenses).toFixed(2), Net: toPesos(m.net).toFixed(2) })) },
    ], `pesolens-report-${rangeFrom}_to_${rangeTo}.xlsx`)
  }

  const maxCat = byCat[0]?.amount || 1
  // Arrived from the Dashboard for one month and still looking at exactly that month: offer the way back.
  const backMonth = urlRange.from ? rangeMonth(rangeFrom, rangeTo) : null

  return (
    <>
      <div className="page-head row between wrap">
        <div>
          <h1>Reports</h1>
          <p>{rangeFrom} to {rangeTo}</p>
          {backMonth && <Link className="link-btn small" to={dashboardLink(backMonth)}>← Back to Dashboard, {formatMonth(backMonth)}</Link>}
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <Button variant="ghost" onClick={exportCSV}><Download size={16} /> CSV</Button>
          <Button variant="ghost" onClick={exportExcel}><FileSpreadsheet size={16} /> Excel</Button>
        </div>
      </div>

      <Card className="mb">
        <div className="inline-fields" style={{ marginBottom: 0 }}>
          <Field label="From date"><input type="date" value={from || defaultFrom} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To date"><input type="date" value={to || todayISO()} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Card>

      <div className="grid cols-4 mb">
        <div className="card stat"><span className="label">Money In</span><span className="value pos">{formatPeso(income)}</span></div>
        <div className="card stat"><span className="label">Money Out</span><span className="value">{formatPeso(expenses)}</span></div>
        <div className="card stat"><span className="label">Net cash flow</span><span className={`value ${net >= 0 ? 'pos' : 'neg'}`}>{formatPeso(net, { sign: true })}</span></div>
        <div className="card stat"><span className="label">Savings rate</span><span className="value">{rate}%</span></div>
      </div>

      <Card title="Monthly cash-flow trend (12 months)" className="mb">
        <ChartFrame label="Money In, Money Out and net, last 12 months" summary={summarizeTrend(trend, { net: true })} style={{ width: '100%', height: 260 }}>
          <ResponsiveContainer>
            <LineChart data={trend} margin={{ top: 8, right: 10, left: -4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
              <XAxis dataKey="month" tickFormatter={(m) => formatMonth(m).slice(0, 3)} fontSize={CHART_TEXT} stroke="var(--muted)" />
              <YAxis tickFormatter={formatPesoCompact} fontSize={CHART_TEXT} stroke="var(--muted)" width={54} />
              <Tooltip formatter={(v) => formatPeso(v)} labelFormatter={formatMonth} contentStyle={tipStyle} labelStyle={{ color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} />
              <Line type="monotone" dataKey="income" name="Money In" stroke={palette.moneyIn} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="expenses" name="Money Out" stroke={palette.moneyOut} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="net" name="Net" stroke={palette.net} strokeWidth={2} strokeDasharray="4 3" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>
      </Card>

      <div className="grid cols-2 mb">
        <Card title="Spending by category">
          {byCat.length === 0 ? <EmptyState title="No spending in this range" /> : byCat.map((c) => (
            <div key={c.category} style={{ padding: '7px 0' }}>
              <div className="row between small"><span className="row" style={{ gap: 8 }}><CatDot color={categoryColor(c.category)} />{c.category}</span><span className="strong">{formatPeso(c.amount)}</span></div>
              <div className="progress" style={{ marginTop: 5 }}><span style={{ width: `${(c.amount / maxCat) * 100}%`, background: categoryHex(c.category) }} /></div>
            </div>
          ))}
        </Card>

        <div className="grid" style={{ gridTemplateColumns: '1fr', gap: 16, alignContent: 'start' }}>
          <Card title="Spending by account">
            {byAcct.length === 0 ? <p className="muted small">No spending in this range.</p> : byAcct.map((a) => (
              <div key={a.accountId} className="row between" style={{ padding: '6px 0' }}>
                <span className="small">{a.name}</span><span className="small strong">{formatPeso(a.amount)}</span>
              </div>
            ))}
          </Card>
          <Card title="Income sources">
            {byIncome.length === 0 ? <p className="muted small">No income in this range.</p> : byIncome.map((c) => (
              <div key={c.category} className="row between" style={{ padding: '6px 0' }}>
                <span className="small">{c.category}</span><span className="small strong" style={{ color: 'var(--good)' }}>{formatPeso(c.amount)}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>

      <p className="muted small mb">Your recurring payments are shown as of today. They don't change with the dates above.</p>
      <div className="grid cols-2">
        <Card title="Recurring subscription payments">
          {confirmedSubs.length === 0 ? (
            <p className="muted small">No confirmed recurring payments yet. Check the Subscriptions page.</p>
          ) : (
            <>
              <div className="row between mb"><span className="muted small">Monthly cost</span><b>{formatPeso(Math.round(recurringMonthly))}</b></div>
              <div className="row between"><span className="muted small">Per year</span><b>{formatPeso(recurringAnnual)}</b></div>
              <div className="divider" />
              {confirmedSubs.map((s) => (
                <div key={s.id} className="row between small" style={{ padding: '5px 0' }}>
                  <span>{s.name} <Badge>{s.frequency}</Badge></span><span className="strong">{formatPeso(s.amount)}</span>
                </div>
              ))}
            </>
          )}
        </Card>

        <Card title="Recurring insurance payments">
          {policies.length === 0 ? (
            <p className="muted small">No insurance tracked yet. Check the Insurance page.</p>
          ) : (
            <>
              <div className="row between mb"><span className="muted small">Due this month</span><b>{formatPeso(Math.round(insuranceDue))}</b></div>
              <div className="row between"><span className="muted small">Per year</span><b>{formatPeso(Math.round(insuranceAnnual))}</b></div>
              <div className="divider" />
              {policies.map((p) => (
                <div key={p.id} className="row between small" style={{ padding: '5px 0' }}>
                  <span>{p.name} <Badge>{freqLabel(p.frequency)}</Badge></span><span className="strong">{formatPeso(p.premiumAmount)}</span>
                </div>
              ))}
            </>
          )}
        </Card>

        <Card title="Recurring loan & card payments">
          {activeLoans.length === 0 && owingCards.length === 0 ? (
            <p className="muted small">No loans or credit-card balances right now. Check the Loans &amp; Cards page.</p>
          ) : (
            <>
              <div className="row between mb"><span className="muted small">Loan payments + card balances</span><b>{formatPeso(Math.round(debtDue))}</b></div>
              <div className="row between"><span className="muted small">Total remaining</span><b>{formatPeso(Math.round(debtRemaining))}</b></div>
              <div className="divider" />
              {activeLoans.map((l) => (
                <div key={`loan-${l.id}`} className="row between small" style={{ padding: '5px 0' }}>
                  <span>{l.name} <Badge>monthly</Badge></span><span className="strong">{formatPeso(l.monthlyDue)}</span>
                </div>
              ))}
              {owingCards.map((c) => (
                <div key={`card-${c.id}`} className="row between small" style={{ padding: '5px 0' }}>
                  <span>{c.name} <Badge>credit card</Badge></span><span className="strong">{formatPeso(c.owed)}</span>
                </div>
              ))}
            </>
          )}
        </Card>

        <Card title={`Year-to-date (${year})`}>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted small">Money In</span><b style={{ color: 'var(--good)' }}>{formatPeso(totalIncome(ytd))}</b></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted small">Money Out</span><b>{formatPeso(totalExpenses(ytd))}</b></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted small">Net saved</span><b className={netCashFlow(ytd) >= 0 ? '' : ''} style={{ color: netCashFlow(ytd) >= 0 ? 'var(--good)' : 'var(--danger)' }}>{formatPeso(netCashFlow(ytd), { sign: true })}</b></div>
          <div className="row between" style={{ padding: '6px 0' }}><span className="muted small">Savings rate</span><b>{savingsRate(ytd)}%</b></div>
          <div className="divider" />
          <p className="small muted">These figures exclude transfers between your own accounts, so money isn't double-counted.</p>
        </Card>
      </div>
    </>
  )
}
