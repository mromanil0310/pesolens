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
│  Files (CSV/XLSX/PDF, pictures, ZIP) are read on the device. Backups are generated in-memory and  │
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
│   ├── quickAdd.js        mobile Quick Add saves (including the daily total and transfers)
│   ├── receipts.js        Receipt Inbox queue: add, read one at a time, confirm, attach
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
│   ├── ocrParser.js       pure OCR-text → {amount,date,merchant,...} extraction
│   ├── ocrEngine.js       on-device Tesseract.js wrapper (browser only)
│   ├── receiptReview.js   draft + "please check" flags + possible-duplicate warnings
│   ├── zip.js             small ZIP reader for batches of receipt pictures
│   ├── deviceMode.js      suggests Mobile or Desktop; the user decides
│   ├── quickAdd.js        quick-entry records and the day's summary
│   ├── swUpdate.js        service worker registration and "new version ready"
│   └── exportData.js      CSV/Excel export
├── state/store.js         live-data hooks, category colors, toast provider
├── components/            Card, Button, Modal, etc.; Onboarding; TransferReconcile
├── pages/                 Dashboard, Transactions, Import, Accounts, Budgets, Subscriptions,
│                          Insurance, Loans, Reports, Settings, Receipts, ImportFromPhone,
│                          mobile/ (QuickAdd, Today, SendToComputer, MobileSettings)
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
- **subscriptions** — name, merchantKey, amount, frequency, nextDate, status (`confirmed|ignored|cancelled`)
- **importBatches** — source, fileName, accountId, count, importedAt, mapping
- **insurancePolicies**, **loans** — schedules; optional `adjustments` map (due date → centavos)
- **receipts** (v5) — picture Blob, image hash, status (`queued|processing|review|failed|saved|sent`),
  draft, linked transaction `uid`. Excluded from JSON backups.
- **meta** — key/value settings (installedAt, deviceMode, transferAccountMap, …). `deviceMode`,
  `deviceId` and `keepReceiptImages` describe one device and survive a restore.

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

## Two modes, one app

`deviceMode` in `meta` is chosen once per device (suggested from screen size and pointer type, never
decided by window width) and changeable in Settings. It selects which navigation and routes exist:
**Mobile** (Add, Scan, Today, Send, Settings) for capture, **Desktop** for the full records. It is a
convenience, not a security boundary — the same database sits underneath.

## Receipts and OCR

Pictures go into the `receipts` table and are read one at a time by Tesseract.js (English), shrunk
to at most 2000 px first. The result is only a draft; the user confirms it, which creates the entry
(or attaches the picture to one that already exists). The picture is then discarded unless the user
chose to keep pictures. `scripts/ocr-assets.mjs` copies the worker, WebAssembly core and language
data from `node_modules` into `/ocr/` and strips Tesseract's CDN default addresses, so there is no
off-device fallback. The worker is created from a blob so it inherits the page's CSP.

## Two-device transfer

There is no server, so records move as a password-encrypted `.peso` file the user carries
(Mobile → Send; Desktop → From phone).

- Every account and transaction has a globally-unique `uid`. Records received from another device
  are never re-sent. Each sent record is stamped `exportedAt`; "include records already sent"
  recovers a lost file.
- The sender chooses records, and may attach kept receipt pictures or not-yet-read pictures. Large
  sets split into several files (about 30 MB of pictures each).
- Import previews first: the user matches accounts (remembered next time), sees likely duplicates
  and can untick them. It only adds, is idempotent by `uid`, and commits in one Dexie transaction.
- `lib/transferFormat.js` uses AES-256-GCM with PBKDF2 and binds the plaintext header (format
  version, batch id, device id, record count) as additional authenticated data. Packages without
  pictures stay format version 1; with pictures, version 2, so an older app refuses them clearly.

## Build & offline
- **JSX** is compiled by Vite's built-in **esbuild** (React automatic runtime). PesoLens does *not*
  use `@vitejs/plugin-react` — esbuild is faster and this app doesn't need Babel-based Fast Refresh.
  All JSX therefore lives in `.jsx` files.
- **Offline** is a hand-written service worker (`public/sw.js`), registered in production builds.
  Install precaches the app, its lazily loaded PDF/Excel code and the OCR files (about 10 MB in
  all). Pages are network-first, app files stale-while-revalidate, OCR files cache-first in their
  own cache. A new release waits until the user taps **Reload**. Cache lookups use `ignoreVary`
  because some servers send `Vary: Origin`, which otherwise made every offline script a miss.
  Bump `OCR_CACHE` when upgrading Tesseract.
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

The CSP also has `script-src 'self' 'wasm-unsafe-eval'`: the text recogniser must compile its own
WebAssembly. This permits no JavaScript `eval` and no network access. When the recogniser first loads, the browser reports one blocked `data:` fetch under
`connect-src 'self'`. Reading still succeeded after it in Chromium (the only engine tried), so the
policy is left strict.
