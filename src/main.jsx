import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { registerServiceWorker } from './lib/swUpdate.js'
import { ToastProvider } from './state/store.jsx'
import UpdateBanner from './components/UpdateBanner.jsx'
import { db, getMeta, setMeta } from './db/db.js'
import { backupBeforeUpgrade } from './db/migrationGate.js'
import { defaultCategories } from './lib/categories.js'
import { applyTheme } from './lib/theme.js'
import { ensurePersistentStorage, hasRealRecords } from './lib/persistentStorage.js'
import './styles/global.css'

// Set light/dark before anything renders so there is no flash of the wrong theme.
applyTheme()

// One-time bootstrap: make sure the default categories exist. Runs before the
// app renders so pages can rely on categories being present.
async function bootstrap() {
  // Before the FIRST database access: if an older database is about to be upgraded, keep a safety copy of it
  // on this device. If the copy cannot be made (e.g. storage is full) the upgrade still goes ahead, because
  // the migration gate cancels the whole upgrade if any balance would change.
  let safetyCopy = null
  try { safetyCopy = await backupBeforeUpgrade() } catch { /* the gate is the safety net */ }

  const count = await db.categories.count()
  if (safetyCopy) await setMeta('preMigrationBackup', { fromVersion: safetyCopy.fromVersion, takenAt: safetyCopy.takenAt, counts: safetyCopy.counts })
  if (count === 0) {
    await db.categories.bulkAdd(defaultCategories())
  }
  const installed = await getMeta('installedAt')
  if (!installed) await setMeta('installedAt', new Date().toISOString())
}

// Once there is something to protect, ask the browser again (at most weekly) to keep the data. Best effort, in the
// background: it never delays or breaks start-up.
async function keepDataSafe() {
  try {
    const first = await db.transactions.filter((t) => !t.isSample).first() // one row is enough
    if (!hasRealRecords(first ? [first] : [])) return
    await ensurePersistentStorage({ storage: navigator.storage, meta: { get: (k) => getMeta(k), set: setMeta } })
  } catch { /* best effort */ }
}

bootstrap().finally(() => {
  keepDataSafe()
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <HashRouter>
        <ToastProvider>
          <App />
          <UpdateBanner />
        </ToastProvider>
      </HashRouter>
    </React.StrictMode>
  )
})

// Register the offline service worker in production builds only (skipped in dev
// so Vite's hot reload is never served a stale cache).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    registerServiceWorker(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
