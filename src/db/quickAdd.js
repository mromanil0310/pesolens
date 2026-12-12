// quickAdd.js — save Mobile Mode entries.

import { db, createAccount, dedupeHash, getMeta, setMeta } from './db.js'
import { generateUid } from '../lib/identity.js'
import { buildQuickEntry, findDailyTotal, QUICK_SOURCE } from '../lib/quickAdd.js'
import { transferLegs, MANUAL_TRANSFER_PREFIX } from './transferService.js'

export const PREFS_KEY = 'quickAddPrefs'

/** The first account, creating a "Cash Wallet" when this device has none. */
export async function ensureCashWallet() {
  return db.transaction('rw', db.accounts, async () => {
    const accounts = await db.accounts.toArray()
    const cash = accounts.find((a) => a.type === 'cash' && !a.isSample) || accounts.find((a) => !a.isSample)
    if (cash) return cash.id
    return createAccount({ name: 'Cash Wallet', type: 'cash' })
  })
}

async function rememberChoices(changes) {
  await setMeta(PREFS_KEY, { ...(await getMeta(PREFS_KEY, {})), ...changes })
}

/**
 * Save one Quick Add expense or income. With `addToDayTotal`, the amount is
 * added into that day's running total for the category.
 * @returns {{error:string}|{id:number, total:number, merged:boolean}}
 */
export async function saveQuickEntry(form) {
  const { addToDayTotal = false, shortcut = '' } = form
  const built = buildQuickEntry({ ...form, isDailyTotal: addToDayTotal })
  if (built.error) return built
  const record = built.record

  const result = await db.transaction('rw', db.transactions, async () => {
    if (addToDayTotal) {
      const sameDay = await db.transactions.where('date').equals(record.date).toArray()
      const existing = findDailyTotal(sameDay, record)
      if (existing) {
        const amount = existing.amount + record.amount
        await db.transactions.update(existing.id, {
          amount, originalAmount: amount,
          dedupeHash: dedupeHash({ ...existing, amount }),
        })
        return { id: existing.id, total: Math.abs(amount), merged: true }
      }
    }
    const id = await db.transactions.add({ ...record, dedupeHash: dedupeHash(record) })
    return { id, total: Math.abs(record.amount), merged: false }
  })

  const prefs = await getMeta(PREFS_KEY, {})
  await rememberChoices({
    accountId: record.accountId,
    ...(shortcut ? { shortcut, dayTotal: { ...(prefs.dayTotal || {}), [shortcut]: Boolean(addToDayTotal) } } : {}),
  })
  return result
}

/** Move money between two of the user's own accounts. Never income or expense. */
export async function saveQuickTransfer({ amountCentavos, fromAccountId, toAccountId, date, notes = '' }) {
  if (!(amountCentavos > 0)) return { error: 'Enter an amount.' }
  if (!fromAccountId || !toAccountId) return { error: 'Choose both accounts.' }
  if (Number(fromAccountId) === Number(toAccountId)) return { error: 'Choose two different accounts.' }

  const legs = transferLegs({
    groupId: `${MANUAL_TRANSFER_PREFIX}${generateUid()}`, date, notes: notes.trim(),
    amountCentavos, fromAccountId, toAccountId,
  })
  await db.transaction('rw', db.transactions, async () => {
    for (const leg of [legs.out, legs.in]) {
      await db.transactions.add({
        ...leg, merchant: '', currency: 'PHP', reference: '', importSource: QUICK_SOURCE,
        importBatchId: null, originalDescription: leg.description, originalAmount: leg.amount,
        dedupeHash: dedupeHash(leg), isSample: 0, createdAt: Date.now(),
      })
    }
  })
  return { ok: true }
}
