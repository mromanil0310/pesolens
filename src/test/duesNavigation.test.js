// duesNavigation.test.js — where things live.
//
//   · Subscriptions, Insurance and Loans & Cards are reached only through Financial Dues (a tab bar), not from the
//     sidebar, and Financial Dues links to nothing else.
//   · Accounts holds only the money you have — cash, wallets and savings. Cards, loans, subscriptions and insurance
//     are Financial Dues.
//   · Financial Dues and Receivables use the same card layout as Insurance.
// These read the source, as the other page guards do; the rendered result is checked in the browser.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const app = read('../App.jsx')
const tabs = (() => { try { return read('../components/DuesTabs.jsx') } catch { return '' } })()
const dues = read('../pages/Dues.jsx')
const accounts = read('../pages/Accounts.jsx')
const receivables = read('../pages/Receivables.jsx')
const dueBits = read('../components/DueBits.jsx')
const pages = { subscriptions: read('../pages/Subscriptions.jsx'), insurance: read('../pages/Insurance.jsx'), loans: read('../pages/Loans.jsx'), cards: read('../pages/CreditCards.jsx') }
const count = (text, needle) => text.split(needle).length - 1
const routesIn = (text) => [...text.matchAll(/(?:to=|to:\s*)['"{`]+(\/[a-z-]*)/g)].map((m) => m[1])

describe('the sidebar', () => {
  it('lists Subscriptions, Insurance and Loans & Cards under Financial Dues, not as top-level entries', () => {
    for (const route of ['/subscriptions', '/insurance', '/loans', '/cards']) {
      const line = app.split('\n').find((l) => l.includes(`to: '${route}'`))
      expect(line).toBeDefined()
      expect(line.includes("parent: '/dues'")).toBe(true)
    }
    expect(app.includes('!n.parent')).toBe(true)
  })

  it('still routes to all three, so every link and bookmark keeps working', () => {
    for (const route of ['/subscriptions', '/insurance', '/loans', '/cards']) expect(app.includes(`to: '${route}'`)).toBe(true)
  })

  it('keeps Financial Dues lit while you are on one of its pages', () => {
    expect(app.includes('useLocation')).toBe(true)
  })
})

describe('the Financial Dues tab bar', () => {
  it('exists, and links to Financial Dues and exactly Subscriptions, Insurance, Loans and Credit Cards', () => {
    expect(tabs.length).toBeGreaterThan(0)
    expect(routesIn(tabs).sort()).toEqual(['/cards', '/dues', '/insurance', '/loans', '/subscriptions'])
  })

  it('is shown on Financial Dues and on each of its four pages', () => {
    expect(dues.includes('<DuesTabs')).toBe(true)
    for (const text of Object.values(pages)) expect(text.includes('<DuesTabs')).toBe(true)
  })
})

describe('Financial Dues links only to those three', () => {
  it('every link on the page goes to Subscriptions, Insurance, Loans or Credit Cards', () => {
    const found = [...new Set(routesIn(dues))]
    for (const to of found) expect(['/subscriptions', '/insurance', '/loans', '/cards'].includes(to)).toBe(true)
    expect(found.length).toBeGreaterThan(0)
  })

  it('builds its items from the shared DueCard grid, like Insurance', () => {
    expect(count(dues, '<DueCard')).toBeGreaterThan(0)
    expect(dues.includes('item-stack')).toBe(false)
    expect(dues.includes('<div className="grid cols-2">')).toBe(true)
  })
})

describe('Accounts holds only cash, wallets and savings', () => {
  it('no longer lists subscriptions, insurance, loans or credit cards', () => {
    for (const gone of ['ObligationList', 'useSubscriptions', 'useInsurancePolicies', 'useLoans', "navigate('/subscriptions')", "navigate('/insurance')", "navigate('/loans')", 'Other liabilities']) {
      expect(accounts.includes(gone)).toBe(false)
    }
  })

  it('shows what you have, not what you owe', () => {
    expect(accounts.includes('What you owe')).toBe(false)
    expect(accounts.includes('Net position')).toBe(false)
  })

  it('only offers money-you-have types when adding or editing an account', () => {
    const modal = read('../components/AccountModal.jsx')
    expect(modal.includes("group === 'asset'")).toBe(true)
  })

  it('a loan kept as an account is still reachable, on Loans', () => {
    expect(pages.loans.includes('AccountModal')).toBe(true)
  })
})

describe('Receivables', () => {
  it('uses the shared card grid for loans lent and expected income', () => {
    expect(count(receivables, '<DueCard')).toBe(2)
    expect(receivables.includes('item-stack')).toBe(false)
    expect(count(receivables, '<div className="grid cols-2">')).toBe(2)
  })

  it('records a repayment or receipt into the assigned account, with no account to choose', () => {
    const collect = receivables.slice(receivables.indexOf('function CollectModal'), receivables.indexOf('function ExpectedIncomeModal'))
    const receive = receivables.slice(receivables.indexOf('function ReceiveModal'))
    for (const modal of [collect, receive]) {
      expect(modal.includes('<AccountSelect')).toBe(false)
      expect(modal.includes('accountId: Number(accountId)')).toBe(false)
    }
  })

  it('says which account the money goes into', () => {
    expect(receivables.includes('AssignedAccount')).toBe(true)
  })

  it('the shared card can leave out the edit pencil, since a receivable is never edited', () => {
    expect(dueBits.includes('onEdit &&')).toBe(true)
  })
})
