// identity.js — stable identifiers for cross-device data.
//
// The Dexie auto-increment `++id` primary key is only unique within one
// device's IndexedDB: a transaction's `id` on an iPhone has no relationship to
// any `id` on a MacBook. Importing/exporting between devices (two-device
// transfer, OCR capture) needs an identifier that means the same thing
// everywhere — a UUID, generated once at creation and carried along forever.
//
// crypto.randomUUID() is a standard browser global (iOS Safari 15.4+, every
// current desktop browser) and has also been a Node.js global since Node 19,
// so this one function works unmodified in the app and under `node --test`.

/** A fresh, globally-unique v4 UUID, used as a stable cross-device identifier. */
export function generateUid() {
  return crypto.randomUUID()
}
