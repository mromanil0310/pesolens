# PesoLens V1 — Engineering report (2026-12-12)

Branch `feat/v1-operating-modes`. Nothing committed, pushed or deployed.
Assessment and assumptions: `2026-12-12_V1-Phase0-Assessment.md`.

## Delivered
- **Two modes in one app.** Phone/desktop suggested, user confirms, saved per device, changeable in
  Settings. Existing records favour Desktop.
- **Mobile:** Add (Quick Add, daily total option, transfers), Scan, Today, Send, Settings.
- **Receipts/screenshots:** on-device OCR, review before saving, unsure fields flagged, duplicate
  warnings, attach to an existing entry, optional picture retention, bulk queue with retry.
- **Desktop:** Receipt Inbox with ZIP import; From phone import with account matching and
  duplicate selection.
- **Transfer:** choose records, optional pictures or unread pictures, large sends split.
- **Recurring:** payments stay linked to their due; adjustable unpaid insurance/loan installments;
  subscription account and cancel/reactivate; Accounts shows what is due and paid.
- **PWA:** installable, offline including OCR, "new version ready" prompt, any orientation.

## Fixes to earlier behaviour
- An insurance premium paid with more than a 10% late fee never marked the month paid.
- Offline reload showed a blank page when the host sent `Vary: Origin`.
- Duplicate list key among subscription suggestions.

## Files
See `git status`. New: `src/{components,db,lib,pages,test}` modules for modes, Quick Add, receipts,
OCR, ZIP, updates; `scripts/ocr-assets.mjs`; `docs/DEPLOYMENT.md`.

## Database
Dexie v5 adds one table, `receipts`. No existing rows are rewritten. New unindexed fields:
`exportedAt`, `isDailyTotal`, `subscriptionId`, `insuranceId`, `insuranceDue`, `loanId`,
`adjustments`.

## Dependencies
- Added `tesseract.js` 6 and `@tesseract.js-data/eng` (14 packages including their dependencies;
  `node-fetch` and `idb-keyval` are not used by the browser path). English data 2.9 MB, WebAssembly
  core 3.9 MB.
- `package-lock.json` loses about 8,100 lines: the committed lockfile still listed
  `@vitejs/plugin-react`, `jsdom`, `vite-plugin-pwa` and `vitest`, which `package.json` had already
  dropped. npm pruned them and what only they needed. No package changed version.

## Security and privacy
- CSP gained `'wasm-unsafe-eval'` (compile WebAssembly). No network or JavaScript `eval` access.
- First OCR load logs one blocked `data:` fetch; reading still succeeded in Chromium. Policy left
  strict.
- CDN hosts added to both network guards; Tesseract's CDN defaults are stripped from the build.
- Receipt pictures are excluded from JSON backups (stated in the app). IndexedDB is not encrypted.

## Verification
`npm run verify`: build OK, bundle scan clean (19 forbidden hosts), **296/296 tests pass**.

In a desktop Chromium preview: both modes' pages and dialogs; Quick Add; OCR on drawn receipts and
ZIP import; a send → delete → import round trip; on the production build, offline reload and OCR
with the server stopped, and the update prompt. Only the app's own host was contacted.

## Known limitations
- OCR is English only and best-effort; no real photograph or real bank screenshot has been tried.
- Offline checked only against `vite preview` on localhost, not GitHub Pages or any real host.
- First visit downloads about 10 MB, including OCR files, even on desktops that never scan.
- Only the SIMD OCR core is cached for offline use; much older devices need to be online once.
- Payment links are not carried in `.peso` files.
- Deleting an account or merging accounts does not take back a loan's paid month.
- A payment recorded by hand and later imported from a statement can appear twice.
- Restoring a backup leaves receipt pictures as they are, so one can point at a missing entry.
- Statement imports were not changed in this work.
- ZIP64 archives and ZIPs over 500 entries are refused.

## Outstanding physical-device tests
`docs/MANUAL-QA-CHECKLIST.md` — everything there is NOT RUN (install, camera, Share, AirDrop,
iOS wasm, speed and memory).

## Where this differs from `…Master-Prompt-REFINED.md`
It asks for a commit per phase and approval before adding a client dependency. The pasted master
prompt forbids committing without authorization and asks to proceed without stopping, so nothing
is committed and Tesseract.js was added.

## Run and deploy
`npm ci`, then `npm run dev`; production: `npm run verify` and upload `dist/` (see
`docs/DEPLOYMENT.md`). After deploying, do one OCR read and one offline reload on the real host.
Existing users will see the mode chooser once (Desktop recommended).
