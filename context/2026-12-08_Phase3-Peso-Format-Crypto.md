# Phase 3 — `.peso` transfer format + crypto hardening (§2.2)

**Branch:** `feat/two-device-transfer` · **Status:** done, gates green

Extracted the AES-256-GCM/PBKDF2-SHA256 primitives out of `backup.js` into a
new shared `src/lib/crypto.js` (re-exported from `backup.js` unchanged, so
its existing callers and tests needed no edits — confirmed: `db.test.js`'s
18 backup tests still pass as-is). Added optional AAD (additional
authenticated data) support to `encrypt`/`decrypt`.

New `src/lib/transferFormat.js` builds the `.peso` package: a plaintext
header (`batchId`, `sourceDeviceId`, `createdAt`, `recordCount`, `kdf`,
`cipher`) bound into the ciphertext as AAD, so swapping the header while
keeping valid ciphertext/salt/iv fails authentication instead of silently
succeeding — the real gap in the plain backup format this phase was asked to
close. It imports only `crypto.js`, never `backup.js`'s restore-by-clearing
logic, per the execution contract's "must not import the restore flow."

**Stop-and-ask item resolved by keeping the default:** PBKDF2 iterations
stayed at 250,000, matching `backup.js`, for consistency between the app's
two encrypted formats — not raised unilaterally to ~600k+ per 2026 OWASP
guidance. Documented as a deliberate trade-off in `crypto.js`; flagging here
again in case the owner wants to revisit it.

`src/test/transferFormat.test.js` covers: round-trip, two packages from the
same payload never share salt/iv/ciphertext, wrong password → typed
`badpassword` error, a flipped ciphertext byte → auth failure, **a modified
header field → AAD authentication failure** (the known-answer test that
proves the hardening actually works), a malformed/truncated file → typed
`malformed` error, a missing password → typed `password` error, and an
unsupported format version rejected before any decryption is attempted.

**Gates:** `npm run verify` → 133/133 tests pass, build succeeds, bundle scan
clean.

Next: Export (iPhone side) + Import (MacBook side) + idempotency/rollback
tests (§2.4), using `db.version(3)`'s `uid` for dedup identity.
