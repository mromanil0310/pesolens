import Dexie from 'dexie'

// PesoLens local database. Everything lives in the browser's IndexedDB on the
// user's own device. No data ever leaves the device unless the user explicitly
// exports or backs it up.
//
// Money convention: `amount` is signed integer centavos.
//   positive  = money IN  (income / transfer-in)
//   negative  = money OUT (expense / transfer-out)
// `type` is one of 'income' | 'expense' | 'transfer'.

export const db = new Dexie('pesolens')

db.version(1).stores({
  // ++id = auto-increment primary key.
  accounts: '++id, name, institution, type, isSample, archived',
  transactions:
    '++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash',
  categories: '++id, &name, kind, system',
  rules: '++id, match',
  budgets: '++id, &category',
  subscriptions: '++id, status, isSample',
  importBatches: '++id, importedAt, accountId',
  meta: '&key',
})

// v2 adds insurance policies (Life, Health, Car, Other) — see src/lib/insurance.js.
// Dexie only needs the NEW/changed store declared here; every v1 table keeps
// its existing schema and data untouched on upgrade.
db.version(2).stores({
  insurancePolicies: '++id, type, isSample',
})

// ---- Account helpers -------------------------------------------------------

export const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Cash', group: 'asset' },
  { value: 'ewallet', label: 'E-Wallet (GCash, Maya)', group: 'asset' },
  { value: 'savings', label: 'Savings', group: 'asset' },
  { value: 'checking', label: 'Checking / Current', group: 'asset' },
  { value: 'credit', label: 'Credit Card', group: 'liability' },
  { value: 'loan', label: 'Loan / Debt', group: 'liability' },
  { value: 'other', label: 'Other', group: 'asset' },
]

export function isLiability(type) {
  return type === 'credit' || type === 'loan'
}

export async function createAccount(data) {
  return db.accounts.add({
    name: data.name,
    institution: data.institution || '',
    type: data.type || 'cash',
    openingBalance: data.openingBalance || 0, // centavos
    currency: data.currency || 'PHP',
    notes: data.notes || '',
    isSample: data.isSample ? 1 : 0,
    archived: 0,
    createdAt: Date.now(),
  })
}

/**
 * Compute an account's current balance from its opening balance plus the net
 * of all its transactions. For asset accounts, money-in increases the balance.
 * For liability accounts (credit cards / loans), a positive stored balance
 * represents the amount OWED: money-out (a purchase, negative amount) increases
 * what you owe, and money-in (a payment, positive amount) reduces it.
 */
export function accountBalance(account, txns) {
  const net = txns.reduce((acc, t) => acc + (t.amount || 0), 0)
  if (isLiability(account.type)) {
    // opening = amount currently owed. Purchases add to debt, payments reduce.
    return (account.openingBalance || 0) - net
  }
  return (account.openingBalance || 0) + net
}

// ---- Meta (settings) key/value store --------------------------------------

export async function getMeta(key, fallback = null) {
  const row = await db.meta.get(key)
  return row ? row.value : fallback
}

export async function setMeta(key, value) {
  return db.meta.put({ key, value })
}

// ---- Dedupe hash -----------------------------------------------------------

/** Stable hash used to detect duplicate transactions within the same account. */
export function dedupeHash({ accountId, date, amount, description }) {
  const norm = String(description || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return `${accountId}|${date}|${amount}|${norm}`
}

// ---- Danger zone -----------------------------------------------------------

/** Remove only sample/demo data, leaving the user's real records intact. */
export async function clearSampleData() {
  await db.transaction('rw', db.accounts, db.transactions, db.subscriptions, db.insurancePolicies, async () => {
    await db.transactions.where('isSample').equals(1).delete()
    await db.subscriptions.where('isSample').equals(1).delete()
    await db.insurancePolicies.where('isSample').equals(1).delete()
    await db.accounts.where('isSample').equals(1).delete()
  })
  await setMeta('sampleLoaded', false)
}

/** Erase every table. Irreversible — the UI always confirms before calling this. */
export async function deleteAllData() {
  await db.transaction(
    'rw',
    [db.accounts, db.transactions, db.categories, db.rules, db.budgets, db.subscriptions, db.insurancePolicies, db.importBatches, db.meta],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.transactions.clear(),
        db.categories.clear(),
        db.rules.clear(),
        db.budgets.clear(),
        db.subscriptions.clear(),
        db.insurancePolicies.clear(),
        db.importBatches.clear(),
        db.meta.clear(),
      ])
    }
  )
}
