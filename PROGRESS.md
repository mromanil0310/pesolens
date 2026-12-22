# PesoLens — Three-module refactor: progress log

Resumable log for the Accounts / Receivables / Financial Dues refactor. Newest status first.
Verification standard: every "works" claim carries the command run and its output, or `NOT RUN — requires <X>`.

## Current status

| Field | Value |
|---|---|
| Phase | 2 — Data model |
| Slice | **3b-ii complete** (`b13893b`); a UI consistency pass on Subscriptions / Insurance / Loans & Cards follows it (not committed) — a loan's installments paid is derived from its payments (v7, gated). 3b-i (Financial Dues) is `42f29fa`; 2B + 3a (v6 schema, migration gate, Receivables) is `82a557a`; 2A is `a87b950`. |
| Branch | `feat/v1-operating-modes` (nothing pushed or deployed) |
| Baseline before this work | `npm run verify`: build + bundle scan pass, **453 / 453 tests** pass |
| After 2A | `npm run verify`: build + bundle scan pass, **485 / 485 tests** pass (453 original untouched + 32 new) |
| After 2B + 3a | `npm run verify`: build OK (2117 modules), bundle scan clean, **560 / 560 tests** pass |
| After 3b-i | `npm run verify` from the clean copy: build OK, bundle scan clean, **657 / 657 tests** pass (0 fail, 0 skipped) |
| After 3b-ii | `npm run verify` from the clean copy: build OK, bundle scan clean, **721 / 721 tests** pass (0 fail, 0 skipped) |
| Next step | **Slice 4** (append-only voiding, adjusting entries for the opening-balance rewrites in issue 10, and — only with your approval — the loan principal / interest split), then Slice 5 (Dashboard, Reports and Accounts on `dues.js`, nav regroup, "Loans Payable" naming). |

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
| Loan remaining derived from payments with an opening offset | Fully implemented in 3b-ii (see below) |
| Loan principal / interest split (§5 rule 7) | Not implemented; changes historical Money Out, needs your approval (Slice 4) |
| Append-only voiding, adjusting entries (issue 10) | Not implemented (Slice 4) |
| Dashboard / Reports / Accounts on `dues.js`, nav regroup, "Loans Payable" naming | Not implemented (Slice 5) |
| `.peso` and backup coverage of the new due-link fields | Not verified (Slice 6); the backup copies whole rows, so the fields should travel, but nothing tests it |
| Real phone, your own existing database | Needs manual / user verification |

## Slice 3b-ii — a loan's installments paid is derived (done, uncommitted)

Goal: stop keeping "months paid" as a counter that three places bumped (`dueService` +1, `deleteTransaction` −1,
the loan form). The count becomes the payments recorded against the loan plus ONE number frozen at the moment
tracking began, with every existing loan's figures preserved by an upgrade that cancels itself if any would move.

### What changed
- **Model:** `installmentsPaid = max(0, paidBeforeTracking + completed installments + legacy payments)`.
  - *completed* = installments (by due date, or `#N` for a loan with no schedule) whose payments reach their amount. Counted as installments, not pesos, so paying double against one is still one.
  - *legacy* = payments recorded before installments were tracked by date (no `dueFor`). Each counts one **on its own**, never folded into the frozen number, so deleting one still takes its month back, as it always did.
  - `paidBeforeTracking` may be **negative**: it means the user had typed "months paid" below their recorded payments. Only the total is held at zero.
- **`src/lib/loans.js`:** `trackedInstallments`, `installmentsPaidOf`, `deriveLoans`, `backfillPaidBeforeTracking`, `loanFigures`, `paidBeforeTrackingFromEntry`. The four reads of the old counter now read `installmentsPaid`, with **no fallback to the stored counter** (a loan nobody derived reads zero paid, never a stale figure). The remaining-balance formula is unchanged (`original − monthly × count`).
- **`src/db/loanService.js`:** `loadDerivedLoans`. `useLoans()` (the one hook every page reads) now returns derived loans, so Loans, Accounts, Reports, Dashboard, Budgets, analytics and `dues.js` all follow with no per-page change.
- **`src/db/dueService.js`:** a loan payment derives the count from the rows read **inside its own transaction**, names the next installment from that, and writes **no counter**. A loan row with no frozen number yet (saved by the old version) gets it on its first payment.
- **`src/db/transferService.js`:** the whole loan branch of `deleteTransaction` is gone; deleting a payment takes its installment back because the count follows the payments.
- **Loan form:** shows the **total** ("Installments paid so far") and saves only the part PesoLens cannot see. A total below what recorded payments account for is refused ("1 installment is recorded here … Delete a payment to take one back"); an unchanged total leaves the frozen number untouched.
- **v7 upgrade** (`version(7).stores({})`, no table or index change): writes `paidBeforeTracking` on every loan, gated by `runV7Gate`. For every loan it compares remaining, next due date, installment key, months left, paid-off and status computed the old way and the new way, and the ledger snapshot; any difference throws and the **whole upgrade is cancelled**, leaving the database at v6. The old `monthsPaid` stays on the row, untouched and unread. A success is logged in `meta.migrationLog` (`from 6, to 7, loans: N`).
- **Safety copy:** `backupBeforeUpgrade` now defaults to target v7, so a v6 database is copied before upgrading (it returned nothing for a v6 database before). Restoring that copy, or restoring a `.json` backup written before v7, **re-freezes** the number so no loan loses installments.
- **Sample data:** the sample loan is `paidBeforeTracking: 4` with no counter on the row.

### Decisions logged (mine, not asked)
- The derived figure is named `installmentsPaid`, not `monthsPaid`, so an un-enriched loan can never silently read the old stored counter. A source-text test (`loanCounter.test.js`) fails if the old name or a raw `db.loans` read appears outside the allowed files.
- A **negative** frozen number is stored as is, rather than aborting the upgrade or altering a user's figure.
- The old counter is **kept**, not deleted (never delete user data; keeps a second way back).
- **Behaviour changes, by design:** (1) deleting a whole account now takes back loan installments that its payments had completed, because the history is gone; before, a deleted account left the counter alone. This reverses an open risk that was in `CLAUDE.md`. (2) Lowering an installment's adjusted amount to what was already paid now completes it and counts it; before, that left a fully paid installment uncounted. Merging duplicate accounts moves transactions and changes nothing.

