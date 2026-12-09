// accountService.js — consolidate accounts that are the same real-world
// account entered more than once.
//
// Merging moves every transaction from the accounts being merged onto the
// one being kept, folds each merged account's opening balance into the kept
// account's (so the combined running balance is exactly what the accounts
// summed to before the merge), and then removes the merged accounts.
// Nothing is merged without the user picking which account to keep and
// confirming — see components/AccountMergeReview.jsx (CLAUDE.md "Don't
// silently drop data"; the same "suggest, never auto-confirm" shape as
// transfer matching and transaction duplicate review).

import { db } from './db.js'

/**
 * Merge one or more accounts into `keepAccountId`. Every transaction on a
 * merged account is reassigned to the kept account. A transfer whose OTHER
 * leg lands on the kept account too (i.e. the transfer was BETWEEN accounts
 * that are now being merged into one) would become a transfer from an
 * account to itself — no longer a real movement of money — so both of its
 * legs are deleted instead of reassigned. Every other transfer leg is
 * reassigned like any other transaction; its partner, on a surviving
 * different account, is left untouched.
 */
export async function mergeAccounts(keepAccountId, mergeAccountIds) {
  const ids = [...new Set(mergeAccountIds)].filter((id) => id !== keepAccountId)
  if (ids.length === 0) return { movedCount: 0, deletedSelfTransferLegCount: 0 }

  let movedCount = 0
  let deletedSelfTransferLegCount = 0

  await db.transaction('rw', db.accounts, db.transactions, async () => {
    const keepAccount = await db.accounts.get(keepAccountId)
    const mergedAccounts = await db.accounts.bulkGet(ids)

    for (const id of ids) {
      const owned = await db.transactions.where('accountId').equals(id).toArray()
      for (const t of owned) {
        if (t.transferGroupId) {
          const partner = await db.transactions
            .where('transferGroupId').equals(t.transferGroupId)
            .and((p) => p.id !== t.id)
            .first()
          const partnerLandsOnKeptAccount =
            partner && (partner.accountId === keepAccountId || ids.includes(partner.accountId))
          if (partnerLandsOnKeptAccount) {
            await db.transactions.delete(t.id)
            if (partner) await db.transactions.delete(partner.id)
            deletedSelfTransferLegCount++
            continue
          }
        }
        await db.transactions.update(t.id, { accountId: keepAccountId })
        movedCount++
      }
    }

    const absorbedOpening = mergedAccounts.reduce((sum, a) => sum + (a?.openingBalance || 0), 0)
    await db.accounts.update(keepAccountId, { openingBalance: (keepAccount.openingBalance || 0) + absorbedOpening })
    await db.accounts.bulkDelete(ids)
  })

  return { movedCount, deletedSelfTransferLegCount }
}
