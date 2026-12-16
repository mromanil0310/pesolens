// ledger.js — the ONE place PesoLens turns transactions into balances and totals.
//
// Rules this file enforces (see PROGRESS.md "Accounting assumptions"):
//   • The transaction list is the source of truth. A balance is DERIVED — opening balance plus the posted
//     transactions — and is never stored or mutated. To change a balance, post a transaction.
//   • Money is signed integer centavos (+ in, − out). Nothing here ever touches a float or a peso string.
//   • An asset account (cash, e-wallet, savings, checking, other) holds money you HAVE:
//         balance = opening + Σ amount
//   • A liability account (credit card, loan) holds money you OWE:
//         balance = opening − Σ amount
//     so a purchase (negative amount) raises what is owed and a payment (positive) lowers it.
//   • Reconciliation identity: net worth = Σ signed openings (assets +, liabilities −) + Σ every transaction
//     amount. The migration gate compares snapshots built from these same functions.
//
// Pure and framework-free: no Dexie, no React. Every page, report and insight imports from here, so a figure
// can never disagree with another page because it was computed a second way.

export const LIABILITY_TYPES = ['credit', 'loan']

/** True for accounts that hold money owed (credit cards, loans). */
export function isLiability(type) {
  return LIABILITY_TYPES.includes(type)
}

/**
 * One account's balance: for an asset, what it holds; for a liability, what is owed.
 * `txns` must be that account's transactions only (use groupByAccount to split a full list).
 */
export function accountBalance(account, txns) {
  let net = 0
  for (const t of txns || []) net += t.amount || 0
  const opening = account.openingBalance || 0
  return isLiability(account.type) ? opening - net : opening + net
}

/**
 * The opening balance that makes `accountBalance` come out to `desired`, given the account's transactions —
 * the exact inverse of accountBalance, so the sign convention lives in one place. (Today this recalibrates a
 * card's "amount owed"; Slice 4 replaces that with an adjusting entry, so history is never rewritten.)
 */
export function openingBalanceFor(account, txns, desired) {
  let net = 0
  for (const t of txns || []) net += t.amount || 0
  return isLiability(account.type) ? desired + net : desired - net
}

/** Map of accountId → that account's transactions, in input order. */
export function groupByAccount(txns) {
  const map = new Map()
  for (const t of txns || []) {
    if (!map.has(t.accountId)) map.set(t.accountId, [])
    map.get(t.accountId).push(t)
  }
  return map
}

function upTo(txns, asOf) {
  if (!asOf) return txns || []
  return (txns || []).filter((t) => !(t.date > asOf))
}

/**
 * Map of accountId → derived balance, for EVERY account (archived too, so no money is ever hidden).
 * `asOf` (an ISO date) counts only transactions dated on or before that day.
 */
export function balances(accounts, txns, { asOf } = {}) {
  const grouped = groupByAccount(upTo(txns, asOf))
  const out = new Map()
  for (const a of accounts || []) out.set(a.id, accountBalance(a, grouped.get(a.id) || []))
  return out
}

function sumBalances(accounts, txns, asOf, keep) {
  const b = balances(accounts, txns, { asOf })
  let total = 0
  for (const a of accounts || []) if (keep(a)) total += b.get(a.id)
  return total
}

/** Money held across ALL asset accounts, archived included. */
export function assetTotal(accounts, txns, opts = {}) {
  return sumBalances(accounts, txns, opts.asOf, (a) => !isLiability(a.type))
}

/**
 * Money you can actually use: active (not archived) asset accounts only. Debts are never available money,
 * and nothing expected (receivables) or owed (dues) is mixed in.
 */
export function availableFunds(accounts, txns, opts = {}) {
  return sumBalances(accounts, txns, opts.asOf, (a) => !isLiability(a.type) && !a.archived)
}

/**
 * What is owed across every credit and loan account — a signed sum, so an overpaid card reduces it.
 * Archived debts still count: hiding an account must never make a debt disappear.
 */
export function liabilityTotal(accounts, txns, opts = {}) {
  return sumBalances(accounts, txns, opts.asOf, (a) => isLiability(a.type))
}

/** Assets minus liabilities. */
export function netWorth(accounts, txns, opts = {}) {
  return assetTotal(accounts, txns, opts) - liabilityTotal(accounts, txns, opts)
}

/**
 * Credit cards that currently owe something. Each card is clamped at zero, so an overpaid card is not
 * "owed" and does not offset another card. Returns { count, total (centavos), cards: [{ account, owed }] }.
 */
export function cardsOwing(accounts, txns, opts = {}) {
  const b = balances(accounts, txns, { asOf: opts.asOf })
  const cards = []
  let total = 0
  for (const account of accounts || []) {
    if (account.type !== 'credit') continue
    const owed = Math.max(0, b.get(account.id))
    if (owed > 0) { cards.push({ account, owed }); total += owed }
  }
  return { count: cards.length, total, cards }
}

// ---- Snapshots: the migration gate ------------------------------------------

/**
 * A plain-JSON picture of the books: every account's balance, the headline totals, and how many
 * transactions there are and what they sum to. Taken before and after a migration and compared.
 */
export function ledgerSnapshot(accounts, txns, opts = {}) {
  const b = balances(accounts, txns, { asOf: opts.asOf })
  const counted = upTo(txns, opts.asOf)
  const out = {
    balances: {},
    available: availableFunds(accounts, txns, opts),
    liabilities: liabilityTotal(accounts, txns, opts),
    netWorth: netWorth(accounts, txns, opts),
    txnCount: counted.length,
    txnTotal: counted.reduce((s, t) => s + (t.amount || 0), 0),
  }
  for (const [id, value] of b) out.balances[id] = value
  return out
}

/**
 * Compare two snapshots. `ok` is true only when nothing differs. Each difference names what changed
 * ('balance' with an accountId, or a headline figure) and both values, so a failed gate can be reported.
 */
export function compareSnapshots(before, after) {
  const differences = []
  const ids = new Set([...Object.keys(before.balances), ...Object.keys(after.balances)])
  for (const key of ids) {
    if (before.balances[key] !== after.balances[key]) {
      differences.push({ what: 'balance', accountId: Number(key), before: before.balances[key], after: after.balances[key] })
    }
  }
  for (const what of ['available', 'liabilities', 'netWorth', 'txnCount', 'txnTotal']) {
    if (before[what] !== after[what]) differences.push({ what, before: before[what], after: after[what] })
  }
  return { ok: differences.length === 0, differences }
}
