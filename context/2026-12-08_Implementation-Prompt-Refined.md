# PesoLens Implementation Prompt — REFINED for Claude Code execution

**Status:** execution wrapper over the original master prompt (the two-device OCR / `.peso`
transfer build). **Precedence:** project `CLAUDE.md` > this file > the original master prompt.
Use the original prompt as the **feature spec**; this file **overrides and augments** it where
they differ, and is grounded in the actual repo state (read 2026-12-08), not assumptions.

Why a wrapper, not a rewrite: the original spec is already strong and matches project
`CLAUDE.md`. What it lacks is (1) execution discipline for an agent doing six features in one
go, (2) *mechanical* enforcement of the privacy guarantee instead of a promise, and (3) a few
security/data-model specifics that are now decidable from the real code.

---

## 0. EXECUTION CONTRACT (read first — overrides the original on conflict)

1. **One branch, phase-gated, small commits.** Work on `feat/two-device-transfer`. Never commit
   to `main`. One logical change per commit. No force-push, rebase, reset --hard, or history
   rewrite. Inspect `git status` first; preserve uncommitted work.
2. **Phase = gate, not a suggestion.** After each phase (original §13 Phase 0–5), STOP and:
   run `npm run build` and `npm test` → both green → commit → write a 5–10 line progress note to
   `context/` → only then start the next phase. A phase that can't go green is reported, not
   papered over. Do not build Phase N+1 on a red Phase N.
3. **Gates are real commands, not vibes.** This repo has **no linter and no TypeScript**. The
   gates are: `npm run build` (Vite production build succeeds) + `npm test` (Node `node --test`
   suite green) + the two new guard checks in §2.1. "Done" means these pass and you say which ran.
4. **Never weaken a test or the privacy posture to go green.** Do not skip/delete/loosen an
   existing test, downgrade a check, or add a network call to make something work. Fixing the
   *code* is allowed; defeating a *correct* guard is a build-failure condition.
5. **Honesty over green checkboxes.** Anything you did not actually execute is reported as
   NOT RUN. Physical-iPhone items (camera, AirDrop, Share Sheet, Safari memory) are **not
   verifiable in this environment** — they go on a manual QA checklist (§4), never ticked by you.
6. **Stop and ask the owner before these (irreversible or policy):** changing PBKDF2 iteration
   count away from the existing 250k (§2.2); the stable-ID identity strategy if it affects
   existing `transferGroupId`/`dedupeHash` semantics; any schema change that rewrites existing
   rows rather than adding fields; dedicated-transfer-password vs. reuse-backup-password. For
   everything else, make a sensible decision, record it, and continue.
7. **Make a usable slice early.** Follow the re-sequencing in §3 so a working manual-entry →
   export → import vertical ships before OCR (the riskiest, least-testable part) is touched.

---

## 0.1 GROUND TRUTH (verified in the repo — do NOT re-derive these wrongly)

- **Stack (from `package.json`):** React 18.3, Vite 6, Dexie 4.0.10, dexie-react-hooks,
  react-router-dom 6, PapaParse, SheetJS (`xlsx` pinned from the SheetJS CDN tgz, not npm),
  pdfjs-dist 4, recharts, lucide-react. Tests: Node built-in runner, `node --test "src/test/**/*.test.js"`,
  with a custom matcher in `src/testkit/expect.js`. **No eslint, no prettier, no TS.** Only
  devDependency is `vite`. JSX compiles via esbuild (no `@vitejs/plugin-react`), offline is a
  **hand-written service worker** (plugin-pwa was deliberately avoided — see project `CLAUDE.md`).
- **Database (`src/db/db.js`): Dexie is at `version(2)`.** Adding stable IDs is a **`version(3)`
  migration** (additive — Dexie keeps unlisted stores/fields intact). `transactions` store:
  `++id, accountId, date, type, category, importBatchId, reviewed, isSample, transferGroupId, dedupeHash`.
  **Primary key is auto-increment `++id` → NOT globally unique across devices** (original §7.3 concern = confirmed).
- **Reuse what already exists — do not reinvent:** `dedupeHash({accountId,date,amount,description})`
  and `transferGroupId` already implement within-account dedup and transfer-pair linkage. The
  export/import dedup (original §6.1, §8.4) must **extend these**, not invent a parallel scheme.
  `importBatches` store already exists; import history can extend it.
