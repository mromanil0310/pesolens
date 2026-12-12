import { describe, it, expect } from '../testkit/expect.js'
import { THEME_PREFS, normalizePref, resolveTheme, chartPalette } from '../lib/theme.js'

describe('theme preference', () => {
  it('offers System, Light and Dark', () => {
    expect(THEME_PREFS.map((p) => p.value)).toEqual(['system', 'light', 'dark'])
  })

  it('treats anything unknown or missing as "system"', () => {
    expect(normalizePref('dark')).toBe('dark')
    expect(normalizePref('light')).toBe('light')
    expect(normalizePref('system')).toBe('system')
    expect(normalizePref(null)).toBe('system')
    expect(normalizePref('purple')).toBe('system')
  })

  it('"system" follows the device; an explicit choice ignores it', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('chartPalette', () => {
  it('has the same number of colours in both themes, and they differ', () => {
    const light = chartPalette('light')
    const dark = chartPalette('dark')
    expect(light.categories.length).toBe(8)
    expect(dark.categories.length).toBe(8)
    expect(light.moneyOut).not.toBe(dark.moneyOut) // the navy bar would vanish on a dark background
  })

  it('has a neutral grey in both themes that no category uses', () => {
    for (const theme of ['light', 'dark']) {
      const p = chartPalette(theme)
      expect(typeof p.neutral).toBe('string')
      expect(p.categories.includes(p.neutral)).toBe(false)
    }
  })

  it('falls back to the light palette for an unknown theme', () => {
    expect(chartPalette('???').moneyIn).toBe(chartPalette('light').moneyIn)
  })
})
