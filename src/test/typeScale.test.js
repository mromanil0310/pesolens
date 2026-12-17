import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The type scale is part of the design system (DESIGN.md → Typography): six sizes,
// named by role, and nothing else sets a size. These checks keep it that way.
const srcDir = fileURLToPath(new URL('..', import.meta.url))
const css = readFileSync(join(srcDir, 'styles/global.css'), 'utf8')

const SCALE = {
  '--fs-caption': 12,
  '--fs-ui': 14,
  '--fs-body': 16,
  '--fs-value': 20,
  '--fs-headline': 26,
  '--fs-display': 34,
}

function filesUnder(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) filesUnder(full, ext, out)
    else if (full.endsWith(ext)) out.push(full)
  }
  return out
}

describe('type scale — tokens', () => {
  it('defines exactly the six steps with the agreed sizes', () => {
    const declared = new Map([...css.matchAll(/^\s+(--fs-[a-z]+):\s*(\d+)px;/gm)].map((m) => [m[1], Number(m[2])]))
    expect([...declared.entries()].sort()).toEqual(Object.entries(SCALE).sort())
  })

  it('nothing on the scale is smaller than 12px', () => {
    expect(Math.min(...Object.values(SCALE))).toBe(12)
  })

  it('weights are the four every platform font really has', () => {
    const declared = new Map([...css.matchAll(/^\s+(--fw-[a-z]+):\s*(\d+);/gm)].map((m) => [m[1], Number(m[2])]))
    expect([...declared.values()].sort()).toEqual([400, 500, 600, 700])
  })

  it('buttons, fields and segmented controls share one height, taller on touch screens', () => {
    expect(/--control-h:\s*40px;/.test(css)).toBe(true)
    expect(/--control-h-sm:\s*32px;/.test(css)).toBe(true)
    const touch = css.slice(css.indexOf('Touch: 44px'))
    expect(/--control-h:\s*44px;/.test(touch)).toBe(true)
    expect(/--control-h-sm:\s*40px;/.test(touch)).toBe(true)
  })
})

describe('type scale — the stylesheet uses only the scale', () => {
  it('every font-size is a step from the scale (or inherits)', () => {
    const bad = []
    for (const m of css.matchAll(/font-size:\s*([^;}]+)/g)) {
      const v = m[1].trim()
      const step = /^var\((--fs-[a-z]+)\)$/.exec(v)
      if (v === 'inherit') continue
      // One exception: a figure that shrinks to fit its box, never above a step of the scale (DESIGN.md → Typography).
      const fitted = /^min\(var\((--fs-[a-z]+)\), calc\(100cqi \/ \(var\(--chars, 12\) \* 0\.6\)\)\)$/.exec(v)
      if (fitted && fitted[1] in SCALE) continue
      // The second exception: the peso sign and centavos of a Peso Figure sit at 0.6em of the figure.
      if (v === '0.6em') continue
      if (!step || !(step[1] in SCALE)) bad.push(v)
    }
    expect(bad).toEqual([])
  })

  it('0.6em is used only by the peso sign and the centavos of a Peso Figure', () => {
    const users = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^}]*font-size:\s*0\.6em[^}]*\}/g)].map((m) => m[1].trim())
    for (const sel of users) expect(sel).toBe('.cur, .cents')
  })

  it('every font-weight is 400, 500, 600 or 700 (or a weight token)', () => {
    const bad = []
    for (const m of css.matchAll(/font-weight:\s*([^;}]+)/g)) {
      const v = m[1].trim()
      if (/^(400|500|600|700)$/.test(v) || /^var\(--fw-[a-z]+\)$/.test(v)) continue
      bad.push(v)
    }
    expect(bad).toEqual([])
  })

  it('headings take their sizes from the scale, not from the browser', () => {
    for (const sel of ['h1', 'h2', 'h3, h4']) {
      expect(new RegExp(`^${sel} \\{ font-size: var\\(--fs-`, 'm').test(css)).toBe(true)
    }
  })

  it('form fields are 16px, so phones do not zoom the page when one is tapped', () => {
    expect(/font-family: inherit; font-size: var\(--fs-body\); color: var\(--ink\);/.test(css)).toBe(true)
  })
})

describe('type scale — pages carry no typography of their own', () => {
  it('no inline fontSize, fontWeight, lineHeight or letterSpacing in any page or component', () => {
    const offenders = []
    for (const file of filesUnder(srcDir, '.jsx')) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/\b(fontSize|fontWeight|lineHeight|letterSpacing)\s*:\s*([^,}]+)/g)) {
        if (/^(CHART_TEXT|TIP_TEXT)\b/.test(m[2].trim())) continue // the shared chart text sizes
        offenders.push(`${file.slice(srcDir.length)}: ${m[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
