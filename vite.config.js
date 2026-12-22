import { defineConfig } from 'vite'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { ocrAssets } from './scripts/ocr-assets.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// Build-time stamp shown in Settings so a bug report can name the exact deploy.
// Pure read, no network: package.json for the version, git for a short hash,
// today for the date. Each falls back silently so an offline build still works.
const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'))
let gitHash = 'dev'
try {
  gitHash = execSync('git rev-parse --short HEAD', { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'dev'
} catch {}
const buildDate = new Date().toISOString().slice(0, 10)

// Inject the build's JS/CSS list into the hand-written service worker so install
// precaches everything the app can run — including the lazily loaded PDF, Excel
// and OCR code, which must work offline without having been used once online.
// (The large OCR data files are cached separately by public/sw.js.)
function precacheServiceWorker() {
  let precache = []
  return {
    name: 'precache-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      precache = Object.keys(bundle)
        .filter((f) => !f.startsWith('ocr/') && /\.(js|mjs|css)$/.test(f))
        .map((f) => './' + f)
    },
    closeBundle() {
      const swPath = join(here, 'dist', 'sw.js')
      if (!existsSync(swPath)) return
      const hash = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 10)
      let sw = readFileSync(swPath, 'utf8')
      sw = sw
        .replace("self.__BUILD_HASH__ = 'dev'", `self.__BUILD_HASH__ = '${hash}'`)
        .replace('self.__PRECACHE_ASSETS__ = []', `self.__PRECACHE_ASSETS__ = ${JSON.stringify(precache)}`)
      writeFileSync(swPath, sw)
    },
  }
}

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
  plugins: [ocrAssets(), precacheServiceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_HASH__: JSON.stringify(gitHash),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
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
