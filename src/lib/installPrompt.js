// installPrompt.js — when and how to invite the user to add PesoLens to their
// Home Screen (iPhone), install it (Android), or dock it (desktop). The site is
// already a working PWA; the proactive nudge replaces the hidden-in-Settings help
// for first-time visitors, so they discover the app without digging.
//
// Pure: it reads the environment and a snooze marker, and says what to do and
// what to say. Nothing sent anywhere.

export const DAY_MS = 24 * 60 * 60 * 1000
// 30 days: installing is a one-time ask; a weekly re-prompt would be nagging.
export const SNOOZE_MS = 30 * DAY_MS

/** Read a UA string and name the platform the install steps should speak to. */
export function detectPlatform(userAgent = '') {
  const ua = userAgent.toLowerCase()
  if (/iphone|ipad|ipod/.test(ua)) return 'ios'
  if (/android/.test(ua)) return 'android'
  if (/macintosh|mac os x|windows|linux/.test(ua)) return 'desktop'
  return 'unknown'
}

/**
 * Returns null when there is nothing to say, otherwise `{ platform }` so the
 * caller can render the right text.
 *
 * env:  { installed, platform }
 * meta: { snoozedUntil }
 */
export function installStatus({ now, env, meta = {} }) {
  if (env.installed) return null
  if (env.platform === 'unknown') return null
  if (meta.snoozedUntil && meta.snoozedUntil > now) return null
  return { platform: env.platform }
}

export function installPromptText(platform) {
  if (platform === 'ios') {
    return {
      headline: 'Add PesoLens to your Home Screen',
      why: 'It opens like an app and your records stay on this phone.',
      steps: [
        'In Safari, tap the Share button at the bottom.',
        'Scroll and tap "Add to Home Screen".',
        'Tap Add.',
      ],
    }
  }
  if (platform === 'android') {
    return {
      headline: 'Install PesoLens',
      why: 'It opens like an app and your records stay on this phone.',
      steps: [
        'In Chrome, tap the three-dot menu.',
        'Tap "Install app" or "Add to Home screen".',
        'Tap Install.',
      ],
    }
  }
  return {
    headline: 'Install PesoLens on your computer',
    why: 'It opens in its own window and your records stay on this computer.',
    steps: [
      'In Chrome or Edge, find the install icon in the address bar.',
      'Click it, then Install.',
    ],
  }
}
