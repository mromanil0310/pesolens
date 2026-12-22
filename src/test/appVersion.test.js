// Tests for src/lib/appVersion.js — the version string shown in Settings and
// used to tell deploys apart in bug reports. Pure formatting logic, so it is
// tested in isolation from the Vite `define` globals that feed it at runtime.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatVersion } from '../lib/appVersion.js'

test('formatVersion joins version, short hash and date with middots', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', hash: 'a1b2c3d', date: '2026-12-22' }),
    'v1.0.0 · a1b2c3d · 2026-12-22',
  )
})

test('formatVersion keeps the version alone when hash and date are missing', () => {
  assert.equal(formatVersion({ version: '1.0.0' }), 'v1.0.0')
})

test('formatVersion omits a missing hash but keeps the date', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', date: '2026-12-22' }),
    'v1.0.0 · 2026-12-22',
  )
})

test('formatVersion omits a missing date but keeps the hash', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', hash: 'a1b2c3d' }),
    'v1.0.0 · a1b2c3d',
  )
})

test('formatVersion drops a "dev" hash so a local build does not look like a deploy', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', hash: 'dev', date: '2026-12-22' }),
    'v1.0.0 · 2026-12-22',
  )
})

test('formatVersion treats an empty hash or date as missing', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', hash: '', date: '' }),
    'v1.0.0',
  )
})

test('formatVersion treats a whitespace-only hash or date as missing', () => {
  assert.equal(
    formatVersion({ version: '1.0.0', hash: '  ', date: ' \t ' }),
    'v1.0.0',
  )
})

test('formatVersion falls back to "unknown" when version itself is missing', () => {
  assert.equal(formatVersion({}), 'vunknown')
  assert.equal(formatVersion({ hash: 'a1b2c3d' }), 'vunknown · a1b2c3d')
})

test('formatVersion trims surrounding whitespace on each field', () => {
  assert.equal(
    formatVersion({ version: ' 1.0.0 ', hash: ' a1b2c3d ', date: ' 2026-12-22 ' }),
    'v1.0.0 · a1b2c3d · 2026-12-22',
  )
})

test('formatVersion does not add a second v when the version already starts with one', () => {
  assert.equal(formatVersion({ version: 'v1.0.0' }), 'v1.0.0')
})
