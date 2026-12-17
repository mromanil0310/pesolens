import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ensurePersistentStorage, hasRealRecords, RETRY_MS } from '../lib/persistentStorage.js'

// The browser decides whether to keep our data when the device is short on space. The first-run ask (ModeSetup)
// happens before the user has any records, when browsers are least likely to say yes, so it is asked again later,
// once there is something to protect, at most once a week. Nothing here leaves the device.

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 17)

function fakes({ persisted = false, grants = false, last = null, throws = false } = {}) {
  const calls = { persist: 0, persisted: 0, meta: [] }
  const storage = {
    persisted: async () => { calls.persisted++; return persisted },
    persist: async () => { calls.persist++; if (throws) throw new Error('no'); return grants },
  }
  const meta = {
    get: async () => last,
    set: async (k, v) => { calls.meta.push([k, v]) },
  }
  return { storage, meta, calls }
}

describe('ensurePersistentStorage', () => {
  it('does nothing when the browser has no storage API', async () => {
    const { meta } = fakes()
    expect(await ensurePersistentStorage({ storage: undefined, meta, now })).toBe('unsupported')
    expect(await ensurePersistentStorage({ storage: {}, meta, now })).toBe('unsupported')
  })

  it('does not ask again when the data is already kept', async () => {
    const f = fakes({ persisted: true })
    expect(await ensurePersistentStorage({ storage: f.storage, meta: f.meta, now })).toBe('kept')
    expect(f.calls.persist).toBe(0)
  })

  it('asks when it is not kept, and reports the answer', async () => {
    const yes = fakes({ grants: true })
    expect(await ensurePersistentStorage({ storage: yes.storage, meta: yes.meta, now })).toBe('granted')
    const no = fakes({ grants: false })
    expect(await ensurePersistentStorage({ storage: no.storage, meta: no.meta, now })).toBe('denied')
    expect(no.calls.persist).toBe(1)
  })

  it('remembers when it asked, so a "no" is not repeated on every start', async () => {
    const f = fakes()
    await ensurePersistentStorage({ storage: f.storage, meta: f.meta, now })
    expect(f.calls.meta).toEqual([['persistAskedAt', now]])
  })

  it('waits a week after asking before it asks again', async () => {
    const recent = fakes({ last: now - 6 * DAY })
    expect(await ensurePersistentStorage({ storage: recent.storage, meta: recent.meta, now })).toBe('waiting')
    expect(recent.calls.persist).toBe(0)
    const old = fakes({ last: now - RETRY_MS - 1 })
    expect(await ensurePersistentStorage({ storage: old.storage, meta: old.meta, now })).toBe('denied')
    expect(old.calls.persist).toBe(1)
  })

  it('treats an error from the browser as "no", never as a crash', async () => {
    const f = fakes({ throws: true })
    expect(await ensurePersistentStorage({ storage: f.storage, meta: f.meta, now })).toBe('denied')
  })
})

describe('hasRealRecords', () => {
  it('is false for no rows or only sample rows, true once one real row exists', () => {
    expect(hasRealRecords([])).toBe(false)
    expect(hasRealRecords([{ isSample: 1 }, { isSample: 1 }])).toBe(false)
    expect(hasRealRecords([{ isSample: 1 }, { isSample: 0 }])).toBe(true)
    expect(hasRealRecords([{}])).toBe(true)
  })
})

describe('start-up', () => {
  it('asks again after the app has started, only when there are real records, and never blocks start-up', () => {
    const src = readFileSync(fileURLToPath(new URL('../main.jsx', import.meta.url)), 'utf8')
    expect(src.includes('ensurePersistentStorage(')).toBe(true)
    expect(src.includes('hasRealRecords(')).toBe(true)
    // after the first render is requested, as fire-and-forget (not awaited inside bootstrap)
    expect(/bootstrap\(\)\.finally\(/.test(src)).toBe(true)
    expect(/await keepDataSafe/.test(src)).toBe(false)
    expect(/finally\(\(\) => \{\s*keepDataSafe\(\)/.test(src)).toBe(true)
  })
})
