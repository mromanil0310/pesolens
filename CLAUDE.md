# PesoLens — Project Guide

Project-specific rules only. Workspace-wide placement/governance lives in the root
`~/Documents/Claude/CLAUDE.md`; do not restate it here.

## Purpose
A free, privacy-first personal finance organizer for ordinary Filipinos. Users consolidate
transactions from GCash, Maya, banks and cash by **importing statements they export themselves** —
no bank credentials, no APIs, no cloud. Everything runs locally in the browser.

Guiding line: *"I finally understand where my money goes."* It is a **money organizer, not
accounting software** — keep it simple, accurate, and private over clever.

## Architecture (see `docs/ARCHITECTURE.md`)
- React + Vite SPA, client-only. No backend of any kind.
- Storage: IndexedDB via Dexie (`src/db/`). Money is **signed integer centavos** everywhere
  (`src/lib/money.js`) — never floats.
- Pure, framework-free logic in `src/lib/` (categorize, transfers, subscriptions, analytics,
  parsers, importAdapters, backup). This is where correctness lives and where tests focus.
- UI in `src/pages/` and `src/components/`; reactive data via `dexie-react-hooks` (`useLiveQuery`).

## Hard rules (financial correctness & privacy)
1. **Never send financial data off-device.** No network calls carry transactions; the only runtime
   network use is loading the app's own static assets. Don't add analytics, telemetry, or remote logging.
   Enforced at the browser level via CSP, not just convention — see `docs/ARCHITECTURE.md`.
2. **Transfers are not income/expense.** Anything with `type === 'transfer'` or a `transferGroupId`
   is excluded from all income/expense/cash-flow figures (`src/lib/analytics.js`). Never
   auto-confirm an ambiguous transfer — only suggest; the user confirms.
3. **Money stays in integer centavos** until the moment of display/export. Use `toCentavos` /
   `formatPeso`.
4. **Credit cards/loans are liabilities:** a positive balance is the amount owed; purchases
   (money out) increase it, payments (money in) reduce it. Net position = assets − liabilities.
5. **Don't silently drop data.** Unparseable import rows are flagged for review, not discarded.
   Preserve `originalDescription` / `originalAmount`.
6. **Sample data is always `isSample: 1`** and must be fully removable without touching real data.
7. **Be honest about security.** Encrypted backups use Web Crypto (AES-GCM + PBKDF2). Do NOT claim
   IndexedDB is encrypted at rest — it isn't; the Settings privacy panel says so.

## Dev rules
- JSX only in `.jsx` files (the build uses esbuild, not Babel — see `docs/ARCHITECTURE.md`).
- Only free/open-source deps; no paid runtime services, no API keys.
- Add a `node --test` case for any new pure logic in `src/lib` or `src/db/db.js`.
- Plain, Filipino-friendly labels in the UI (Money In/Out, not "debit/credit"); avoid accounting jargon.

## Commands
- `npm run dev` — local dev server
- `npm run build` / `npm run preview` — production build + preview
- `npm test` — Node built-in test runner
- `npm run verify` — `build` + `scan:bundle` (checks `dist/` for forbidden network hosts) + `test`; the full gate

## Open risks / notes
- **Two-device transfer (`.peso` export/import, Settings) is unverified on a physical device.**
  The data layer (idempotency, atomicity, crypto) is covered by automated tests and a live-browser
  dry run in this environment, but an actual second device, AirDrop/Share Sheet, and iOS Safari PWA
  install/offline behavior have not been run — see `docs/MANUAL-QA-CHECKLIST.md`.
- **Camera/OCR receipt capture does not exist.** Only a pure, tested text parser
  (`src/lib/ocrParser.js`) exists, built against synthetic fixtures. No camera UI, and no OCR
  engine, is wired up — see `context/2026-12-08_Phase5-OCR-Parser.md` for why that was deferred
  (this environment can't measure the real-device bundle/memory/latency impact the decision turns
  on, and Tesseract.js's default distribution fetches assets from a CDN, which the no-network rule
  above would require vendoring first).
- **PDF import is best-effort.** Text PDFs only; layouts vary, so parsed rows default to Money Out
  and are flagged for review. CSV/Excel are the reliable paths. Scanned/image PDFs are unsupported.
- **Ambiguous dates** (both parts ≤ 12) default to **DD/MM/YYYY**; the import preview lets users
  catch a mis-read. Revisit if PH bank exports prove predominantly MM/DD.
- **Browser storage is not durable** — clearing site data wipes everything. The app nudges backups;
  keep that prominent.
- The build toolchain intentionally avoids `@vitejs/plugin-react` and `vite-plugin-pwa` (both hung
  in the original build environment); JSX goes through esbuild and offline is a hand-written SW.
