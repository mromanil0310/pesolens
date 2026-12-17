// summaryFigures.test.js — each amount in the Dashboard's summary strip stays on one line. A large net result broke
// into "+" on one line and the amount on the next. The type now shrinks to fit its own box as the amount grows.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
const page = read('../pages/Dashboard.jsx')
const ui = read('../components/ui.jsx')
const css = read('../styles/global.css')
const fit = 'calc(100cqi / (var(--chars, 12) * 0.6))'

describe('the summary strip figures', () => {
  it('all five are drawn by the one component that tells the style how long the amount is', () => {
    expect(page.split('<Figure ').length - 1).toBe(5)
    expect(ui.includes("const style = { '--chars': text.length }")).toBe(true)
  })

  it('never wrap, and size to their own box up to the usual size', () => {
    expect(css.includes('.summary .figure { container-type: inline-size; align-self: end; }')).toBe(true)
    expect(css.includes(`.summary .value { display: block; line-height: 1; white-space: nowrap; font-size: min(var(--fs-value), ${fit}); }`)).toBe(true)
    expect(css.includes(`.summary .lead .value { font-size: min(var(--fs-display), ${fit}); }`)).toBe(true)
    expect(css.includes(`.summary .lead .value { font-size: min(var(--fs-headline), ${fit}); }`)).toBe(true)
  })

  it('put labels, amounts and notes on shared rows, so the cells line up', () => {
    const cell = css.split('\n').find((l) => l.startsWith('.summary > div {'))
    expect(cell.includes('grid-row: span 3; grid-template-rows: subgrid;')).toBe(true)
    expect(ui.includes('<span className="figure">')).toBe(true)
  })
})
