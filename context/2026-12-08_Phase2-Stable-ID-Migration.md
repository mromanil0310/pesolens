# Phase 2 — Stable cross-device identifiers (§2.3)

**Branch:** `feat/two-device-transfer` · **Status:** done, gates green

Added `db.version(3)` to `src/db/db.js`: a globally-unique `uid` (UUID v4, via
`crypto.randomUUID()` in new `src/lib/identity.js`) on `accounts` and
`transactions`, plus provenance fields (`sourceDeviceId`, `exportBatchId`) for
records that arrive via the future `.peso` transfer. A `uid`-generating
Dexie `creating` hook (verified empirically against `fake-indexeddb` to fire
for both `.add()` and `.bulkAdd()`) means every future insert gets one
automatically — no call site had to change. `getDeviceId()` added for this
device's own stable id, persisted in the existing `meta` store.

Refactored schema declarations into an exported `applySchema(instance)` so
the migration-safety test runs the REAL version chain — not a duplicate — by
seeding a frozen v1+v2 fixture, then reopening it through `applySchema` and
asserting (`src/test/migration-v3.test.js`): row counts unchanged, the
transfer-pair `transferGroupId` link intact, every pre-existing row backfilled
with a distinct `uid`, liability-balance math identical before/after, and new
post-migration inserts also get a `uid` via the hook.

Also verified live: the dev browser's own already-existing (pre-Phase-2) v2
IndexedDB database upgraded silently on reload, with sample data load/remove
and the Transactions list all working, no console errors.

**Note for the owner:** found `package-lock.json`'s root `devDependencies`
listing `@vitejs/plugin-react`, `jsdom`, `vite-plugin-pwa`, `vitest` — all
pre-existing drift from before the project deliberately moved off them (per
project `CLAUDE.md`), unrelated to this work. Left untouched; only added
`fake-indexeddb` (test-only, for this migration test) to `package.json`.

**Gates:** `npm run verify` → 125/125 tests pass (incl. the new migration
test), build succeeds, bundle scan clean.

Next: `.peso` transfer format + crypto hardening (§2.2).
