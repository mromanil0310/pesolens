// money.js — all monetary values in PesoLens are stored as integer centavos
// (minor units). This avoids floating-point errors like 0.1 + 0.2 !== 0.3.
// A value of 150000 means ₱1,500.00.

/** Parse a user/string/number peso value into integer centavos. */
export function toCentavos(value) {
  if (value === null || value === undefined || value === '') return 0
  // Route numbers through the same string parser: String(1.005) === '1.005'
  // (JS prints the shortest round-trip form), so decimal digits are read
  // exactly instead of through binary float (Math.round(1.005*100) === 100).
  let s = typeof value === 'number' ? String(value) : String(value).trim()
  if (!s) return 0
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  s = s.replace(/[₱$,\s]/g, '')
  if (s.startsWith('-')) {
    negative = true
    s = s.slice(1)
  } else if (s.endsWith('-')) {
    // Some bank exports put the minus sign after the number.
    negative = true
    s = s.slice(0, -1)
  }
  if (s === '' || isNaN(Number(s))) return 0
  const centavos = decimalStringToCentavos(s)
  return negative ? -centavos : centavos
}

/**
 * Convert a cleaned, non-negative decimal string (e.g. "1500.05") to integer
 * centavos using integer/string arithmetic, so there is no binary-float drift.
 * Values with more than two decimal places are rounded half-up on the third
 * digit (e.g. "1.005" → 101, "1.004" → 100), with carry handled correctly.
 */
function decimalStringToCentavos(s) {
  // Normalize scientific notation and any leftover oddities via Number first,
  // but keep the exact decimal text when it is a plain decimal.
  if (!/^\d*\.?\d*$/.test(s)) {
    // Fallback for exotic but numeric forms (e.g. "1e3"): float is acceptable
    // here because such forms don't occur for hand-typed/parsed peso cells.
    return Math.round(Number(s) * 100)
  }
  const [intPart = '0', fracRaw = ''] = s.split('.')
  const frac = (fracRaw + '000').slice(0, 3) // 2 kept + 1 for rounding
  let centavos = (Number(intPart) || 0) * 100 + Number(frac.slice(0, 2))
  if (Number(frac[2]) >= 5) centavos += 1
  return centavos
}

/** Convert integer centavos back to a plain number of pesos (for charts/export). */
export function toPesos(centavos) {
  return (centavos || 0) / 100
}

/** Format integer centavos as a localized peso string, e.g. ₱1,500.00. */
export function formatPeso(centavos, { sign = false, decimals = 2 } = {}) {
  const value = (centavos || 0) / 100
  const formatted = new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value))
  if (sign && centavos > 0) return '+' + formatted
  if (centavos < 0) return '-' + formatted
  return formatted
}

/**
 * Split a text from formatPeso into its parts, so the pesos can lead while the peso sign and the
 * centavos recede (the Peso Figure). sign + symbol + whole + cents is always the text it was given.
 * Returns null for anything that is not a plain peso amount (a dash, a compact label, other text).
 */
export function splitPeso(text) {
  const m = /^([+-]?)(₱)(\d{1,3}(?:,\d{3})*|\d+)(\.\d+)?$/.exec(typeof text === 'string' ? text : '')
  return m ? { sign: m[1], symbol: m[2], whole: m[3], cents: m[4] || '' } : null
}

/** Compact peso label for axes, e.g. ₱1.5k, ₱2.3M, ₱100.0B. */
export function formatPesoCompact(centavos) {
  const value = Math.abs((centavos || 0) / 100)
  const neg = centavos < 0 ? '-' : ''
  if (value >= 1_000_000_000_000) return `${neg}₱${(value / 1_000_000_000_000).toFixed(1)}T`
  if (value >= 1_000_000_000) return `${neg}₱${(value / 1_000_000_000).toFixed(1)}B`
  if (value >= 1_000_000) return `${neg}₱${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${neg}₱${(value / 1_000).toFixed(1)}k`
  return `${neg}₱${value.toFixed(0)}`
}

/**
 * Whole pesos when that fits in `maxChars` characters (the hole of a donut chart), otherwise the compact label.
 * The exact amount is always shown elsewhere on the page.
 */
export function formatPesoFit(centavos, maxChars = 9) {
  const whole = formatPeso(centavos, { decimals: 0 })
  return whole.length <= maxChars ? whole : formatPesoCompact(centavos)
}

/** Sum a list of centavo integers safely. */
export function sumCentavos(list) {
  return list.reduce((acc, n) => acc + (n || 0), 0)
}
