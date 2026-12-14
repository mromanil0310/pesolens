# PesoLens — Three-module refactor: progress log

Resumable log for the Accounts / Receivables / Financial Dues refactor. Newest status first.
Verification standard: every "works" claim carries the command run and its output, or `NOT RUN — requires <X>`.

## Current status

| Field | Value |
|---|---|
| Phase | 2 — Data model |
| Slice | **2A complete, not committed** — one financial-calculation layer (`src/lib/ledger.js`) |
| Branch | `feat/v1-operating-modes` (nothing pushed or deployed) |
| Baseline before this work | `npm run verify`: build + bundle scan pass, **453 / 453 tests** pass |
| After 2A | `npm run verify`: build + bundle scan pass, **485 / 485 tests** pass (453 original untouched + 32 new) |
| Next step | **2B:** v6 additive schema (`receivables` table, `kind` / `receivableId` / `dueRef` fields and indexes) + the in-app snapshot / reconciliation gate that uses `ledgerSnapshot` / `compareSnapshots` |

## Environment (checked at Phase 1)

- Stack: React 18, Vite 6, Dexie 4 (IndexedDB), client-only, Node 22. No backend.
- Can install, build, run the dev server and run all tests here. Run them from a clean copy outside the
  project folder: the project's `node_modules` is iCloud-offloaded and stalls vite/npm.
- Migrations: the real Dexie version chain runs in Node via `fake-indexeddb` (existing
  `migration-v3` / `migration-v5` tests). **Not possible here:** the user's real IndexedDB data, a real phone,
  a real browser refresh. The reconciliation gate on real data must run on the user's device.

## Decisions (user-approved at Phase 1, "proceed as recommended")

1. **Append-only history.** A posted transaction is never edited or deleted in place; a delete becomes a voiding
   entry that offsets the original. Whole-set actions stay as explicit, confirmed exceptions: undo an import
   batch, remove sample data, Erase everything. `mergeAccounts` self-transfer deletion becomes a void.
   *Why:* §3 — corrections by reversing entries, never silent history changes. *Status:* not started (Slice 4).
2. **Single-entry kept; central `ledger.js` enforces the §5 invariants.** Each transaction gains a `kind`
   (the eight §5 types) plus `receivableId` / `dueRef` links. *Why:* double-entry would rewrite every import,
   parser and transfer path (~4.5k lines, 42 test files) — against "don't rebuild". Transfers are already two
   linked legs.
3. **Dues are a unified view, not a new table.** `subscriptions`, `insurancePolicies`, `loans` stay as they are
   (no data rewrite); `dues.js` generates the schedule and links payments explicitly, with partial payments.
   Loan remaining becomes derived from payments, with a one-time opening offset so each loan's remaining stays
   exactly what it shows today. *Status:* not started (Slice 3/4).
4. **Navigation:** Dashboard · Accounts · Receivables · Financial Dues · Transactions · Reports · Settings.
   Subscriptions / Insurance / Loans & Cards become tabs under Financial Dues; Receipt Inbox and "From phone"
   move under Transactions; Budgets moves under Reports. Nothing removed, only regrouped. *Status:* Slice 5.
5. **E-wallet types:** keep the stored `ewallet` type; tell GCash from Maya by the account's institution name.
   No guessed type migration on user accounts.

## Decisions made by me (logged, not asked)

- "Outstanding dues" = overdue + due in the current month (not every future instalment).
- Sample data gets receivables and dues, all flagged `isSample: 1`.
- `ledger.js` is pure and framework-free (no Dexie import) so it is unit-testable and reusable by every page.
- `db.js` keeps re-exporting `accountBalance` / `isLiability` for compatibility; pages import from `ledger.js`.
- **Archived accounts** leave "available funds" (§4: active accounts) but are NEVER removed from net worth,
  `liabilityTotal` or `cardsOwing`, so archiving can't hide money or make a debt disappear. Today nothing in the
  UI sets `archived` (it is always 0), so no current figure changes; the archive action itself, which should
  require a zero balance, is Slice 3.
- Two existing "owed" definitions are preserved as separately named functions, because merging them would change
  figures: `liabilityTotal` (signed sum over every credit + loan account, used by the Accounts page) and
  `cardsOwing` (each credit card clamped at 0, used by Dashboard insights, Reports and the Loans page).

## Accounting assumptions

- Money is signed integer centavos. `+` in, `−` out.
- Asset balance = opening + Σ transactions. Liability balance (credit, loan) = opening − Σ transactions, i.e. the
  amount owed; purchases (negative) raise it, payments (positive) lower it.
- **Reconciliation identity** (tested): net worth = Σ signed openings (assets +, liabilities −) + Σ all posted
  transaction amounts. The migration gate (2B) compares per-account balances and net worth before and after.

## Open issues found in Phase 1 (not yet fixed)

