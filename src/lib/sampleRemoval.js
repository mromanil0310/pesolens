// sampleRemoval.js — PURE: decide what "Remove sample data" takes away.
//
// Demo rows are flagged isSample, but anything recorded while exploring is not: a payment on a demo bill, a fare typed
// into the demo Cash account. Those used to survive with their account gone. Everything recorded on a demo account or
// toward a demo bill is now part of the demo, and the dialog says how many of the user's own entries that includes.

import { isManualTransferGroup } from './transfers.js'

const demoIds = (rows) => new Set((rows || []).filter((r) => r.isSample).map((r) => r.id))

export function planSampleRemoval({ accounts, transactions, subscriptions, policies, loans, receivables }) {
  const demo = {
    accounts: demoIds(accounts), subscriptions: demoIds(subscriptions), policies: demoIds(policies),
    loans: demoIds(loans), receivables: demoIds(receivables),
  }
  const isDemo = (t) => !!t.isSample || demo.accounts.has(t.accountId) || demo.subscriptions.has(t.subscriptionId) ||
    demo.policies.has(t.insuranceId) || demo.loans.has(t.loanId) || demo.receivables.has(t.receivableId)

  const touched = new Set((transactions || []).filter((t) => t.transferGroupId && isDemo(t)).map((t) => t.transferGroupId))
  const gone = []
  const unpair = []
  for (const t of transactions || []) {
    // A transfer PesoLens wrote itself is one movement of money: both sides go. Rows the user imported and only
    // matched afterwards are real history, so the one that is not demo stays and stops being a transfer.
    if (isDemo(t) || (touched.has(t.transferGroupId) && isManualTransferGroup(t.transferGroupId))) gone.push(t)
    else if (touched.has(t.transferGroupId)) unpair.push(t)
  }

  // Counted as the user would: a card payment or transfer they recorded is one entry, not two rows.
  const added = gone.filter((t) => !t.isSample)
  const userEntries = new Set(added.map((t) => t.transferGroupId || t.id)).size
  const realLoans = new Set((loans || []).filter((l) => !l.isSample).map((l) => l.id))
  const loanPayments = added.filter((t) => realLoans.has(t.loanId)).length

  // The user's own bills and receivables stay; they just no longer point at an account that is leaving.
  const onDemoAccount = (rows) => (rows || []).filter((r) => !r.isSample && demo.accounts.has(r.accountId)).map((r) => r.id)
  return {
    deleteIds: gone.map((t) => t.id),
    unpair,
    unlink: {
      subscriptions: onDemoAccount(subscriptions), insurancePolicies: onDemoAccount(policies),
      loans: onDemoAccount(loans), receivables: onDemoAccount(receivables),
    },
    userEntries,
    loanPayments,
  }
}

export function sampleRemovalMessage({ userEntries, loanPayments }) {
  const base = 'This removes the demo accounts, bills and transactions.'
  if (!userEntries) return `${base} Your own records stay.`
  const added = `It also removes ${userEntries} ${userEntries === 1 ? 'entry' : 'entries'} you added on a demo account or paid toward a demo bill.`
  const loan = loanPayments
    ? ` ${loanPayments} of them ${loanPayments === 1 ? 'is a payment' : 'are payments'} on your own loan, so it will show fewer installments paid.`
    : ''
  return `${base} ${added}${loan} Everything else of yours stays.`
}
