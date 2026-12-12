#!/usr/bin/env node
// scan-bundle.mjs — PesoLens privacy gate on the ACTUALLY-SHIPPED artifact.
//
// The source scan (src/test/network-guard.test.js) covers our code. This covers the
// built bundle in dist/ — including third-party deps that compile into it — for known
// cloud / OCR / telemetry endpoints. Run after `npm run build`:
//     node scripts/scan-bundle.mjs
// Exit 0 = clean, 1 = forbidden host found, 2 = no dist/ (build first).
//
// It deliberately targets a curated list of exfil/telemetry hosts, NOT every URL, so
// benign strings (w3.org SVG namespaces, source-map comments, sheetjs.com build
// provenance) don't cause false positives.

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(ROOT, 'dist')
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.map', '.webmanifest', '.txt'])

// Keep in sync with FORBIDDEN_HOSTS in src/test/network-guard.test.js.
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

if (!existsSync(DIST)) {
  console.error('✖ dist/ not found. Run `npm run build` first, then re-run this scan.')
  process.exit(2)
}

function walk(dir) {
  let out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) out = out.concat(walk(full))
    else if (TEXT_EXT.has(extname(name))) out.push(full)
  }
  return out
}

const files = walk(DIST)
const findings = []

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const lower = text.toLowerCase()
  for (const host of FORBIDDEN_HOSTS) {
    let idx = lower.indexOf(host)
    while (idx !== -1) {
      const snippet = text.slice(Math.max(0, idx - 30), idx + host.length + 30).replace(/\s+/g, ' ')
      findings.push({ file: file.replace(ROOT, '').replace(/^\//, ''), host, snippet })
      idx = lower.indexOf(host, idx + host.length)
    }
  }
}

console.log(`Scanned ${files.length} text file(s) in dist/ for ${FORBIDDEN_HOSTS.length} forbidden host(s).`)

if (findings.length === 0) {
  console.log('✓ No forbidden cloud / OCR / telemetry hosts in the bundle.')
  process.exit(0)
}

console.error(`✖ ${findings.length} forbidden host reference(s) found in the shipped bundle:`)
for (const f of findings) {
  console.error(`  - [${f.host}] ${f.file}\n      …${f.snippet}…`)
}
console.error('\nThis breaks the local-only guarantee. Remove the dependency or endpoint before shipping.')
process.exit(1)
