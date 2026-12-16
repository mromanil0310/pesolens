// dueCards.test.js — Subscriptions, Insurance and Loans & Cards share one item layout.
//
// The Loans page set the format: a titled section holding a grid of small cards, each with a name, a pencil, a
// subtitle, the amount, a due badge and its actions. These tests pin that all three pages build their items from the
// one `DueCard` in DueBits.jsx (so they can't drift apart), and that Subscriptions no longer carries its own
// table-plus-phone-list. They read the page source, as the other page guards do.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const dueBits = read('../components/DueBits.jsx')
const loans = read('../pages/Loans.jsx')
const cards = read('../pages/CreditCards.jsx')
const subscriptions = read('../pages/Subscriptions.jsx')
const insurance = read('../pages/Insurance.jsx')
const count = (text, needle) => text.split(needle).length - 1

describe('the shared DueCard', () => {
  it('lives in DueBits.jsx and carries the whole card: title, edit pencil, amount, due badge and actions', () => {
    expect(dueBits.includes('export function DueCard')).toBe(true)
    const card = dueBits.slice(dueBits.indexOf('export function DueCard'))
    for (const part of ['row-title', 'icon-btn', 'value sm', 'mt-sm']) expect(card.includes(part)).toBe(true)
  })

  it('names its edit button, so a screen reader hears which item it edits', () => {
    const card = dueBits.slice(dueBits.indexOf('export function DueCard'))
    expect(/aria-label=\{`Edit \$\{/.test(card)).toBe(true)
  })
})

describe('every page builds its items from it', () => {
  it('Loans: loans and debts kept as accounts use DueCard; Credit Cards uses it once', () => {
    expect(loans.includes('DueCard')).toBe(true)
    expect(count(loans, '<DueCard')).toBe(2)
    expect(count(cards, '<DueCard')).toBe(1)
  })

  it('Subscriptions and Insurance use DueCard once each', () => {
    expect(count(subscriptions, '<DueCard')).toBe(1)
    expect(count(insurance, '<DueCard')).toBe(1)
  })

  it('no page hand-builds an item header any more', () => {
    expect(loans.includes('className="row-title"')).toBe(false)
    expect(cards.includes('className="row-title"')).toBe(false)
    expect(insurance.includes('className="row-title"')).toBe(false)
    // Subscriptions keeps exactly one: the name in a "possible subscription" suggestion row, which is not an item card.
    expect(count(subscriptions, 'className="row-title"')).toBe(1)
  })

  it('every page puts its items in the same two-column grid inside one titled card', () => {
    for (const text of [loans, cards, subscriptions, insurance]) expect(text.includes('<div className="grid cols-2">')).toBe(true)
  })
})

describe('Subscriptions is cards only', () => {
  it('has no table and no separate phone list', () => {
    for (const gone of ['<table', 'narrow-only', 'wide-only', 'item-stack', 'table-wrap']) {
      expect(subscriptions.includes(gone)).toBe(false)
    }
  })

  it('keeps what the table showed: amount, frequency, per-year cost, due badge, record payment, and the sample marker', () => {
    expect(subscriptions.includes('annualizedCost(')).toBe(true)
    expect(subscriptions.includes('Record payment')).toBe(true)
    expect(subscriptions.includes('Sample')).toBe(true)
  })
})

describe('Subscriptions puts your own subscriptions first', () => {
  it('"Your subscriptions" comes before the "Possible subscriptions" suggestions, which no longer shout in teal', () => {
    const mine = subscriptions.indexOf('<Card title="Your subscriptions">')
    const maybe = subscriptions.indexOf('Possible subscriptions')
    expect(mine).toBeGreaterThan(-1)
    expect(maybe).toBeGreaterThan(mine)
    // A page has one teal button. Twenty "It's a subscription" buttons were twenty of them.
    const suggestionRows = subscriptions.slice(maybe, subscriptions.indexOf('A due date counts as paid'))
    expect(suggestionRows.includes('variant="primary"')).toBe(false)
  })

  it('the empty state points to the suggestions below, not above', () => {
    expect(subscriptions.includes('suggestions above')).toBe(false)
  })
})

describe('what the old layouts did is not lost', () => {
  it('Insurance keeps its type badge, its adjust action and its matched-payment note', () => {
    expect(insurance.includes('typeLabel(')).toBe(true)
    expect(insurance.includes('Adjust')).toBe(true)
    expect(insurance.includes('Matched to')).toBe(true)
  })

  it('Loans keeps its paid-off badge, adjust and last payment; Credit Cards keeps its statement note and "no balance owed"', () => {
    for (const part of ['Paid off', 'Adjust', 'Last payment']) expect(loans.includes(part)).toBe(true)
    for (const part of ['Statement ', 'No balance owed']) expect(cards.includes(part)).toBe(true)
  })

  it('the page-level helpers stay: the summary cards, the explanatory footnote and the record-payment window', () => {
    for (const text of [loans, cards, subscriptions, insurance]) {
      expect(text.includes('className="card stat"')).toBe(true)
      expect(text.includes('RecordDueModal')).toBe(true)
      expect(text.includes('small muted mt')).toBe(true)
    }
  })
})
