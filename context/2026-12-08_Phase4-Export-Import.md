# Phase 4 — Export (sender) + Import (receiver) + idempotency/rollback (§2.4)

**Branch:** `feat/two-device-transfer` · **Status:** done, gates green

New `src/db/transferExport.js`: builds a `.peso` package of transactions
created locally since the last successful export (a device-local watermark
in `meta`, never shared), excluding sample data and records already imported
from another device. `{ full: true }` resends everything eligible, for a
first-time or recovery send.

New `src/db/transferImport.js`: append-only, idempotent commit. Accounts are
matched to local ones by `uid` (created if missing, never overwritten if
found); transactions are matched by `uid` and skipped if already present.
The whole batch runs in one Dexie transaction, so a thrown error anywhere
inside it leaves zero partial rows. Reuses the existing `importBatches`
table/UI (source: `'transfer'`) and its "Undo" button — no new history UI
needed.

`src/test/transfer.test.js` (4 tests, against the real `db` singleton +
fake-indexeddb): incremental export excludes sample/foreign-sourced rows and
advances the watermark; a full round trip (export → wipe → import) with a
real "second device"; account-uid matching avoids duplicating an account
that already exists; and the required atomic-rollback proof — a
monkey-patched `bulkAdd` forced to throw mid-transaction leaves an unrelated
pre-existing record untouched and zero partial rows from the failed import,
then a clean retry succeeds.

Added a minimal but real UI in Settings ("Transfer between your devices"):
password + Send button (shows the pending count, offers "send everything
again"), and a file picker + password + preview-before-commit modal for
receiving. This is the "usable vertical slice" the execution contract calls
for — verified live end-to-end in the browser:
- Added a real (non-sample) account + transaction, confirmed "Send (1)"
  reflected exactly that record.
- Exported, wiped the database (simulating a second device), imported via
  the real file-picker UI (a `File`/`DataTransfer` injected into the actual
  `<input type="file">`, since this environment has no second physical
  device — the UI code path, decryption, and DB writes are all real): the
  account and transaction reappeared correctly.
- Re-imported the same file through the UI a second time: "Added 0
  transactions, 1 already here" — idempotency confirmed in the live app, not
  just in the test suite.
- No console errors at any point.

**Known limitation, not a blocker:** the export watermark is based on
insertion order (auto-increment id), so editing a transaction's category or
notes *after* it was already exported does not get re-sent. Documented here
rather than solved, given the scope of this phase.

**Gates:** `npm run verify` → 137/137 tests pass, build succeeds, bundle scan
clean.

Next: OCR spike decision + parser layer (§2.5) — the one remaining phase
that needs a physical iPhone for full verification; the parser layer itself
is pure and fully testable here.
