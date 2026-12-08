# Phase 1 — Privacy enforcement (§2.1 of the refined implementation prompt)

**Branch:** `feat/two-device-transfer` · **Status:** done, gates green

Added CSP (`connect-src 'self'` etc.) to `index.html` so the browser itself blocks any
non-same-origin network call — a backstop beyond code review. The source-level
`network-guard.test.js` and build-level `scripts/scan-bundle.mjs` (both found already
drafted, uncommitted, on `main`) round out the three-layer gate; `npm run verify` runs
build + scan + test together.

Verified live in the browser pane: Dashboard, Import, Reports (recharts), Settings —
no CSP console errors except the expected, harmless "`frame-ancestors` ignored via
`<meta>`" warning, which I removed from the policy entirely (it's a no-op there and
GitHub Pages gives no way to send it as a header instead).

**Gates:** `npm run verify` → 124/124 tests pass, build succeeds, bundle scan clean.

Next: stable-ID `db.version(3)` migration (§2.3).
