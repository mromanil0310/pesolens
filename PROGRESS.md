# PesoLens — Three-module refactor: progress log

Resumable log for the Accounts / Receivables / Financial Dues refactor. Newest status first.
Verification standard: every "works" claim carries the command run and its output, or `NOT RUN — requires <X>`.

## Current status

| Field | Value |
|---|---|
| Phase | 2 — Data model |
| Slice | **3b-i complete, not committed** — Financial Dues page, shared due-payment service, partial payments. 2A is `a87b950`; 2B + 3a (v6 schema, migration gate, Receivables) is `82a557a`. |
| Branch | `feat/v1-operating-modes` (nothing pushed or deployed) |
| Baseline before this work | `npm run verify`: build + bundle scan pass, **453 / 453 tests** pass |
| After 2A | `npm run verify`: build + bundle scan pass, **485 / 485 tests** pass (453 original untouched + 32 new) |
| After 2B + 3a | `npm run verify`: build OK (2117 modules), bundle scan clean, **560 / 560 tests** pass |
| After 3b-i | `npm run verify` from the clean copy: build OK, bundle scan clean, **657 / 657 tests** pass (0 fail, 0 skipped) |
| Next step | **3b-ii** (loan remaining derived from payments, with a before/after check of every loan) then Slice 4. Original note: **Financial Dues** (Slice 3b): a unified `dues.js` view over subscriptions / insurance / loans payable with explicit payment links and partial payments. Then Slice 4 (append-only voiding, loan principal/interest). |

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
| 1 | No Receivables concept anywhere | **3a — done, uncommitted** |
| 2 | Balance logic duplicated at 7 call sites | **2A (in progress)** |
| 3 | Loan remaining comes from a stored `monthsPaid` counter, not payments; no interest split. **3b-i makes `monthsPaid` move only when an installment is fully paid; deriving remaining from payments is 3b-ii; the interest split is Slice 4 and needs your approval** (a loan instalment is stored as one full `Debt Payments` expense, so splitting it would change historical Money Out). | 3b-ii / 4 |
| 4 | Subscription / insurance "paid" is guessed by amount and date tolerance; no partial payments | **3b-i: partial payments and explicit links done** (unlinked legacy rows keep the old heuristic) |
| 5 | 12 places delete or rewrite posted transactions | 4 |
| 6 | GCash / Maya share one `ewallet` type | 3 (label only) |
| 7 | Navigation has 11 entries, spec has 7 | 5 |
| 8 | No card statement fields (statement balance, minimum due, statement date) | **3b-i — done** |
| 9 | Backup now carries `receivables`. **`.peso` phone transfer still does not**, and the `receivableId` link would not survive it (ids differ per device; needs a `uid` link). | 6 |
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


## Slice 2B + 3a — v6 schema, migration gate, Receivables (done, uncommitted)

### What changed
- **v6 schema** (`src/db/db.js`): additive only. A `receivables` table and a `receivableId` index on `transactions`. No existing row is rewritten and no `kind` backfill happens (the ledger treats a missing `kind` as "derive from type").
- **Migration gate** (`src/db/migrationGate.js`): inside the upgrade, snapshots every balance before and after (`ledgerSnapshot` / `compareSnapshots`). Any difference throws `MigrationGateError`, which aborts the whole IndexedDB version-change transaction, so the database stays at v5 untouched. A success is recorded in `meta.migrationLog`.
- **Safety copy** (`backupBeforeUpgrade`, called first in `main.jsx` `bootstrap()`): copies every table except `receipts` into a separate `pesolens-premigration` database before the first query. `restorePreMigrationBackup` puts it back. If the copy cannot be made the upgrade still proceeds, because the gate is the real protection.
- **Receivable rules** (`src/lib/receivables.js`, pure): outstanding, collected, status, validation, summary, `movementLabel`, `isReceivableRow`.
- **Receivable service** (`src/db/receivableService.js`): lend, collect, create expected income, receive, cancel. Each is one Dexie transaction. Nothing edits or deletes a posted transaction.
- **Receivables page** (`src/pages/Receivables.jsx`), route `/receivables`, nav entry after Accounts, `useReceivables` hook, sample receivables in `seed.js`.
- **Kept out of income/expense/transfer logic:** `transfers.js` (never half of a transfer), `duplicates.js` (two equal repayments are not duplicates), Transactions page (edit redirects to Receivables; rows read Lent / Collected), Dashboard recent-activity label, backup (`receivables` is in the table list; a backup without it empties the table on restore so no receivable is left beside older transactions), `clearSampleData`, `deleteAllData`.

