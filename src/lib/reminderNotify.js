// reminderNotify.js — the browser side of the record reminder: ask permission, raise the pop-up.
//
// The pop-up is raised by this page through the app's own service worker, on this device. No push service,
// no server, no email or text message is involved, and the text carries no financial data.
// (A browser cannot wake a fully closed app on a schedule without a push server, so the pop-up appears while
// PesoLens is open — even in the background; otherwise the in-app reminder shows the next time it is opened.)

import { reminderText } from './recordReminder.js'

const defaultEnv = () => ({
  Notification: typeof Notification === 'undefined' ? undefined : Notification,
  serviceWorker: typeof navigator === 'undefined' ? undefined : navigator.serviceWorker,
})

/** 'unsupported' | 'default' | 'granted' | 'denied' */
export function reminderPermission(env = defaultEnv()) {
  if (!env.Notification || !env.serviceWorker) return 'unsupported'
  return env.Notification.permission
}

/** Ask the browser for permission, only if it has not been settled yet. Must be called from a tap or click. */
export async function requestReminderPermission(env = defaultEnv()) {
  const current = reminderPermission(env)
  if (current !== 'default') return current
  try {
    return await env.Notification.requestPermission()
  } catch {
    return reminderPermission(env)
  }
}

export async function showReminder(registration, frequency) {
  await registration.showNotification('PesoLens', {
    body: reminderText(frequency),
    tag: 'pesolens-record-reminder',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
  })
}

/** The service-worker registration to raise a pop-up through, or null where there is none (e.g. dev server). */
export async function reminderRegistration(env = defaultEnv()) {
  if (!env.serviceWorker) return null
  try {
    return (await env.serviceWorker.getRegistration()) || null
  } catch {
    return null
  }
}
