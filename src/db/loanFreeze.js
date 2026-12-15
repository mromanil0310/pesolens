// loanFreeze.js — freezes `paidBeforeTracking` onto loan rows that lack it. Kept apart from loanService.js because
// it takes its tables as arguments and never imports the database, so the upgrade code (which db.js itself loads)
// and the restore paths can use it without a circular import.

import { backfillPaidBeforeTracking } from '../lib/loans.js'

/**
 * Freeze `paidBeforeTracking` on any loan that lacks it, from inside a Dexie transaction (the caller opens it, with
 * the loans and transactions tables in scope). Returns how many loans were fixed.
 */
export async function freezeMissingPaidBeforeTracking(loansTable, txnsTable) {
  const loans = await loansTable.toArray()
  if (!loans.some((l) => typeof l.paidBeforeTracking !== 'number')) return 0
  const txns = await txnsTable.filter((t) => t.loanId != null).toArray()
  const patches = backfillPaidBeforeTracking(loans, txns)
  for (const p of patches) await loansTable.update(p.id, { paidBeforeTracking: p.paidBeforeTracking })
  return patches.length
}
