// inboxSizes.test.js — the Receipt Inbox's two tabs use one compact control size.
// Statements shows small step badges and compact controls; the Receipts & screenshots tab had full-size 40px buttons
// ("Choose pictures", "Import ZIP"), so the two tabs of one page did not match. On the desktop Receipt Inbox those
// buttons now take the compact size (.btn.sm, the size Insurance's "Adjust" and "Record payment" use). The phone's
// Scan page keeps its full-size buttons: they are the main action there, and a thumb needs the room.
// These read the source, as the other page guards do; the rendered sizes are checked in the browser.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const receipts = read('../pages/Receipts.jsx')
const css = read('../styles/global.css')
const count = (text, needle) => text.split(needle).length - 1

describe('the Receipts & screenshots tab uses the compact size on desktop', () => {
  it('has one size rule: compact on the desktop inbox, full size on the phone', () => {
    expect(receipts.includes("const sz = desktop ? ' sm' : ''")).toBe(true)
  })

  it('"Take photo", "Choose pictures" and "Import ZIP" all follow it', () => {
    expect(receipts.includes('className={`btn primary${sz}`}')).toBe(true)         // Take photo
    expect(receipts.includes("className={`btn ${desktop ? 'primary' : 'ghost'}${sz}`}")).toBe(true) // Choose pictures
    expect(receipts.includes('className={`btn primary${sz}`}><FileArchive')).toBe(true) // Import ZIP
  })

  it('no button in that row is left at a fixed size of its own', () => {
    expect(receipts.includes('className="btn primary"')).toBe(false)
    expect(receipts.includes('className="btn ghost"')).toBe(false)
  })

  it('the "Read N waiting" button follows it too', () => {
    expect(/<Button size=\{desktop \? 'sm' : undefined\} onClick=\{read\}>/.test(receipts)).toBe(true)
  })
})

describe('Import ZIP is teal, like Choose pictures (asked for by the owner)', () => {
  it('is a primary button', () => {
    expect(receipts.includes('className={`btn primary${sz}`}><FileArchive')).toBe(true)
    expect(receipts.includes('btn ghost${sz}')).toBe(false)
  })
})

describe('the Statements step badges are as tall as the tabs', () => {
  const imp = read('../pages/Import.jsx')
  it('the step row is marked', () => {
    expect(imp.includes('<div className="row wrap mb step-row"')).toBe(true)
  })
  it('its badges take the tab height: 32px, and 40px on a phone, from the same token as .chip', () => {
    expect(/\.step-row \.badge \{ min-height: var\(--control-h-sm\);/.test(css)).toBe(true)
    expect(/\.chip \{[^}]*min-height: var\(--control-h-sm\)/.test(css)).toBe(true)
  })
  it('other badges in the app keep their size', () => {
    expect(/\n\.badge \{[^}]*min-height/.test(css)).toBe(false)
  })
})

describe('the compact size is the shared one', () => {
  it('.btn.sm uses the compact control height, which grows to 40px on a phone', () => {
    expect(/\.btn\.sm \{ min-height: var\(--control-h-sm\)/.test(css)).toBe(true)
    expect(/--control-h-sm: 40px/.test(css)).toBe(true)
  })
  it('it is used once per control, with no inline height or font size', () => {
    expect(count(receipts, 'minHeight')).toBe(0)
    expect(count(receipts, 'fontSize')).toBe(0)
  })
})
