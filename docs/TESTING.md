# PesoLens — Testing

```bash
npm test          # run once  (node --test src/test/*.test.js)
npm run test:watch
npm run verify     # build + scan:bundle + test — the full gate before calling a change done
```

Tests use **Node's built-in test runner** (`node --test`) — no extra framework to install. A tiny
Vitest-style `expect` shim lives in `src/testkit/expect.js`. The financial logic in `src/lib` and
`src/db/db.js` is written as pure functions, so the suite is fast and needs no DOM or IndexedDB.

## What's covered

| File | Covers |
|---|---|
| `money.test.js` | centavo parsing (`₱`, commas, `(parens)`, trailing `-`), the 0.1+0.2 float trap, formatting, 1,000-value round-trip |
| `format.test.js` | date parsing across ISO / slashed / 2-digit-year / textual formats, `DD/MM` vs day>12, month math |
| `categorize.test.js` | PH merchant keyword matching, income-vs-expense direction, user-rule priority, transfer wording, type derivation |
| `transfers.test.js` | matching out/in pairs across accounts, same-account rejection, date tolerance, unequal-amount rejection, skipping confirmed |
| `subscriptions.test.js` | monthly detection at a steady amount, **not** flagging irregular/variable spend, 3-occurrence minimum, annualized cost |
| `importAdapters.test.js` | single-amount vs debit/credit auto-mapping, not picking the balance column, row normalization & signs, invalid-row flags, PDF line parsing |
| `db.test.js` | asset vs credit-card balances, dedupe-hash stability & sensitivity, AES-GCM backup round-trip, right/wrong/no-password handling, checksum integrity (tamper detection), bad-file rejection |
| `network-guard.test.js` | static source scan of `src/` + `public/` for any call that could move data off-device (`fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, remote imports) and for known cloud/OCR/telemetry hosts — enforces the "never leaves the device" promise at the source level |
| `migration-v3.test.js` | the Dexie v2→v3 schema upgrade (adds `uid` to every account/transaction) against a frozen "as historically shipped" v1+v2 fixture — row counts, transfer-pair linkage, distinct `uid`s, unchanged balances, and that new post-migration inserts also get a `uid` |
| `transferFormat.test.js` | the `.peso` file format: round-trip, distinct salt/iv/ciphertext per package, wrong password, a flipped ciphertext byte or a modified header both failing authentication (the AAD proof), malformed/truncated input, missing password, unsupported format version |
| `transfer.test.js` | export/import against the real `db` singleton: incremental export excludes sample/foreign-sourced rows and advances the watermark, a full export→wipe→import round trip, account-`uid` matching avoids duplicating an account, and atomic rollback — a forced mid-batch failure leaves zero partial rows |
| `quickAdd.test.js` | quick entries, signs, the daily total, remembered choices, today's summary excluding transfers |
| `deviceMode.test.js` | mode suggestion from device signals; existing records favour Desktop |
| `migration-v5.test.js` | the additive v5 upgrade leaves existing rows alone |
| `receipts.test.js` | review drafts and flags, queue/retry, save once, attach, picture retention, ZIP reading and its limits (the OCR engine is replaced by a stand-in) |
| `transferPackage.test.js` | choosing records, splitting, pictures, account matching, possible duplicates, wrong password |
| `recurring.test.js` | recorded payments stay linked to their due, adjusted installments, loan months taken back on delete |
| `ocrParser.test.js` | OCR receipt-text extraction (amount/date/merchant/reference/subtotal/VAT/cash/change) against synthetic GCash/Maya/retail-POS/bank-e-receipt fixtures — no engine or image involved |

**Privacy, enforced, not just tested.** `index.html` carries a `Content-Security-Policy` meta tag
(`connect-src 'self'` etc.) so the *browser* refuses any outbound request the app's own code
doesn't make — a backstop beyond the source scan above. `scripts/scan-bundle.mjs` (`npm run
scan:bundle`) re-checks the same forbidden-host list against the actually-shipped `dist/` bundle,
catching anything a dependency bakes in after bundling. Keep the host lists in both files in sync.

> The IndexedDB-backed flows themselves (committing an import into Dexie, restoring a backup into
> the DB, clearing sample data) run only in a real browser, so they are verified via the manual QA
> checklist below rather than a headless shim. Their underlying pure logic — dedupe hashing,
> categorization, balance math, backup crypto — is covered by the unit tests above.

## Manual QA checklist

> The two-device transfer feature (`.peso` export/import, and the deferred camera/OCR capture
> path) has its own checklist: [`MANUAL-QA-CHECKLIST.md`](MANUAL-QA-CHECKLIST.md). Everything on
> it needs a physical device this environment doesn't have, so every item there is marked **NOT
> RUN** until someone actually runs it — don't treat it as already covered by what's below.

Because the UI is interactive, these are checked by hand (and are good smoke tests after changes):

**Import**
- [ ] Valid CSV imports; preview and mapping reflect the file
- [ ] Valid XLSX imports
- [ ] A file with a missing/again-chosen column can be remapped
- [ ] Invalid dates / zero amounts are flagged, not silently dropped
- [ ] Re-importing the same file detects duplicates (unticked by default)
- [ ] Negative amounts and a refund (positive) import with correct direction
- [ ] A large statement renders with "show more" paging
- [ ] A password-protected PDF shows a clear message; a text PDF extracts rows

**Calculations**
- [ ] Dashboard income/expense/net match the imported data
- [ ] Confirmed transfers drop out of income/expense
- [ ] Credit-card purchases increase "owed"; a payment reduces it
- [ ] Savings rate and budget utilization match manual math

**Privacy / offline**
- [ ] DevTools → Network shows no outbound calls carrying transaction data
- [ ] After first load, the app works with the network off (PWA)
- [ ] Backup downloads; restore replaces data after confirmation
- [ ] "Delete all data" clears everything; "Remove sample data" keeps real records

**UX / accessibility**
- [ ] Usable on a narrow phone (bottom nav) and desktop (sidebar)
- [ ] First-run shows onboarding and empty states
- [ ] Error messages are plain-language
- [ ] Modals close on Escape; controls are keyboard-reachable with visible focus
