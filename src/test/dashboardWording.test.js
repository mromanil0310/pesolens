import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// F4: a label that says "this month" is wrong the moment the owner picks another month. The words
// come from monthPhrase / previousMonthLabel, so the page itself must not spell them out.
const source = readFileSync(fileURLToPath(new URL('../pages/Dashboard.jsx', import.meta.url)), 'utf8')
const code = source.split('\n').filter((l) => !/^\s*(\/\/|\{?\/\*)/.test(l)).join('\n')

describe('Dashboard — no hard-coded month wording (F4)', () => {
  it('never writes "this month" or "last month" as fixed text in a label', () => {
    // The one allowed use of "last month" is the value handed to trendLabel for the current month.
    const stripped = code.replace(/previousMonthLabel\([^)]*\)/g, '')
    expect(/this month/i.test(stripped)).toBe(false)
    expect(/last month/i.test(stripped)).toBe(false)
  })

  it('builds its month words from the shared helpers', () => {
    expect(code.includes('monthPhrase(')).toBe(true)
    expect(code.includes('previousMonthLabel(')).toBe(true)
  })
})
