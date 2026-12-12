// swUpdate.js — register the service worker and notice when a newer release has
// finished downloading. The new version waits until the user chooses to reload.

let waiting = null
let reloading = false
const listeners = new Set()

function announce(worker) {
  waiting = worker
  listeners.forEach((fn) => fn(true))
}

/** Call `fn(true)` once an update is ready. Returns an unsubscribe function. */
export function onUpdateReady(fn) {
  listeners.add(fn)
  if (waiting) fn(true)
  return () => listeners.delete(fn)
}

export function applyUpdate() {
  if (!waiting) return
  reloading = true
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

export async function registerServiceWorker(url, sw = navigator.serviceWorker) {
  sw.addEventListener('controllerchange', () => {
    if (reloading) window.location.reload()
  })
  const registration = await sw.register(url)
  // With no controller this is the first install: there is nothing to replace.
  if (registration.waiting && sw.controller) announce(registration.waiting)
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && sw.controller) announce(worker)
    })
  })
  return registration
}
