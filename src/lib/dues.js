// dues.js — one list of everything the user OWES on a schedule, across four kinds of obligation, and the totals
// the Financial Dues page and the Dashboard show. Pure and framework-free; money is integer centavos.
//
// It builds on the rules each kind already had (subscriptions.js, insurance.js, loans.js, creditCards.js) and
// judges every one with dueStatus.js, so "overdue", "part paid" and "paid" mean the same thing everywhere.
//
// The principle (spec §2): a due is money the user OWES. It never touches an account balance. Only an actual
// payment transaction reduces it — nothing in here marks a due paid by itself (see src/db/dueService.js).

import { subscriptionDue } from './subscriptions.js'
import { policyDueSchedule } from './insurance.js'
import { loanDue } from './loans.js'
import { cardStatus, cardPaymentsSince } from './creditCards.js'
import { dueStatus, sumPaid } from './dueStatus.js'
import { monthKey, todayISO, addMonthsISO } from './format.js'
import { accountBalance, groupByAccount } from './ledger.js'

export const KIND_SUBSCRIPTION = 'subscription'
export const KIND_INSURANCE = 'insurance'
export const KIND_CARD = 'card'
// A loan the user OWES (a due). Not to be mixed up with a loan the user LENT, which is a receivable
// (src/lib/receivables.js) — the two are labelled differently on screen for exactly that reason.
export const KIND_LOAN = 'loan'

export const KIND_LABEL = {
  [KIND_SUBSCRIPTION]: 'Subscriptions',
  [KIND_INSURANCE]: 'Insurance',
  [KIND_CARD]: 'Credit cards',
  [KIND_LOAN]: 'Loans you owe',
}
export const KINDS = [KIND_SUBSCRIPTION, KIND_INSURANCE, KIND_CARD, KIND_LOAN]

const MONTH_START = (iso) => `${monthKey(iso)}-01`

/**
 * A credit card as a due. Null when nothing is owed on it.
 *  • With a statement on file (statementDate + statementBalance): the due is the statement balance, and real
 *    payments dated on or after the statement date reduce it. A refund is not a payment.
 *  • Without one: the due is what the card owes now; if a real payment already landed this month it reads
 *    paid for now, as the Loans page has always done.
 * `balance` is what the card owes (a positive number), derived by ledger.js — never stored.
 */
export function cardDueItem(card, balance, txns, { today = todayISO() } = {}) {
  if (!(balance > 0)) return null
  const st = cardStatus(balance, txns, card.dueDay, today)
  const base = { key: `card-${card.id}`, kind: KIND_CARD, sourceId: card.id, name: card.name, accountId: card.id, dueDate: st.dueDate || null }

  if (card.statementBalance > 0 && card.statementDate) {
    const payments = cardPaymentsSince(txns, card.statementDate)
    const s = dueStatus({ dueDate: base.dueDate, amount: card.statementBalance, paid: sumPaid(payments) }, today)
    return {
      ...base, amount: card.statementBalance, paid: s.paid, remaining: s.remaining, status: s.status, payments,
      minimumDue: card.minimumDue > 0 ? card.minimumDue : null, statementDate: card.statementDate, owedNow: balance,
    }
  }

  if (st.status === 'paid') {
    const payments = cardPaymentsSince(txns, MONTH_START(today))
    const paid = sumPaid(payments)
    return { ...base, amount: paid, paid, remaining: 0, status: 'paid', payments, minimumDue: null, statementDate: null, owedNow: balance, paidOn: payments.reduce((d, t) => (t.date > d ? t.date : d), '') || null }
  }
  return {
    ...base, amount: balance, paid: 0, remaining: balance, status: st.status === 'overdue' ? 'overdue' : 'upcoming',
    payments: [], minimumDue: null, statementDate: null, owedNow: balance,
  }
}

/**
 * Every due across all four kinds, soonest first.
 * @param {object} input
 *   subscriptions  db.subscriptions rows (only confirmed ones are dues)
 *   policies       db.insurancePolicies rows
 *   loans          db.loans rows (loans the user OWES)
 *   cards          [{ account, balance, txns }] — each credit card with its derived balance and its own rows
 *   txns           every transaction (the payments against subscriptions, insurance and loans are found here)
 * Insurance shows its unpaid dues plus anything due this month; the other kinds show their one current due.
 */
