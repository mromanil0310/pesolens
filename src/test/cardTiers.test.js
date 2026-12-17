import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// DESIGN.md → The Three Tiers Rule: one hero per page, cards for working surfaces, supporting lists flat.
const srcDir = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(srcDir, p), 'utf8')
const css = read('styles/global.css')

describe('three tiers — the stylesheet', () => {
  it('the hero is the one card with the larger radius and the larger shadow', () => {
    expect(/--radius-lg:\s*20px;/.test(css)).toBe(true)
    expect(/\.card\.hero\s*\{[^}]*border-radius:\s*var\(--radius-lg\)/.test(css)).toBe(true)
    expect(/\.card\.hero\s*\{[^}]*box-shadow:\s*var\(--shadow\)/.test(css)).toBe(true)
  })

  it('a flat section has no box: no fill, no border, no shadow, no padding', () => {
    const rule = /\.card\.flat\s*\{([^}]*)\}/.exec(css)
    expect(rule).not.toBe(null)
    for (const part of ['background: transparent', 'border: 0', 'box-shadow: none', 'padding: 0']) expect(rule[1].includes(part)).toBe(true)
  })

  it('a flat section keeps its title, with a rule under it', () => {
    expect(/\.card\.flat \.card-title\s*\{[^}]*border-bottom:\s*1px solid var\(--line-strong\)/.test(css)).toBe(true)
  })
})

describe('three tiers — the hero figure', () => {
  it('a stat hero shows its figure at the display size, still shrinking to fit its box', () => {
    expect(/\.stat\.hero \.figure \.value\s*\{[^}]*font-size:\s*min\(var\(--fs-display\), calc\(100cqi \/ \(var\(--chars, 12\) \* 0\.6\)\)\)/.test(css)).toBe(true)
  })
})

describe('three tiers — where they are used', () => {
  it('Card takes a flat prop', () => {
    const ui = read('components/ui.jsx')
    expect(/export function Card\(\{[^)]*\bflat\b/.test(ui)).toBe(true)
  })

  it('the Dashboard has exactly one hero (the summary), and its supporting lists are flat', () => {
    const page = read('pages/Dashboard.jsx')
    expect(page.split('hero').length - 1).toBe(1)
    expect(/card summary hero/.test(page)).toBe(true)
    expect(/<Card flat title=\{isCurrentMonth \? 'Recent activity'/.test(page)).toBe(true)
    expect(/<Card flat title=\{<span className="row"[^>]*><Lightbulb/.test(page)).toBe(true)
  })

  it('the phone Today page has exactly one hero, the day’s spend', () => {
    const page = read('pages/mobile/Today.jsx')
    expect(page.split('hero').length - 1).toBe(1)
  })

  it('on the phone Today page the supporting lists are flat', () => {
    const page = read('pages/mobile/Today.jsx')
    expect(/<Card flat title="By category"/.test(page)).toBe(true)
    expect(/<Card flat title="Entries"/.test(page)).toBe(true)
  })
})
