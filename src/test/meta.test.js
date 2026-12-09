// meta.test.js — exercises the REAL `db` singleton against fake-indexeddb,
// like transfer.test.js and accountService.test.js.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, getMeta, addDismissedGroup } from '../db/db.js'

afterEach(async () => {
  await deleteAllData()
})

describe('addDismissedGroup', () => {
  it('persists a dismissed group id under the given meta key', async () => {
    await addDismissedGroup('dismissedThings', 'g1')
    expect(await getMeta('dismissedThings', [])).toEqual(['g1'])
  })

  it('accumulates distinct ids rather than overwriting', async () => {
    await addDismissedGroup('dismissedThings', 'g1')
    await addDismissedGroup('dismissedThings', 'g2')
    expect(await getMeta('dismissedThings', [])).toEqual(['g1', 'g2'])
  })

  it('does not add the same id twice', async () => {
    await addDismissedGroup('dismissedThings', 'g1')
    await addDismissedGroup('dismissedThings', 'g1')
    expect(await getMeta('dismissedThings', [])).toEqual(['g1'])
  })

  it('keeps separate keys independent', async () => {
    await addDismissedGroup('dismissedA', 'g1')
    await addDismissedGroup('dismissedB', 'g1')
    expect(await getMeta('dismissedA', [])).toEqual(['g1'])
    expect(await getMeta('dismissedB', [])).toEqual(['g1'])
  })

  it('persists across a fresh read (survives "reopening")', async () => {
    await addDismissedGroup('dismissedThings', 'g1')
    const reread = await db.meta.get('dismissedThings')
    expect(reread.value).toEqual(['g1'])
  })
})
