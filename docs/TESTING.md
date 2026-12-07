# PesoLens — Testing

```bash
npm test          # run once  (node --test src/test/*.test.js)
npm run test:watch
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

> The IndexedDB-backed flows themselves (committing an import into Dexie, restoring a backup into
> the DB, clearing sample data) run only in a real browser, so they are verified via the manual QA
> checklist below rather than a headless shim. Their underlying pure logic — dedupe hashing,
> categorization, balance math, backup crypto — is covered by the unit tests above.

## Manual QA checklist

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
