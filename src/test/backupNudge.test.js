import { describe, it, expect } from '../testkit/expect.js'
import { backupStatus, backupNudgeText, SNOOZE_MS } from '../lib/backupNudge.js'

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 12)
const real = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: i + 1, isSample: 0, ...extra }))

describe('backupStatus — when to nudge on the computer', () => {
  it('says nothing when there is nothing real to lose', () => {
    expect(backupStatus({ now, mode: 'desktop', txns: [], meta: {} })).toBe(null)
    expect(backupStatus({ now, mode: 'desktop', txns: real(30, { isSample: 1 }), meta: {} })).toBe(null)
  })

  it('never backed up: waits for a handful of records, then asks', () => {
    expect(backupStatus({ now, mode: 'desktop', txns: real(3), meta: {} })).toBe(null)
    const s = backupStatus({ now, mode: 'desktop', txns: real(5), meta: {} })
    expect(s.never).toBe(true)
    expect(s.unprotected).toBe(5)
  })

  it('a recent backup with few new records is quiet', () => {
    const meta = { lastBackupAt: now - 2 * DAY, lastBackupTxnCount: 100 }
    expect(backupStatus({ now, mode: 'desktop', txns: real(110), meta })).toBe(null)
  })

  it('asks after a week when something new has been added', () => {
    const meta = { lastBackupAt: now - 8 * DAY, lastBackupTxnCount: 100 }
    const s = backupStatus({ now, mode: 'desktop', txns: real(103), meta })
    expect(s.days).toBe(8)
    expect(s.unprotected).toBe(3)
  })

  it('does not nag after a week if nothing has changed', () => {
    const meta = { lastBackupAt: now - 30 * DAY, lastBackupTxnCount: 100 }
    expect(backupStatus({ now, mode: 'desktop', txns: real(100), meta })).toBe(null)
  })

  it('asks sooner when 20 or more records are new', () => {
    const meta = { lastBackupAt: now - 1 * DAY, lastBackupTxnCount: 100 }
    expect(backupStatus({ now, mode: 'desktop', txns: real(120), meta }).unprotected).toBe(20)
  })

  it('stays quiet while snoozed', () => {
    const meta = { lastBackupAt: now - 30 * DAY, lastBackupTxnCount: 1, snoozedUntil: now + 1000 }
    expect(backupStatus({ now, mode: 'desktop', txns: real(50), meta })).toBe(null)
  })
})

describe('backupStatus — on the phone', () => {
  it('counts only records that were neither sent nor backed up', () => {
    const txns = [
      ...real(6, { createdAt: now - 3 * DAY }),
      { id: 99, isSample: 0, createdAt: now - 3 * DAY, exportedAt: now - DAY }, // already sent
    ]
    const s = backupStatus({ now, mode: 'mobile', txns, meta: {} })
    expect(s.unprotected).toBe(6)
  })

  it('a backup after the record was made also protects it', () => {
    const txns = real(8, { createdAt: now - 5 * DAY })
    expect(backupStatus({ now, mode: 'mobile', txns, meta: { lastBackupAt: now - DAY } })).toBe(null)
  })

  it('everything sent means nothing to nudge about', () => {
    expect(backupStatus({ now, mode: 'mobile', txns: real(30, { createdAt: now - 20 * DAY, exportedAt: now - DAY }), meta: {} })).toBe(null)
  })
})

describe('backupNudgeText', () => {
  it('names how long ago and how many new records, in plain words', () => {
    expect(backupNudgeText({ days: 12, unprotected: 34, never: false }, 'desktop')).toBe('Last backup: 12 days ago · 34 new records since. Back up now so you don’t lose them.')
    expect(backupNudgeText({ days: 1, unprotected: 1, never: false }, 'desktop')).toBe('Last backup: yesterday · 1 new record since. Back up now so you don’t lose it.')
  })

  it('says so when there has never been a backup', () => {
    expect(backupNudgeText({ days: null, unprotected: 7, never: true }, 'desktop')).toBe('You haven’t backed up yet — 7 records only exist in this browser.')
  })

  it('on the phone, points at sending to the computer', () => {
    expect(backupNudgeText({ days: null, unprotected: 7, never: true }, 'mobile')).toContain('Send them to your computer')
  })

  it('snoozes for a day', () => {
    expect(SNOOZE_MS).toBe(DAY)
  })
})
