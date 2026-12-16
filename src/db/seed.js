// seed.js — optional demonstration data representing a typical Filipino
// professional. Every record is flagged isSample:1 so it can be removed
// completely and is never mixed with real imported data.

import { db, createAccount, setMeta, dedupeHash } from './db.js'
import { todayISO, addMonths } from '../lib/format.js'
import { suggestCategory, looksLikeTransfer, deriveType } from '../lib/categorize.js'
import { createLoanReceivable, collectLoan, createExpectedIncome } from './receivableService.js'

const peso = (n) => Math.round(n * 100) // pesos -> centavos

function dateOf(monthKey, day) {
  const [y, m] = monthKey.split('-')
  return `${y}-${m}-${String(day).padStart(2, '0')}`
}

export async function loadSampleData({ today = todayISO() } = {}) {
  // Three months ending with the current month. Nothing is dated after today: money that has not moved yet
  // would be counted in this month's totals and balances.
  const m0 = today.slice(0, 7)
  const m1 = addMonths(m0, -1)
  const m2 = addMonths(m0, -2)
  const months = [m2, m1, m0]

  // --- Accounts ---
  const gcash = await createAccount({ name: 'GCash', institution: 'GCash', type: 'ewallet', openingBalance: peso(1500), isSample: true })
  const maya = await createAccount({ name: 'Maya', institution: 'Maya', type: 'ewallet', openingBalance: peso(800), isSample: true })
  const bdo = await createAccount({ name: 'BDO Savings', institution: 'BDO', type: 'savings', openingBalance: peso(42000), isSample: true })
  const bpi = await createAccount({ name: 'BPI Savings', institution: 'BPI', type: 'savings', openingBalance: peso(85000), isSample: true })
  const cash = await createAccount({ name: 'Cash', institution: '', type: 'cash', openingBalance: peso(2000), isSample: true })
  const card = await createAccount({ name: 'BPI Credit Card', institution: 'BPI', type: 'credit', openingBalance: peso(0), dueDay: 28, isSample: true })

  const txns = []
  let transferSeq = 1
  const add = (accountId, month, day, desc, pesosAmount, opts = {}) => {
    const date = dateOf(month, day)
    if (date > today) return
    const amount = peso(pesosAmount)
    txns.push({ accountId, date, desc, amount, ...opts })
  }

  for (const month of months) {
    // Income — salary into BDO twice a month.
    add(bdo, month, 15, 'SALARY CREDIT - ACME TECH INC PAYROLL', 28500)
    add(bdo, month, 30 <= 28 ? 28 : 28, 'SALARY CREDIT - ACME TECH INC PAYROLL', 28500)
    // Freelance income into Maya.
    add(maya, month, 20, 'UPWORK ESCROW RELEASE', 9500)
    // Remittance from family into GCash.
    add(gcash, month, 8, 'RECEIVE MONEY - WESTERN UNION REMITTANCE', 5000)

    // Transfers: BDO -> GCash (load wallet) and BDO -> BPI (savings).
    const gId = `S-TRANSFER-${transferSeq++}`
    add(bdo, month, 5, 'FUND TRANSFER TO GCASH INSTAPAY', -6000, { transferGroupId: gId })
    add(gcash, month, 5, 'CASH IN FROM BDO INSTAPAY', 6000, { transferGroupId: gId })
    const sId = `S-TRANSFER-${transferSeq++}`
    add(bdo, month, 16, 'FUND TRANSFER TO BPI SAVINGS', -10000, { transferGroupId: sId })
    add(bpi, month, 16, 'TRANSFER FROM BDO', 10000, { transferGroupId: sId })

    // Credit card payment: BDO money out, card money in (reduces debt).
    const cId = `S-TRANSFER-${transferSeq++}`
    add(bdo, month, 10, 'CREDIT CARD PAYMENT - BPI CARD', -7500, { transferGroupId: cId })
    add(card, month, 10, 'PAYMENT - THANK YOU', 7500, { transferGroupId: cId })

    // Everyday expenses across accounts.
    add(gcash, month, 2, 'GRABFOOD ORDER', -385)
    add(gcash, month, 6, 'FOODPANDA', -520)
    add(gcash, month, 9, 'GRAB TRANSPORT', -240)
    add(gcash, month, 12, 'LOAD - SMART PREPAID', -300)
    add(gcash, month, 18, 'JOLLIBEE DELIVERY', -410)
    add(gcash, month, 24, 'GRAB TRANSPORT', -190)

    add(maya, month, 3, 'SHOPEE PAYMENT', -1250)
    add(maya, month, 14, 'LAZADA PAYMENT', -980)
    add(maya, month, 22, 'MERALCO BILLS PAYMENT', -3200)

    add(bdo, month, 1, 'MERCURY DRUG STORE', -640)
    add(bdo, month, 7, 'SM SUPERMARKET GROCERIES', -4850)
    add(bdo, month, 19, 'PETRON FUEL', -2000)
    add(bdo, month, 25, 'SAVEMORE GROCERY', -2630)
    add(bdo, month, 27, 'MAYNILAD WATER BILL', -780)

    add(cash, month, 4, 'PALENGKE MARKET', -950)
    add(cash, month, 11, 'JEEP AND TRICYCLE FARE', -220)
    add(cash, month, 21, 'CARINDERIA LUNCH', -320)

    // Insurance premiums — paid in the two older months, left unpaid in the
    // current month so the Insurance page has a realistic "due soon" to show.
    if (month !== m0) {
      add(bdo, month, 10, 'SUN LIFE INSURANCE PREMIUM', -1200)
      add(maya, month, 20, 'MAXICARE HMO PREMIUM', -850)
    }

    // Credit card purchases (money out on the card -> increases debt).
    add(card, month, 6, 'NETFLIX.COM', -549)
    add(card, month, 6, 'SPOTIFY P12345', -194)
    add(card, month, 13, 'UNIQLO SM MEGAMALL', -2990)
    add(card, month, 17, 'STARBUCKS COFFEE', -285)
    add(card, month, 23, 'AGODA HOTEL BOOKING', -4500)
  }

  // A refund example (money back) in the latest month.
  add(maya, m0, 26, 'LAZADA REFUND - ORDER CANCELLED', 980)

  // Car insurance is billed yearly — one premium, paid last month.
  add(bdo, m1, 15, 'STANDARD INSURANCE CAR PREMIUM', -18000)

  // --- Categorize and persist ---
  const rules = []
  const rows = txns.map((t) => {
    const isTransfer = !!t.transferGroupId || looksLikeTransfer(t.desc)
    const { category } = suggestCategory({ description: t.desc, amount: t.amount }, rules)
    const finalCategory = isTransfer ? 'Internal Transfer' : category
    return {
      accountId: t.accountId,
      date: t.date,
      postingDate: t.date,
      description: t.desc,
      originalDescription: t.desc,
      merchant: t.desc.split(/\s{2,}|-/)[0].trim().slice(0, 40),
      amount: t.amount,
      originalAmount: t.amount,
      type: deriveType({ amount: t.amount, category: finalCategory, isTransfer }),
      category: finalCategory,
      currency: 'PHP',
      reference: '',
      importSource: 'Sample data',
      importBatchId: null,
      transferGroupId: t.transferGroupId || null,
      dedupeHash: dedupeHash({ accountId: t.accountId, date: t.date, amount: t.amount, description: t.desc }),
      notes: '',
      reviewed: 0,
      isSample: 1,
      createdAt: Date.now(),
    }
  })
  await db.transactions.bulkAdd(rows)

  // Pre-detect a couple of confirmed subscriptions so the Subscriptions page
  // isn't empty in the demo.
  await db.subscriptions.bulkAdd([
    { name: 'Netflix', merchantKey: 'netflixcom', amount: peso(549), frequency: 'monthly', nextDate: dateOf(addMonths(m0, 1), 6), category: 'Subscriptions', accountId: card, status: 'confirmed', count: 3, lastDate: dateOf(today >= dateOf(m0, 6) ? m0 : m1, 6), isSample: 1, createdAt: Date.now() },
    { name: 'Spotify', merchantKey: 'spotify', amount: peso(194), frequency: 'monthly', nextDate: dateOf(addMonths(m0, 1), 6), category: 'Subscriptions', accountId: card, status: 'confirmed', count: 3, lastDate: dateOf(today >= dateOf(m0, 6) ? m0 : m1, 6), isSample: 1, createdAt: Date.now() },
  ])

  // Insurance policies, matching the premium transactions seeded above.
  await db.insurancePolicies.bulkAdd([
    { type: 'life', name: 'Sun Life Term Life', provider: 'Sun Life', policyNumber: '', premiumAmount: peso(1200), frequency: 'monthly', startDate: dateOf(m2, 10), accountId: bdo, notes: '', isSample: 1, createdAt: Date.now() },
    { type: 'health', name: 'Maxicare HMO', provider: 'Maxicare', policyNumber: '', premiumAmount: peso(850), frequency: 'monthly', startDate: dateOf(m2, 20), accountId: maya, notes: '', isSample: 1, createdAt: Date.now() },
    { type: 'car', name: 'Car Comprehensive Insurance', provider: 'Standard Insurance', policyNumber: '', premiumAmount: peso(18000), frequency: 'annual', startDate: dateOf(m1, 15), accountId: bdo, notes: '', isSample: 1, createdAt: Date.now() },
  ])

  // A loan the sample user OWES (a due, not a receivable): four of twelve installments paid, the next one due on
  // the 28th of this month. Flagged isSample so "Remove sample data" takes it away.
  await db.loans.add({
    name: 'Salary Loan (sample)', lender: 'Sample Lender', originalAmount: peso(36000), monthlyDue: peso(3000), paidBeforeTracking: 4,
    startDate: dateOf(addMonths(m0, -4), 28), endDate: null, accountId: bdo, notes: 'Sample loan', isSample: 1, createdAt: Date.now(),
  })

  // Receivables: money the sample user is OWED. Created through the real service so the lend/collection rows
  // are posted exactly as a real user's would be, all flagged isSample so "Remove sample data" takes them away.
  const lent = await createLoanReceivable({
    borrower: 'Ana (sample)', amount: peso(5000), dateLent: dateOf(m1, 12), expectedDate: dateOf(addMonths(m0, 1), 12),
    accountId: bdo, notes: 'Sample loan', isSample: true,
  })
  await collectLoan(lent.receivableId, { amount: peso(2000), date: [dateOf(m0, 3), today].sort()[0], accountId: bdo, notes: 'Sample repayment' })
  await createLoanReceivable({
    borrower: 'Ben (sample)', amount: peso(1500), dateLent: dateOf(m2, 20), expectedDate: dateOf(m1, 20),
    accountId: gcash, notes: 'Sample loan, past its date', isSample: true,
  })
  await createExpectedIncome({
    title: '13th Month Pay (sample)', category: '13th Month Pay', expectedAmount: peso(28500),
    expectedDate: dateOf(m0, 20), accountId: bdo, notes: 'Sample', isSample: true,
  })

  await setMeta('sampleLoaded', true)
}