export function buildDueItems({ subscriptions, policies, loans, cards, txns } = {}, { today = todayISO() } = {}) {
  const all = txns || []
  const items = []

  for (const sub of subscriptions || []) {
    if (sub.status !== 'confirmed') continue
    const due = subscriptionDue(sub, all, { today })
    if (!due) continue
    items.push({
      key: `subscription-${sub.id}`, kind: KIND_SUBSCRIPTION, sourceId: sub.id, name: sub.name, accountId: sub.accountId || null,
      dueDate: due.dueDate, amount: due.amount, paid: due.paid, remaining: due.remaining, status: due.status, payments: due.payments,
      frequency: sub.frequency,
    })
  }

  for (const policy of policies || []) {
    for (const d of policyDueSchedule(policy, all, { today })) {
      if (d.status === 'paid' && monthKey(d.dueDate) !== monthKey(today)) continue
      items.push({
        key: `insurance-${policy.id}-${d.dueDate}`, kind: KIND_INSURANCE, sourceId: policy.id, name: policy.name, accountId: policy.accountId || null,
        dueDate: d.dueDate, amount: d.amount, paid: d.paid, remaining: d.remaining, status: d.status, payments: d.payments,
        frequency: policy.frequency,
      })
    }
  }

  for (const loan of loans || []) {
    const due = loanDue(loan, all, { today })
    if (!due) continue
    items.push({
      key: `loan-${loan.id}`, kind: KIND_LOAN, sourceId: loan.id, name: loan.name, accountId: loan.accountId || null,
      dueDate: due.dueDate, amount: due.amount, paid: due.paid, remaining: due.remaining, status: due.status, payments: due.payments,
      lender: loan.lender || '',
    })
  }

  for (const { account, balance, txns: own } of cards || []) {
    const item = cardDueItem(account, balance, own || [], { today })
    if (item) items.push(item)
  }

  // Soonest first; a card with no due day has no date and goes last.
  return items.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.name.localeCompare(b.name))
}

/**
 * The credit cards the Financial Dues figures count: active cards only, each with the balance the ledger derives
 * and its own transactions. Every page that totals what is due builds its cards through here.
 */
export function cardDueInputs(accounts, txns) {
  const byAccount = groupByAccount(txns)
  return (accounts || []).filter((a) => a.type === 'credit' && !a.archived).map((a) => {
    const own = byAccount.get(a.id) || []
    return { account: a, balance: accountBalance(a, own), txns: own }
  })
}

/**
 * Does this due need the user's attention today? "Needs attention" is about THIS MONTH: something still unpaid
 * that is overdue or falls due this month. A due that is paid, or that falls in a later month (an annual
 * subscription in August, next month's premium after this month's was paid), needs nothing yet.
 * A credit card that still owes this month is the exception: it has a balance and not always a date, so unpaid
 * is enough. Pure; judged from the item buildDueItems made, so every page agrees.
 */
export function dueNeedsAttention(item, today = todayISO()) {
  if (!item || !(item.remaining > 0)) return false
  if (item.kind === KIND_CARD) return true
  if (!item.dueDate) return false
  return monthKey(item.dueDate) <= monthKey(today)
}

/**
 * How many subscriptions, policies, loans or cards of one kind need attention: each counted once, however many
 * of its dues are open (a policy with two unpaid premiums is one policy).
 */
export function attentionCount(items, kind, today = todayISO()) {
  const sources = new Set()
  for (const i of items || []) if (i.kind === kind && dueNeedsAttention(i, today)) sources.add(i.sourceId)
  return sources.size
}

/**
 * What is still unpaid this month on loans and credit cards together: the Loans page's "Due this month" plus the
 * Credit Cards page's, from the same code the Financial Dues page uses. Reports and the Dashboard insight say
 * "due this month" with this figure.
 */
export function debtDueThisMonth({ loans, accounts, txns } = {}, { today = todayISO() } = {}) {
  const items = buildDueItems({ loans, cards: cardDueInputs(accounts, txns), txns }, { today })
  return summarizeDues(items, today).thisMonth.remaining
}

