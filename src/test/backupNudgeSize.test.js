// backupNudgeSize.test.js — the backup reminder stays prominent but short: it took about half of the phone's Today
// screen. The long browser-storage note stays on the computer (folded) and in the phone's Settings backup card.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const nudge = read('../components/BackupNudge.jsx')

describe('a short backup reminder', () => {
  it('folds the storage note away on the computer and leaves it off the phone', () => {
    expect(nudge.includes("persisted === false && mode !== 'mobile'")).toBe(true)
    expect(nudge.includes('<details')).toBe(true)
    expect(read('../pages/mobile/MobileSettings.jsx').includes('NOT_PERSISTED_NOTE')).toBe(true)
  })

  it('"Remind me tomorrow" is a small link, not a third button', () => {
    const tag = nudge.split('\n').find((line) => line.includes('>Remind me tomorrow<'))
    expect(tag.includes('className="link-btn')).toBe(true)
  })
})
