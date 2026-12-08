# Manual QA checklist — two-device transfer (`.peso` export/import)

This checklist is specific to the two-device transfer feature built on
`feat/two-device-transfer` (export/import of a `.peso` file between a
user's own devices, and the deferred camera/OCR receipt-capture path). The
general app checklist (import, calculations, privacy, UX) is in
[`TESTING.md`](TESTING.md#manual-qa-checklist) — this one does not repeat it.

**Why a separate list.** Everything below needs either a physical iPhone, a
second physical device, or an interaction (camera, Share Sheet, AirDrop)
that this development environment cannot produce. Every item is marked
**NOT RUN** — none of them should be read as passing just because the
feature shipped. Update a row to **PASS**/**FAIL** (with the device/OS/
browser it was run on and the date) only after actually running it.

## What has already been verified (not on this list)

These were verified for real, in a live browser, with real crypto and real
IndexedDB — see `context/2026-12-08_Phase4-Export-Import.md` for the full
narrative:

- The export → `.peso` file → import data path, end to end, including a
  full "wipe the database and import on what simulates a second device"
  round trip.
- Idempotency: importing the same file twice adds nothing the second time.
- Atomic rollback: a forced mid-import failure leaves zero partial rows.
- No console errors through any of the above.

What that verification could **not** cover is a second physical device
actually sending the file to a first one — the file was produced and
consumed by the same browser instance, standing in for the file transfer
itself. That gap, and everything camera/OCR-related, is what this
checklist covers.

## Two-device file transfer (manual entry / import path — ships today)

- [ ] **NOT RUN** — Export a `.peso` file on Device A (phone), send it to
  Device B (another phone, or a computer) via AirDrop, confirm it opens
  the "Receive a transfer" flow in PesoLens on Device B (iOS Safari: a
  shared file should offer "Open in PesoLens" / "Copy to PesoLens" only if
  the PWA is installed and registers as a handler — confirm what actually
  happens if it isn't).
- [ ] **NOT RUN** — Same, but send the file via the Web Share API /
  share sheet directly from the export button (if/when wired to
  `navigator.share`), rather than a manual "Save file" + AirDrop.
- [ ] **NOT RUN** — Same, but the fallback path: plain download (Safari's
  "Downloads" / Files app), then manually opening it in PesoLens on the
  same or another device.
- [ ] **NOT RUN** — Send a `.peso` file between an iPhone and a desktop
  browser (e.g. export on iPhone, AirDrop to a MacBook, open the file in
  PesoLens running in desktop Chrome/Safari) — confirms the format itself,
  not just same-OS transfers.
- [ ] **NOT RUN** — Wrong password on import shows a clear error (covered
  by unit tests for the crypto; not yet seen as an actual on-device error
  toast triggered by a human mistyping).
- [ ] **NOT RUN** — Importing a `.peso` file picked from Google Drive /
  iCloud Drive / a Files app location (not just a local Downloads file).

## PWA install / offline (iOS Safari specifically)

- [ ] **NOT RUN** — "Add to Home Screen" on iOS Safari actually installs
  and launches as a standalone app.
- [ ] **NOT RUN** — Installed PWA still works with the device in Airplane
  Mode after first load (service worker cache).
- [ ] **NOT RUN** — File-type association / share-target behavior for
  `.peso` files on iOS specifically (iOS PWAs have historically had
  limited support for registering as a file handler — confirm what
  actually happens rather than assuming parity with desktop).

## Camera capture + OCR (deferred — see `context/2026-12-08_Phase5-OCR-Parser.md`)

No camera capture UI or OCR engine exists yet; this section is here so the
checklist doesn't have to be rewritten again when that work resumes.
Nothing below can be run against the current branch.

- [ ] **NOT RUN** — Camera capture of a physical receipt in bright light,
  dim light, and at an angle (perspective-skewed text).
- [ ] **NOT RUN** — Photo-library picker as an alternative to live camera
  capture.
- [ ] **NOT RUN** — Real on-device OCR latency for a typical receipt photo
  (the spec's own go/no-go budget — not measurable without the device).
- [ ] **NOT RUN** — Real on-device memory impact of loading an OCR engine
  + model/language data, specifically on an older/lower-RAM iPhone (the
  other half of that go/no-go budget).
- [ ] **NOT RUN** — Resulting bundle size added to the PWA's install/cache
  footprint, measured on an actual cellular connection, not just devtools.
- [ ] **NOT RUN** — `ocrParser.js`'s field extraction against **real**
  photographed receipts (GCash, Maya, retail POS, bank app screenshots) —
  the current test suite uses hand-typed synthetic text shaped like these
  formats, not actual OCR engine output, which has its own noise (misread
  characters, dropped punctuation, line-grouping errors) the synthetic
  fixtures can't reproduce.

## Running this checklist

When a physical device becomes available: work top to bottom, replace
**NOT RUN** with **PASS** or **FAIL** plus the device/OS/browser and
today's date, and for any **FAIL**, open an issue or note it in
`context/` rather than silently shipping around it (per the project's
"don't silently drop data" rule — the same spirit applies to silently
dropping a known defect).
