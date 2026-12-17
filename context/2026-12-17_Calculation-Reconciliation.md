# PesoLens — calculation reconciliation (2026-12-17)

Branch `fix/reconcile-calculations` (from `design/ux-redesign`), uncommitted. Method: list every figure each page shows,
trace it to the code that makes it, then run one set of books through the shared layer and check each page's figure
against numbers worked out by hand (`src/test/reconcile.test.js`, 17 tests). Pages are React, so where a page does its own
sum the test reads the source and fails if the page stops using the shared function.

## Result
Four real mismatches, all fixed. Two judgment calls left as they are. Everything else already agreed.
Full gate on a clean copy: build OK, bundle scan clean, **968 / 968** (950 before).

## Fixed
| # | Where | What was wrong | Fix |
|---|---|---|---|
| 1 | Reports, "Recurring subscription payments" | Monthly cost was summed inline and left out quarterly and six-monthly plans, so a ₱3,000 every-3-months plan counted ₱3,000 a month, against ₱1,000 on Subscriptions, Budgets and the Dashboard insight | `totalMonthlyCost` |
| 2 | Transactions, "Money In / Money Out" under the list | Its own filter skipped only `type === 'transfer'`; a row still carrying a transfer group but typed Money Out counted as spending there and nowhere else | `totalIncome` / `totalExpenses` |
| 3 | Accounts, "Available" | Used `assetTotal` (archived accounts included); the Dashboard's Available balance leaves archived accounts out | `availableFunds` |
| 4 | Dashboard insight "N loans and M cards with ₱X due this month" | Added the whole card balance to the loan installments; the Loans, Credit Cards and Financial Dues pages say "Due this month" for what is still unpaid this month | `debtDueThisMonth` (new, in `dues.js`, shared card inputs `cardDueInputs`; the Dues page now builds its cards the same way) |

The existing insight test used a loan and a card with no due dates; it now gives them dates, because an undated loan or
card is not due in any month on any page.

## Added after the first commit: Needs attention (uncommitted)
| 5 | Subscriptions, Insurance "Needs attention" | Counted any item whose nearest due was not paid. A policy paid this month showed 1 (its next premium, next month, is not paid yet), and a yearly subscription due in August showed 1 now. Loans and Credit Cards already limited it to this month | `attentionCount` / `dueNeedsAttention`: unpaid, and overdue or due this month; each item once; all four pages |

## Checked and agreeing (no change)
- Money In, Money Out, net, savings rate: Dashboard, Reports, Transactions (after #2), phone Today, the trend, the category,
  account and income lists. Transfers, receivable lends and collections, card payments and transfer-group rows are left out of all.
- Balances: per account, total held, available, net position, what the cards owe (clamped at zero per card).
- Subscriptions monthly cost: Subscriptions page, Budgets auto limit, Dashboard insight, Reports (after #1).
- Insurance billed this month: Insurance page, Reports, Budgets auto limit, Dashboard insight.
- Loans: remaining, installments, Loans page "Due this month" = Financial Dues figure for loans.
- A repayment collected into an account (the Jayson case): the account's balance is higher by the amount; income and savings rate do not move.

## Left as it is: your call
1. **"Due this month" means two things.** Financial Dues, Loans and Credit Cards show what is still unpaid. Insurance shows what is billed this month, paid or not, so after you pay a premium Insurance still shows the full amount while Loans shows ₱0. Making Insurance say "still to pay" would match, but it changes a figure you may rely on.
2. **"Debt Payments" budget and the Reports loan & card line** both use loan installments plus the whole balance on every card. The Reports test (`reportsCommitments.test.js`) says this was chosen on purpose and labels it so. It is a different number from "due", and a card balance of ₱50,000 makes a ₱50,000 monthly budget. Say if you would rather use the monthly due.

## Known, not changed
- Dashboard Available balance is as of the end of the month being viewed; Accounts shows today, future-dated rows included. They agree for the current month unless something is dated after month end.
- Reports defaults to today as the end of its range; the Dashboard month includes rows dated after today in that month.
- Loans & Cards counts archived cards in "Total owed" (debts are never hidden); Financial Dues leaves archived cards out of what is due.
- A loan or card with no due date is not due in any month, so it adds nothing to "Due this month" anywhere.

## Not run
Your real records (the live site was not opened). A physical phone. Each page rendered at every size; the sample data in the local browser was used to confirm Accounts Available = Dashboard Available (₱208,635.00), Transactions totals = Reports totals (₱176,500.00 in, ₱93,219.00 out) and Reports spending categories adding to Money Out.
