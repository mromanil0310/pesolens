# Local HTTPS (for installable PWA + phone testing)

PesoLens is **client-only**: every transaction lives in the browser's IndexedDB on the
device that entered it. The HTTPS setup below exists only so the browser will treat the app
as a *secure context* — which is what unlocks the service worker, offline mode, and
"Install / Add to Home Screen". **No financial data is ever sent to this server or anywhere
else.** The server (`scripts/https-preview.mjs`) serves static files from `dist/` and nothing more.

**Privacy posture**
- Binds to **localhost only by default**. The LAN (phone) mode is opt-in via `HOST=0.0.0.0`
  and reaches only devices on your own Wi-Fi — **never the public internet**.
- Uses a **locally trusted** certificate from [mkcert](https://github.com/FiloSottile/mkcert);
  the private key and cert live in `certs/` and are **git-ignored** (never commit them).
- No Cloudflare Tunnel or other public exposure is configured or required.

---

## One-time setup

### 1. Trust the local CA on your Mac
mkcert created a local certificate authority but adding it to the system trust store needs
your password, so run this yourself in a terminal (it may show a keychain prompt):

```bash
mkcert -install
```

The certificate for this project is already generated (`certs/pesolens-cert.pem` +
`certs/pesolens-key.pem`) for `localhost`, `127.0.0.1`, `::1`, and this Mac's LAN IP
`192.168.123.33`. If your Wi-Fi IP changes, regenerate it:

```bash
mkcert -cert-file certs/pesolens-cert.pem -key-file certs/pesolens-key.pem \
  localhost 127.0.0.1 ::1 <your-new-LAN-IP>
```

(Find the IP with `ipconfig getifaddr en0`.)

### 2. (Phone only) Trust the CA on your phone
Your phone must trust the same local CA. The root file is:

```
~/Library/Application Support/mkcert/rootCA.pem
```

A copy for transfer is placed at `output/PesoLens-rootCA.pem`.

**iPhone / iPad**
1. AirDrop `PesoLens-rootCA.pem` from the Mac to the phone (or email it to yourself).
2. Open it → **Settings → General → VPN & Device Management** → install the profile.
3. Enable full trust: **Settings → General → About → Certificate Trust Settings** →
   turn **ON** the mkcert root.

**Android**
1. Transfer `PesoLens-rootCA.pem` to the phone.
2. **Settings → Security → Encryption & credentials → Install a certificate → CA certificate**,
   pick the file. (Some Android builds also honor a per-site "proceed" for development.)

> Trusting a CA is powerful. This one is a *development* CA you generated. Remove it when you're
> done testing: `mkcert -uninstall` on the Mac, and delete the profile/cert on the phone.

---

## Run it

```bash
# localhost only (Mac browser) — the private default
npm run preview:https          # -> https://localhost:8443

# also reachable from your phone on the same Wi-Fi
npm run preview:https:lan      # -> https://192.168.123.33:8443
```

Override the port with `PORT=9443 npm run preview:https`.

On your phone (same Wi-Fi), open **https://192.168.123.33:8443**, then use the browser's
**Add to Home Screen / Install** to run it fullscreen like a native app.

> Rebuild `dist/` first if you changed the app: `npm run build`.

---

## Dev server over HTTPS (live code changes on your phone)

The Vite dev server also uses the mkcert certs automatically when `certs/` exists, so you can
test edits on your phone with hot reload and a working service worker:

```bash
npm run dev          # https://localhost:5173        (localhost only)
npm run dev:lan      # https://192.168.123.33:5173    (same Wi-Fi, for your phone)
```

If `certs/` is absent, dev falls back to plain http so it never breaks. After the certs are
trusted (macOS + phone, above), the dev URL shows a padlock and the PWA features work.
`preview:*` serves the production `dist/` build; `dev*` serves live source.

## Verify it works offline (after first load)

1. Load `https://localhost:8443` (or the phone URL) once — the service worker caches the app shell.
2. Turn off Wi-Fi / enable Airplane Mode (or stop the server).
3. Reload — the app should still open and your data is intact (it's in IndexedDB locally).

If the service worker isn't registering, confirm the address bar shows a padlock (trusted
cert) — the service worker only runs in a secure context.

---

## Optional: a remote demo (NOT enabled by default)

If you ever need to show the app to someone **not** on your Wi-Fi, do it deliberately and with
access control — never by exposing this dev server directly. Recommended shape:

- Deploy the static `dist/` to a host you control (e.g. a private Netlify/Vercel site) **or**
  run a Cloudflare Tunnel **with Cloudflare Access** in front requiring sign-in:
  ```bash
  # example only — requires a Cloudflare account + a configured Access policy
  cloudflared tunnel --url http://localhost:8443
  ```
- Because the app is client-only, a demo instance carries **no one else's data** — each visitor's
  data stays in their own browser. Still, gate access so the URL isn't open to the world, and
  take it down when finished.

This remote path is documentation only; nothing in the repo turns it on.