### Decisions logged (mine, not asked)
- **Storage of principal movements:** a lend is `type: 'transfer'`, `kind: 'receivable_disbursement'`; a repayment is `type: 'transfer'`, `kind: 'receivable_collection'`; an income receipt is `type: 'income'`, `kind: 'income'`. `type: 'transfer'` is the legacy value every income, expense, budget and chart calculation already excludes, so principal movements cannot leak into those totals. `kind` carries the precise meaning.
- **Derived, never stored:** collected, outstanding and status come from the linked rows. The only stored flags are `cancelledAt` and `closedAt` on expected income.
- **Lending is only from cash/bank accounts** (not cards or loans), and a repayment must be a positive whole-centavo amount no larger than what is owed.
- **No delete of a receivable that has postings** (append-only). Voiding is Slice 4.
- **Interest on money lent is not modelled.**
- **`.peso` phone transfer does not carry receivables** (see issue 9).

### Evidence
| Check | Command / method | Result |
|---|---|---|
| Migration tests red first | `node --test src/test/migration-v6.test.js` before the module existed | `ERR_MODULE_NOT_FOUND` |
| Migration tests | same, after implementing | 11 / 11 pass, including: gate aborts on an injected amount change and the database is still v5 with identical rows; safety copy; restore after damage; idempotent reopen |
| Service tests red first | `receivableService.test.js` before the service existed | `ERR_MODULE_NOT_FOUND`; then 25 / 25 pass |
| Backup tests red first | `receivableBackup.test.js` before `backup.js` knew the table | 3 / 3 failed; then 3 / 3 pass, with the existing 7 backup tests still passing |
| Rules tests | `receivables.test.js` | 31 / 31 pass |
| **Sample-data tests** | `sampleReceivables.test.js` | 5 / 5 pass. **Written after the seed change, so they were never seen red.** |
| Full gate | `npm run verify` from the clean copy | build OK (2117 modules), "No forbidden cloud / OCR / telemetry hosts", **560 tests, 560 pass, 0 fail, 0 skipped** (485 before this slice; 75 new) |
| **Real cold-start migration** | Rebuilt a genuine v5 database in the browser (7 accounts, 97 transactions, net ₱261,631.00) from a page with no app running, then loaded the app cold | Safety copy made (v5, 10 tables, 7 accounts, 97 transactions, no receipts). `migrationLog`: 5 to 6, `ok: true`, 97 transactions, net 26163100. Every account balance identical to the pre-upgrade figures. |
| Real flows in the browser | Lent ₱5,000 from BDO Savings, tried a ₱6,000 repayment, repaid ₱2,000, added a ₱28,500 13th month pay, marked it received | ₱6,000 refused ("That is more than is still owed."). Raw IndexedDB arithmetic after each step: BDO 10,680,000 after lend+repay; the pending bonus created no transaction; BDO 13,530,000 after receipt. |
| Dashboard vs raw books | December | Money In ₱100,980.00 = ₱72,480.00 + ₱28,500.00 bonus. Money Out ₱28,383.00, category rows sum to it, so lent and repaid money is in neither. Available ₱290,185.00 matches raw. |
| Transactions page | DOM read, then clicked Edit on the lend row | Rows read "Lent", "Collected" and the income receipt. Edit redirected to `#/receivables` with an explanation; no editor opened. |
| Phone layout 375px | measured | no sideways scroll, one `<h1>`, no off-scale text, no control under 40px, stat cards two-up |

**One test-method problem, found and fixed:** my first browser attempt at a cold start was invalid. The still-running old page reopened the database mid-rebuild, so the upgrade ran on a half-filled database (`txnCount: 0` in the log). The gate itself behaved correctly (before and after matched). The valid run was repeated from a page with no app code.

