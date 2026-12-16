// loansCardsSplit.test.js — Loans and Credit Cards are two pages under Financial Dues, not one.
// They owe differently: a loan is a fixed monthly installment toward a balance that runs down; a card is a balance
// that moves with use, paid against a statement. One page holding both made each page's totals mean neither.
// These read the source, as the other page guards do; the rendered result is checked in the browser.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => { try { return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8') } catch { return '' } }
const app = read('../App.jsx')
const tabs = read('../components/DuesTabs.jsx')
const dues = read('../pages/Dues.jsx')
const loans = read('../pages/Loans.jsx')
const cards = read('../pages/CreditCards.jsx')
const reports = read('../pages/Reports.jsx')
const count = (text, needle) => text.split(needle).length - 1

describe('Credit Cards is its own page', () => {
  it('exists, builds its items from the shared card, and has the cards form and payment window', () => {
    expect(cards.length).toBeGreaterThan(0)
    expect(count(cards, '<DueCard')).toBe(1)
    expect(cards.includes('function CreditCardModal')).toBe(true)
    expect(cards.includes('<RecordDueModal')).toBe(true)
    expect(cards.includes('<div className="grid cols-2">')).toBe(true)
  })

  it('is headed "Credit Cards" and has the tab bar', () => {
    expect(cards.includes('<h1>Credit Cards</h1>')).toBe(true)
    expect(cards.includes('<DuesTabs')).toBe(true)
  })

  it('knows nothing about loans', () => {
    for (const gone of ['LoanModal', 'useLoans', 'db.loans', 'AdjustInstallmentModal', 'AccountModal']) expect(cards.includes(gone)).toBe(false)
  })

  it('its figures are about cards: what is owed, what is due this month, what needs attention', () => {
    expect(cards.includes('cardsOwing(')).toBe(true)
    expect(cards.includes('Total owed')).toBe(true)
  })
})

describe('Loans is loans only', () => {
  it('is headed "Loans", keeps its loan form, adjusting and payment, and the debts kept as accounts', () => {
    expect(loans.includes('<h1>Loans</h1>')).toBe(true)
    for (const kept of ['function LoanModal', 'AdjustInstallmentModal', '<RecordDueModal', 'AccountModal', 'Other debts']) expect(loans.includes(kept)).toBe(true)
  })

  it('knows nothing about credit cards', () => {
    for (const gone of ['CreditCardModal', 'cardRows', 'cardsOwing', 'cardStatus', 'cardDueItem', "type === 'credit'", 'Add credit card']) expect(loans.includes(gone)).toBe(false)
  })

  it('every figure is a loan figure', () => {
    expect(loans.includes('Credit Cards')).toBe(false)
    expect(loans.includes('credit card')).toBe(false)
  })
})

describe('both are reached only through Financial Dues', () => {
  it('each is a route under Financial Dues with its own name, and the old combined name is gone', () => {
    expect(/to: '\/loans', parent: '\/dues', label: 'Loans'/.test(app)).toBe(true)
    expect(/to: '\/cards', parent: '\/dues', label: 'Credit Cards'/.test(app)).toBe(true)
    expect(app.includes('Loans & Cards')).toBe(false)
  })

  it('the tab bar has a tab for each', () => {
    expect(tabs.includes("to: '/loans', label: 'Loans'")).toBe(true)
    expect(tabs.includes("to: '/cards', label: 'Credit Cards'")).toBe(true)
    expect(tabs.includes('Loans & Cards')).toBe(false)
  })

  it('Financial Dues sends "Manage loans" to Loans and "Manage credit cards" to Credit Cards', () => {
    expect(/\[KIND_LOAN\]: \{ to: '\/loans'/.test(dues)).toBe(true)
    expect(/\[KIND_CARD\]: \{ to: '\/cards'/.test(dues)).toBe(true)
  })

  it('Reports points at both pages by name', () => {
    expect(reports.includes('Loans &amp; Cards')).toBe(false)
    expect(reports.includes('Financial Dues')).toBe(true)
  })
})
