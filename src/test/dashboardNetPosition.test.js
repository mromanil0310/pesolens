// dashboardNetPosition.test.js — "Net position" on the Dashboard: what you have minus what you owe, as of the end of
// the month being viewed. It used to be on the Accounts page, which now holds only money you have.
//
// The sum is the ledger's (src/lib/ledger.js), so the Dashboard, the Accounts page and the migration check can never
// disagree. Nothing expected (receivables) or scheduled (dues) is in it: only balances.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { netPositionAsOf } from '../lib/dashboardFigures.js'
import { netWorth } from '../lib/ledger.js'

const dashboard = readFileSync(fileURLToPath(new URL('../pages/Dashboard.jsx', import.meta.url)), 'utf8')
const css = readFileSync(fileURLToPath(new URL('../styles/global.css', import.meta.url)), 'utf8')

const accounts = [
  { id: 1, type: 'savings', openingBalance: 100000 },
  { id: 2, type: 'cash', openingBalance: 20000 },
  { id: 3, type: 'credit', openingBalance: 30000 },   // owed 300.00 to start
  { id: 4, type: 'loan', openingBalance: 50000 },     // owed 500.00
]
const txns = [
  { accountId: 1, date: '2026-10-10', amount: 40000 },
  { accountId: 3, date: '2026-10-20', amount: -25000 }, // a card purchase in October: owed goes UP by 250.00
  { accountId: 3, date: '2026-11-05', amount: 10000 },  // a card payment in November: owed goes DOWN by 100.00
  { accountId: 2, date: '2026-11-02', amount: -5000 },
]

describe('netPositionAsOf', () => {
  it('is what you hold minus what you owe, at the end of the month', () => {
    // October: assets 100000+40000 + 20000 = 160000 ; owed card 30000+25000 = 55000, loan 50000 -> 105000
    expect(netPositionAsOf(accounts, txns, '2026-10')).toEqual({ net: 160000 - 105000, owed: 105000 })
  })

  it('a later month picks up later activity, in both halves', () => {
    // November: assets 160000 - 5000 = 155000 ; card 55000 - 10000 = 45000, loan 50000 -> 95000
    expect(netPositionAsOf(accounts, txns, '2026-11')).toEqual({ net: 155000 - 95000, owed: 95000 })
  })

  it('counts a transaction on the last day of the month, and not the first day of the next', () => {
    const edge = [{ accountId: 1, date: '2026-10-31', amount: 1000 }, { accountId: 1, date: '2026-11-01', amount: 7000 }]
    expect(netPositionAsOf([accounts[0]], edge, '2026-10').net).toBe(101000)
  })

  it('agrees with the ledger\'s net worth, so there is one calculation', () => {
    expect(netPositionAsOf(accounts, txns, '2026-11').net).toBe(netWorth(accounts, txns, { asOf: '2026-11-30' }))
  })

  it('an overpaid card is money back to you, and is not clamped to zero', () => {
    const overpaid = [{ id: 1, type: 'savings', openingBalance: 10000 }, { id: 2, type: 'credit', openingBalance: 5000 }]
    expect(netPositionAsOf(overpaid, [{ accountId: 2, date: '2026-10-01', amount: 8000 }], '2026-10')).toEqual({ net: 10000 + 3000, owed: -3000 })
  })

  it('is just the assets when nothing is owed, and zero with no accounts', () => {
    expect(netPositionAsOf([accounts[0]], [], '2026-10')).toEqual({ net: 100000, owed: 0 })
    expect(netPositionAsOf([], [], '2026-10')).toEqual({ net: 0, owed: 0 })
    expect(netPositionAsOf(null, null, '2026-10')).toEqual({ net: 0, owed: 0 })
  })

  it('does not change the lists it is given', () => {
    const a = JSON.stringify(accounts), t = JSON.stringify(txns)
    netPositionAsOf(accounts, txns, '2026-10')
    expect(JSON.stringify(accounts)).toBe(a)
    expect(JSON.stringify(txns)).toBe(t)
  })
})

describe('the Dashboard shows it', () => {
  it('has a Net position figure built from netPositionAsOf, with no sum of its own', () => {
    expect(dashboard.includes('Net position')).toBe(true)
    expect(dashboard.includes('netPositionAsOf(')).toBe(true)
    expect(dashboard.includes('liabilityTotal')).toBe(false)
  })

  it('says what is owed, so the figure can be checked against Available balance', () => {
    expect(dashboard.includes('owed')).toBe(true)
  })

  it('the summary card has room for five figures, and does not strand one on a phone', () => {
    expect(/\.summary \{[^}]*grid-template-columns: 1\.35fr 1fr 1fr 1fr 1fr/.test(css)).toBe(true)
    expect(css.includes('.summary > div:last-child:nth-child(even)')).toBe(true)
  })

  it('five columns only on a wide screen: a middle layout gives the net result its own row, so no figure is clipped', () => {
    expect(/@media \(max-width: 1359px\) \{ \.summary \{ grid-template-columns: repeat\(4, 1fr\); \} \.summary \.lead \{ grid-column: 1 \/ -1; \} \}/.test(css)).toBe(true)
    // the middle layout must come before the phone one, so the phone layout wins at 860px and below
    expect(css.indexOf('max-width: 1359px) { .summary') < css.indexOf('max-width: 860px) { .summary')).toBe(true)
  })
})
