import { describe, it, expect } from '../testkit/expect.js'
import {
  isLiability, accountBalance, groupByAccount, balances, availableFunds, assetTotal,
  liabilityTotal, netWorth, cardsOwing, ledgerSnapshot, compareSnapshots, openingBalanceFor,
} from '../lib/ledger.js'

// The single financial-calculation layer. Money is signed integer centavos; a balance is DERIVED
// (opening + posted transactions), never stored. Liabilities (credit, loan) hold the amount OWED.

const cash = { id: 1, type: 'cash', openingBalance: 100000 }
const gcash = { id: 2, type: 'ewallet', openingBalance: 50000 }
const card = { id: 3, type: 'credit', openingBalance: 0 }
const loanAcc = { id: 4, type: 'loan', openingBalance: 1000000 }
const accounts = [cash, gcash, card, loanAcc]

describe('ledger — isLiability', () => {
  it('credit and loan are liabilities; everything else is an asset', () => {
    expect(isLiability('credit')).toBe(true)
    expect(isLiability('loan')).toBe(true)
    for (const t of ['cash', 'ewallet', 'savings', 'checking', 'other', undefined, null]) expect(isLiability(t)).toBe(false)
  })
})

describe('ledger — accountBalance (derived, never stored)', () => {
  it('asset = opening + sum of its transactions', () => {
    expect(accountBalance(cash, [{ amount: 25000 }, { amount: -10000 }])).toBe(115000)
  })

  it('liability = opening − sum: a purchase raises what is owed, a payment lowers it', () => {
    expect(accountBalance(card, [{ amount: -299000 }])).toBe(299000)
    expect(accountBalance(card, [{ amount: -299000 }, { amount: 100000 }])).toBe(199000)
    expect(accountBalance(loanAcc, [{ amount: 200000 }])).toBe(800000)
  })

  it('zero balance, no transactions and a missing opening balance are all fine', () => {
    expect(accountBalance({ type: 'cash', openingBalance: 5000 }, [{ amount: -5000 }])).toBe(0)
    expect(accountBalance(cash, [])).toBe(100000)
    expect(accountBalance({ type: 'cash' }, [{ amount: 700 }])).toBe(700)
    expect(accountBalance(cash, undefined)).toBe(100000)
  })

  it('counts two identical rows twice: de-duplication is the import step\'s job, not the ledger\'s', () => {
    const dup = { amount: -4500, date: '2026-12-01', description: 'Coffee' }
    expect(accountBalance(cash, [dup, dup])).toBe(100000 - 9000)
  })

  it('never mutates its inputs', () => {
    const acct = { type: 'cash', openingBalance: 10 }
    const txns = [{ amount: 5 }]
    const copyA = JSON.stringify(acct), copyT = JSON.stringify(txns)
    accountBalance(acct, txns)
    expect(JSON.stringify(acct)).toBe(copyA)
    expect(JSON.stringify(txns)).toBe(copyT)
  })
})

describe('ledger — grouping and per-account balances', () => {
  const txns = [
    { accountId: 1, amount: -1000, date: '2026-11-30' },
    { accountId: 1, amount: -2000, date: '2026-12-15' },
    { accountId: 2, amount: 3000, date: '2026-12-01' },
    { accountId: 3, amount: -5000, date: '2026-12-02' },
  ]

  it('groupByAccount buckets transactions by accountId (empty and undefined input give an empty map)', () => {
    const g = groupByAccount(txns)
    expect(g.get(1).length).toBe(2)
    expect(g.get(3).length).toBe(1)
    expect(g.get(99)).toBeUndefined()
    expect(groupByAccount([]).size).toBe(0)
    expect(groupByAccount(undefined).size).toBe(0)
  })

  it('balances() returns one derived balance per account, including accounts with no transactions', () => {
    const b = balances(accounts, txns)
    expect(b.get(1)).toBe(100000 - 3000)
    expect(b.get(2)).toBe(53000)
    expect(b.get(3)).toBe(5000)        // owed
    expect(b.get(4)).toBe(1000000)     // untouched loan account
  })

  it('asOf counts only transactions dated on or before that day (the last day is included)', () => {
    expect(balances(accounts, txns, { asOf: '2026-11-30' }).get(1)).toBe(99000)
    expect(balances(accounts, txns, { asOf: '2026-12-14' }).get(1)).toBe(99000)
    expect(balances(accounts, txns, { asOf: '2026-12-15' }).get(1)).toBe(97000)
  })
})

