// network-guard.test.js — PesoLens privacy gate (static source scan).
//
// The product's #1 promise is: financial data never leaves the device. This test
// fails the suite if our own source (src/ + public/, incl. the hand-written service
// worker) contains a call that could move data off-device, or a known exfil/telemetry
// host. It is a cheap, environment-independent gate — it runs under plain `node --test`
// with no browser. A true runtime guard (jsdom/browser) can be added later; this catches
// the mistake at the source, which is where it is introduced.
//
// Escape hatch: if a genuinely same-origin, local-only network use is ever required
// (e.g. fetching a bundled wasm/worker asset from 'self'), add an inline marker
//   // network-guard-allow: <reason>
// on the SAME line. Use it sparingly and never for an external host.

import { describe, it, expect } from '../testkit/expect.js'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url)) // project root
const SCAN_DIRS = ['src', 'public']
const TEXT_EXT = new Set(['.js', '.mjs', '.jsx', '.ts', '.tsx', '.html', '.json', '.css', '.webmanifest'])
const SKIP_PATH = (p) => p.includes('/test/') || p.includes('/testkit/') || p.includes('/node_modules/')
const ALLOW = /network-guard-allow/

// Calls that can move bytes off-device. High-signal, call-shaped to limit false positives.
const NETWORK_APIS = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bnavigator\s*\.\s*sendBeacon\s*\(/,
  /\bnew\s+WebSocket\s*\(/,
  /\bnew\s+EventSource\s*\(/,
  /\bimportScripts\s*\(/,            // a service worker pulling remote code
  /\bfrom\s+['"]https?:/,            // import from an http(s) URL
  /\brequire\s*\(\s*['"]https?:/,
]

// Known cloud / OCR / telemetry endpoints. A single hit anywhere is a real red flag.
// Keep in sync with scripts/scan-bundle.mjs.
const FORBIDDEN_HOSTS = [
  // Domain-shaped on purpose: match real endpoints (openai.com), not bare words
  // ('openai' as a subscription keyword, or 'sentry' inside 'DatasetsEntry').
  'supabase.co', 'supabase.in', 'firebaseio.com', 'firebaseapp.com',
  'openai.com', 'openai.azure', 'googleapis.com', 'amazonaws.com',
  'sentry.io', 'ingest.sentry', 'mixpanel.com', 'segment.com', 'cdn.segment.com',
  'posthog.com', 'google-analytics.com', 'googletagmanager.com',
  // Public CDNs that OCR and other libraries load from unless told not to.
  'jsdelivr.net', 'unpkg.com', 'tessdata.projectnaptha.com',
]

function walk(dir) {
  let out = []
  let entries
  try { entries = readdirSync(dir) } catch { return out }
  for (const name of entries) {
    const full = join(dir, name)
    if (SKIP_PATH(full.replace(/\\/g, '/') + '/')) continue
    let st
    try { st = statSync(full) } catch { continue }
    if (st.isDirectory()) out = out.concat(walk(full))
    else if (TEXT_EXT.has(extname(name))) out.push(full)
  }
  return out
}

const FILES = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d)))

function scan(patterns, { allowMarker = false } = {}) {
  const hits = []
  for (const file of FILES) {
    const lines = readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (allowMarker && ALLOW.test(line)) return
      for (const pat of patterns) {
        const re = typeof pat === 'string' ? new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : pat
        if (re.test(line)) {
          hits.push(`${file.replace(ROOT, '').replace(/^\//, '')}:${i + 1}  ${line.trim().slice(0, 100)}`)
          break
        }
      }
    })
  }
  return hits
}

describe('network-guard — no data can leave the device', () => {
  it('scans at least one source file (sanity: the walker works)', () => {
    expect(FILES.length).toBeGreaterThan(0)
  })

  it('src/ and public/ contain no off-device network calls', () => {
    const hits = scan(NETWORK_APIS, { allowMarker: true })
    // If this fails, each line below is file:line of a forbidden call. Either remove it,
    // or — only for a genuine same-origin asset load — add `// network-guard-allow: reason`.
    expect(hits).toEqual([])
  })

  it('src/ and public/ reference no known cloud / OCR / telemetry hosts', () => {
    const hits = scan(FORBIDDEN_HOSTS)
    expect(hits).toEqual([])
  })
})
