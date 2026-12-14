// subscriptions.js — detect recurring payments from transaction history.
// A recurring payment shows up as several money-out transactions with a similar
// merchant/description, similar amount, at a regular interval. Detected items
// are only SUGGESTIONS until the user confirms them, so we avoid flagging every
// repeated merchant (e.g. daily coffee) as a subscription.

import { daysBetween, addDaysISO, addMonthsISO, addYearsISO, todayISO } from './format.js'
import { dueStatus, sumPaid } from './dueStatus.js'

/** Reduce a description to a stable merchant key for grouping. */
export function merchantKey(description) {
  return String(description || '')
    .toLowerCase()
    .replace(/ref(erence)?\s*(no\.?|#)?\s*\S+/gi, ' ') // drop reference codes
    .split(/\s+/)
    // Keep only alphabetic words: tokens containing a digit (card masks, ref
    // numbers, amounts) and single stray characters are noise for grouping.
    .filter((w) => w && !/\d/.test(w) && w.replace(/[^a-z]/g, '').length > 1)
    .map((w) => w.replace(/[^a-z]/g, ''))
    .filter(Boolean)
    .slice(0, 3) // first few words usually identify the merchant
    .join(' ')
    .trim()
}

const DAY = 1

function classifyInterval(avgDays) {
  if (avgDays >= 6 && avgDays <= 8) return { frequency: 'weekly', period: 7 }
  if (avgDays >= 13 && avgDays <= 16) return { frequency: 'biweekly', period: 14 }
  if (avgDays >= 27 && avgDays <= 34) return { frequency: 'monthly', period: 30 }
  if (avgDays >= 350 && avgDays <= 380) return { frequency: 'annual', period: 365 }
  return null
}

/**
 * Detect recurring payments.
 * @param {Array} txns transactions (money-out expected; we filter to amount<0)
 * @returns {Array} suggestions: {name, merchantKey, amount, frequency, nextDate, count, accountId, category, lastDate}
 */
export function detectSubscriptions(txns) {
  const expenses = txns.filter((t) => t.amount < 0 && t.type !== 'transfer')
  const groups = new Map()
  for (const t of expenses) {
    const key = merchantKey(t.originalDescription || t.description)
    if (!key || key.length < 3) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }

  const suggestions = []
  for (const [key, list] of groups) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))

    // Group by similar amount (within 10%). A real subscription charges a
    // consistent amount; variable spending at the same merchant does not.
    const byAmount = clusterByAmount(sorted)
    for (const cluster of byAmount) {
      if (cluster.length < 3) continue // need at least 3 to call it recurring
      const gaps = []
      for (let i = 1; i < cluster.length; i++) {
        gaps.push(daysBetween(cluster[i - 1].date, cluster[i].date))
      }
      const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length
      // Reject irregular intervals (high variance relative to mean).
      const variance = gaps.reduce((a, g) => a + (g - avg) ** 2, 0) / gaps.length
      const stddev = Math.sqrt(variance)
      if (avg > 0 && stddev / avg > 0.4) continue

      const cls = classifyInterval(avg)
      if (!cls) continue

      const last = cluster[cluster.length - 1]
      const amount = Math.round(
        cluster.reduce((a, t) => a + Math.abs(t.amount), 0) / cluster.length
      )
      suggestions.push({
        name: titleCase(last.merchant || last.originalDescription || last.description || key),
        merchantKey: key,
        amount, // positive centavos per charge
        frequency: cls.frequency,
        nextDate: estimateNext(last.date, cls),
        count: cluster.length,
        accountId: last.accountId,
        category: last.category,
        lastDate: last.date,
      })
    }
  }
  return suggestions.sort((a, b) => b.amount - a.amount)
}

function clusterByAmount(list) {
  const clusters = []
  for (const t of list) {
    const amt = Math.abs(t.amount)
    let placed = false
    for (const c of clusters) {
      const ref = Math.abs(c[0].amount)
      if (ref > 0 && Math.abs(amt - ref) / ref <= 0.1) {
        c.push(t)
        placed = true
        break
      }
    }
    if (!placed) clusters.push([t])
  }
  return clusters
}

export function estimateNext(lastDate, cls) {
  // All arithmetic is UTC date-only (see format.js) so a Philippine-time (UTC+8)
  // local midnight never rolls the result back a day, and month/leap-year
  // overflow is clamped to the last valid day instead of producing 2026-02-31.
  if (cls.frequency === 'monthly') return addMonthsISO(lastDate, 1)
  if (cls.frequency === 'quarterly') return addMonthsISO(lastDate, 3)
  if (cls.frequency === 'semiannual') return addMonthsISO(lastDate, 6)
  if (cls.frequency === 'annual') return addYearsISO(lastDate, 1)
  return addDaysISO(lastDate, cls.period) // weekly / biweekly
}

