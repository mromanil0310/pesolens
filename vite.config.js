import { defineConfig } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

// Local HTTPS for the dev server, only when the mkcert certs exist (see
// docs/HTTPS_LOCAL.md). This keeps the service worker / installable-PWA features
// available in dev — the browser only treats the app as a secure context over
// https (or plain localhost). If the certs are absent, dev falls back to http so
// `npm run dev` never breaks for someone who hasn't generated them.
//
// Privacy: the dev server binds to localhost by default. Reach it from another
// device on your own Wi-Fi (e.g. your phone) with `npm run dev:lan`
// (vite --host) — that is LAN-only, never the public internet.
const certFile = join(here, 'certs', 'pesolens-cert.pem')
const keyFile = join(here, 'certs', 'pesolens-key.pem')
const httpsCerts = existsSync(certFile) && existsSync(keyFile)
  ? { cert: readFileSync(certFile), key: readFileSync(keyFile) }
  : undefined

// PesoLens build config.
//
// JSX is transformed by Vite's built-in esbuild (React automatic runtime), not
// by @vitejs/plugin-react — esbuild is faster and this small app doesn't need
// Babel-based Fast Refresh. A full reload on edit in dev is an acceptable trade.
//
// Offline support is provided by a hand-written service worker in
// public/sw.js (registered from main.jsx) plus a static public/manifest.webmanifest,
// rather than a build-time PWA plugin — fewer moving parts, no extra runtime deps,
// and full control over exactly what is cached. The app is served from a relative
// base so it works at a domain root or in a sub-folder, and uses HashRouter so
// routing never needs server rewrites.
export default defineConfig({
  base: './',
  esbuild: {
    jsx: 'automatic',
  },
  build: {
    outDir: 'dist',
    // pdf.js and SheetJS are large; raise the warning limit so the build is quiet.
    chunkSizeWarningLimit: 2000,
  },
  server: {
    // localhost by default; `vite --host` (npm run dev:lan) opts into LAN access.
    ...(httpsCerts ? { https: httpsCerts } : {}),
  },
})
