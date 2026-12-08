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