describe('ledger — available funds, liabilities, net worth', () => {
  const txns = [{ accountId: 1, amount: -20000 }, { accountId: 3, amount: -30000 }, { accountId: 4, amount: 100000 }]

  it('available funds = asset accounts only; debts are never available money', () => {
    expect(availableFunds(accounts, txns)).toBe(80000 + 50000)
  })

  it('liabilityTotal is the signed sum over every credit and loan account', () => {
    expect(liabilityTotal(accounts, txns)).toBe(30000 + 900000)
  })

  it('net worth = assets − liabilities', () => {
    expect(netWorth(accounts, txns)).toBe(130000 - 930000)
  })

  it('an archived ASSET account leaves "available funds" but never leaves net worth (no money silently hidden)', () => {
    const withArchived = [...accounts, { id: 5, type: 'savings', openingBalance: 40000, archived: 1 }]
    expect(availableFunds(withArchived, txns)).toBe(130000)
    expect(assetTotal(withArchived, txns)).toBe(170000)
    expect(netWorth(withArchived, txns)).toBe(170000 - 930000)
  })

  it('an archived liability still counts as owed', () => {
    const withArchivedDebt = [...accounts, { id: 6, type: 'credit', openingBalance: 7000, archived: 1 }]
    expect(liabilityTotal(withArchivedDebt, txns)).toBe(930000 + 7000)
  })

  it('empty data is all zeros', () => {
    expect(availableFunds([], [])).toBe(0)
    expect(liabilityTotal(undefined, undefined)).toBe(0)
    expect(netWorth([], [])).toBe(0)
  })

  it('availableFunds honours asOf', () => {
    const dated = [{ accountId: 1, amount: -1000, date: '2026-11-30' }, { accountId: 1, amount: -2000, date: '2026-12-15' }]
    expect(availableFunds([cash], dated, { asOf: '2026-11-30' })).toBe(99000)
  })
})

describe('ledger — cardsOwing (credit cards only, each clamped at zero)', () => {
  it('counts only cards that owe something', () => {
    const cards = [
      { id: 10, type: 'credit', openingBalance: 0 },
      { id: 11, type: 'credit', openingBalance: 0 },
      { id: 12, type: 'credit', openingBalance: 0 },
      { id: 13, type: 'loan', openingBalance: 500000 },   // a loan account is not a card
    ]
    const txns = [
      { accountId: 10, amount: -110000 },
      { accountId: 11, amount: -30000 },
      { accountId: 12, amount: -5000 }, { accountId: 12, amount: 5000 },     // paid in full → zero
    ]
    const r = cardsOwing(cards, txns)
    expect(r.count).toBe(2)
    expect(r.total).toBe(140000)
    expect(r.cards.map((c) => c.account.id)).toEqual([10, 11])
    expect(r.cards.map((c) => c.owed)).toEqual([110000, 30000])
  })

  it('an overpaid card (negative balance) is not "owed" and does not offset another card', () => {
    const cards = [{ id: 1, type: 'credit', openingBalance: 0 }, { id: 2, type: 'credit', openingBalance: 0 }]
    const r = cardsOwing(cards, [{ accountId: 1, amount: -20000 }, { accountId: 2, amount: 50000 }])
    expect(r.total).toBe(20000)
    expect(r.count).toBe(1)
  })

  it('empty or missing data gives zeros', () => {
    expect(cardsOwing([], [])).toEqual({ count: 0, total: 0, cards: [] })
    expect(cardsOwing(undefined, undefined).total).toBe(0)
  })
})

describe('ledger — invariants that must hold by construction (§5)', () => {
  const twoLegTransfer = (from, to, amount, group) => [
    { accountId: from, amount: -amount, transferGroupId: group },
    { accountId: to, amount, transferGroupId: group },
  ]

  it('a transfer between two own accounts moves available funds but never changes net worth', () => {
    const before = netWorth([cash, gcash], [])
    const txns = twoLegTransfer(1, 2, 30000, 'g1')
    expect(netWorth([cash, gcash], txns)).toBe(before)
    expect(availableFunds([cash, gcash], txns)).toBe(150000)
    expect(balances([cash, gcash], txns).get(1)).toBe(70000)
    expect(balances([cash, gcash], txns).get(2)).toBe(80000)
  })

  it('paying a credit card from cash lowers cash and the amount owed equally; net worth is unchanged', () => {
    const purchase = [{ accountId: 3, amount: -60000 }]
    const afterPurchase = netWorth([cash, card], purchase)
    const payment = [...purchase, ...twoLegTransfer(1, 3, 60000, 'pay1')]
    expect(accountBalance(card, payment.filter((t) => t.accountId === 3))).toBe(0)
    expect(accountBalance(cash, payment.filter((t) => t.accountId === 1))).toBe(40000)
    expect(netWorth([cash, card], payment)).toBe(afterPurchase)
  })
})

