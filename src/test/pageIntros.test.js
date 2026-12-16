// pageIntros.test.js — the line under each Financial Dues page title is one line.
// The paragraph is capped at 62ch (about 80 characters in the app's type), and the Subscriptions, Loans and Credit
// Cards intros fit one line (Loans, at 78 characters, is the longest that does). Insurance and Financial Dues wrapped
// onto two. Keeping every intro to 78 characters or fewer (a date in braces counts as 12) means the five pages read
// alike and the title stays close to the cards.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const PAGES = {
  'Financial Dues': '../pages/Dues.jsx', Subscriptions: '../pages/Subscriptions.jsx', Insurance: '../pages/Insurance.jsx',
  Loans: '../pages/Loans.jsx', 'Credit Cards': '../pages/CreditCards.jsx',
}
const MAX = 78

function intro(file) {
  const m = read(file).match(/<h1>[^<]*<\/h1>\s*<p>([\s\S]*?)<\/p>/)
  return m ? m[1].replace(/\{[^}]*\}+/g, 'Dec 31, 2027').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : null
}

describe('every Financial Dues page has a one-line intro', () => {
  for (const [name, file] of Object.entries(PAGES)) {
    it(`${name}: has one, of ${MAX} characters or fewer`, () => {
      const text = intro(file)
      expect(text === null).toBe(false)
      expect(text.length).toBeGreaterThan(0)
      expect(text.length <= MAX).toBe(true)
    })
  }
})

// Receipt Inbox keeps every word of its privacy line, so it is not shortened: the width cap is lifted for it instead.
describe('the Receipt Inbox intro runs on one line with its full wording', () => {
  const page = read('../pages/ReceiptInbox.jsx')
  it('keeps the whole sentence', () => {
    expect(page.includes('Bring in statements, receipts and screenshots. Everything is read on this computer — nothing is uploaded.')).toBe(true)
  })
  it('is marked wide, and a wide page head has no line-length cap', () => {
    expect(page.includes('<div className="page-head wide">')).toBe(true)
    const css = read('../styles/global.css')
    const cap = css.indexOf('.page-head p { max-width: 62ch; }')
    const lift = css.indexOf('.page-head.wide p { max-width: none; }')
    expect(cap).toBeGreaterThan(-1)
    expect(lift > cap).toBe(true)
  })
})

describe('the two that wrapped keep what they have to say', () => {
  it('Financial Dues still says how far ahead it looks, with the date', () => {
    expect(read('../pages/Dues.jsx').includes('formatDate(dueHorizon(today))')).toBe(true)
  })
  it('Financial Dues still says that nothing leaves your accounts until you pay', () => {
    expect(/until you pay|only when you pay/i.test(intro('../pages/Dues.jsx'))).toBe(true)
  })
  it('Insurance still says premiums are linked to dues', () => {
    expect(/premiums linked to/i.test(intro('../pages/Insurance.jsx'))).toBe(true)
  })
})