- **Crypto (`src/lib/backup.js`):** AES-256-GCM + PBKDF2-SHA256 @ 250k, MAGIC `PESOLENS-BACKUP`,
  encrypted ext `.pesobak`. Exposes `encrypt()`/`decrypt()` primitives plus `dumpDatabase`,
  `createBackup`, `readBackup`. **The `.peso` transfer format must reuse the `encrypt`/`decrypt`
  primitives but NOT the backup wrapper or any restore path** (original §3.4, §7.5 — restore clears
  tables; transfer must be append-only).
- **Privacy guarantee is currently UNENFORCED.** No `Content-Security-Policy` anywhere (checked
  `vite.config.js` and `index.html`). "No network" is a convention, not a control. §2.1 fixes this.

---

## 1. WHAT THE ORIGINAL PROMPT GETS RIGHT (keep as-is)
The product vision, non-negotiable local-only constraints, the OCR-output-is-not-truth stance,
field-level confidence, optional image retention (default off), incremental-not-full export,
append-only idempotent import with account mapping, atomic Dexie transactions, and the "never
claim import success without a return channel" honesty. Build to these. The amendments below
make them executable and enforceable; they don't replace them.

---

## 2. TECHNICAL SHARPENINGS (these resolve the real gaps)

### 2.1 Privacy = enforce it, don't promise it  (NEW — highest leverage)
The core product claim is "financial data never leaves the device." Make the browser and the
build prove it:
- **CSP:** add a `Content-Security-Policy` meta/header with `connect-src 'self'` (plus `img-src`
  for local blobs/`data:` as needed). This makes the browser *block* any accidental outbound
  request — OCR libs, a stray fetch, a telemetry import — instead of trusting review.
- **Runtime network guard (test):** add a `node --test` that stubs/asserts no `fetch`/
  `XMLHttpRequest`/`navigator.sendBeacon` is invoked during OCR, extraction, export, and import
  code paths. A single outbound call fails the suite.
