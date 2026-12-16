# Manual QA checklist — physical devices

The general app checklist (import, calculations, privacy, UX) is in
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

## Two-device file transfer

Steps: on the phone **Send** → set a password → **Make the file** → **Share** or **Save**. On the
computer **From phone** → choose the file → **Open file** → **Add to this computer**.

- [ ] **NOT RUN** — Phone to computer via AirDrop (iPhone → Mac) and via cable or USB drive
      (Android → Windows).
- [ ] **NOT RUN** — The **Share** button on iOS Safari and Android Chrome. Browsers may refuse the
      `.peso` file type, in which case only **Save** is offered; note which happens.
- [ ] **NOT RUN** — **Save** on an installed iPhone app, then find the file in the Files app.
- [ ] **NOT RUN** — Wrong password on import shows a clear error on a real device.
- [ ] **NOT RUN** — Choosing a `.peso` file from iCloud Drive or Google Drive.
- [ ] **NOT RUN** — A send with enough pictures to split into several files imports completely.

## PWA install / offline (iOS Safari specifically)

- [ ] **NOT RUN** — "Add to Home Screen" on iOS Safari actually installs
  and launches as a standalone app.
- [ ] **NOT RUN** — Installed PWA still works with the device in Airplane
  Mode after first load (service worker cache).
- [ ] **NOT RUN** — File-type association / share-target behavior for
  `.peso` files on iOS specifically (iOS PWAs have historically had
  limited support for registering as a file handler — confirm what
  actually happens rather than assuming parity with desktop).

## Camera capture + OCR (built; never run on a phone)

Verified only in a desktop browser with computer-drawn receipts, online and with the server off.

- [ ] **NOT RUN** — "Take photo" opens the camera on iOS Safari and Android Chrome.
- [ ] **NOT RUN** — Real paper receipts in bright light, dim light and at an angle.
- [ ] **NOT RUN** — Real GCash, Maya and bank-app screenshots (use your own; don't add them to git).
- [ ] **NOT RUN** — Reading time and memory on an older iPhone, including 20+ pictures at once.
- [ ] **NOT RUN** — OCR on iOS Safari under this CSP (versions before about 16 may block
      WebAssembly), and that the `data:` fetch fallback works there.
- [ ] **NOT RUN** — OCR offline right after installing, on a phone.

## Modes, Quick Add and updates

- [ ] **NOT RUN** — First launch on a real phone suggests Mobile; on a Mac/Windows PC, Desktop.
- [ ] **NOT RUN** — Quick Add with the on-screen keyboard open: Save stays reachable.
- [ ] **NOT RUN** — After a new release, an installed app offers **Reload** and keeps all records.
- [ ] **NOT RUN** — Install on Windows (Edge/Chrome) and macOS (Safari "Add to Dock").
- [ ] **NOT RUN** — A password-protected GCash PDF statement imports.

## Running this checklist

When a physical device becomes available: work top to bottom, replace
**NOT RUN** with **PASS** or **FAIL** plus the device/OS/browser and
today's date, and for any **FAIL**, open an issue or note it in
`context/` rather than silently shipping around it (per the project's
"don't silently drop data" rule — the same spirit applies to silently
dropping a known defect).
