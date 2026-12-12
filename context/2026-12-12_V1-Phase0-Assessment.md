# PesoLens V1 — Phase 0 repository assessment (2026-12-12)

Spec: `2026-12-11_PesoLens-V1-Master-Prompt.md`. Branch: `feat/v1-operating-modes`.

## Already there (reuse)
- React 18 + Vite 6, Dexie 4 (schema v4), integer centavos, `uid` on accounts and transactions.
- CSP, source network guard, bundle host scan.
- `.peso` transfer: append-only, idempotent, atomic. Encrypted full backup.
- OCR text parser (no engine). Hand-written service worker and manifest.
- Loans, subscriptions, insurance and credit card pages with Record payment.

## Gaps
- No device modes, Quick Add or daily summary.
- No OCR engine, capture UI, receipt storage, Receipt Inbox or ZIP import.
- Transfer: no selective export, images, account mapping or possible-duplicate warning.
- Service worker: no update prompt; PDF/Excel code not precached.
- Insurance: a payment more than 10% over the premium never marks the due paid.
- Subscriptions: no cancelled status, no payment-source picker.

## Risks found
- `crypto.js` base64 spreads the whole buffer into one call; large payloads would overflow.
- Backup restore rewrites `meta`, which would copy device identity and mode between devices.

## Assumptions
- The pasted master prompt governs. The REFINED wrapper's "commit each phase" is not
  followed: no commit, push or deploy without the owner's say-so.
- OCR uses Tesseract.js with all assets served from the app's own origin (named in the spec).
- Receipt photos are left out of JSON backups; the UI says so.
- Mode is an explicit choice, stored per device. It scopes the experience; it is not security.
- Existing installs with real records are recommended Desktop Mode.
