# PesoLens

**Your money, all in one place. Your data, under your control.**

PesoLens is a free, privacy-first personal finance organizer for Filipinos. It brings your
transactions from GCash, Maya, banks and other accounts together in one app — by importing the
statements *you* export — so you can finally see where your money goes.

It runs entirely on your device. **No account. No cloud. No tracking. No subscriptions.**

---

## What it does

- 📥 **Import statements** from GCash, Maya, BDO, BPI, UnionBank and more (CSV, Excel, or text PDF)
- 📒 **One unified ledger** of every transaction, searchable and filterable
- 🏷️ **Automatic categorization** using built-in Philippine merchant rules you can correct
- 🔁 **Transfer detection** so money moved between your own accounts isn't counted as spending
- 📊 **Dashboard & reports** — money in/out, spending by category, trends, savings rate
- 🎯 **Budgets** with friendly alerts as you approach your limits
- 🔔 **Subscription tracker** that spots recurring payments (without crying wolf)
- 💾 **Backup & restore** — optional, encrypted with your own password (AES-256)
- ⚡ **Mobile mode** — Quick Add an expense in a few taps and see today's total
- 🧾 **Scan receipts and screenshots** — text is read on your device; you check it before it saves
- 🔄 **Phone to computer** — Send on the phone makes an encrypted `.peso` file you move yourself
  (AirDrop, cable, USB); From phone on the computer adds it. Nothing passes through any server
- 📱 **Works offline** and installs as an app (PWA)

Everything is calculated from your actual transactions. PesoLens never invents numbers.

---

## For everyday users (non-technical)

You don't need to install anything complicated. The easiest ways to use PesoLens:

1. **Open the published app** (if you were given a link) and tap your browser's **"Add to Home
   Screen" / "Install"** option. It then works offline like a normal app.
2. **Try it first without any data:** open it, go to **Settings → Load sample data** to explore,
   then **Remove sample data** when you're ready for your own.

To bring in your own money:
1. In your bank or wallet app, **export your statement** (choose CSV or Excel if offered).
2. In PesoLens, go to **Receipt Inbox → Statements**, pick the account, choose your file, and follow the steps.
3. Review the transactions and tap **Import**.

👉 See **[USER_GUIDE.md](USER_GUIDE.md)** for a friendly step-by-step walkthrough.

> **Please keep backups.** Because your data lives in your browser, clearing browsing data or
> losing your device will erase it. Use **Settings → Download backup** regularly.

---

## For developers — run it locally

**Requirements:** [Node.js](https://nodejs.org) 18 or newer (tested on Node 22).

```bash
npm install
npm run dev
```

Then open the URL it prints (usually `http://localhost:5173`).

### Build a production version

```bash
npm run build
npm run preview
```

`npm run build` outputs a static site to `dist/`. You can open it with any static file server, or
host it free on GitHub Pages, Netlify, Cloudflare Pages, etc. No backend or database server is
needed — there is no server at all.

### Install it and use it offline

Open the app over HTTPS, then use **Install** (Chrome/Edge), **Share → Add to Home Screen** (iPhone,
iPad) or **File → Add to Dock** (Safari on Mac). The first visit downloads about 10 MB, including
the text reader; after that it works with no connection. See
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for hosting and updates.

### Run the tests

```bash
npm test
```

This runs the automated suite with **Node's built-in test runner** (`node --test`) — no extra test
framework to install. It covers money math, date parsing, import column-mapping, categorization,
transfer detection, subscription detection, backup encryption/integrity, and account-balance logic.

---

## Technology

All free and open-source:

| Area | Tool |
|---|---|
| UI | React + Vite |
| Local database | IndexedDB via Dexie.js |
| CSV | Papa Parse |
| Excel | SheetJS (Community Edition) |
| PDF | PDF.js |
| Text recognition (OCR) | Tesseract.js, with English language data, served by the app itself |
| Charts | Recharts |
| Icons | Lucide |
| Build | Vite (JSX via its built-in esbuild — no Babel) |
| Offline / install | A small hand-written service worker + web manifest |
| Tests | Node's built-in test runner (`node --test`) |

There are **no paid runtime dependencies**, no API keys, and nothing to subscribe to. The only
runtime libraries are the open-source ones above; everything else is the browser's own platform
(IndexedDB, Web Crypto, Service Worker).

---

## Privacy & security — in plain terms

- Your data is stored **only** in this browser, on your device (IndexedDB).
- Statement files and receipt pictures are read **in your browser** and are never uploaded anywhere.
- Receipt pictures are discarded after saving unless you choose to keep them. Kept pictures are
  **not** part of backups.
- There is no server, no account, and no analytics or ad code.
- Backups are optional. When you set a password, the backup file is **encrypted with AES-256-GCM**,
  with the key derived from your password via **PBKDF2 (SHA-256, 250,000 iterations)**.
- **Honest limitation:** IndexedDB itself is *not* encrypted at rest. Anyone with access to your
  unlocked device and browser profile could read it. Keep your device locked, and keep your
  backups encrypted. PesoLens does **not** claim your live data is encrypted — only your password
  backups are.

See the **Settings → Your privacy** panel inside the app for the same disclosures.

---

## Documentation

- [USER_GUIDE.md](USER_GUIDE.md) — how to use PesoLens, step by step
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how it's built
- [docs/TESTING.md](docs/TESTING.md) — what the tests cover and how to run them

---

## License

Released under the MIT License. Free to use, study, and share. See [LICENSE](LICENSE).

PesoLens is a personal **money organizer**, not accounting software, and not financial advice.
