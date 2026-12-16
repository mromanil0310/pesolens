// loanCounter.test.js — guards against the stored `monthsPaid` counter creeping back. A loan's installments paid
// is DERIVED from its payments plus one frozen number (`paidBeforeTracking`). These tests read the source, the
// same way typeScale.test.js does, so a new page or service that reads a loan row raw — and so reads zero or a
// stale counter — fails here instead of silently showing the wrong balance.
import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = new URL('..', import.meta.url).pathname
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return f === 'test' ? [] : walk(p)
    return /\.(js|jsx)$/.test(f) ? [p] : []
  })
}
const files = walk(SRC).map((p) => ({ path: relative(SRC, p), text: readFileSync(p, 'utf8') }))
const withText = (re) => files.filter((f) => re.test(f.text)).map((f) => f.path).sort()

describe('the old months-paid counter', () => {
  it('is named only where it is frozen into paidBeforeTracking, or compared by the migration gate', () => {
    expect(withText(/\bmonthsPaid\b/)).toEqual(['db/migrationGate.js', 'lib/loans.js'])
  })

  it('is never written by the due service, the delete path, the loan form or the seed', () => {
    for (const p of ['db/dueService.js', 'db/transferService.js', 'pages/Loans.jsx', 'db/seed.js']) {
      expect(files.find((f) => f.path === p).text.includes('monthsPaid')).toBe(false)
    }
  })
})

describe('loan rows are read through the derivation', () => {
  it('only the loan service, the due service (inside its own transaction) and the sample-data cleanup touch a loan row through a query', () => {
    expect(withText(/\b(db|database)\.loans\.(toArray|get|where|filter|toCollection)\(/)).toEqual(['db/db.js', 'db/dueService.js', 'db/loanService.js'])
  })

  it('the shared hook every page uses returns derived loans', () => {
    const store = files.find((f) => f.path === 'state/store.jsx').text
    const hook = store.slice(store.indexOf('export function useLoans'), store.indexOf('// Money you expect'))
    expect(hook.includes('loadDerivedLoans')).toBe(true)
    expect(hook.includes('db.loans')).toBe(false)
  })

  it('no page reads the loan table itself', () => {
    expect(withText(/\b(db|database)\.loans\.(toArray|get|where|filter)/).filter((p) => p.startsWith('pages/'))).toEqual([])
  })
})

describe('every loan that is created carries its frozen number', () => {
  it('each db.loans.add(...) names paidBeforeTracking', () => {
    for (const f of files) {
      let at = f.text.indexOf('db.loans.add(')
      while (at !== -1) {
        const call = f.text.slice(at, at + 700)
        expect(call.includes('paidBeforeTracking') || /\.\.\.record\b/.test(call)).toBe(true)
        at = f.text.indexOf('db.loans.add(', at + 1)
      }
    }
  })

  it('the loan form saves paidBeforeTracking in its record', () => {
    const text = files.find((f) => f.path === 'pages/Loans.jsx').text
    expect(/paidBeforeTracking/.test(text.slice(text.indexOf('const record = {'), text.indexOf('if (loan) {')))).toBe(true)
  })
})
