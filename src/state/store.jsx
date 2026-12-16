import { chartPalette, getResolvedTheme } from '../lib/theme.js'
import { createContext, useContext, useState, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getMeta } from '../db/db.js'
import { loadDerivedLoans } from '../db/loanService.js'

// ---- Live data hooks (reactive — update automatically on any DB change) ----

export function useAccounts() {
  return useLiveQuery(() => db.accounts.toArray(), [], null)
}

export function useTransactions() {
  return useLiveQuery(() => db.transactions.orderBy('date').reverse().toArray(), [], null)
}

export function useCategories() {
  return useLiveQuery(() => db.categories.toArray(), [], null)
}

export function useBudgets() {
  return useLiveQuery(() => db.budgets.toArray(), [], null)
}

export function useSubscriptions() {
  return useLiveQuery(() => db.subscriptions.toArray(), [], null)
}

export function useInsurancePolicies() {
  return useLiveQuery(() => db.insurancePolicies.toArray(), [], null)
}

// Loans WITH their installments paid worked out from the payments recorded against them (src/lib/loans.js).
// Every page reads loans through this hook, never straight from the table.
export function useLoans() {
  return useLiveQuery(() => loadDerivedLoans(), [], null)
}

// Money you expect (loans you lent, expected bonuses), newest first. See src/lib/receivables.js.
export function useReceivables() {
  return useLiveQuery(() => db.receivables.orderBy('id').reverse().toArray(), [], null)
}

export function useRules() {
  return useLiveQuery(() => db.rules.toArray(), [], null)
}

export function useImportBatches() {
  return useLiveQuery(() => db.importBatches.orderBy('importedAt').reverse().toArray(), [], null)
}

export function useMeta(key, fallback = null) {
  return useLiveQuery(() => getMeta(key, fallback), [key], fallback)
}

// ---- Category colors (stable per category name) ----

const CHART_VARS = ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--chart-6', '--chart-7', '--chart-8']
// Hex equivalents of the --chart-* CSS variables (light and dark sets live in
// lib/theme.js), for libraries (Recharts) that render colors into SVG where CSS
// variables are less reliable. Pages that draw charts call useChartPalette()
// so they redraw when the theme changes.

function hashIndex(name) {
  let h = 0
  const s = String(name || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % CHART_VARS.length
}

export function categoryColor(name) {
  return `var(${CHART_VARS[hashIndex(name)]})`
}

export function categoryHex(name) {
  return chartPalette(getResolvedTheme()).categories[hashIndex(name)]
}

// ---- Toast notifications ----

const ToastCtx = createContext({ push: () => {} })
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((message, tone = 'default', ms = 3200) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms)
  }, [])
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>{t.message}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
