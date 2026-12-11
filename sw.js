/* PesoLens service worker — gives the app offline support with no build-time
 * tooling. Strategy:
 *   - Navigations: network-first, falling back to the cached app shell so the
 *     app opens even with no connection.
 *   - Same-origin GET assets (JS/CSS/icons/fonts/wasm): stale-while-revalidate —
 *     serve from cache instantly, refresh the cache in the background.
 *   - Everything else and all cross-origin requests: passed straight through
 *     (PesoLens makes no third-party data calls; nothing financial is sent out).
 *
 * The cache version and precache list below are REPLACED at build time by the
 * precache-sw plugin in vite.config.mjs, so a release caches the exact hashed
 * JS/CSS bundles that first paint needs (QA-DEF-0006 — otherwise "offline right
 * after first load" could miss the bundles). The 'dev' fallbacks keep the raw
 * file valid when served unbuilt.
 */
self.__BUILD_HASH__ = 'baba213506'          // replaced with a content hash at build
self.__PRECACHE_ASSETS__ = ["./assets/index-BDs6bZnC.js","./assets/index-BR887I-Y.css"]        // replaced with the built JS/CSS bundle list
const CACHE_VERSION = 'pesolens-' + (self.__BUILD_HASH__ || 'v1')
const APP_SHELL = './'
const SHELL_ASSETS = [APP_SHELL, './index.html', './manifest.webmanifest', './icons/favicon.svg', './icons/icon-192.png']

self.addEventListener('install', (event) => {
  // Precache the app shell AND the build's first-load bundles, so the very first
  // offline reload works without waiting for a second online, controlled visit.
  const toCache = [...SHELL_ASSETS, ...(self.__PRECACHE_ASSETS__ || [])]
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(toCache)).catch(() => {})
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // never touch cross-origin

  // App navigations → network first, fall back to cached shell (offline).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)  // network-guard-allow: same-origin cache-then-network for the app's own assets
        .then((res) => {
          caches.open(CACHE_VERSION).then((c) => c.put(APP_SHELL, res.clone())).catch(() => {})
          return res
        })
        .catch(() => caches.match(request).then((r) => r || caches.match(APP_SHELL) || caches.match('./index.html')))
    )
    return
  }

  // Static assets → stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)  // network-guard-allow: same-origin cache-then-network for the app's own assets
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone()
            caches.open(CACHE_VERSION).then((c) => c.put(request, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => cached)
      return cached || network
    })
  )
})
