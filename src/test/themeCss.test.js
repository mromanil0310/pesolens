import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync } from 'node:fs'

// The stylesheet declares each theme colour twice: a plain light value (what a browser
// without light-dark() keeps) and a light-dark(light, dark) pair. If the two light
// halves drift apart, older phones would show different colours from newer ones.
const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8')

function tokensIn(block, re) {
  const out = new Map()
  for (const m of block.matchAll(re)) out.set(m[1], m.slice(2))
  return out
}

describe('theme tokens in global.css', () => {
  const plainBlock = css.slice(css.indexOf(':root {'), css.indexOf('@supports (color: light-dark'))
  const themedBlock = css.slice(css.indexOf('@supports (color: light-dark'))
  const plain = tokensIn(plainBlock, /^\s+--([a-z0-9-]+):\s*([^;]+);/gm)
  const themed = tokensIn(themedBlock, /^\s+--([a-z0-9-]+):\s*light-dark\(\s*(.+?),\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\s*\);/gm)

  it('declares a dark value for the main surfaces and text', () => {
    for (const name of ['bg', 'surface', 'ink', 'muted', 'heading', 'line', 'good', 'warn', 'danger']) {
      expect(themed.has(name)).toBe(true)
    }
  })

  it('every light-dark token has the same light value as its plain fallback', () => {
    const mismatched = []
    for (const [name, [light]] of themed) {
      if (plain.has(name) && plain.get(name)[0].trim() !== light.trim()) mismatched.push(name)
    }
    expect(mismatched).toEqual([])
  })

  it('every light-dark token has a plain fallback', () => {
    const missing = [...themed.keys()].filter((n) => !plain.has(n))
    expect(missing).toEqual([])
  })
})
