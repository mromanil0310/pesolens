// deviceMode.js — Mobile Mode (capture) vs Desktop Mode (manage).
//
// The mode is an explicit choice the user confirms, saved on this device.
// Detection only RECOMMENDS one, and never looks at the window size: resizing
// a laptop browser must not change how the app behaves.
//
// A mode scopes the experience. It is not a security boundary: both read the
// same local database.

export const MODE_KEY = 'deviceMode'
export const MODES = ['mobile', 'desktop']

/**
 * @param {{userAgent?:string, uaMobile?:boolean, coarsePointer?:boolean,
 *   screenShortSide?:number, hasRealData?:boolean}} signals
 */
export function suggestMode({ userAgent = '', uaMobile, coarsePointer = false, screenShortSide = 1024, hasRealData = false } = {}) {
  // Someone who already keeps records here has been using the full app.
  if (hasRealData) return 'desktop'
  if (uaMobile === true) return 'mobile'
  if (/iPhone|iPod|Android.+Mobile|Windows Phone/i.test(userAgent)) return 'mobile'
  if (coarsePointer && screenShortSide < 600) return 'mobile'
  return 'desktop'
}

/** Read the signals from a browser `window` (the physical screen, not the window). */
export function readDeviceSignals(win) {
  return {
    userAgent: win.navigator?.userAgent || '',
    uaMobile: win.navigator?.userAgentData?.mobile,
    coarsePointer: Boolean(win.matchMedia?.('(pointer: coarse)').matches),
    screenShortSide: Math.min(win.screen?.width || 1024, win.screen?.height || 1024),
  }
}
