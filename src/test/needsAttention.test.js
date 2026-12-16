// needsAttention.test.js — the "Needs attention" figure reads the same on every Financial Dues page.
// Before, Subscriptions said "0 subscriptions", Insurance "0 policies", and Loans and Credit Cards "Nothing due" for
// the same situation. One helper words it and one component draws it, so the four pages cannot drift apart again.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { attentionLabel } from '../lib/dues.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const count = (text, needle) => text.split(needle).length - 1
const pages = {
  subscriptions: read('../pages/Subscriptions.jsx'), insurance: read('../pages/Insurance.jsx'),
  loans: read('../pages/Loans.jsx'), cards: read('../pages/CreditCards.jsx'),
}
const dueBits = read('../components/DueBits.jsx')

describe('attentionLabel', () => {
  it('says "Nothing due" when nothing needs attention, whatever the noun', () => {
    expect(attentionLabel(0, 'loan')).toBe('Nothing due')
    expect(attentionLabel(0, 'policy', 'policies')).toBe('Nothing due')
  })
  it('counts one in the singular and more in the plural', () => {
    expect(attentionLabel(1, 'loan')).toBe('1 loan')
    expect(attentionLabel(2, 'loan')).toBe('2 loans')
    expect(attentionLabel(1, 'policy', 'policies')).toBe('1 policy')
    expect(attentionLabel(3, 'policy', 'policies')).toBe('3 policies')
    expect(attentionLabel(2, 'credit card')).toBe('2 credit cards')
  })
  it('treats a missing or negative count as nothing', () => {
    expect(attentionLabel(undefined, 'loan')).toBe('Nothing due')
    expect(attentionLabel(-1, 'loan')).toBe('Nothing due')
  })
})

describe('the figure is drawn once and used by all four pages', () => {
  it('DueBits holds the only "Needs attention" label', () => {
    expect(dueBits.includes('export function NeedsAttention')).toBe(true)
    expect(count(dueBits, 'Needs attention')).toBeGreaterThan(0)
  })
  for (const [name, text] of Object.entries(pages)) {
    it(`${name} uses it once and has no wording of its own`, () => {
      expect(count(text, '<NeedsAttention')).toBe(1)
      expect(text.includes('Needs attention')).toBe(false)
      expect(text.includes("'Nothing due'")).toBe(false)
      expect(text.includes("polic${")).toBe(false)
    })
  }
  it('each page names its own thing, in the singular and plural', () => {
    expect(/<NeedsAttention[^>]*singular="subscription"/.test(pages.subscriptions)).toBe(true)
    expect(/<NeedsAttention[^>]*singular="policy" plural="policies"/.test(pages.insurance)).toBe(true)
    expect(/<NeedsAttention[^>]*singular="loan"/.test(pages.loans)).toBe(true)
    expect(/<NeedsAttention[^>]*singular="credit card"/.test(pages.cards)).toBe(true)
  })
})
