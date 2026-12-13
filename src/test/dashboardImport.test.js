import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// F11: importing a statement is the app's main action, so a Dashboard that already has data must
// offer it directly instead of leaving it two clicks away inside Receipt Inbox. These checks keep
// the shortcut pointing at a tab that exists, and keep it the page's only filled (teal) button.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const dashboard = read('../pages/Dashboard.jsx')
const inbox = read('../pages/ReceiptInbox.jsx')

// The populated page head, i.e. everything before the first-run / populated split.
const head = dashboard.slice(dashboard.indexOf('<div className="page-head'), dashboard.indexOf('{!hasData ?'))

describe('Dashboard — Import a statement shortcut (F11)', () => {
  it('the page head links to the Statements tab of Receipt Inbox', () => {
    expect(/<Link[^>]*to="\/receipts\?tab=statements"/.test(head)).toBe(true)
  })

  it('the shortcut is the one primary button in the page head', () => {
    expect((head.match(/\bprimary\b/g) || []).length).toBe(1)
  })

  it('is shown only once there is data (first-run already has its own Import step)', () => {
    const shortcut = head.indexOf('/receipts?tab=statements')
    const guard = head.lastIndexOf('hasData', shortcut)
    expect(guard).toBeGreaterThan(-1)
  })

  it('has visible text, not just an icon', () => {
    expect(/Import a statement/.test(head)).toBe(true)
  })

  it('Receipt Inbox really opens the Statements tab for ?tab=statements', () => {
    expect(/params\.get\('tab'\) === 'statements'/.test(inbox)).toBe(true)
  })
})
