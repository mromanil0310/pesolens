import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { registerServiceWorker } from './lib/swUpdate.js'
import { ToastProvider } from './state/store.jsx'
import UpdateBanner from './components/UpdateBanner.jsx'
import { db, getMeta, setMeta } from './db/db.js'
import { defaultCategories } from './lib/categories.js'
import { applyTheme } from './lib/theme.js'
import './styles/global.css'

// Set light/dark before anything renders so there is no flash of the wrong theme.
applyTheme()

// One-time bootstrap: make sure the default categories exist. Runs before the
// app renders so pages can rely on categories being present.
async function bootstrap() {
  const count = await db.categories.count()
  if (count === 0) {
    await db.categories.bulkAdd(defaultCategories())
  }
  const installed = await getMeta('installedAt')
  if (!installed) await setMeta('installedAt', new Date().toISOString())
}

bootstrap().finally(() => {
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