### Status
| Deliverable | Status |
|---|---|
| v6 additive schema and `receivableId` index | Fully implemented |
| Migration gate (abort and leave v5 intact) | Fully implemented; tested in Node and verified once on a real browser database |
| Safety copy and restore functions | Fully implemented. **There is no screen to download or restore the safety copy**; restore is code only. |
| Receivable rules, service, backup coverage | Fully implemented (tests run and passing) |
| Receivables page: lend, repay, expected income, receive, cancel | Fully implemented; lend, repay, over-collection refusal, add and receive exercised in the browser. **Cancel and "That is everything" unticked were not clicked in the browser** (unit-tested). |
| Sample receivables | Fully implemented, 5 tests (written after the code) |
| Dashboard shows total receivables / upcoming collections (spec §7) | **Not implemented** (Slice 5) |
| Receivables in Reports | Not implemented (Slice 5) |
| `.peso` phone transfer carries receivables | Not implemented (Slice 6) |
| "Loans you lent" vs "Loans Payable" naming on the existing Loans page | Not implemented; the old page is still titled "Loans & Credit Cards" (Slice 5 nav regroup) |
| Financial Dues, append-only voiding, loan principal/interest | Not implemented (Slices 3b, 4) |
| Real phone, real device data, a real upgrade of YOUR existing database | Needs manual/user verification |


## Slice 3b-i — Financial Dues (done, uncommitted)

Goal: one Financial Dues page and one payment path for subscriptions, insurance, credit cards and loans you owe,
with partial payments and no due marked paid without a real payment transaction. No data migration.

### What changed
- **`src/lib/dueStatus.js`** (new, pure): `sumPaid`, `dueStatus` — one rule for every kind. Paid (payments add up to the amount) beats overdue (still owing and past the due date, even if part paid) beats part paid beats upcoming.
- **`src/lib/dues.js`** (new, pure): `buildDueItems` merges the four kinds into one sorted list; `cardDueItem`, `summarizeDues` (overdue / due this month / coming up / outstanding / by type), `calendarGroups`.
- **`src/db/dueService.js`** (new): `recordDuePayment`, one Dexie transaction per payment. Subscription and insurance payments are expenses linked to their due; a loan instalment is the existing `Debt Payments` expense plus `loanId` + `dueFor`; a card payment is a transfer pair (not a new expense, §5 rule 6). It refuses non-positive or fractional centavos, bad dates, a liability or archived payer, a loan instalment out of order and a paid-off loan.
- **Shared UI** `DueBits.jsx` (`DueBadge`, `RecordDueModal`) now used by Subscriptions, Insurance, Loans & Cards and the new **Financial Dues** page (`/dues`, after Receivables in the nav).
- **Credit card statement fields** (optional): statement date, statement balance, minimum due.
- **Quarterly and semiannual** frequencies for subscriptions.
- **Sample data** gained a loan you owe and a card due day, all `isSample: 1`.

### Decisions logged (mine, not asked)
- A due is **derived, never stored**. New transaction fields (no index or schema change): `kind` (`due_payment` / `card_payment`), `dueFor` (the due date a payment is for; `#N` for a loan with no first due date), plus the existing `subscriptionId`, `insuranceId` + `insuranceDue`, `loanId`.
- Payments toward the same due **add up**. A due date itself counts as upcoming, not overdue.
- Legacy subscription payments with no `dueFor` keep their old meaning (paid whatever the amount).
- **Insurance:** linked payments now sum and can be partial. This can change the displayed status of an old under-paid linked record; **no balance moves**.
- **Loan `monthsPaid`** goes up only when payments for that instalment reach its amount, once. Deleting a payment takes a month back only if that payment is what completed the instalment (legacy rows without `dueFor` still decrement as before).
- **Card payment detection** (`isCardPayment`) is a whitelist and says "no" when unsure; refund, reversal, cashback, rebate and chargeback text are never payments.
- **Loans page "Due this month"** now comes from `summarizeDues` (what is still unpaid this month). It used to be the monthly dues plus whole card balances, so that figure changes.

