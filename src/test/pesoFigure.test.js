import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitPeso, formatPeso } from '../lib/money.js'

// The Peso Figure (DESIGN.md → Typography): the pesos lead, while the peso sign and the centavos recede.
const srcDir = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(srcDir, p), 'utf8')

function filesUnder(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) filesUnder(full, ext, out)
    else if (full.endsWith(ext)) out.push(full)
  }
  return out
}

describe('splitPeso — pesos, peso sign and centavos as separate parts', () => {
  it('splits a plain amount', () => {
    expect(splitPeso('₱19,147.00')).toEqual({ sign: '', symbol: '₱', whole: '19,147', cents: '.00' })
  })

  it('keeps the + or - sign with the figure, not the peso sign', () => {
    expect(splitPeso('+₱19,147.50')).toEqual({ sign: '+', symbol: '₱', whole: '19,147', cents: '.50' })
    expect(splitPeso('-₱1,500.00')).toEqual({ sign: '-', symbol: '₱', whole: '1,500', cents: '.00' })
  })

  it('handles zero, and amounts shown without decimals', () => {
    expect(splitPeso('₱0.00')).toEqual({ sign: '', symbol: '₱', whole: '0', cents: '.00' })
    expect(splitPeso('₱1,500')).toEqual({ sign: '', symbol: '₱', whole: '1,500', cents: '' })
  })

  it('handles the largest amount the app takes (11 digits, 2 decimals)', () => {
    expect(splitPeso('₱99,999,999,999.99')).toEqual({ sign: '', symbol: '₱', whole: '99,999,999,999', cents: '.99' })
  })

  it('puts back exactly the text it was given, so nothing is lost or reordered', () => {
    for (const c of [0, 5, 100, 150050, -150050, 9999999999999, -1]) {
      for (const opts of [{}, { sign: true }, { decimals: 0 }]) {
        const text = formatPeso(c, opts)
        const p = splitPeso(text)
        expect(p).not.toBe(null)
        expect(p.sign + p.symbol + p.whole + p.cents).toBe(text)
      }
    }
  })

  it('returns null for anything that is not a plain peso amount', () => {
    expect(splitPeso('—')).toBe(null)
    expect(splitPeso('12 items')).toBe(null)
    expect(splitPeso('₱1.5M')).toBe(null)
    expect(splitPeso('')).toBe(null)
    expect(splitPeso(undefined)).toBe(null)
  })
})

describe('Peso Figure — where it is used', () => {
  it('ui.jsx exports Peso, and Figure draws its amount through it', () => {
    const ui = read('components/ui.jsx')
    expect(/export function Peso\(/.test(ui)).toBe(true)
    const figure = ui.slice(ui.indexOf('export function Figure('), ui.indexOf('export function Stat('))
    expect(figure.includes('<Peso')).toBe(true)
  })

  it('a figure that has shrunk to fit is shown whole, so its centavos never fall under 12px', () => {
    const ui = read('components/ui.jsx')
    expect(/const RECEDE_MAX_CHARS = 13/.test(ui)).toBe(true)
    expect(/plain=\{text\.length > RECEDE_MAX_CHARS\}/.test(ui)).toBe(true)
  })

  it('every .amt cell draws its amount through Peso, so columns and lists read the same way', () => {
    const bad = []
    for (const f of filesUnder(srcDir, '.jsx')) {
      const text = readFileSync(f, 'utf8')
      for (const m of text.matchAll(/className=(?:"[^"]*\bamt\b[^"]*"|\{`[^`]*\bamt\b[^`]*`\})[^>]*>([^<]*(?:<(?!\/)[^>]*>[^<]*)*?)<\//g)) {
        if (/formatPeso\(/.test(m[1]) && !/<Peso\b/.test(m[1])) bad.push(f.replace(srcDir, '') + ': ' + m[1].slice(0, 60))
      }
    }
    expect(bad).toEqual([])
  })

  it('the stylesheet sets the sign and the centavos smaller and lighter, in the muted colour for neutral figures', () => {
    const css = read('styles/global.css')
    expect(/\.cur,\s*\.cents\s*\{[^}]*font-size:\s*0\.6em/.test(css)).toBe(true)
    expect(/\.cur,\s*\.cents\s*\{[^}]*font-weight:\s*var\(--fw-medium\)/.test(css)).toBe(true)
    expect(/:not\(\.pos\):not\(\.neg\)[^{]*\.cents/.test(css)).toBe(true)
  })
})
