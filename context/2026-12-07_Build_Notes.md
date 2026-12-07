# PesoLens — Build Notes & Decisions

**Date:** 2026-12-07 · **Status:** MVP complete and building/passing tests.

This records the scope, key engineering decisions, and acceptance-criteria status for the initial
build. The source requirement was the "MASTER BUILD PROMPT: PESOLENS" supplied by the owner.

## Scope delivered
All ten modules from the brief: Dashboard, Statement Import Center, Transaction Management, Account
Management, Transfer Detection & Reconciliation, Automatic Categorization, Subscription Tracker,
Budgets, Reports, and Settings/Data Management. Plus onboarding, sample data, backup/restore,
offline/installable PWA, and an automated test suite.

## Key decisions (and why)
- **Integer centavos** for all money → no floating-point drift. (`src/lib/money.js`)
- **Local-first, no backend** → privacy is the product; nothing to breach or pay for.
- **Dexie/IndexedDB** for storage; **Web Crypto (AES-GCM + PBKDF2)** for optional encrypted backups.
  We explicitly do *not* claim IndexedDB is encrypted at rest, and say so in-app.
- **Transfers excluded from income/expense**, user-confirmed only — the headline differentiator.
- **JSX via esbuild, not `@vitejs/plugin-react`**; **offline via a hand-written service worker, not
  `vite-plugin-pwa`.** Both Babel (plugin-react) and the PWA plugin hung in the build environment;
  the chosen paths are leaner and fully functional. Documented in `docs/ARCHITECTURE.md`.
- **Tests on `node --test`** (built-in) with a tiny `expect` shim — no heavy framework; the
  original Vitest runner would not start in this environment.
- **PDF import is best-effort** (text PDFs only, rows default to Money Out, flagged for review);
  CSV/Excel are the reliable paths, as the brief prioritized.
- **Ambiguous dates default to DD/MM/YYYY**; import preview lets users verify.

## Acceptance criteria status
- [x] Launch without creating an account
- [x] Create accounts and enter opening balances
- [x] Import a supported CSV statement
- [x] Import a supported Excel statement
- [x] Imported transactions appear in the unified ledger
- [x] Duplicate transactions detected (across prior imports and within a batch)
- [x] Transactions can be categorized and edited (+ user-taught rules)
- [x] Internal transfers can be identified and reconciled (suggested, user-confirmed)
- [x] Dashboard summaries reflect actual transaction data
- [x] Create and monitor budgets (with alerts)
- [x] Recurring expenses identified (suggested, not over-eager)
- [x] Export records (CSV / Excel)
- [x] Back up and restore data (optional encryption + integrity check)
- [x] Operate offline after installation (service worker)
- [x] No paid APIs or subscription services
- [~] Tested on desktop & mobile browsers — responsive layouts built (sidebar/bottom-nav);
      run the manual QA checklist in `docs/TESTING.md` in target browsers before release.

## Follow-ups / nice-to-haves (not blocking MVP)
- Richer PDF adapters per bank; OCR is out of scope (privacy + weight).
- Optional at-rest encryption of the live DB (needs an app-unlock password UX).
- Filipino (Tagalog) UI localization.
- A one-click "export sample CSVs" helper is already in `public/samples/` for trying imports.
