import { describe, it, expect } from '../testkit/expect.js'
import { detectPlatform, installStatus, installPromptText, SNOOZE_MS, DAY_MS } from '../lib/installPrompt.js'

const now = Date.UTC(2026, 11, 21)

describe('detectPlatform — read the UA string so the nudge speaks the right steps', () => {
  it('recognizes an iPhone', () => {
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15')).toBe('ios')
  })

  it('recognizes an iPad on older iPadOS that still identifies itself', () => {
    expect(detectPlatform('Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X)')).toBe('ios')
  })

  it('recognizes an Android phone', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36')).toBe('android')
  })

  it('recognizes macOS as desktop', () => {
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15')).toBe('desktop')
  })

  it('recognizes Windows as desktop', () => {
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')).toBe('desktop')
  })

  it('returns unknown for anything else (so the nudge stays silent rather than lie)', () => {
    expect(detectPlatform('curl/8.4.0')).toBe('unknown')
    expect(detectPlatform('')).toBe('unknown')
  })
})

describe('installStatus — when to show the add-to-Home-Screen nudge', () => {
  it('says nothing to a user who already installed the app', () => {
    const env = { installed: true, platform: 'ios' }
    expect(installStatus({ now, env, meta: {} })).toBe(null)
  })

  it('says nothing while a dismissal is still in effect', () => {
    const env = { installed: false, platform: 'ios' }
    const meta = { snoozedUntil: now + 5 * DAY_MS }
    expect(installStatus({ now, env, meta })).toBe(null)
  })

  it('speaks again once the dismissal has expired', () => {
    const env = { installed: false, platform: 'ios' }
    const meta = { snoozedUntil: now - DAY_MS }
    expect(installStatus({ now, env, meta }).platform).toBe('ios')
  })

  it('says nothing when the platform cannot be recognized — guessing steps would mislead', () => {
    const env = { installed: false, platform: 'unknown' }
    expect(installStatus({ now, env, meta: {} })).toBe(null)
  })

  it('invites installation on iPhone, Android, and desktop when no dismissal is held', () => {
    for (const platform of ['ios', 'android', 'desktop']) {
      const env = { installed: false, platform }
      expect(installStatus({ now, env, meta: {} }).platform).toBe(platform)
    }
  })

  it('snooze window is long enough that a dismissal is not aggravating', () => {
    expect(SNOOZE_MS >= 7 * DAY_MS).toBe(true)
  })
})

describe('installPromptText — Filipino-friendly words for each platform', () => {
  it('names Safari and the Share button on iOS', () => {
    const t = installPromptText('ios')
    expect(t.headline.length > 0).toBe(true)
    expect(t.steps.some((s) => /share/i.test(s))).toBe(true)
    expect(t.steps.some((s) => /home screen/i.test(s))).toBe(true)
  })

  it('names Chrome and Install on Android', () => {
    const t = installPromptText('android')
    expect(t.steps.some((s) => /chrome/i.test(s))).toBe(true)
    expect(t.steps.some((s) => /install/i.test(s))).toBe(true)
  })

  it('names the address-bar install icon on desktop', () => {
    const t = installPromptText('desktop')
    expect(t.steps.some((s) => /address bar/i.test(s))).toBe(true)
    expect(t.steps.some((s) => /install/i.test(s))).toBe(true)
  })

  it('every step is a short, self-contained line (no monster sentences)', () => {
    for (const platform of ['ios', 'android', 'desktop']) {
      for (const step of installPromptText(platform).steps) {
        expect(step.length <= 90).toBe(true)
      }
    }
  })
})