const owing = (i) => i.remaining > 0

/**
 * How the "Needs attention" figure reads on every Financial Dues page: "Nothing due" when nothing does, otherwise a
 * count of the page's own thing ("2 loans", "1 policy"). A missing or negative count is nothing.
 */
export function attentionLabel(n, singular, plural = `${singular}s`) {
  return n > 0 ? `${n} ${n === 1 ? singular : plural}` : 'Nothing due'
}

/**
 * When the next one of each kind falls: the earliest date still owed (an overdue one comes first), or null when a kind
 * has nothing owed with a date. Paid and undated dues are left out. Returns { [kind]: { date, overdue } | null }.
 */
export function nextDueByKind(items, today = todayISO()) {
  const next = Object.fromEntries(KINDS.map((k) => [k, null]))
  for (const i of items || []) {
    if (!owing(i) || !i.dueDate || !(i.kind in next)) continue
    if (next[i.kind] === null || i.dueDate < next[i.kind].date) next[i.kind] = { date: i.dueDate, overdue: i.dueDate < today }
  }
  return next
}

/**
 * The last day Financial Dues looks at: the same date next month (Jan 31 gives Feb 28/29). A due months away would
 * only make "Coming up" and the calendar look bigger than what can be acted on, so it waits until it is near.
 */
export function dueHorizon(today = todayISO()) {
  return addMonthsISO(today, 1)
}

/**
 * The dues Financial Dues shows: everything overdue, everything dated up to the horizon (which takes in the whole
 * current month), and anything with no date. Only dues further out are left off. Returns a new list.
 */
export function withinHorizon(items, today = todayISO()) {
  const last = dueHorizon(today)
  return (items || []).filter((i) => !i.dueDate || i.dueDate <= last)
}

/**
 * The totals the Financial Dues page and the Dashboard show.
 *  overdue      still owed, date passed
 *  upcoming     still owed, date not passed yet (or no date)
 *  thisMonth    every due that falls in today's month: the total, what is paid and what is left
 *  outstanding  overdue + what is left of this month's dues — a this-month overdue due is counted once
 *  byKind       what is still owed, by kind of obligation
 * Only the amount STILL OWED counts toward overdue / upcoming / outstanding: a part-paid due contributes its
 * remainder, and a paid due contributes nothing.
 */
export function summarizeDues(items, today = todayISO()) {
  const month = monthKey(today)
  const overdue = { count: 0, amount: 0 }
  const upcoming = { count: 0, amount: 0 }
  const thisMonth = { count: 0, total: 0, paid: 0, remaining: 0 }
  const byKind = Object.fromEntries(KINDS.map((k) => [k, { count: 0, amount: 0 }]))
  let outstanding = 0

  for (const i of items || []) {
    const inMonth = !!i.dueDate && monthKey(i.dueDate) === month
    if (inMonth) { thisMonth.count++; thisMonth.total += i.amount; thisMonth.paid += i.paid; thisMonth.remaining += i.remaining }
    if (!owing(i)) continue
    const isOverdue = !!i.dueDate && i.dueDate < today
    const bucket = isOverdue ? overdue : upcoming
    bucket.count++; bucket.amount += i.remaining
    if (byKind[i.kind]) { byKind[i.kind].count++; byKind[i.kind].amount += i.remaining }
    if (isOverdue || inMonth) outstanding += i.remaining
  }
  return { overdue, upcoming, thisMonth, outstanding, byKind }
}

/**
 * The payment calendar: what is still owed, grouped by day, in date order. Dues in the window are included, and
 * so is anything overdue from before it (flagged) so it is never lost off the front of the calendar.
 */
export function calendarGroups(items, { from, to }) {
  const groups = new Map()
  for (const i of items || []) {
    if (!owing(i) || !i.dueDate) continue
    const overdue = i.status === 'overdue'
    if (!overdue && (i.dueDate < from || i.dueDate > to)) continue
    if (!groups.has(i.dueDate)) groups.set(i.dueDate, { date: i.dueDate, overdue: false, items: [] })
    const g = groups.get(i.dueDate)
    g.items.push(i)
    if (overdue) g.overdue = true
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date))
}