- **Build-time bundle scan (script):** add a script that greps the production `dist/` bundle for
  forbidden hosts/APIs (supabase, firebase, openai, googleapis/vision, textract, amazonaws,
  `https://` fetch targets that aren't same-origin assets). Fail the build if any appear.
  Wire it into the Phase-5 gate.
These three turn original §11.5 "privacy tests" from assertions-of-hope into gates.

### 2.2 `.peso` crypto hardening  (sharpens original §7.4–7.5)
- **Bind the header as AAD.** The plaintext package header (`magic`, `formatVersion`, `batchId`,
  `sourceDeviceId`, `recordCount`, KDF/cipher params) must be passed as AES-GCM `additionalData`
  so it is *authenticated*. Without AAD binding (backup.js does not currently do this), an attacker
  can swap metadata while keeping valid ciphertext. This is a real upgrade over the backup path.
- **Extract primitives, isolate the format.** Pull `encrypt`/`decrypt` into a shared crypto util
  if needed; the `.peso` module must not import the restore flow. Fresh random salt + 96-bit IV
  per operation (original already says this — keep it).
- **Required tests (known-answer + negative):** round-trip; wrong password → typed error; flipped
  ciphertext byte → auth failure (never silent); modified header → AAD auth failure; truncated
  payload → clean error. "Never claim secure if integrity fails" (original §7.5) becomes a test.
- **PBKDF2 iterations — flag, don't silently change.** 250k matches backup.js (consistency), but
  2026 OWASP guidance for PBKDF2-HMAC-SHA256 is ~600k+. This is a **stop-and-ask** (§0.6): either
  keep 250k for backup parity and document the trade-off, or raise both. Do not unilaterally diverge.

### 2.3 Stable identifiers = a tested v3 migration  (sharpens original §7.3, §10)
- Add fields via **`db.version(3)`** (additive): `uid` (UUID, globally unique), `sourceDeviceId`,
  `sourceUid`, `exportBatchId`. Backfill `uid` for existing rows in the upgrade function.
- **Migration safety test (required):** seed a fixture DB at v2 shape, run the upgrade, assert
  row counts unchanged, `transferGroupId` relationships intact, every row has a `uid`, and
  liability balances still compute identically. Do not ship a schema change without this test.
- **Device ID:** generate once, store in `meta` (`db.meta`, key/value store already exists).

### 2.4 Import idempotency = a property, not a hope  (sharpens original §8.2, §8.4)
- Dedup identity = `uid` first, then fall back to the existing `dedupeHash` for records lacking a
  uid (older data). Batch-level: `exportBatchId` in import history (extend `importBatches`).
- **Required property test:** importing the same `.peso` file N times yields byte-identical DB
  state after the first (idempotent). **Atomic rollback test:** inject a mid-batch failure →
  assert zero partial rows and existing records untouched. Wrap in a Dexie `rw` transaction.

### 2.5 OCR = spike first, pluggable, honest confidence  (sharpens original §4.4, §4.5)
OCR is the riskiest, least-testable piece on a hand-rolled SW + esbuild PWA with an iPhone target.
De-risk it so it can't sink the rest:
- **Build the parser layer first, independent of recognition.** The GCash/Maya/bank/receipt
  field-extraction rules (amount, date, merchant, ref#, total-vs-subtotal/VAT/change) are pure
  functions testable with **synthetic OCR-text fixtures** — no engine, no images needed. This is
  the high-value, fully-testable core; mirror the existing `importAdapters` + `node --test` pattern.
- **Recognition behind an interface.** Define `recognize(image) → {text, wordConfidences}` as a
  swappable module. Manual entry, export, and import must work with OCR **absent or disabled**.
- **Tesseract.js is a timeboxed spike, not a commitment.** Measure on-device reality: added bundle
  size, WASM load under the hand-written SW, iPhone-Safari memory, latency. Produce a written
  **go / defer** decision (original §4.4 already demands this) — do not assume desktop perf. If it
  blows the bundle or memory budget, ship manual + import now and keep OCR behind the interface.
- **Confidence must be real or absent.** Derive field confidence from engine word-confidence +
  validation. If it can't be computed, show "unverified," never a cosmetic badge. Never auto-save
  below threshold (original §4.5 — keep).

---

## 3. RECOMMENDED BUILD ORDER (replaces original §13 sequencing — de-risks delivery)
Ship a usable, fully-testable vertical slice before touching OCR:
1. **Phase 0** — repo assessment (original §13 Phase 0); confirm the §0.1 facts against HEAD.
2. **Stable-ID v3 migration + tests** (§2.3) — the foundation everything else needs.
3. **`.peso` format + crypto + tests** (§2.2) — export/import can be built and tested headless.
4. **Export (iPhone side) + Import (MacBook side) + idempotency/rollback tests** (§2.4) — now the
   two-device workflow works end-to-end with **manual entry only**.
5. **Privacy enforcement** (§2.1) — CSP + guards wired into gates.
6. **OCR spike → parser layer → (conditionally) recognition** (§2.5) — enhancement, not blocker.
7. **Optional image retention** (original §5) — slots in once capture exists.
Rationale: items 2–5 are the actual product value (effortless encrypted transfer) and are 100%
verifiable in this environment. OCR, the one thing that needs a physical iPhone, comes last and
cannot hold the release hostage.

---

## 4. DEFINITION OF DONE — split by what's actually verifiable here  (replaces original §14 framing)
Keep every original §14 checkbox as the feature target, but file each under one of two columns:

**A. Verifiable now (must be green before claiming a phase done):** v3 migration + tests;
`.peso` round-trip/tamper/wrong-password tests; export produces incremental-only `.peso`;
import is append-only, idempotent, atomic-rollback; existing records untouched (test-proven);
existing `npm test` suite still green; `npm run build` succeeds; CSP present; network-guard test
+ bundle-scan green; parser-layer unit tests green.

**B. Requires a physical iPhone + two real devices (manual QA checklist — you CANNOT tick these):**
camera/photo-library capture; real on-device OCR latency & memory; Web Share API / Share Sheet;
AirDrop iPhone→MacBook; download fallback; PWA install/offline on iOS Safari. Deliver these as
`docs/MANUAL-QA-CHECKLIST.md` with exact steps and pass criteria, marked NOT RUN. Never report the
feature "complete" — report it "complete pending manual device QA," per original §11.6.

---

## 5. DELIVERABLES (augments original §15)
On top of the original engineering report: the branch `feat/two-device-transfer` with per-phase
commits; `docs/MANUAL-QA-CHECKLIST.md`; the network-guard test + bundle-scan script; the OCR
go/defer decision note in `context/`; updated `README.md`, project `CLAUDE.md`, `docs/ARCHITECTURE.md`,
`docs/TESTING.md` (cite, don't duplicate root governance). Final hand-off is a reviewable diff +
green gates, for the owner to merge — not an auto-merge.

---

## 6. ONE HONEST CAVEAT TO SURFACE TO THE OWNER
This is a financial app in a privacy-first posture. The automated gates here prove data-model
correctness, crypto integrity, idempotency, and no-network — a lot. They cannot prove the
real-device transfer UX or OCR accuracy on actual GCash/Maya/bank screenshots; that needs the
manual checklist (§4B) and real-receipt testing. Treat the agent output as a strong, test-backed
implementation on a branch, not a shipped-and-certified release.
