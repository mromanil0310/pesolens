// transferService.js — keep confirmed-transfer linkage consistent.
//
// A confirmed transfer is a PAIR: both transactions share a `transferGroupId`
// and have `type: 'transfer'`, which excludes them from income/expense totals.
// If one side is edited away from transfer, deleted, or its account is removed,
// the OTHER side must not be left silently marked as a transfer by its leftover
// `transferGroupId` (QA-DEF-0002) — analytics would keep excluding it from
// totals forever. These helpers unpair the whole group so every surviving member
// returns to being an ordinary income/expense that counts again.

import { db } from './db.js'
import { installmentFor } from '../lib/loans.js'
import { sumPaid } from '../lib/dueStatus.js'

// A manually-entered "Fund Transfer" (Transactions → Add transaction → Transfer)
// always creates BOTH legs itself — unlike a reconciled transfer (TransferReconcile.jsx),
// whose two legs already existed as independently-imported transactions. This
// prefix tells the two apart so deleting a manual transfer removes both legs
// together (one movement of money), while deleting a reconciled leg only
// unpairs the other side back to a normal income/expense (its history is real
// and independent of this one).
export const MANUAL_TRANSFER_PREFIX = 'TG-manual-'

export function isManualTransferGroup(groupId) {
  return typeof groupId === 'string' && groupId.startsWith(MANUAL_TRANSFER_PREFIX)
}

/**
 * PURE: build the two linked legs of a manual account-to-account transfer —
 * money OUT of `fromAccountId`, money IN to `toAccountId`, equal in magnitude,
 * sharing `groupId` — so a transfer moves money between the two accounts
 * instead of only ever touching one. Returns plain field objects; the caller
 * decides whether to insert them as new rows or apply them to existing ones.
 */
export function transferLegs({ groupId, date, description, notes, amountCentavos, fromAccountId, toAccountId }) {
  const shared = {
    date,
    postingDate: date,
    description: description || 'Account transfer',
    notes: notes || '',
    category: 'Internal Transfer',
    type: 'transfer',
    transferGroupId: groupId,
    reviewed: 1,
  }
  const magnitude = Math.abs(amountCentavos)
  return {
    out: { ...shared, accountId: Number(fromAccountId), amount: -magnitude },
    in: { ...shared, accountId: Number(toAccountId), amount: magnitude },
  }
}

/**
 * PURE: the field changes that turn a surviving transfer member back into a
 * normal income/expense. Keeps a user-chosen category, but replaces the
 * auto-applied "Internal Transfer" label (now meaningless) with Uncategorized
 * and flags the row for review so the user can re-categorize it.
 */
export function unpairedFields(txn) {
  const wasAutoCategory = txn.category === 'Internal Transfer'
  return {
    transferGroupId: null,
    type: (txn.amount || 0) >= 0 ? 'income' : 'expense',
    category: wasAutoCategory ? 'Uncategorized' : txn.category,
    ...(wasAutoCategory ? { reviewed: 0 } : {}),
  }
}

/**
 * Delete one transaction, keeping transfer linkage consistent (see module
 * doc): a manual transfer's two legs are removed together, as one movement
 * of money; a reconciled transfer's OTHER leg is restored to a normal
 * income/expense rather than left dangling. Safe to call on a transaction
 * that isn't part of any transfer. Returns whether a manual-transfer PAIR
 * was removed (vs. a single row), so the caller can report that accurately.
 */
export async function deleteTransaction(txn) {
  if (txn.transferGroupId) {
    if (isManualTransferGroup(txn.transferGroupId)) {
      await db.transactions.where('transferGroupId').equals(txn.transferGroupId).delete()
      return { deletedTransferPair: true }
    }
    await unpairTransfer(txn.transferGroupId, { exceptId: txn.id })
  }
  await db.transaction('rw', db.transactions, db.loans, async () => {
    // A loan payment may have counted an installment as paid; removing it takes that back — but only if THIS
    // payment is what made the installment complete. Part of an installment never counted a month, so removing
    // part of it must not take one off. A payment saved before installments were tracked by date has no `dueFor`
    // and counted a whole month, as it always did.
    let takeBackMonth = false
    if (txn.loanId) {
      const loan = await db.loans.get(txn.loanId)
      if (loan?.monthsPaid > 0) {
        if (txn.dueFor) {
          const rows = await db.transactions.filter((t) => t.loanId === txn.loanId && t.dueFor === txn.dueFor).toArray()
          const before = sumPaid(rows)
          const need = installmentFor(loan, txn.dueFor)
          takeBackMonth = before >= need && before - Math.abs(txn.amount || 0) < need
        } else {
          takeBackMonth = true
        }
        if (takeBackMonth) await db.loans.update(loan.id, { monthsPaid: loan.monthsPaid - 1 })
      }
    }
    await db.transactions.delete(txn.id)
  })
  return { deletedTransferPair: false }
}

/** Delete several transactions as one step: all of them, or none. */
export async function deleteTransactions(txns) {
  await db.transaction('rw', db.transactions, db.loans, async () => {
    for (const t of txns) await deleteTransaction(t)
  })
}

/**
 * Delete an account along with every transaction tagged to it, keeping
 * transfer linkage consistent (see module doc): a transfer partner left on a
 * surviving account is unpaired rather than left wrongly excluded from
 * totals by a dangling transferGroupId (QA-DEF-0002). Returns how many
 * transactions were deleted with it.
 */
export async function deleteAccountWithTransactions(accountId) {
  const owned = await db.transactions.where('accountId').equals(accountId).toArray()
  const groupIds = [...new Set(owned.map((t) => t.transferGroupId).filter(Boolean))]
  await db.transaction('rw', db.accounts, db.transactions, async () => {
    await db.transactions.where('accountId').equals(accountId).delete()
    await db.accounts.delete(accountId)
    for (const gid of groupIds) {
      const partners = await db.transactions.where('transferGroupId').equals(gid).toArray()
      for (const p of partners) await db.transactions.update(p.id, unpairedFields(p))
    }
  })
  return owned.length
}

/**
 * Unpair every transaction in a confirmed transfer group, restoring each to an
 * ordinary income/expense. `exceptId` skips one member (e.g. the row the caller
 * is itself about to update or delete). Returns how many rows were changed.
 */
export async function unpairTransfer(groupId, { exceptId = null } = {}) {
  if (!groupId) return 0
  const members = await db.transactions.where('transferGroupId').equals(groupId).toArray()
  let changed = 0
  await db.transaction('rw', db.transactions, async () => {
    for (const m of members) {
      if (exceptId != null && m.id === exceptId) continue
      await db.transactions.update(m.id, unpairedFields(m))
      changed++
    }
  })
  return changed
}
