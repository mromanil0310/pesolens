// persistentStorage.js — ask the browser to keep this app's data when the device is short on space.
//
// Browsers decide this themselves and mostly by engagement: the first-run ask (ModeSetup) happens before the user
// has any records, when a "no" is most likely. So it is asked again later, once there is something to protect, at
// most once a week. It is a request to the browser on this device; nothing is sent anywhere. Even when kept, the
// data is still lost if the user clears site data, so backups stay the real protection.

export const RETRY_MS = 7 * 24 * 60 * 60 * 1000
const ASKED_KEY = 'persistAskedAt'

/** True when at least one record is the user's own (not sample data). */
export function hasRealRecords(txns) {
  return (txns || []).some((t) => !t.isSample)
}

/**
 * @param {{ storage: StorageManager|undefined, meta: { get(key): Promise<any>, set(key, value): Promise<any> }, now?: number }} input
 * @returns {Promise<'unsupported'|'kept'|'waiting'|'granted'|'denied'>}
 */
export async function ensurePersistentStorage({ storage, meta, now = Date.now() }) {
  if (!storage?.persist || !storage?.persisted) return 'unsupported'
  try {
    if (await storage.persisted()) return 'kept'
    const last = await meta.get(ASKED_KEY)
    if (last && now - last < RETRY_MS) return 'waiting'
    await meta.set(ASKED_KEY, now)
    return (await storage.persist()) ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}