| # | Issue | Planned slice |
|---|---|---|
| 1 | No Receivables concept anywhere | 3 |
| 2 | Balance logic duplicated at 7 call sites | **2A (in progress)** |
| 3 | Loan remaining comes from a stored `monthsPaid` counter, not payments; no interest split | 4 |
| 4 | Subscription / insurance "paid" is guessed by amount and date tolerance; no partial payments | 4 |
| 5 | 12 places delete or rewrite posted transactions | 4 |
| 6 | GCash / Maya share one `ewallet` type | 3 (label only) |
| 7 | Navigation has 11 entries, spec has 7 | 5 |
| 8 | No card statement fields (statement balance, minimum due, statement date) | 3 |
| 9 | Backup and `.peso` transfer do not know new tables (match on `uid`) | 6 |
| 10 | Editing an account's opening balance (Accounts) or a card's "amount owed" (Loans) rewrites the opening balance, so a balance moves with no ledger entry behind it. Should become an adjusting transaction. The sign convention is now in `ledger.openingBalanceFor`; the behaviour is unchanged. | 4 |
| 11 | `AccountMergeReview` was only re-pointed at the ledger; its modal was not opened in the browser (no duplicate accounts in the sample data). Covered by the 453 existing tests, not by a rendered check. | 2B/6 |
| 12 | The sample data has no loans, so the Loans-payable path of the shared layer was exercised by unit tests only, not on a populated page. | 3 |

## Slice 2A — one calculation layer (done, uncommitted)

Goal: a pure `src/lib/ledger.js` that every page and report uses for balances, available funds, liabilities, net
worth and cards owing. No behaviour change: the existing 453 tests pass untouched.

### What changed

- **New** `src/lib/ledger.js`: `isLiability`, `accountBalance`, `openingBalanceFor`, `groupByAccount`, `balances`,
  `assetTotal`, `availableFunds`, `liabilityTotal`, `netWorth`, `cardsOwing`, `ledgerSnapshot`, `compareSnapshots`.
  Pure and framework-free. Supports an `asOf` date everywhere.
- **New** `src/test/ledger.test.js`: 32 tests.
- **Moved onto the ledger** (9 files, +34 / −100 lines): `db.js` (now re-exports `isLiability` / `accountBalance`),
  `accountDuplicates.js` (dropped its local copy of `isLiability`), `budgets.js` (`creditCardsOwing` removed;
  `totalCreditCardDebt` delegates; it no longer imports the Dexie module), `dashboardFigures.js` (`balanceAsOf`),
  `analytics.js`, `Reports.jsx`, `Accounts.jsx`, `Loans.jsx`, `AccountMergeReview.jsx`.
- Search for leftovers: no `accountBalance`, `isLiability` or hand-rolled group-by-account code remains outside
  `ledger.js`, tests and `db.js`'s re-export.

### Evidence

| Check | Command / method | Result |
|---|---|---|
| New tests red first | `node --test src/test/ledger.test.js` before the module existed | `ERR_MODULE_NOT_FOUND` (failed for the right reason) |
| Ledger tests | same command after implementing | 32 tests, 32 pass, 0 fail |
| Full gate | `npm run verify` from the clean copy | build OK (2113 modules), bundle scan "No forbidden cloud / OCR / telemetry hosts", **485 tests, 485 pass, 0 fail, 0 skipped** |
| Rendered figures vs independent arithmetic | Browser at `localhost:5173`: raw IndexedDB read, plain arithmetic, compared with the DOM | Accounts page available / owe / net all exact (₱264,685.00 / ₱3,054.00 / ₱261,631.00); all 7 per-account balances present; Loans & Cards total (₱3,054.00); Reports debt card (₱3,054.00); Dashboard "Available balance" exact for Dec, Nov and Oct 2026 |
| Console | `read_console_messages` pattern `Error` | no app errors (only Vite hot-reload retries from stopping the dev server) |

### Status

| Deliverable | Status |
|---|---|
| Central calculation layer (`ledger.js`) | Fully implemented |
| Account balance derivation, transfers, card purchase / payment, reconciliation identity tests | Fully implemented (32 tests, run and passing) |
| Snapshot + compare functions for the migration gate | Fully implemented as pure functions; **the in-app gate that uses them is 2B, not implemented** |
| All balance call sites on the single layer | Fully implemented |
| Dashboard, Accounts, Loans, Reports figures unchanged | Fully implemented, verified in the browser on sample data |
| AccountMergeReview modal | Needs manual verification (not opened) |
| Loans-payable figures on a populated page | Needs manual verification (sample data has no loans) |
| Real-device data, real phone, browser refresh | Needs manual/user verification |
| Receivables, Financial Dues, append-only voiding, nav regroup, migrations | Not implemented (Slices 2B–6) |
