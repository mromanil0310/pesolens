// amountTone.test.js — green means money coming in. Moving money between your own accounts is not that, so a transfer
// is shown in a quiet colour on every screen.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { amountTone } from '../lib/analytics.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')

describe('the colour class of an amount', () => {
  it('is in, out, or moved for a transfer either way', () => {
    expect(amountTone({ amount: 100, type: 'income' })).toBe('in')
    expect(amountTone({ amount: -100, type: 'expense' })).toBe('out')
    expect(amountTone({ amount: 100, type: 'transfer' })).toBe('moved')
    expect(amountTone({ amount: -100, type: 'expense', transferGroupId: 'g' })).toBe('moved')
  })

  it('every transaction list uses it', () => {
    for (const file of ['../pages/Dashboard.jsx', '../pages/Transactions.jsx', '../pages/Import.jsx', '../pages/mobile/Today.jsx']) {
      const code = read(file)
      expect(code.includes("> 0 ? 'in' : 'out'}`}")).toBe(false)
      expect(code.includes('amountTone(')).toBe(true)
    }
    expect(read('../styles/global.css').includes('.amt.moved { color: var(--ink-soft); }')).toBe(true)
  })
})
