// bigAmounts.test.js — an amount up to 11 digits plus 2 decimals (₱99,999,999,999.99) must read, store and lay out
// without wrapping or pushing its neighbours: stat figures shrink to their box, and amount columns reserve the room.
import { describe, it } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { toCentavos, formatPeso, formatPesoCompact, formatPesoFit } from '../lib/money.js'

const src = (rel) => fileURLToPath(new URL(rel, import.meta.url))
const read = (rel) => readFileSync(src(rel), 'utf8')
const css = read('../styles/global.css')
const MAX = 9999999999999 // centavos in ₱99,999,999,999.99

describe('the largest amount', () => {
  it('is read and shown exactly, with its sign', () => {
    expect(toCentavos('99,999,999,999.99')).toBe(MAX)
    expect(formatPeso(MAX)).toBe('₱99,999,999,999.99')
    expect(formatPeso(-MAX, { sign: true })).toBe('-₱99,999,999,999.99')
    expect(formatPeso(MAX, { sign: true })).toBe('+₱99,999,999,999.99')
  })
})

describe('stat figures', () => {
  it('every peso figure in a stat card goes through Figure, so it can shrink to fit', () => {
    const dirs = ['../pages', '../pages/mobile', '../components']
    const loose = []
    for (const d of dirs) {
      for (const f of readdirSync(src(d + '/')).filter((n) => n.endsWith('.jsx'))) {
        const text = read(`${d}/${f}`)
        if (/className=(\{`)?"?value[^>]*>\{formatPeso\(/.test(text.replace(/value sm/g, 'x'))) loose.push(f)
      }
    }
    expect(loose).toEqual([])
  })

  it('shrink to their box, never wrap, and never break inside a number', () => {
    const fit = 'calc(100cqi / (var(--chars, 12) * 0.6))'
    expect(css.includes('.stat .figure { container-type: inline-size; }')).toBe(true)
    expect(css.includes(`.stat .figure .value { display: block; line-height: 1.2; white-space: nowrap; overflow-wrap: normal; font-size: min(var(--fs-value), ${fit}); }`)).toBe(true)
  })
})

describe('amount columns', () => {
  it('reserve room for 11 digits and 2 decimals, right-aligned', () => {
    expect(css.includes('.col-amt { text-align: right; white-space: nowrap; min-width: 19ch; }')).toBe(true)
  })

  it('every table with an Amount or Balance column uses it, header and cells', () => {
    for (const f of ['../pages/Transactions.jsx', '../pages/Import.jsx', '../components/TransferReconcile.jsx', '../components/DuplicateReview.jsx', '../components/AccountMergeReview.jsx']) {
      const text = read(f)
      expect(/<th[^>]*>(Amount|Balance)<\/th>/.test(text.replace(/<th className="col-amt">/g, '<th>')) && !/<th style=\{\{ textAlign: 'right' \}\}>(Amount|Balance)<\/th>/.test(text)).toBe(true)
      expect(text.includes('col-amt')).toBe(true)
    }
  })
})

describe('amounts beside a label on a phone', () => {
  it('stay in one piece and drop to their own line when the row is too narrow', () => {
    expect(css.includes('.value.sm { font-size: var(--fs-value); font-weight: var(--fw-bold); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }')).toBe(true)
    expect(css.includes('.row.wrap > .value.sm { margin-left: auto; }')).toBe(true)
    for (const f of ['../pages/Accounts.jsx', '../pages/Budgets.jsx']) {
      const lines = read(f).split('\n')
      const at = lines.findIndex((l) => l.includes('<span className="value sm"'))
      expect(lines.slice(Math.max(0, at - 3), at).some((l) => l.includes('row between wrap'))).toBe(true)
    }
  })
})

describe('short labels for charts', () => {
  it('compact amounts go up to billions and trillions, so an axis label stays short', () => {
    expect(formatPesoCompact(250000000)).toBe('₱2.5M')
    expect(formatPesoCompact(150000000000)).toBe('₱1.5B')
    expect(formatPesoCompact(MAX)).toBe('₱100.0B')
    expect(formatPesoCompact(100000000000000)).toBe('₱1.0T')
  })

  it('the donut centre shows the whole peso amount while it fits, a compact one when it does not', () => {
    expect(formatPesoFit(1406800)).toBe('₱14,068')
    expect(formatPesoFit(40000001217786)).toBe('₱400.0B')
    expect(formatPesoFit(123456700)).toBe('₱1.2M')
    expect(read('../pages/Dashboard.jsx').includes('<b>{formatPesoFit(expenses)}</b>')).toBe(true)
  })
})