describe('ledger — reconciliation (§10): balances always reconcile to openings + posted transactions', () => {
  const fixture = [
    { accountId: 1, amount: -12345, date: '2026-10-02' },
    { accountId: 1, amount: 250000, date: '2026-10-15' },
    { accountId: 2, amount: -999, date: '2026-11-01' },
    { accountId: 3, amount: -45000, date: '2026-11-03' },
    { accountId: 3, amount: 20000, date: '2026-11-20' },
    { accountId: 4, amount: 83333, date: '2026-12-01' },
  ]
  const signedOpenings = (accts) => accts.reduce((s, a) => s + (isLiability(a.type) ? -(a.openingBalance || 0) : (a.openingBalance || 0)), 0)
  const sumAmounts = (list) => list.reduce((s, t) => s + t.amount, 0)

  it('net worth = signed opening balances + every posted transaction amount', () => {
    expect(netWorth(accounts, fixture)).toBe(signedOpenings(accounts) + sumAmounts(fixture))
  })

  it('the same identity holds at any as-of date', () => {
    for (const asOf of ['2026-10-01', '2026-10-31', '2026-11-30', '2026-12-31']) {
      const upTo = fixture.filter((t) => t.date <= asOf)
      expect(netWorth(accounts, fixture, { asOf })).toBe(signedOpenings(accounts) + sumAmounts(upTo))
    }
  })

  it('every account balance reconciles individually', () => {
    const b = balances(accounts, fixture)
    for (const a of accounts) {
      const mine = fixture.filter((t) => t.accountId === a.id)
      expect(b.get(a.id)).toBe(isLiability(a.type) ? (a.openingBalance || 0) - sumAmounts(mine) : (a.openingBalance || 0) + sumAmounts(mine))
    }
  })
})

describe('ledger — openingBalanceFor (the inverse of accountBalance)', () => {
  const txns = [{ amount: -30000 }, { amount: 5000 }]

  it('gives the opening balance that makes an asset account come out to the typed balance', () => {
    const opening = openingBalanceFor({ type: 'savings' }, txns, 80000)
    expect(opening).toBe(105000)
    expect(accountBalance({ type: 'savings', openingBalance: opening }, txns)).toBe(80000)
  })

  it('does the same for a liability, where the balance is the amount owed', () => {
    const opening = openingBalanceFor({ type: 'credit' }, txns, 80000)
    expect(opening).toBe(55000)
    expect(accountBalance({ type: 'credit', openingBalance: opening }, txns)).toBe(80000)
  })

  it('round-trips for any balance, including zero and negative, with no transactions', () => {
    for (const type of ['cash', 'credit', 'loan']) {
      for (const desired of [0, 1, 123456, -500]) {
        expect(accountBalance({ type, openingBalance: openingBalanceFor({ type }, [], desired) }, [])).toBe(desired)
        expect(accountBalance({ type, openingBalance: openingBalanceFor({ type }, txns, desired) }, txns)).toBe(desired)
      }
    }
  })
})

describe('ledger — snapshot and comparison (the migration gate)', () => {
  const txns = [{ accountId: 1, amount: -5000, date: '2026-12-01' }, { accountId: 3, amount: -2000, date: '2026-12-02' }]

  it('a snapshot is plain JSON: per-account balances, available funds, liabilities, net worth, transaction count and total', () => {
    const s = ledgerSnapshot(accounts, txns)
    expect(s.balances[1]).toBe(95000)
    expect(s.balances[3]).toBe(2000)
    expect(s.available).toBe(95000 + 50000)
    expect(s.liabilities).toBe(2000 + 1000000)
    expect(s.netWorth).toBe(145000 - 1002000)
    expect(s.txnCount).toBe(2)
    expect(s.txnTotal).toBe(-7000)
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
  })

  it('identical data compares as ok, with no differences', () => {
    const r = compareSnapshots(ledgerSnapshot(accounts, txns), ledgerSnapshot(accounts, txns))
    expect(r.ok).toBe(true)
    expect(r.differences).toEqual([])
  })

  it('a changed balance fails the gate and names the account and both values', () => {
    const after = ledgerSnapshot(accounts, [...txns, { accountId: 2, amount: 1, date: '2026-12-03' }])
    const r = compareSnapshots(ledgerSnapshot(accounts, txns), after)
    expect(r.ok).toBe(false)
    expect(r.differences.some((d) => d.what === 'balance' && d.accountId === 2 && d.before === 50000 && d.after === 50001)).toBe(true)
    expect(r.differences.some((d) => d.what === 'netWorth')).toBe(true)
  })

  it('a vanished or added account fails the gate', () => {
    const missing = ledgerSnapshot(accounts.slice(0, 3), txns)
    const r = compareSnapshots(ledgerSnapshot(accounts, txns), missing)
    expect(r.ok).toBe(false)
    expect(r.differences.some((d) => d.what === 'balance' && d.accountId === 4 && d.after === undefined)).toBe(true)
  })

  it('a changed transaction count or total fails even when net worth happens to match', () => {
    const before = ledgerSnapshot([cash], [{ accountId: 1, amount: 100 }, { accountId: 1, amount: -100 }])
    const after = ledgerSnapshot([cash], [])
    const r = compareSnapshots(before, after)
    expect(r.ok).toBe(false)
    expect(r.differences.some((d) => d.what === 'txnCount')).toBe(true)
  })
})
