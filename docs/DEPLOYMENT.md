# PesoLens — Build, deploy, install

PesoLens is a static site. There is no server code, database, API key or paid service.

## Build

```bash
npm ci
```

```bash
npm run verify
```

`verify` builds `dist/`, scans it for forbidden hosts and runs the tests. Upload the whole of
`dist/`, including `ocr/`.

## Host it

Any static host works (GitHub Pages, Netlify, Cloudflare Pages, your own web server), at a domain
root or a sub-folder, with or without a custom domain.

- **HTTPS is required** for installing and for offline use.
- Serve `.js` and `.mjs` as `text/javascript`. No rewrite rules are needed.
- Do not add analytics, "optimisation" scripts or proxies that inject code: the app's
  Content-Security-Policy will block them, and they would break the privacy promise.

Records are stored per web address. Moving to a different domain starts empty: make a backup on the
old address first and restore it on the new one.

## Updates

After you upload a new build, an installed app downloads it in the background and shows
**A new version is ready**. Records stay. Bump `OCR_CACHE` in `public/sw.js` when upgrading
Tesseract.

## Install and offline

| Device | How |
|---|---|
| iPhone / iPad | Safari → Share → Add to Home Screen |
| Android | Chrome → menu → Install app |
| Windows | Edge or Chrome → install icon in the address bar |
| macOS | Chrome/Edge install icon, or Safari → File → Add to Dock |

The first visit downloads about 10 MB. Then the app, imports and receipt reading work offline.

## Privacy and data handling

- Records, statements and pictures stay in the browser on that device. Nothing is sent anywhere.
- The host sees only ordinary requests for the app's own files (IP address, time), never your data.
- IndexedDB is **not** encrypted at rest. Lock your device and use a password on backups.
- Clearing site data erases everything. Back up regularly.