/** Annualized cost of a subscription in centavos. */
export function annualizedCost(amount, frequency) {
  switch (frequency) {
    case 'weekly': return amount * 52
    case 'biweekly': return amount * 26
    case 'monthly': return amount * 12
    case 'quarterly': return amount * 4
    case 'semiannual': return amount * 2
    case 'annual': return amount
    default: return amount * 12
  }
}

/** Monthly-equivalent cost of a single subscription, in centavos. */
export function monthlyCost(amount, frequency) {
  switch (frequency) {
    case 'weekly': return amount * 4.33
    case 'biweekly': return amount * 2.17
    case 'quarterly': return amount / 3
    case 'semiannual': return amount / 6
    case 'annual': return amount / 12
    default: return amount // monthly
  }
}

/** Total monthly-equivalent cost across confirmed subscriptions, in centavos. */
export function totalMonthlyCost(subscriptions) {
  return (subscriptions || []).reduce((a, s) => a + monthlyCost(s.amount, s.frequency), 0)
}

const SUB_PERIOD = { weekly: 7, biweekly: 14 }

/**
 * Finds the subscription's most recent real payment and treats the current
 * cycle as paid when that payment still covers one full billing period from
 * today. This looks at ALL matching transactions, not just ones near the
 * stored `nextDate` — that field is set once when a subscription is
 * confirmed and never refreshed, so a subscription charged steadily every
 * month (paid on, say, the 6th) stays correctly "Paid" even though
 * `nextDate` still points at whichever future charge it was first estimated
 * at. A payment counts if it was recorded against this subscription (the
 * `subscriptionId` set by "Record payment"), whatever its amount, or if its
 * description and amount match the merchant it was detected from. Category is
 * deliberately not used: it can't tell two subscriptions apart.
 */
export function subscriptionDue(sub, txns, { amountTolerance = 0.15, today = todayISO() } = {}) {
  if (!sub?.nextDate) return null
  const withinAmount = (t) => sub.amount <= 0 || Math.abs(Math.abs(t.amount) - sub.amount) / sub.amount <= amountTolerance

  const payments = (txns || []).filter((t) =>
    t.amount < 0 && t.type !== 'transfer' &&
    (t.subscriptionId != null
      ? t.subscriptionId === sub.id
      : withinAmount(t) && merchantKey(t.originalDescription || t.description) === sub.merchantKey)
  )
  if (payments.length > 0) {
    const last = payments.reduce((a, b) => (a.date > b.date ? a : b))

    // A payment recorded against a named due (`dueFor`) is judged by what has been paid toward THAT due: part of
    // it leaves the due part paid, and more payments for the same due add up. A payment recorded before this was
    // tracked has no `dueFor` and keeps its old meaning — it counts as paid, whatever its amount.
    if (last.dueFor && last.subscriptionId === sub.id) {
      const forDue = payments.filter((t) => t.subscriptionId === sub.id && t.dueFor === last.dueFor)
      const s = dueStatus({ dueDate: last.dueFor, amount: sub.amount, paid: sumPaid(forDue) }, today)
      if (s.status !== 'paid') {
        return { dueDate: last.dueFor, status: s.status, transaction: last, amount: sub.amount, paid: s.paid, remaining: s.remaining, payments: forDue }
      }
    }

    const coveredThrough = estimateNext(last.date, { frequency: sub.frequency, period: SUB_PERIOD[sub.frequency] })
    // dueDate is the actual payment date here, not the projected next due —
    // "Paid" should read as when it was paid, not when it's paid through.
    if (coveredThrough > today) {
      const forDue = last.dueFor ? payments.filter((t) => t.subscriptionId === sub.id && t.dueFor === last.dueFor) : [last]
      return { dueDate: last.date, status: 'paid', transaction: last, amount: sub.amount, paid: sumPaid(forDue), remaining: 0, payments: forDue }
    }
  }

  return {
    dueDate: sub.nextDate,
    status: sub.nextDate < today ? 'overdue' : 'upcoming',
    transaction: null,
    amount: sub.amount, paid: 0, remaining: sub.amount, payments: [],
  }
}

function titleCase(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim()
    .slice(0, 40)
}
