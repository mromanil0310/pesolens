# Phase 5 — OCR spike decision + parser layer (§2.5)

**Branch:** `feat/two-device-transfer` · **Status:** done, gates green

## What was built

`src/lib/ocrParser.js` — pure, framework-free text extraction. Given plain
OCR-recognized text (a string — no image, no engine), it extracts:

- `amount` (integer centavos) — prefers a labeled total/amount-due line,
  then "you sent/paid", then a standalone currency-only line (how GCash/Maya
  show the headline figure, unlabeled, near the top of the receipt).
- `date` (ISO, via `parseDate` from `format.js` — reused, not reinvented,
  including its existing PH DD/MM-when-ambiguous default).
- `merchant` — the counterparty from a "To:"/"Paid to:" label, or the name
  on the next line when the label stands alone, or (retail receipts) the
  first line, unless that's just the wallet app's own brand name.
- `reference` — transaction/reference/OR number from the usual bank/wallet
  labels.
- `subtotal` / `vat` / `cash` / `change` — retail-POS breakdown fields.

`recognize(image)` is defined but throws on purpose — see the decision below.

## Fixtures tested (`src/test/ocrParser.test.js`, 14 tests)

The four formats named in the spec: a GCash send-money receipt, a Maya
payment receipt, a PH retail POS receipt (subtotal/VAT 12%/total/cash/
change), and a bank e-receipt — plus edge cases. Two real bugs were caught
by writing these fixtures rather than assuming the regexes were right:

1. **"SUBTOTAL" contains the literal substring "total"**, so an unguarded
   `/total/i` label match picked up the subtotal line's amount instead of
   the actual total. Fixed with `\b...\b` word boundaries (word boundaries
   don't fall between adjoining letters, so `\btotal\b` doesn't match inside
   "SUBTOTAL", only a standalone "TOTAL").
2. **A VAT-rate figure between the label and the amount** ("VAT 12%
   18.21") was captured as "12" instead of "18.21". Fixed by letting the
   amount regex skip an optional `NN%` token first.

A third issue was caught before it became a bug: `toCentavos()` (money.js)
strips `₱`/`$`/commas/whitespace but not the literal currency code "PHP"
(e.g. "PHP 5,000.00" parsed to ₱0.00). Rather than changing the shared,
heavily-used `money.js` for an OCR-text quirk, `ocrParser.js` strips a
leading `₱`/`PHP`/`P` itself before handing the value to `toCentavos()` —
scoped to where the quirk actually occurs.

A fourth guard: the merchant extractor must not read "To Account: 1234567890"
(a bank e-receipt detail line) as a payee name just because it starts with
"To". Fixed by requiring the label to be followed immediately by a
separator or end-of-line — "To Account" has neither.

## Decision: defer real OCR-engine integration

**Ship the parser layer now (done, tested, in this PR). Defer wiring up an
actual recognition engine (e.g. Tesseract.js).**

Per the spec's own instruction: *"Tesseract.js is a timeboxed spike, not a
commitment... If it blows the bundle or memory budget, ship manual + import
now and keep OCR behind the interface."* This environment cannot measure
the thing that decision turns on:

- **No physical iPhone** to measure real Safari bundle-size / memory /
  decode latency for a camera photo at full resolution — the actual
  go/no-go criteria the spec names.
- **Tesseract.js's default distribution fetches its worker script and
  trained-language data from a CDN** (jsdelivr/unpkg by default) rather than
  bundling them. That would violate this project's Hard Rule 1 (never call
  any network host but the app's own static assets) and the CSP's
  `connect-src 'self'` added in Phase 1, unless every asset is vendored and
  self-hosted — itself part of the bundle-size question above, and unverified
  here.
- The `recognize(image) → { text, wordConfidences }` interface above is
  exactly the seam the spec asks for: a real engine can be wired in later
  behind it without touching `ocrParser.js`, `parseReceiptText()`, or any of
  its tests.

**Follow-up for whoever does pick this up:** if Tesseract.js (or any OCR
engine) is added later, extend `FORBIDDEN_HOSTS` in
`scripts/scan-bundle.mjs` and `network-guard.test.js` with its CDN hosts
(e.g. `jsdelivr.net`, `unpkg.com`) first — the existing bundle scan does not
yet know to look for them, since no such dependency has ever been added.

**Gates:** `npm run verify` → 151/151 tests pass (14 new), build succeeds,
bundle scan clean.

Next: docs (`docs/MANUAL-QA-CHECKLIST.md` for the physical-device-only
items, plus README/ARCHITECTURE/TESTING updates), then final hand-off of
`feat/two-device-transfer` as a reviewable diff.
