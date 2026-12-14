// monthLinks.js — carries the selected reporting month between pages through the address, so
// Dashboard → Details → back keeps the same month. Everything here is plain text in the URL; it
// touches no data, and anything unrecognised is ignored so a mistyped link can never break a page.

import { monthEndISO } from './dashboardFigures.js'
import { parseTransactionFilters } from './txnFilters.js'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/** "/reports?from=YYYY-MM-01&to=YYYY-MM-DD" covering exactly the given month. */
export function reportsLink(key) {
  return `/reports?from=${key}-01&to=${monthEndISO(key)}`
}

/** The valid { from, to } in a query string. A range that runs backwards is dropped entirely. */
export function parseReportRange(search) {
  const { from, to } = parseTransactionFilters(search)
  const out = {}
  if (from) out.from = from
  if (to) out.to = to
  if (out.from && out.to && out.from > out.to) return {}
  return out
}

/** The month key when [from, to] is exactly one whole calendar month, otherwise null. */
export function rangeMonth(from, to) {
  if (!from || !to || !/^\d{4}-\d{2}-01$/.test(from)) return null
  const key = from.slice(0, 7)
  return MONTH.test(key) && to === monthEndISO(key) ? key : null
}

/** "/dashboard?month=YYYY-MM". */
export function dashboardLink(key) {
  return `/dashboard?month=${key}`
}

/** A month from the address, but only if it is well-formed and one the Dashboard offers. */
export function resolveMonth(param, months) {
  return typeof param === 'string' && MONTH.test(param) && Array.isArray(months) && months.includes(param) ? param : null
}
