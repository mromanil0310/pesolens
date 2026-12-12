// theme.js — light / dark appearance. The choice (System, Light or Dark) lives
// only on this device, in localStorage, so it can be applied before the first
// paint. Nothing about it is sent anywhere or included in backups.
//
// CSS does the real work: styles.css declares every colour with light-dark(),
// and this module only sets `data-theme` on <html> (absent = follow the device).

export const THEME_KEY = 'pesolens-theme'

export const THEME_PREFS = [
  { value: 'system', label: 'Match my device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Anything unrecognised (or missing) means "follow the device". */
export function normalizePref(value) {
  return value === 'light' || value === 'dark' ? value : 'system'
}

/** The theme actually shown, given the preference and whether the device is dark. */
export function resolveTheme(pref, systemDark) {
  const p = normalizePref(pref)
  if (p === 'system') return systemDark ? 'dark' : 'light'
  return p
}

// Chart colours are drawn into SVG, so they are chosen here rather than in CSS.
// The dark set is lighter and a touch softer so bars and slices stay readable.
const PALETTES = {
  light: {
    categories: ['#16a394', '#1d4e7a', '#e0a52b', '#c0607a', '#5b8a72', '#8a6bb0', '#d07a45', '#4a9bc2'],
    moneyIn: '#16a394',
    moneyOut: '#1d4e7a',
    net: '#e0a52b',
    neutral: '#8b98a8', // "Other categories": a quiet grey that is not any one category
  },
  dark: {
    categories: ['#34c4b3', '#6fa8dc', '#e8b84d', '#d9839c', '#82b898', '#ae94d3', '#e39d70', '#63b5de'],
    moneyIn: '#34c4b3',
    moneyOut: '#6fa8dc',
    net: '#e8b84d',
    neutral: '#8794a4',
  },
}

export function chartPalette(theme) {
  return PALETTES[theme] || PALETTES.light
}

// ---- Browser glue (skipped under Node, where tests run) ----

const listeners = new Set()
const hasDOM = typeof window !== 'undefined' && typeof document !== 'undefined'

function mediaQuery() {
  return hasDOM && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
}

export function getThemePref() {
  if (!hasDOM) return 'system'
  try { return normalizePref(window.localStorage.getItem(THEME_KEY)) } catch { return 'system' }
}

export function getResolvedTheme() {
  return resolveTheme(getThemePref(), Boolean(mediaQuery()?.matches))
}

/** Put the current choice on <html> and tint the browser's address bar to match. */
export function applyTheme() {
  if (!hasDOM) return
  const pref = getThemePref()
  const root = document.documentElement
  if (pref === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', pref)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', getResolvedTheme() === 'dark' ? '#0a1119' : '#0f2b46')
}

export function setThemePref(pref) {
  if (hasDOM) {
    try { window.localStorage.setItem(THEME_KEY, normalizePref(pref)) } catch { /* private mode: the choice just won't persist */ }
  }
  applyTheme()
  listeners.forEach((fn) => fn())
}

export function subscribeTheme(fn) {
  listeners.add(fn)
  const mq = mediaQuery()
  const onDevice = () => { applyTheme(); fn() }
  mq?.addEventListener?.('change', onDevice)
  return () => { listeners.delete(fn); mq?.removeEventListener?.('change', onDevice) }
}
