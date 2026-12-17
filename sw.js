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
self.__BUILD_HASH__ = '5873f22cdb'          // replaced with a content hash at build
self.__PRECACHE_ASSETS__ = ["./assets/pdf.worker.min-yatZIOMy.mjs","./assets/index-Ckfms31a.css","./assets/index-uCMWka49.js","./assets/xlsx-D9UGuzH6.js","./assets/index-DcX5LJXM.js","./assets/pdf-CcZYcL52.js","./assets/pdf.worker.min-DgRcL-GR.js"]        // replaced with the built JS/CSS bundle list
const CACHE_VERSION = 'pesolens-' + (self.__BUILD_HASH__ || 'v1')
const APP_SHELL = './'
const SHELL_ASSETS = [APP_SHELL, './index.html', './manifest.webmanifest', './icons/favicon.svg', './icons/icon-192.png']
// Text-recognition files are large and rarely change: their own cache, kept
// across releases. Bump the number when the Tesseract version changes.
const OCR_CACHE = 'pesolens-ocr-6'
const OCR_ASSETS = ['./ocr/worker.min.js', './ocr/tesseract-core-simd-lstm.wasm.js', './ocr/eng.traineddata.gz']

// Everything cached here is the app's own static file, identical for every
// request, so a server's `Vary` header must not turn an offline hit into a miss
// (module scripts send `Origin`; the precache request does not).
const ANY_VARY = { ignoreVary: true }

self.addEventListener('install', (event) => {
  // Precache the app and its code so the very first offline reload works.
  const toCache = [...SHELL_ASSETS, ...(self.__PRECACHE_ASSETS__ || [])]
  event.waitUntil(
    Promise.all([
      // If this fails the new version does not install, and the old one stays.
      caches.open(CACHE_VERSION).then((cache) => cache.addAll(toCache)),
      caches.open(OCR_CACHE).then(async (cache) => {
        for (const url of OCR_ASSETS) {
          if (!(await cache.match(url, ANY_VARY))) await cache.add(url)
        }
      }).catch(() => {}),
    ])
  )
  // No skipWaiting here: a new release waits until the user chooses to reload,
  // so an open page never loses the files it still needs.
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

// The "time to record" pop-up: tapping it brings PesoLens forward (or opens it). Nothing is fetched or sent.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => 'focus' in w)
      return open ? open.focus() : self.clients.openWindow(self.registration.scope)
    })
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION && k !== OCR_CACHE).map((k) => caches.delete(k))))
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
        .catch(async () => (await caches.match(request, ANY_VARY)) || (await caches.match(APP_SHELL, ANY_VARY)) || caches.match('./index.html', ANY_VARY))
    )
    return
  }

  // Text-recognition files → cache first (never re-downloaded in the background).
  if (url.pathname.includes('/ocr/')) {
    event.respondWith(
      caches.open(OCR_CACHE).then(async (cache) => {
        const cached = await cache.match(request, ANY_VARY)
        if (cached) return cached
        const res = await fetch(request)  // network-guard-allow: the app's own OCR files
        if (res.status === 200) cache.put(request, res.clone()).catch(() => {})
        return res
      })
    )
    return
  }

  // Static assets → stale-while-revalidate.
  event.respondWith(
    caches.match(request, ANY_VARY).then((cached) => {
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
