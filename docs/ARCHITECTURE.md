# PesoLens — Architecture

PesoLens is a **local-first, client-only** web app. There is no backend. Everything — parsing,
categorization, analytics, storage — runs in the browser.

## High-level

```
┌───────────────────────────── Browser (user's device) ─────────────────────────────┐
│                                                                                     │
│  React UI (pages/)  ──uses──▶  pure logic (lib/)  ──reads/writes──▶  IndexedDB      │
│       │                              │                                (Dexie)       │
│       └── live queries ◀── dexie-react-hooks (useLiveQuery) ◀─────────┘             │
│                                                                                     │
│  Files (CSV/XLSX/PDF) are read in-memory only. Backups are generated in-memory and  │
│  downloaded. Nothing is sent over the network (the only network use is loading the  │
│  app's own static assets, which the service worker then caches for offline use).    │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## Folder map

```
src/
├── db/
│   ├── db.js              Dexie schema, account/balance helpers, dedupe hash, data wipes
│   ├── importService.js   prepare (categorize + dedupe) and commit an import batch
│   ├── transferExport.js  build an encrypted `.peso` export for this device's own second device
│   ├── transferImport.js  idempotent, atomic import of a `.peso` file from another device
│   └── seed.js            optional sample dataset (all rows flagged isSample)
├── lib/                   pure, framework-free, unit-tested logic
│   ├── money.js           integer-centavos money (no floats)
│   ├── format.js          date parsing/formatting, month helpers
│   ├── categories.js      default categories + built-in PH merchant rules
│   ├── categorize.js      local categorization engine
│   ├── transfers.js       internal-transfer detection
│   ├── subscriptions.js   recurring-payment detection
│   ├── analytics.js       dashboard/report figures (transfers excluded)
│   ├── parsers.js         CSV (Papa), Excel (SheetJS), PDF (PDF.js)
│   ├── importAdapters.js  header auto-mapping + row normalization + PDF line parsing
│   ├── backup.js          dump/restore + AES-GCM/PBKDF2 encryption + integrity checksum
│   ├── crypto.js          shared AES-GCM/PBKDF2 primitives (used by backup.js and transferFormat.js)
│   ├── identity.js        globally-unique `uid` generation (crypto.randomUUID) + device id
│   ├── transferFormat.js  the `.peso` two-device-transfer file format (AAD-hardened encryption)
│   ├── ocrParser.js       pure OCR-text → {amount,date,merchant,...} extraction (engine not wired up — see below)
│   └── exportData.js      CSV/Excel export
├── state/store.js         live-data hooks, category colors, toast provider
├── components/            Card, Button, Modal, etc.; Onboarding; TransferReconcile
├── pages/                 Dashboard, Transactions, Import, Accounts, Budgets,
│                          Subscriptions, Reports, Settings
├── styles/global.css      design system (navy / white / teal / neutrals)
├── main.jsx               bootstrap (seeds default categories), router, providers
└── App.jsx                layout shell: sidebar (desktop) + bottom nav (mobile)
```

## Data model (IndexedDB via Dexie)

- **accounts** — name, institution, type, openingBalance (centavos), currency, isSample, `uid`
  (globally-unique, stable across devices — see Two-device transfer below)
- **transactions** — accountId, date, description, originalDescription, amount (signed centavos),
  type (`income|expense|transfer`), category, reference, transferGroupId, dedupeHash, importBatchId,
  reviewed, isSample, notes, `uid`, `sourceDeviceId`, `exportBatchId`
- **categories** — name, kind (`income|expense|transfer`), system
- **rules** — match (substring), category (user-taught categorization)
- **budgets** — category, limit (centavos) — a recurring monthly limit
- **subscriptions** — name, merchantKey, amount, frequency, nextDate, status (`suggested|confirmed|ignored`)
- **importBatches** — source, fileName, accountId, count, importedAt, mapping
- **meta** — key/value settings (installedAt, sampleLoaded, …)

### Money
All amounts are **signed integer centavos**. `+` = money in, `−` = money out. This avoids
floating-point drift. Conversion and formatting live in `lib/money.js`.

### Financial correctness
- Internal transfers (`type === 'transfer'` or any `transferGroupId`) are **excluded** from all
  income/expense/cash-flow figures, so moving money between your own accounts is never
  double-counted.
- Credit-card accounts treat a positive balance as **amount owed**: purchases (money out) increase
  it, payments (money in) reduce it. Net worth = assets − liabilities.
- Imports are de-duplicated per account via a stable `dedupeHash` (account + date + amount +
  normalized description), both against existing records and within the same batch.
- Original description and amount are preserved alongside any edits.

## Two-device transfer

PesoLens has no server to sync through, so moving data between a user's own two devices (e.g.
phone → laptop) happens via an exported file: Settings → "Transfer between your devices" produces
a password-encrypted `.peso` file, sent by whatever means the user likes (AirDrop, Share Sheet,
plain download) and opened in PesoLens on the other device.

- Every account and transaction carries a globally-unique `uid` (`lib/identity.js`,
  `crypto.randomUUID()`), set once on creation and never reused. This is what lets the two devices
  agree on "the same record" without a central database — added as an additive Dexie v3 migration
  that backfills a `uid` onto every existing row, so it's safe on an already-in-use database.
- Export (`db/transferExport.js`) is **incremental**: only transactions created locally since the
  last successful export are included (tracked by a device-local watermark), and anything already
  imported *from* another device is never re-exported — so data can't bounce endlessly between two
  devices. `{ full: true }` resends everything, for a first-time or recovery send.
- Import (`db/transferImport.js`) is **append-only, idempotent, and atomic**: records are matched
  by `uid` and skipped if already present (importing the same file twice is a no-op), and the whole
  batch commits in one Dexie transaction, so a failure partway through leaves zero partial rows.
- The `.peso` file format (`lib/transferFormat.js`) reuses the same AES-GCM/PBKDF2 primitives as
  encrypted backups (`lib/crypto.js`, extracted so both share one implementation), extended with
  **AAD** (additional authenticated data): the package header (format version, batch id, source
  device id, record count) is bound into the GCM authentication tag, so tampering with the header
  is detected even though the header itself is deliberately left unencrypted (readable without the
  password, for diagnostics).
- A pure, OCR-engine-agnostic text parser (`lib/ocrParser.js`) exists for a planned
  photograph-a-receipt capture flow, but no camera UI or actual OCR engine is wired up yet — see
  `context/2026-12-08_Phase5-OCR-Parser.md` for why that was deferred, and
  `docs/MANUAL-QA-CHECKLIST.md` for what still needs a physical device before any of this ships to
  real users.

## Build & offline
- **JSX** is compiled by Vite's built-in **esbuild** (React automatic runtime). PesoLens does *not*
  use `@vitejs/plugin-react` — esbuild is faster and this app doesn't need Babel-based Fast Refresh.
  All JSX therefore lives in `.jsx` files.
- **Offline** is handled by a small hand-written service worker (`public/sw.js`), registered from
  `main.jsx` in production builds, plus a static `public/manifest.webmanifest`. The worker is
  network-first for navigations (cached app-shell fallback when offline) and
  stale-while-revalidate for same-origin assets; it never touches cross-origin requests. This
  replaces a build-time PWA plugin — fewer moving parts, no extra runtime dependency, and exact
  control over what is cached. Bump `CACHE_VERSION` in `sw.js` on release.
- Routing uses **`HashRouter`**, so the app works from any static host or sub-path without server
  rewrites, and the build uses a relative `base`.

## Why no server
Privacy is the product. With no backend there is no place for financial data to leak, no account to
breach, and nothing to pay for. The trade-off — browser storage can be cleared — is mitigated by
easy, optionally-encrypted backups.

**The "no network" promise is browser-enforced, not just convention.** `index.html` sets a
`Content-Security-Policy` meta tag with `connect-src 'self'`, so the browser itself refuses any
`fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon` to any origin but the app's own — an accidental
analytics import or a compromised dependency can't phone home even if it tries. Two more gates back
this up (see `docs/TESTING.md`): `src/test/network-guard.test.js` statically scans the source for
off-device calls and known cloud/telemetry hosts, and `npm run scan:bundle` re-checks the same
host list against the built `dist/` bundle. `npm run verify` runs all three gates together.