### Evidence
| Check | Command / method | Result |
|---|---|---|
| Tests red first | new and changed tests run against the **previous commit's** code in a separate extract | all failed there: `loanDerive` 0 pass, `migration-v7` 0 pass, `loanCounter` 1 pass / 6 fail, `loans` 11 / 20 fail, `dues`, `analytics`, `budgets` 1 fail each; `loanRestore`, `dueService`, `recurring`, `sampleDues` could not load (`ERR_MODULE_NOT_FOUND`). The six `paidBeforeTrackingFromEntry` form tests were seen failing in the same way |
| Figures preserved, 10 loan shapes | `migration-v7.test.js` on real Dexie + fake-indexeddb | recorded the old way, part paid, completed, no schedule (`#N`), typed above payments, typed below legacy payments (negative), adjusted, paid off, schedule ended, the sample loan: derived installments paid equal the old counter and `loanFigures` are identical for all ten; ledger snapshot unchanged |
| Gate aborts | failure injection (a loan's installment amount changed mid-upgrade) | the upgrade throws; database still v6, loan rows byte-identical, no `paidBeforeTracking` anywhere; the error names the loan and the figure (`remaining`) |
| v5 → v7 in one open | `migration-v7.test.js` | both steps logged (`to` = 6, 7) |
| Restore paths | `migration-v7.test.js`, `loanRestore.test.js` | restoring the safety copy and a pre-v7 `.json` backup both re-freeze the number; totals equal the old counters |
| Full gate | `npm run verify` from the clean copy | build OK, "No forbidden cloud / OCR / telemetry hosts", **721 tests, 721 pass, 0 fail, 0 skipped** (657 before) |
| Real upgrade in the browser | the dev profile at v6 (sample loan, ₱1,000 part payment) reloaded onto v7 | IndexedDB version 7; one log entry `{from: 6, to: 7, ok: true, loans: 1}`; a v6 safety copy exists; loan row has `paidBeforeTracking: 4`, `monthsPaid: 4` untouched; Loans page unchanged: ₱24,000.00 remaining, "4 installments paid · 8 to go", "Part paid · ₱2,000.00 left"; net worth in the log ₱233,731.00 equals the previous check |
| Complete an installment | browser: pay the remaining ₱2,000 | "5 installments paid · 7 to go", ₱21,000.00, next due Jan 28, 2027; raw IndexedDB: **the loan row unchanged** (counter 4, frozen 4), two payment rows for `2026-12-28` |
| Delete that payment | browser: Transactions, delete the ₱2,000 row | back to "4 installments paid", "Part paid · ₱2,000.00 left"; loan row still unchanged |
| Loan form | browser: set the total to 6, save; then pay an installment and try 0 | saved: ₱18,000.00, frozen 6, old counter still 4. After one more full payment the form refused 0 with "1 installment is recorded here, so this cannot be lower than 1. Delete a payment to take one back." and stayed open |
| Other pages follow | browser: Accounts and Reports | both show the loan's remaining as ₱15,000.00, equal to the Loans page (36,000 − 3,000 × 7) |
| Phone 375px (Loans) | measured | no sideways scroll, one `<h1>`, no control under 40px, text on the 12/14/16/20px scale |

**Found and fixed during checking:** two existing v6 tests assumed the migration log has one entry after a v5 database opens; it now has two (v6 and v7), so I updated their expectation. The loan footnote still said "Months Paid".

### Known limitations
- **Real data and real phone:** the upgrade has run on test fixtures and my dev profile, never on your own database; the gate on your data can only run on your device, where it cancels itself if any figure would move.
- **No UI to restore the safety copy** (code only), unchanged from 2B.
- **`.peso` phone transfer does not carry loans**, so the frozen number is not relevant to it; a restored `.json` backup is covered.
- **Not exercised in the browser:** deleting a whole account that paid loan installments, and restoring a backup (unit tests only).
- **Two loan concepts** still exist (`db.loans` rows vs. accounts of type `loan`), and the "Loans Receivable" / "Loans Payable" naming is Slice 5.

### Status
| Deliverable | Status |
|---|---|
| Installments paid derived from payments + a frozen number | Fully implemented (tests run and passing; paths exercised in the browser) |
| v7 upgrade with a per-loan gate and a log entry | Fully implemented on fixtures and a real v6 browser profile; **your own database needs manual verification** |
| Safety copy at v7; both restore paths re-freeze the number | Fully implemented (tests); restore not exercised in the browser |
| Loan form shows the total and refuses a total below the recorded payments | Fully implemented (6 tests; refusal and save exercised in the browser) |
| Guard against the old counter returning | Fully implemented (`loanCounter.test.js`) |
| Loan principal / interest split (§5 rule 7) | Not implemented; changes historical Money Out, needs your approval (Slice 4) |
| Append-only voiding, adjusting entries (issue 10) | Not implemented (Slice 4) |
| Dashboard / Reports / Accounts on `dues.js`, nav regroup, "Loans Payable" naming | Not implemented (Slice 5) |
| `.peso` and backup coverage of the due-link fields | Partly: backup restore of loans covered; `.peso` does not carry them (Slice 6) |
| Real phone, your own existing database | Needs manual / user verification |

## UI pass — one card layout for Subscriptions, Insurance and Loans & Cards (done, uncommitted)

The Loans page set the format: three summary cards, then a titled section holding a two-column grid of small item cards (name and edit pencil, a subtitle, the amount with a note, one line of detail, the due badge with its actions, closing notes), then a footnote. Subscriptions had a table on desktop and a separate list on phones; Insurance and Loans had hand-built copies of the same card.

- **One component:** `DueCard` in `src/components/DueBits.jsx`, used by all three pages (Loans uses it twice, for loans and for credit cards). A page can no longer drift from the others.
- **Subscriptions:** table and phone list removed; each subscription is a card showing who paid, amount, frequency, per-year cost, due badge and Record payment. "Your subscriptions" now comes before "Possible subscriptions", and the suggestion buttons are no longer filled teal (twenty of them broke the one-primary-button rule).
- **No logic changed:** every handler, query and calculation is the one that was there; only markup moved.
- **Evidence:** `src/test/dueCards.test.js` has 13 source-level checks (they read the page source, as the other page guards do). They were seen failing before the change: 8 of 11 failed at first, and the 2 later ordering/teal checks were checked against the committed file and would fail on it. `npm run verify` from the clean copy: build OK, bundle scan clean, **732 / 732 tests** (721 before). Rendered at 1280px and 375px in dark and light: no sideways scroll, no control under 40px, text only at the 12/14/16/20px scale, one `<h1>` per page; the edit pencil and Record payment windows open and close on all three pages.
- **NOT RUN — requires a real phone:** touch feel and Safari behaviour.

## UI pass 2 — where things live; receivables pay into their own account (done, uncommitted)

Asked for: Financial Dues and Receivables laid out like Insurance; Financial Dues linking only to Subscriptions, Insurance and Loans & Cards; those three (and cards and loans) only under Financial Dues, not on Accounts; Accounts holding only cash, wallets and savings; a receivable's recorded payment linked to the account it is assigned to.

- **Navigation.** Subscriptions, Insurance and Loans & Cards have no sidebar or "More" entry any more. They are reached through a tab bar (`DuesTabs.jsx`: Overview, Subscriptions, Insurance, Loans & Cards) shown on Financial Dues and on each of the three. Their routes are unchanged, so every link and bookmark works, and Financial Dues stays lit while you are on one of them. This is decision 4 of the approved plan (nav regroup) done for these three.
- **Financial Dues** is now the same stat cards plus titled card grid as Insurance (`DueCard`). Its only links are to the three pages above. The payment calendar is one grid, soonest first; each card's badge says when it is due.
- **Receivables** uses the same grid. A repayment or receipt has no account to pick: it goes into the account the receivable is assigned to (where a loan was lent from; where expected income will arrive).
- **The rule is in the service, not only the page.** `collectLoan` / `receiveIncome` in `src/db/receivableService.js` default to the assigned account and refuse a different one ("This goes into BDO, the account it is assigned to."). If that account was archived or deleted they refuse with "no longer available". *Decision, logged: this removes the old freedom to be repaid into another account. If that is wanted later it is a one-line relaxation, but it must be a deliberate choice recorded on the receivable.*
- **Accounts** lists only money you have (cash, e-wallet, savings, checking, other). The Subscriptions, Insurance and Loans & Credit Cards lists, the "Other liabilities" list, and the "What you owe" and "Net position" cards are gone from it. Add/edit offers only those asset types (`AccountModal.jsx`, shared). The duplicate-account merge review is limited to the same accounts.
- **Consequence to know about:** the Accounts page was the only place "Net position" (what you have minus what you owe) was shown. It is not shown anywhere now. Nothing about how balances or liabilities are calculated changed (`ledger.js` still has the functions).
- **A debt kept as an account** (type "Loan / Debt") would otherwise have disappeared from the app. Such accounts now show under "Other debts" on Loans & Cards and are edited with the same form. Credit-card accounts were already managed there.
- **Evidence:** new `src/test/receivableAccount.test.js` (10) and `src/test/duesNavigation.test.js` (15, source-level); 13 of the 25 failed before the change, and 8 existing receivable tests had to change because they collected a loan into a different account than it was lent from (they now collect into the assigned one). `npm run verify` from the clean copy: build OK, bundle scan clean, **759 / 759** tests. In the browser: a ₱500 repayment recorded through the page posted to BDO Savings, the loan's assigned account (raw IndexedDB read); Accounts shows 5 accounts and no card; the sidebar and More sheet no longer list the three pages; 375px has no sideways scroll, no control under 40px, one `<h1>` and only the 12/14/16/20px text sizes on all six pages.
- **NOT RUN:** a real phone; a receivable whose account was archived (unit tests only); a loan-type account in the browser (none in the sample data).

## UI pass 3 — Net position on the Dashboard (done, uncommitted)

Asked for because UI pass 2 removed "Net position" (assets minus debts) from Accounts, its only home.

- **Where.** A fifth figure in the Dashboard's summary card, beside Available balance: "Net position", with "After ₱X owed" (or "Nothing owed") under it. It follows the month selector, like Available balance: everything dated up to that month's last day.
- **How it is calculated.** New `netPositionAsOf(accounts, txns, key)` in `src/lib/dashboardFigures.js`, built only from the ledger's `netWorth` and `liabilityTotal`. The Dashboard does no sum of its own. Balances only: nothing expected (receivables) or scheduled (dues) is in it, so the three kinds of money stay apart (spec §2). An overpaid card is negative debt and raises the net (not clamped, unlike the cards-owing figure).
- **Layout, and a regression I caught.** Five columns clipped the figures at 1000px (₱38,597.00 cut off, cells 129px). Fixed with a middle layout: below 1360px the net result takes its own row and the four pieces share the next; the phone layout (2 columns, five cells so none is stranded) is unchanged. Only 1360px and wider show five side by side.
- **Evidence.** `src/test/dashboardNetPosition.test.js` (11): the math (month ends, leap-safe boundaries, overpaid card, nothing owed, empty and null input, no mutation, equality with the ledger's `netWorth`) plus source guards for the Dashboard wiring and both layouts. First run failed on the missing export before any code existed. `npm run verify` (clean copy): build OK, bundle scan clean, 769 tests passed before the layout fix; the final run is reported below. Browser: the on-page figure matched independent arithmetic on raw IndexedDB (₱230,031.00 net, nothing owed). Checked at 1440, 1280, 1000 and 375px (dark), light at 1000: no clipped figure, no sideways scroll, no control under 40px, only scale font sizes.
- **NOT RUN:** a month with money owed on a card or loan in the browser (the sample data owes nothing; unit tests cover it); a real phone.

## Financial Dues looks one month ahead (done, uncommitted)

Asked for because far-off dues (the sample showed February's) made "Coming up" and the calendar confusing.

- **Rule.** Financial Dues keeps what is overdue, everything dated up to the same date next month (Jan 31 gives Feb 28/29), and anything with no date. Dues beyond that appear once they are within a month. `dueHorizon` and `withinHorizon` in `src/lib/dues.js`; the page filters the built list before the totals and the calendar, so "Coming up", the calendar, and "What you still owe, by type" all follow it. The old fixed 60-day calendar window is gone, and the page intro states the cut-off date.
- **Scope, decision logged.** Only the Financial Dues page. The Subscriptions, Insurance and Loans & Cards pages still show each item's own next due, and the Loans page's "Due this month" is unchanged (it never looked past this month).
- **Evidence.** `src/test/dueHorizon.test.js` (18, written first; failed on the missing export). `npm run verify` (clean copy): build OK, bundle scan clean, 787 / 787. Browser on the sample (today Dec 15, 2026): Coming up went from ₱6,800.00 (5 dues) to ₱1,750.00 (2 dues); the calendar shows Maxicare (Dec 20, part paid) and Sun Life (Jan 10); Jan 20 and Feb 10 are gone; Overdue, Due this month and Total outstanding are unchanged.
- **NOT RUN:** a real phone.

## Loans and Credit Cards are two pages (done, uncommitted)

Asked for: "For Financial Dues page, let's separate Loans & Credit Cards."

- **Interpretation, logged.** Read as two pages with two tabs, not as two sections of one page. The Financial Dues overview already shows credit cards and loans as separate by-type cards; the combined thing was the "Loans & Cards" tab and page, whose totals ("Total remaining", "Due this month", "Needs attention") mixed a loan's running-down balance with a card's moving balance and so described neither.
- **Now.** The tab bar is Overview, Subscriptions, Insurance, Loans, Credit Cards. `/loans` is loans only (loan form, Adjust, Record payment, and "Other debts" for a debt kept as an account); the new `/cards` (`src/pages/CreditCards.jsx`) is cards only (card form, statement note, Record payment). Each page has its own three figures. Financial Dues' "Manage loans" goes to Loans and "Manage credit cards" to Credit Cards. Both stay out of the sidebar and are reached only through Financial Dues; Financial Dues stays lit on both.
- **Behaviour that did not change.** Every calculation, the loan and card forms, and what a payment does are the same code, moved. What changed is which figures sit on which page: the old combined "Total remaining" (loans plus card debt) is no longer shown anywhere; Reports still shows the combined debt.
- **Evidence.** `src/test/loansCardsSplit.test.js` (10) written first: 10 of 11 checks failed before the change. The existing page guards (`duesNavigation`, `dueCards`) were updated for the new routes and counts. `npm run verify` (clean copy): build OK, bundle scan clean, 798 / 798. Browser: Loans and Credit Cards show their own figures; tab bar highlights the right tab on all five pages; "Manage credit cards" links to `#/cards`; add and edit windows open for both, and Record payment opens for the loan; at 375px no sideways scroll, no control under 40px, one `<h1>`, scale font sizes only.
- **NOT RUN:** recording a card payment through the new page (the sample card owes nothing, so no payment button shows; the code is the moved original and the due-payment tests cover it); a real phone.

## "Needs attention" reads the same on every Financial Dues page (done, uncommitted)

Before: Subscriptions said "0 subscriptions" and Insurance "0 policies" when nothing needed attention, while Loans and Credit Cards said "Nothing due". Each page also built the stat card and its colour by hand.

- **Now.** One helper, `attentionLabel(n, singular, plural)` in `src/lib/dues.js` ("Nothing due", "1 loan", "2 credit cards", "1 policy", "3 policies"), and one component, `NeedsAttention` in `DueBits.jsx` (label, wording and colour: orange when something needs attention, green otherwise). Subscriptions, Insurance, Loans and Credit Cards each use it once and carry no wording of their own.
- **Interpretation, logged.** The Financial Dues overview has no "Needs attention" figure (it shows Overdue, Due this month, Coming up and Total outstanding), so "the Financial Dues page" was read as the four pages under it that do. The counts are unchanged: what each page counted as needing attention before it counts now. Only the wording, label and colour are shared. The counts are not the same rule on every page (Subscriptions and Insurance count a current due not yet paid; Loans counts a loan due this month or earlier; Credit Cards counts a card due or overdue). Making them one rule is a separate decision.
- **Evidence.** `src/test/needsAttention.test.js` (9) written first; it failed on the missing export. `npm run verify` (clean copy): build OK, bundle scan clean, 807 / 807. Browser: all four pages show one "Needs attention" card; "Nothing due" is green on Subscriptions, Loans and Credit Cards, and Insurance shows "1 policy" in orange.
- **NOT RUN:** a phone (the card's markup is the one it had), and the plural wording in the browser (unit tests only; the sample has at most one of each).

## One-line intros on the Financial Dues pages (done, uncommitted)

The intro under the title of Insurance and Financial Dues wrapped onto two lines; Subscriptions, Loans and Credit Cards fit one.

- **Insurance:** "Life, health, car and other policies, with premiums linked to dues." (was 87 characters).
- **Financial Dues:** "Overdue or due by Jan 15, 2027. Balances change only when you pay." The date is still computed from the one-month horizon; the note that a due never touches a balance until a payment is recorded is kept, shorter.
- **Evidence.** `src/test/pageIntros.test.js` (8) written first (4 failed): all five intros are 78 characters or fewer (the paragraph is capped at 62ch; Loans, at 78, is the longest that fits one line), and the two reworded ones keep their meaning. The one `dueHorizon.test.js` check that looked for the words "next month" now checks that the date comes from `dueHorizon`. `npm run verify` (clean copy): build OK, bundle scan clean, 815 / 815. Browser at 1280px: all five intros measure one line.
- **NOT RUN:** a phone, where any intro wraps because the screen is narrow; that is unchanged.

## Financial Dues shows the due date on every card (done, uncommitted)

Before: an upcoming due showed its date only inside the status badge, a part-paid due ("Part paid · ₱550.00 left") showed no date at all, and the by-type cards showed none.

- **Now.** Every dated card on the payment calendar has a "Due <date>" line under its name, in the same place whatever the status, for all four kinds (subscriptions, insurance, loans, credit cards); a card also keeps its "Minimum ₱X" on that line. The badge beside the actions no longer repeats the date on this page (`DueBadge` takes `showDate`, default true, so Subscriptions, Insurance, Loans and Credit Cards keep their badge with its date): "Upcoming", "Overdue", "Part paid · ₱X left", "Paid <date>". Each "What you still owe, by type" card says "Next due <date>", or "Overdue since <date>", from the new `nextDueByKind` in `src/lib/dues.js` (the earliest date still owed; paid and undated dues are ignored).
- **Evidence.** `src/test/dueDates.test.js` (10) written first; failed on the missing export. `npm run verify` (clean copy): build OK, bundle scan clean, 825 / 825. Browser (sample, today Dec 15, 2026): Maxicare shows "Due Dec 20, 2026" with "Part paid · ₱550.00 left", Sun Life shows "Due Jan 10, 2027" with "Upcoming", and the Insurance by-type card shows "Next due Dec 20, 2026". At 375px: no sideways scroll, no control under 40px, scale font sizes only.
- **NOT RUN in the browser:** a subscription, loan or card card on this page. With the one-month limit none of the sample's subscriptions, loans or cards falls in the window (the loan is due Mar 28, the card owes nothing), so those date lines are covered by the unit tests and by the card code being the same for every kind. A real phone.

## Receipt Inbox: the Receipts tab matches the Statements tab's control size (done, uncommitted)

Before: "Choose pictures" and "Import ZIP" on the Receipts & screenshots tab were full-size 40px buttons, while the Statements tab beside it is compact (32px tabs, 24px step badges at 12px).

- **Now.** On the desktop Receipt Inbox, the Receipts tab's buttons ("Choose pictures", "Import ZIP", "Read N waiting") use the shared compact size (`.btn.sm`: 32px high, 14px text), the same height as the two tabs above them. One rule, `const sz = desktop ? ' sm' : ''`, drives all of them. The phone's Scan page (`desktop` false) keeps its full-size buttons, which are the main action there. `.btn.sm` already grows to 40px on a phone width, so the touch size holds.
- **Interpretation, to confirm.** The Statements tab has no buttons on its first step; the thing on screen there is the 24px / 12px step badges. Those are labels, not controls, so I matched the buttons to the tab height (32px) instead of the badge height. Going to badge size would leave a 24px click target.
- **Evidence.** `src/test/inboxSizes.test.js` (6) written first (4 failed). `npm run verify` (clean copy): build OK, bundle scan clean, 831 / 831. Browser at 1280px (dark): Choose pictures 32px, Import ZIP 32px, the two tabs 32px, step badges 24px. At 375px (light): both buttons 40px, no sideways scroll, no control under 40px, scale font sizes only.
- **NOT RUN:** a real phone; the "Read N waiting" button (it only shows once pictures are added; covered by a source test, not seen).

## Dashboard: top 5 Money Out categories (done, uncommitted)

Before: "Where your money went" listed up to 7 categories plus an "Other categories" row (`categoriesWithOther(…, 8)`).

- **Now.** It lists the 5 biggest Money Out categories, then one muted "Other categories (N more)" row for the rest, so the rows still add up to Money Out and the donut-hole total (the F1 rule). Five or fewer categories show no Other row. "Uncategorized", when there is any, always takes one of the five places so its "Categorize N" link is never hidden. New `topCategories(rows, top)` and `DASHBOARD_TOP_CATEGORIES = 5` in `src/lib/dashboardFigures.js`; the Dashboard calls them. `categoriesWithOther` is unchanged and no longer used by a page (its tests still run).
- **Decision.** I kept the "Other" row rather than dropping the rest. Dropping it would put the list ₱9,953 short of Money Out in December and undo the F1 fix. Say if you want it gone.
- **Evidence.** `src/test/topCategories.test.js` (11) written first; failed on the missing export. `npm run verify` (clean copy): build OK, bundle scan clean, 842 / 842. Browser (sample, 1280px dark): December, November and October each show 5 categories plus "Other categories", and the rows sum to the donut total in every month (₱58,949.00, ₱48,433.00, ₱30,433.00). At 375px: same rows, no sideways scroll, no control under 40px, scale font sizes only.
- **NOT RUN in the browser:** a month with Uncategorized spending (my dev profile has none now); covered by unit tests. A real phone.

## Reports: no empty space beside the category list (done, uncommitted)

Before: "Spending by category" (11 rows in the sample) stood beside two short cards, leaving a hole under "Income sources".

- **Now.** "Spending by category" takes the full width, its list in two columns that read down the left then the right (`.cat-columns`, one column at 600px and below). "Spending by account" and "Income sources" sit side by side below it at the same height. No figure, calculation or export changed.
- **Evidence.** `src/test/reportsLayout.test.js` (5) written first; all 5 failed. `npm run verify` (clean copy): build OK, bundle scan clean, 847 / 847. Browser at 1280px (dark): category card 976px wide with 6 + 5 rows; account and income cards both 480 × 253; the four cards at the bottom already form two full rows. At 375px (light): one column of 11 rows, no sideways scroll.
- **Left as is:** inside "Income sources" there is blank room below its three rows, because it matches the height of the account card beside it.
- **NOT RUN:** a real phone.

## Receipt Inbox intro on one line (done, uncommitted)

The sentence under the "Receipt Inbox" title wrapped onto two lines because every page intro is capped at 62ch.

- **Now.** The wording is unchanged, including "nothing is uploaded". This page head is marked `wide`, and `.page-head.wide p { max-width: none; }` lifts the cap for it only. It stays on one line wherever the window is wide enough and wraps on narrow screens.
- **Evidence.** Two checks added to `src/test/pageIntros.test.js`; the layout one failed before the change. `npm run verify` (clean copy): build OK, bundle scan clean, 849 / 849. Browser at 1280px (dark): one line, no sideways scroll.
- **NOT RUN:** a phone or a narrow window, where it wraps by design.

## Receipt Inbox: step badges as tall as the tabs, teal "Import ZIP" (done, uncommitted)

- **Step badges.** "1. Choose file" to "4. Done" on the Statements tab are now as tall as the two tabs (`.step-row .badge { min-height: var(--control-h-sm) }`: 32px, 40px on a phone). Text stays 12px. Other badges in the app are unchanged. This replaces the earlier note that matched the buttons to the tabs but left the badges at 24px.
- **Import ZIP** is now a primary (teal) button, like "Choose pictures", as the owner asked. `DESIGN.md` keeps teal for one main action per screen; this is a deliberate exception on this tab.
- **Evidence.** `src/test/inboxSizes.test.js` updated first (4 checks failed). `npm run verify` (clean copy): build OK, bundle scan clean, 853 / 853. Browser at 1280px: tabs, all four badges and both buttons measure 32px; both buttons have the same teal fill. At 375px: tabs and badges 40px, no sideways scroll.
- **NOT RUN:** a real phone; later import steps (mapping, review, done) were not reached in the browser, though they use the same row.

## Deployed to production (2026-12-16)

Build of `78c8f90` published to `gh-pages` as `2220351` (was `d470659`), live at https://mromanil0310.github.io/pesolens/. PR #2 is open, not merged.

- **Before publishing:** `npm run verify` on a clean export of `78c8f90`: build OK, bundle scan clean, 853 / 853. Upgrade rehearsal in a real browser on a local origin: the previously live build (`c0685a4`, DB v5) with sample data plus two non-sample accounts and two loans, then the new build over it. v5 → v6 → v7 both `ok`; transactions and accounts identical; balances, net position, available and owed unchanged; loans still 4 and 7 installments paid.
- **Rollback rehearsed:** putting the `c0685a4` build back over the upgraded database opened it and showed the same figures. Rollback = revert `gh-pages` to `d470659`.
- **After publishing:** all 20 live files match the tested build byte for byte; `.mjs` served as `text/javascript`.
- **The upgrade does not wait for "Reload":** the page is fetched network-first, so the new code and the database upgrade run on a user's next online visit.
- **NOT RUN:** the live page was not opened as an app in a browser (the in-app browser holds non-sample records for that address, left un-upgraded); a physical phone; a real user's database.

## Seven fixes from the UI assessment (on ux/assessment-fixes, not deployed)

Assessment score 26/40. User approved all seven.

1. **Import no longer drops rows silently.** Only rows with nothing in any cell are left out (`draftRows`); others reach the review as Unreadable, and the done screen names them.
2. **"Remove sample data" now takes the payments and entries too** (`src/lib/sampleRemoval.js`): entries recorded on demo accounts or toward demo bills, both sides of a manual transfer or card payment that touches one, and unlinks the user's own bills from demo accounts. An imported row only *matched* with a demo row stays and is unmatched. The confirm dialog counts the user's entries that will go.
3. **Statement file picker is a button** (was a clickable div). `a11yControls.test.js` forbids clickable divs.
4. **Sample data stops at today**; later rows are left out.
5. **Transfers are shown in a quiet colour** (`amountTone`, `.amt.moved`).
6. **Backup reminder is shorter:** storage note folded on the computer and left to Settings on the phone; "Remind me tomorrow" is a link. Phone height about 264px to 187px.
7. **Import review has a category picker** on rows that need one.

Verified in a browser on local test data (375px and 1280px, dark). NOT RUN: light theme, a real phone, keyboard walk of the whole import.
Open:
- Quick Add and Add transaction still default to a demo account while sample data is loaded.
- Subscription suggestions dismissed while looking at demo spending (named after demo merchants) stay after removal, and would keep hiding those merchants.
- A lending or expected-income record the user made against a demo account stays after removal but cannot take a payment (the account is gone, and there is no way to reassign it). This was so before the change too.

## Dashboard summary figures stay on one line (on ux/assessment-fixes, not deployed)

A large net result broke into "+" and the amount. All five figures in the strip are now `nowrap` and size to their own box (container query units), up to the usual 34px / 20px. `typeScale.test.js` allows that one form; DESIGN.md records it.

The strip's cells share label, amount and note rows (CSS subgrid), so they line up. Checked at 1440, 1100 and 375px.

## Amounts up to 11 digits and 2 decimals (on ux/assessment-fixes, not deployed)

₱99,999,999,999.99 (and its sum on summary cards) no longer wraps, clips or pushes a neighbour. Peso figures in stat cards and the Dashboard strip go through one `Figure` component and shrink to their box. Amount columns (Transactions, Import, transfer / duplicate / merge reviews) use `.col-amt`, which reserves 19ch, right-aligned. Per-account and per-budget amounts stay in one piece and drop to their own line on a phone. Checked in a browser at 375, 820 and 1280px with maximum amounts in every store. `bigAmounts.test.js` guards it.
Not covered: amounts in the chart axes and tooltips; totals that run past 11 digits get smaller but stay on one line.
Dashboard check (maximum amounts, 375 / 820 / 1280 / 1440px): the strip, categories, recent activity and insights held; the donut centre overflowed its hole and the chart axis showed "₱150000.0M". Both fixed: `formatPesoCompact` now goes to B and T, and the donut centre uses `formatPesoFit` (whole pesos while they fit, compact otherwise).


## "Time to record" reminder (merged in PR #5 and deployed 2026-12-17 as gh-pages c0077ba)

Settings > Reminders (computer and phone): off by default; every day or once a week, at a time the user picks. Owner asked for email, text or mobile alert; **only the on-device alert was built**, because email and SMS need a server and a stored address or number, which breaks "no backend, nothing leaves the device". Nothing is sent; the pop-up text is fixed wording with no amounts.
- `src/lib/recordReminder.js` (schedule and "should it speak" rules), `src/lib/reminderNotify.js` (permission, pop-up through the app's own service worker), `src/components/RecordReminder.jsx` (in-app banner on Dashboard and phone Today, and `useReminderTicker` in the app shell), `ReminderSettings.jsx`. Settings live in `db.meta` (`recordReminder`, `recordReminderDismissedFor`, `recordReminderNotifiedFor`); no database version change. `sw.js` gained a `notificationclick` handler only.
- It skips anyone who already recorded something since the previous slot (sample records don't count). "Not today" hides it until the next slot.
- **The pop-up appears only while PesoLens is open** (any tab or installed window, even in the background): a browser can't wake a closed app on a schedule without a push server. When it is closed, the in-app banner shows at the next open. A pop-up more than 2 hours late is not shown (the banner covers it).
- Tests: `recordReminder.test.js`, `reminderNotify.test.js`; full verify 914/914.
- Checked in the browser (computer layout, local test data): toggle, blocked-notifications path, Dashboard banner, "Not today". NOT RUN: an actual pop-up (the preview pane blocks notifications and has no service worker), a real phone, iPhone (needs the app added to the Home Screen), the phone Settings card, light theme.
- **"Add to my calendar"** (same card; `src/lib/reminderCalendar.js`): saves a small `.ics` file, a repeating event with an alarm at the chosen time (floating local time, daily or weekly on the chosen day, fixed UID so adding it again updates instead of duplicating). The phone's or computer's own calendar rings it even when PesoLens is closed. Made on the device; plain wording, no amounts; includes the app's own address as the event link. `reminderCalendar.test.js`; full verify 922/922. Checked in the browser: the button saves the expected file. NOT RUN: opening the file in a real calendar (Apple, Google, Outlook), and iPhone Home Screen app, where a downloaded file may not open the calendar sheet.
- Not built: email / SMS.

## UX redesign: three tiers and the Peso Figure (on design/ux-redesign, uncommitted, not deployed)

Plan: `context/2026-12-17_UX-Redesign-Plan.md` (approved by the owner). Most of the old audit had already shipped; this pass is about hierarchy and how money reads.

1. **Peso Figure.** `splitPeso` (`src/lib/money.js`) and `Peso` (`src/components/ui.jsx`): the pesos lead; the peso sign and the centavos are 0.6em, medium weight, muted for a neutral figure. `Figure` and every `.amt` cell (Dashboard activity, Transactions, Import, the duplicate / transfer / merge reviews, Receivables, phone Today) draw through it. In tables the sign and centavos recede by weight and colour only. A figure over 13 characters is shown whole so nothing falls under 12px. The text on the page is unchanged (`innerText` of the strip still reads `+₱19,147.00`).
2. **Three tiers.** `.card.hero` (20px, the larger shadow; one per page), `.card.flat` / `<Card flat>` (supporting lists, no box). Dashboard: the summary is the hero; Recent activity and Helpful insights are flat. Phone Today: the day's total is the hero (display size); By category and Entries are flat. The Expenses count card became "1 expense" under the total.
3. **Answer first.** The Dashboard's "Savings rate 57%" caption is now one plain sentence from `monthVerdict`: "You kept 57% of what came in." / "You spent ₱2,500.00 more than came in." / "Nothing came in, and ₱743.00 went out." Same net / income arithmetic. Reports still shows the savings rate.
4. **Merchant to category in Quick Add** was already built (`suggestShortcut`), so nothing was done.
5. **Phone pass:** Add (sticky Save, thumb-size chips) needed no change.

DESIGN.md gained The Peso Figure Rule and The Three Tiers Rule; `typeScale.test.js` allows a second form, `0.6em`, for `.cur, .cents` only.

Evidence: `npm run verify` on a clean copy: build OK, bundle scan clean, 950 / 950. Browser (local test profile): Dashboard at 1280px in dark and light; phone Today at 375px in dark and light; phone Add at 375px dark. Contrast: muted on surface 5.16 (light) and 6.41 (dark), per `contrast.mjs`.
NOT RUN: a physical phone; the Peso Figure at 11-digit amounts in the browser (the one-line, fit and big-amount tests pass, and figures over 13 characters are shown whole); Reports, Accounts and the other stat-card pages at 375px; a screen reader reading a split figure; keyboard walk.

## Calculation reconciliation (on fix/reconcile-calculations, uncommitted, not deployed)

Report: `context/2026-12-17_Calculation-Reconciliation.md`. Four cross-page mismatches fixed, each with a test: Reports counted quarterly and six-monthly subscriptions at full price every month; the Transactions page totals used their own transfer filter; Accounts "Available" included archived accounts (Dashboard does not); the Dashboard insight "loans and cards due this month" added whole card balances (new `debtDueThisMonth` / `cardDueInputs` in `dues.js`). `src/test/reconcile.test.js` (17) runs one set of books through the shared layer against hand-worked numbers. Two judgment calls left for the owner (Insurance's "Due this month" counts paid premiums; the Debt Payments budget and the Reports loan & card line add whole card balances). `npm run verify` on a clean copy: build OK, bundle scan clean, 968 / 968. Not run: real records, a physical phone.

### "Needs attention" is this month only (fix/reconcile-calculations, uncommitted)

The count on Subscriptions, Insurance, Loans and Credit Cards used four rules. Insurance and Subscriptions counted the nearest due that was not paid, so a policy paid this month still showed 1 (its next premium, next month, was "not paid"), and a yearly plan due in August showed 1 now. Now one rule in `src/lib/dues.js`: `dueNeedsAttention` (still unpaid, and overdue or due this month; a card that owes counts while unpaid) and `attentionCount` (each subscription, policy, loan or card counted once). `src/test/attentionCount.test.js` (13). `npm run verify` clean copy: 981 / 981, bundle scan clean. Local sample data: Insurance 3 policies (AXA, Sun Life overdue, Maxicare; the car policy is paid), Subscriptions Nothing due, Loans 1 loan.

## Deployed 2026-12-17: `main` at `e09ea43` as gh-pages `aa6c31b`

Published by hand (no CI): clean export of `origin/main`, `npm run verify` there (build OK, bundle scan clean, 981 / 981), `dist/` copied over `gh-pages`, normal push. Live entry bundle `index-CYkUX7M7.js`, confirmed by curl of the static files at https://mromanil0310.github.io/pesolens/ (the app itself was not opened there). Contains PRs #6 (Peso Figure and three card tiers, four cross-page calculation fixes, "Needs attention" for this month only) and #7 (one-line subtitles). No database change, so no upgrade rehearsal. Rollback = revert `gh-pages` to `c0077ba`. Not verified on a physical phone.

## Ask the browser again to keep the data (PR #9, merged; deployed 2026-12-17 as gh-pages `acea117`)

The first-run setup asks the browser once (`keepStorage()` in `ModeSetup.jsx`), before the user has any records, when browsers are least likely to agree, and never again. `src/lib/persistentStorage.js` (`ensurePersistentStorage`, `hasRealRecords`) asks again after start-up, only when there is at least one non-sample transaction, only if the browser has not already kept the data, and at most once a week (`persistAskedAt` in `meta`). It runs in the background from `main.jsx` and cannot delay or break start-up; an error counts as "no". Nothing leaves the device. It is a request: the browser decides, and clearing site data still erases everything, so backups stay the real protection. `src/test/persistentStorage.test.js` (8). `npm run verify` clean copy: 989 / 989, bundle scan clean. Checked in the browser that the app starts and, on sample-only data, does not ask. The actual browser answer on a real profile and a real phone was not observed.


## Deployed 2026-12-17: `main` at `cd27492` as gh-pages `acea117`

Published by hand (no CI): clean export of `origin/main`, `npm run verify` there (build OK, bundle scan clean, 989 / 989), `dist/` copied over `gh-pages`, normal push. Only the entry bundle, `index.html` and `sw.js` changed. Live entry bundle `index-CWnm__pQ.js`, confirmed by curl of the static files at https://mromanil0310.github.io/pesolens/ (HTTP 200; the app itself was not opened there). Contains PR #9 (the weekly retry that asks the browser to keep the data) and the deploy note from PR #8. No database change, so no upgrade rehearsal. Rollback = revert `gh-pages` to `aa6c31b`. Not verified on a physical phone; the browser's real answer to the retry was not observed.

## Capacitor Android shell (PR #11, merged)

Phase 1 of `context/2026-12-17_Store-Publishing-Plan.md`: wrap the existing web app in a native Android shell with Capacitor so it can be sideloaded as an `.apk` and, after signing, published to Google Play. Capacitor 8.7.1 (free, OSS) added as `@capacitor/core`, `@capacitor/android`, and `@capacitor/cli` (Capacitor 9 needs Node 24; we are on 22). `capacitor.config.json` pins the package id (`com.pesolens.app`), app name, `webDir: dist`, `server.androidScheme: https`, `server.cleartext: false`, `android.allowMixedContent: false`, `android.webContentsDebuggingEnabled: false`. No `server.url`, no `allowNavigation` — the shell always loads the bundled build and never navigates off-origin, so `connect-src 'self'` keeps protecting the user inside the WebView. `android/` scaffolded by `npx cap add android`; its own `.gitignore` excludes build outputs, `local.properties`, and the generated `assets/public` and `capacitor.config.json` (both re-created by `cap sync`). `src/test/capacitorConfig.test.js` (7) pins every one of the privacy settings above — a drift there fails the gate, not shipping. New script `cap:sync` (`npm run build && npx cap sync android`). `docs/ANDROID-BUILD.md` walks through installing Android Studio, building a debug APK, and installing it on a phone, and lists what the shell does not do yet (real app icon, `.peso` file-open intent, native share / camera / notifications, Play Store signing). `npm run verify` clean copy: 996 / 996, bundle scan clean. Not tried: the Android build itself — this Mac has no JDK and no Android SDK yet (`java -version`, `which adb`, `sdkmanager` all absent). Not touched: web code; the APK runs the same bundle production currently serves.

## Capacitor iOS shell scaffolded 2026-12-18 (feat/capacitor-ios, uncommitted)

Phase 1 of the iOS half of `context/2026-12-17_Store-Publishing-Plan.md`: wrap the same web app in a native iOS shell with Capacitor 8.7.1, so it can run on the iOS Simulator for development and eventually ship to the App Store. `@capacitor/ios@^8.7.1` added, matching the Android pin exactly. `npx cap add ios` scaffolded `ios/App/` as a Swift Package Manager project (Capacitor 8's default — no CocoaPods needed) with Xcode project, `Package.swift` pinned to `capacitor-swift-pm` 8.7.1, bundle id `com.pesolens.app`, `CFBundleDisplayName PesoLens`, deployment target iOS 15. `capacitor.config.json` extended with `server.iosScheme: "https"` (default is `capacitor://`, which would weaken CSP — don't fall back to it) and `ios.webContentsDebuggingEnabled: false` (parity with Android, keeps Safari's Web Inspector off release builds). `src/test/capacitorConfig.test.js` extended with the two iOS guards; the full file now has 7 tests, unchanged in count because the existing scheme and debug-bridge tests cover both platforms. `docs/IOS-BUILD.md` is the new doc: Xcode-from-the-Mac-App-Store setup, Simulator path (free, no Apple account), own-iPhone path (free Apple ID, 7-day cert, re-sign via Xcode), TestFlight / App Store path ($99/year Apple Developer Program, user signs up on their own). `docs/ANDROID-BUILD.md` lost the "iOS later" note; it now links to the iOS doc. `npm run verify` clean copy: 996 / 996, bundle scan clean. Not tried: `npx cap open ios` or running the Simulator — this Mac has only Xcode Command Line Tools, not the full Xcode (`xcodebuild -version` errors, `simctl` missing), so building and launching the Simulator waits until Xcode is installed from the Mac App Store. Not touched: web code; the iOS shell will run the same bundle production currently serves.

## First debug APK built 2026-12-17 (PR #12, merged)

First working build of the Capacitor Android shell. On this Mac: installed `openjdk@21` (Capacitor 8 needs JDK 21, not 17), `android-commandlinetools`, and `android-studio` via Homebrew; accepted SDK licenses; installed `platforms;android-36`, `build-tools;36.0.0`, and `platform-tools`; wrote `android/local.properties` with `sdk.dir`; ran `npm install` in the project itself so Gradle can resolve `node_modules/@capacitor/android/capacitor`; then `cd android && ./gradlew assembleDebug --no-daemon`. Output: `android/app/build/outputs/apk/debug/app-debug.apk`, 12 MB, zip archive, `applicationId com.pesolens.app` 1.0 (versionCode 1), min SDK 24 / target SDK 36, one permission (`INTERNET`, the Capacitor default). The APK bundles the same `assets/index-CWnm__pQ.js` production serves, so what installs runs what deployed. Debug keystore only — Google Play rejects debug-signed APKs; for sideloading on a phone only. `docs/ANDROID-BUILD.md` updated with the exact recipe (JDK 21 not 17; the three SDK packages; the `npm install` step at the project root). Not tried on a physical phone.

## Install-to-Home-Screen nudge (PR #14, merged)

The second UX-friction item: a dismissible, platform-aware invitation to add PesoLens to the user's Home Screen (iPhone), install it (Android), or dock it (desktop), rendered at the top of `Dashboard.jsx` (outside the `hasData` gate so a new user with no transactions still sees it) and `pages/mobile/Today.jsx`. Hidden when already installed (`matchMedia('(display-mode: standalone)')` / `window.navigator.standalone`), when the UA cannot be recognised (so the nudge never guesses wrong steps), or while a dismissal is still in effect (30-day snooze in `meta.installPromptSnoozedUntil`; added to `DEVICE_LOCAL_META` in `src/lib/backup.js` so a restore never carries it between devices). Help text in Settings via `InstallHelp.jsx` stays — this is the discoverability nudge, not a replacement. `src/lib/installPrompt.js` is pure (`detectPlatform`, `installStatus`, `installPromptText`, same shape as `backupNudge.js`); `src/test/installPrompt.test.js` (16 tests, TDD-first — watched them fail, then pass). `npm run verify` clean copy: 1012 / 1012, bundle scan clean. Checked in the browser: desktop UA shows the Chrome / Edge address-bar text; "Not now" snoozes for ~30 days and the banner vanishes; reloading with the snooze cleared brings it back. Not checked on a real iPhone PWA install or on Android Chrome — the UA switch is covered by unit tests, but the live install flow is still manual.

## Stamp the deploy into Settings (PR #15, merge pending)

Settings used to end with a hardcoded `"PesoLens v1.0"` that never changed per release, so a bug report could not name the deploy a user was on. `src/lib/appVersion.js` (new, `formatVersion({version, hash, date})`) joins the three fields with middots, drops a missing field, treats `"dev"` as missing so a local non-release build does not look like a deploy, and trims whitespace. `vite.config.js` reads `pkg.version`, a short `git rev-parse --short HEAD` (with a `dev` fallback when git is unavailable), and today's ISO date, and injects them as `__APP_VERSION__` / `__BUILD_HASH__` / `__BUILD_DATE__` via Vite's `define`. Both `src/pages/Settings.jsx` and `src/pages/mobile/MobileSettings.jsx` (which previously had no version footer at all) read those globals through a `typeof __APP_VERSION__ === 'string'` guard, so `node --test` without a Vite build sees `undefined` and `formatVersion` treats the fields as missing. `src/test/appVersion.test.js` (10) covers all three fields present, each field missing, the `dev` fallback, empty/whitespace values, a `v`-prefixed version, and a missing version falling back to `vunknown`. `npm run verify` clean copy (scratchpad, no `.git`): 1006 / 1006, bundle scan clean; grep of `dist/assets` confirmed `"1.0.0"` and `"2026-12-22"` baked into the bundle, with `"dev"` for the hash (the scratchpad has no `.git` to read, so the real deploy from this project folder will carry a real short hash instead). Not touched: database schema, backup/restore, service worker, any page outside Settings and MobileSettings.

## Deployed 2026-12-22: `main` at `5d7ccd6` as gh-pages `b54304d`

Published by hand (no CI): clean export of `origin/main` into a scratchpad clone with `.git` intact so `git rev-parse --short HEAD` runs during the build; `npm run verify` there (build OK, bundle scan clean, 1022 / 1022); `assets/`, `icons/`, `ocr/`, `samples/`, `index.html`, `manifest.webmanifest`, and `sw.js` copied over `gh-pages`; normal push. Live entry bundle `index-DBOIlaG4.js`, confirmed by `curl` of the static files at https://mromanil0310.github.io/pesolens/ (HTTP 200; the app itself was not opened there). Contains PR #14 (platform-aware "Install PesoLens" nudge on Dashboard / Today) and PR #15 (Settings footer now reads `PesoLens v1.0.0 · 5d7ccd6 · 2026-12-22`). No database or service-worker schema change; the Dexie versioned migrations, the SW update banner (`UpdateBanner.jsx`), and the backup nudge continue to protect users' local data. Rollback = revert `gh-pages` to `acea117`. Not verified on a physical phone; a real iPhone PWA install from Safari is still only confirmed from the user's own device, not here.
