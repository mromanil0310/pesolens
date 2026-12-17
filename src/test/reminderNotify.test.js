// reminderNotify.test.js — the browser side of the reminder: ask permission, show the pop-up, open the app when it is
// tapped. Everything stays on the device: the pop-up is raised by the page itself through the app's own service worker.
import { describe, it } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '../testkit/expect.js'
import { reminderPermission, requestReminderPermission, showReminder } from '../lib/reminderNotify.js'

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')

describe('reminderPermission', () => {
  it('is "unsupported" where the browser has no notifications or no service worker', () => {
    expect(reminderPermission({})).toBe('unsupported')
    expect(reminderPermission({ Notification: { permission: 'granted' } })).toBe('unsupported')
    expect(reminderPermission({ serviceWorker: {} })).toBe('unsupported')
  })

  it('otherwise reports what the browser says', () => {
    for (const p of ['default', 'granted', 'denied']) {
      expect(reminderPermission({ Notification: { permission: p }, serviceWorker: {} })).toBe(p)
    }
  })
})

describe('requestReminderPermission', () => {
  it('asks only when it has not been asked yet', async () => {
    let asked = 0
    const env = { serviceWorker: {}, Notification: { permission: 'default', requestPermission: async () => { asked++; return 'granted' } } }
    expect(await requestReminderPermission(env)).toBe('granted')
    expect(asked).toBe(1)
    for (const permission of ['granted', 'denied']) {
      const settled = { serviceWorker: {}, Notification: { permission, requestPermission: async () => { asked++; return 'granted' } } }
      expect(await requestReminderPermission(settled)).toBe(permission)
    }
    expect(asked).toBe(1)
  })

  it('does not throw where notifications do not exist', async () => {
    expect(await requestReminderPermission({})).toBe('unsupported')
  })
})

describe('showReminder', () => {
  it('raises a plain pop-up through the service worker, with no amounts in it', async () => {
    const shown = []
    const reg = { showNotification: async (title, options) => { shown.push({ title, options }) } }
    await showReminder(reg, 'daily')
    expect(shown.length).toBe(1)
    expect(shown[0].title).toBe('PesoLens')
    expect(shown[0].options.body).toBe('Time to record today’s money in and out.')
    expect(shown[0].options.tag).toBe('pesolens-record-reminder')
    expect(shown[0].options.icon).toBe('./icons/icon-192.png')
  })
})

describe('wiring', () => {
  it('the service worker opens or focuses the app when the pop-up is tapped', () => {
    const sw = read('../../public/sw.js')
    expect(sw.includes("addEventListener('notificationclick'")).toBe(true)
    expect(sw.includes('clients.openWindow')).toBe(true)
    expect(sw.includes('.focus()')).toBe(true)
  })

  it('shows on the computer and phone Dashboards, in both Settings screens, and ticks from the app shell', () => {
    expect(read('../pages/Dashboard.jsx').includes('<RecordReminder')).toBe(true)
    expect(read('../pages/mobile/Today.jsx').includes('<RecordReminder')).toBe(true)
    expect(read('../pages/Settings.jsx').includes('<ReminderSettings')).toBe(true)
    expect(read('../pages/mobile/MobileSettings.jsx').includes('<ReminderSettings')).toBe(true)
    expect(read('../App.jsx').includes('useReminderTicker')).toBe(true)
  })

  it('the Settings card is honest that the pop-up needs the app open', () => {
    const card = read('../components/ReminderSettings.jsx')
    expect(card.includes('while PesoLens is open')).toBe(true)
    expect(card.includes('Send a test')).toBe(true)
    expect(card.includes('Nothing is sent')).toBe(true)
  })
})
