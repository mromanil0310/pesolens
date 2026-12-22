// Version string shown at the bottom of Settings so a bug report can name the
// exact deploy a user was on. The values that feed `formatVersion` at runtime
// are injected by Vite's `define` at build time (see vite.config.js); this file
// is kept pure so the formatting is testable without Vite.
//
// Format: "v<version> · <hash> · <date>", with middots as separators. Any field
// that is missing, empty, or the literal "dev" (a local non-release build) is
// left out; the trailing middot never appears.

function clean(value) {
  if (value == null) return ''
  const trimmed = String(value).trim()
  return trimmed
}

export function formatVersion({ version, hash, date } = {}) {
  const v = clean(version) || 'unknown'
  const prefixed = v.startsWith('v') ? v : `v${v}`
  const parts = [prefixed]
  const h = clean(hash)
  if (h && h !== 'dev') parts.push(h)
  const d = clean(date)
  if (d) parts.push(d)
  return parts.join(' · ')
}
