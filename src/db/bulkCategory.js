import { db } from './db.js'

/** Save a plan from lib/bulkCategory.js: every change or none. */
export async function applyBulkCategory(plan) {
  await db.transaction('rw', db.transactions, db.rules, async () => {
    for (const { id, ...changes } of plan.updates) await db.transactions.update(id, changes)
    for (const rule of plan.rules) {
      const existing = await db.rules.where('match').equals(rule.match).first()
      if (existing) await db.rules.update(existing.id, { category: rule.category })
      else await db.rules.add({ ...rule, createdAt: Date.now() })
    }
  })
  return { changed: plan.updates.length }
}
