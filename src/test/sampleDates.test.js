// sampleDates.test.js — the demo story covers the current month, so it must not include money that has not happened
// yet. Rows dated after today are left out (not moved to today, which would turn two salaries into "duplicates").
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData } from '../db/db.js'
import { loadSampleData } from '../db/seed.js'

afterEach(async () => { await deleteAllData() })

for (const today of ['2026-12-01', '2026-12-16', '2026-12-31']) {
  describe(`sample data loaded on ${today}`, () => {
    it('has no transaction dated after that day, and no two that look like duplicates', async () => {
      await loadSampleData({ today })
      const rows = await db.transactions.toArray()
      expect(rows.filter((t) => t.date > today).length).toBe(0)
      expect(rows.length).toBeGreaterThan(60)
      expect(new Set(rows.map((t) => t.dedupeHash)).size).toBe(rows.length)
    })
  })
}
