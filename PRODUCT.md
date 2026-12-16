# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Ordinary Filipinos organizing their own money across GCash, Maya, banks, credit cards and cash.
They are not accountants and don't want accounting software. Two situations, one person:
- **On the go (phone):** recording a fare, a meal or a receipt in a few taps, often one-handed,
  in daylight, on a modest Android phone or an iPhone.
- **At a desk (computer):** importing statements they export themselves, checking categories,
  reconciling transfers, and understanding where the month's money went.

Confirmed by the owner: this is the primary user and job; no narrower segment is targeted yet.

## Product Purpose
A free, privacy-first personal finance organizer. Users consolidate transactions from every
account by importing statements and capturing expenses, with no bank credentials, no APIs and no
cloud. Everything runs on the user's own device. Success is the line already in the project
guide: "I finally understand where my money goes." It is a money organizer, not accounting
software: simple, accurate and private beat clever.

## Positioning
Local-only by construction, not by promise: no backend exists, the browser's Content Security
Policy blocks outbound data, and a build-time scan checks for forbidden hosts. Two devices are
joined only by an encrypted `.peso` file the user moves themselves, never by sync. A cloud-based
budgeting app cannot truthfully make that claim.

## Operating Context
- One installable PWA with two operating modes chosen per device: **Mobile** (Add, Scan, Today,
  Send, Settings) and **Desktop** (Dashboard, Receipt Inbox with a Statements tab, From phone,
  Transactions, Accounts, Budgets, Subscriptions, Insurance, Loans & Cards, Reports, Settings).
- Inputs: CSV, Excel and text-based PDF statements the user exports; photos and screenshots read
  by on-device OCR (English); manual Quick Add; `.peso` transfers from phone to computer.
- Browser storage is not durable. Clearing site data or losing the device loses everything, so
  backups (optionally password-encrypted) and the backup reminder matter.
- Hosted as static files on GitHub Pages; hosting serves only application assets.

## Capabilities and Constraints
- Money is stored as signed integer centavos; transfers between a user's own accounts are never
  income or expense; credit cards and loans are liabilities; unreadable import rows are flagged,
  never dropped; sample data is always removable.
- Never send financial data off-device. No analytics, telemetry or remote logging. No paid
  runtime services or API keys. OCR assets are served by the app, never a CDN.
- Be honest about security: encrypted backups use AES-GCM with PBKDF2, but IndexedDB itself is
  not encrypted at rest and the app must never claim it is.
- UI wording is plain and Filipino-friendly (Money In / Money Out, not debit/credit); avoid
  accounting jargon.
- Light and dark themes exist (follow the device, switchable in Settings, remembered locally).
- Undecided: a custom domain; Tagalog or other languages; any paid tier. V1 is free with no
  accounts and no sync; optional sync is explicitly out of scope until a later version.

## Brand Commitments
- Name: PesoLens. Tagline in the app: "Your money, in one place."
- Voice: plain, reassuring, honest about limits. English only for now (owner decision); keep copy
  easy to translate later without committing to a second language.
- Privacy reassurance ("Your data stays on this device. No account. No cloud. No tracking.") is a
  standing commitment, not decoration.

## Evidence on Hand
- A working, deployed app at https://mromanil0310.github.io/pesolens/ with a full automated test
  suite and a bundle scan for forbidden hosts.
- Written material: `USER_GUIDE.md`, `README.md`, `docs/`, a UX friction audit
  (`context/2026-12-12_UX-Friction-Audit.md`) and the V1 master prompts.
- Absent, and not to be invented: real users, testimonials, usage numbers, benchmarks, and any
  test on a physical phone. OCR accuracy on real photographed receipts is untested.

## Product Principles
1. **Private by construction.** If a feature would need data to leave the device, it isn't built.
2. **Correct before clever.** Money figures must reconcile; ambiguity is flagged for the user to
   confirm, never silently resolved.
3. **Capture is effortless; understanding is deliberate.** The phone minimizes taps; the computer
   gives the full picture.
4. **Plain words, honest limits.** Say what the app does and what it can't, in everyday language.
5. **Nothing is lost quietly.** Imports flag instead of dropping, deletes confirm, and the app
   nudges backups because the browser can't promise to keep data.

## Accessibility & Inclusion
Meet WCAG AA (contrast, focus, tap-target size) and stay readable on low-end Android phones in
bright daylight (owner decision). Works fully offline once installed. No account or sign-in is
required to use any feature.