### Evidence
| Check | Command / method | Result |
|---|---|---|
| New suites red first | `dueStatus`, `dues`, `dueService` before the modules existed | `ERR_MODULE_NOT_FOUND`; loans / creditCards / insurance / subscriptions new cases failed on the old code |
| `sampleDues.test.js` | written before the seed change | 3 failures seen, then 5 / 5 pass |
| **Not seen red** | the unscheduled-loan tests (`loanInstallmentKey`, `#N` keys) | added in the same step as the code |
| Full gate | `npm run verify` from the clean copy | build OK, "No forbidden cloud / OCR / telemetry hosts", **657 tests, 657 pass, 0 fail, 0 skipped** (560 before this slice) |
| Insurance part payment | browser: ₱300 of ₱850 Maxicare premium | page: "Part paid · ₱550.00 left"; raw IndexedDB: one expense, ₱300.00 (`-30000`), `insuranceDue 2026-12-20`; Insurance page shows the same |
| Loan part payment | browser: ₱1,000 of the ₱3,000 instalment | "Part paid · ₱2,000.00 left"; raw IndexedDB: one `Debt Payments` row, `dueFor 2026-12-28`, **`monthsPaid` stayed 4** |
| Card payment vs statement | browser: statement ₱3,054 / minimum ₱500 saved, then paid ₱3,054 from GCash | raw IndexedDB: a transfer pair, GCash `-305400` and card `+305400`, one group id, **no expense row**; card owed ₱0; December expenses unchanged |
| Phone 375px (Dues page) | measured | no sideways scroll, one `<h1>`, no off-scale text, no control under 40px (after turning the four "Manage" links into 40px buttons) |
| Console | `read_console_messages`, errors only | none |

**Found and fixed during checking:** the card payment window said "the card's … due" and now says "statement"; the "Manage" links were 14px tall.

### Known limitations
- Subscription `nextDate` is not refreshed after a payment (existing behaviour); `monthlyCost` can return fractions of a centavo for weekly and quarterly rates (existing).
- **Legacy loan payments** (recorded before this slice, no `dueFor`) are not counted toward any instalment.
- Insurance shows the unpaid dues plus anything due this month, in a window of 6 months back and 2 ahead.
- **Two loan concepts:** `db.loans` rows are in Financial Dues; accounts of type `loan` ("Loan / Debt") are balances only and are not.
- **Reports and Accounts** still compute their own "dues" rows with the old per-kind logic. They should move onto `dues.js` in Slice 5, so a figure there can differ from the Financial Dues page until then.
- **Not exercised in the browser:** a subscription payment, a loan paid in full across the month boundary, deleting a due payment, and a month with no dues. They are covered by unit tests only.

### Status
| Deliverable | Status |
|---|---|
| Due status rule, unified due list, summary, calendar grouping | Fully implemented (tests run and passing) |
| `recordDuePayment` service with partial payments, all four kinds | Fully implemented; insurance, loan and card exercised in the browser, subscription by unit tests only |
| Financial Dues page (stats, 60-day calendar, by-type breakdown, payment history) | Fully implemented; desktop and phone checked, **dark mode only checked on phone width** |
| Shared badge and payment window on the three old pages | Fully implemented |
| Card statement fields | Fully implemented |
| Quarterly and semiannual subscriptions | Fully implemented |
| Sample loan and card due day | Fully implemented (5 tests; 3 seen red) |
| Loan remaining derived from payments with an opening offset | Not implemented (3b-ii) |
| Loan principal / interest split (§5 rule 7) | Not implemented; changes historical Money Out, needs your approval (Slice 4) |
| Append-only voiding, adjusting entries (issue 10) | Not implemented (Slice 4) |
| Dashboard / Reports / Accounts on `dues.js`, nav regroup, "Loans Payable" naming | Not implemented (Slice 5) |
| `.peso` and backup coverage of the new due-link fields | Not verified (Slice 6); the backup copies whole rows, so the fields should travel, but nothing tests it |
| Real phone, your own existing database | Needs manual / user verification |
