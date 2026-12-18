// capacitorConfig.test.js — guards for the Capacitor Android shell.
//
// Capacitor wraps the same web app in a native Android (and later iOS) shell.
// The same hard rules still apply: no cleartext HTTP, no mixed content, no
// debug bridge on release builds, and the native scheme must stay same-origin
// so our CSP's `connect-src 'self'` keeps protecting the user.
//
// This test fails the suite if capacitor.config.json drifts away from those
// guarantees. Add a new assertion here whenever a new setting is introduced
// that could weaken the privacy / security posture, so the next person has to
// flip it on purpose, not by accident.

import { describe, it, expect } from '../testkit/expect.js'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CONFIG_PATH = ROOT + 'capacitor.config.json'

describe('capacitor.config.json', () => {
  it('exists at the project root', () => {
    expect(existsSync(CONFIG_PATH)).toBe(true)
  })

  const config = existsSync(CONFIG_PATH)
    ? JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
    : {}

  it('names the PesoLens app with a reverse-DNS appId', () => {
    expect(config.appName).toBe('PesoLens')
    expect(typeof config.appId).toBe('string')
    expect(/^[a-z][a-z0-9_.]+\.[a-z][a-z0-9_.]+$/.test(config.appId)).toBe(true)
  })

  it('bundles the web build from dist/, never a remote URL', () => {
    expect(config.webDir).toBe('dist')
    // server.url, if ever set, would load the app over the network — a privacy
    // and security no-go. It must stay absent.
    expect(config.server && config.server.url).toBeFalsy()
  })

  it('forbids cleartext HTTP and mixed content', () => {
    expect(config.server && config.server.cleartext).toBe(false)
    expect(config.android && config.android.allowMixedContent).toBe(false)
  })

  it('uses https:// for both androidScheme and iosScheme so the app origin stays same-origin', () => {
    // Capacitor serves the bundled web app at https://localhost/ on both
    // platforms with these settings, which keeps `connect-src 'self'`
    // effective inside the WebView. The default iOS scheme is capacitor://,
    // which would break the CSP — don't fall back to it.
    expect(config.server && config.server.androidScheme).toBe('https')
    expect(config.server && config.server.iosScheme).toBe('https')
  })

  it('never ships the native WebView debug bridge enabled, on either platform', () => {
    // Android: webContentsDebuggingEnabled lets any connected Chrome inspect
    // the WebView. iOS: the same flag lets Safari's Web Inspector attach.
    // Fine for a developer, a hole on a user's device. Keep both off at
    // config level so a release build cannot accidentally ship them on.
    expect(config.android && config.android.webContentsDebuggingEnabled).toBe(false)
    expect(config.ios && config.ios.webContentsDebuggingEnabled).toBe(false)
  })

  it('does not opt into loading other origins', () => {
    const nav = config.server && config.server.allowNavigation
    expect(!nav || nav.length === 0).toBe(true)
  })
})
