// A tiny Vitest-compatible test shim over Node's built-in test runner.
// This lets PesoLens run its full test suite with just `node --test` — no extra
// test framework, no transform step, nothing to install beyond fake-indexeddb.
// It implements only the matchers the suite actually uses.
import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'

function matchers(received, negate) {
  const ok = (pass, message) => {
    if (negate ? pass : !pass) assert.fail(message)
  }
  const show = (v) => {
    try { return typeof v === 'object' ? JSON.stringify(v) : String(v) } catch { return String(v) }
  }
  const self = {
    toBe: (e) => ok(Object.is(received, e), `expected ${show(received)} ${negate ? 'not ' : ''}to be ${show(e)}`),
    toEqual: (e) => {
      let equal = true
      try { assert.deepStrictEqual(received, e) } catch { equal = false }
      ok(equal, `expected ${show(received)} ${negate ? 'not ' : ''}to equal ${show(e)}`)
    },
    toStrictEqual: (e) => self.toEqual(e),
    toBeGreaterThan: (e) => ok(received > e, `expected ${show(received)} > ${show(e)}`),
    toBeGreaterThanOrEqual: (e) => ok(received >= e, `expected ${show(received)} >= ${show(e)}`),
    toBeLessThan: (e) => ok(received < e, `expected ${show(received)} < ${show(e)}`),
    toBeLessThanOrEqual: (e) => ok(received <= e, `expected ${show(received)} <= ${show(e)}`),
    toBeCloseTo: (e, digits = 2) => ok(Math.abs(received - e) < Math.pow(10, -digits) / 2, `expected ${show(received)} ≈ ${show(e)}`),
    toBeNull: () => ok(received === null, `expected ${show(received)} to be null`),
    toBeUndefined: () => ok(received === undefined, `expected ${show(received)} to be undefined`),
    toBeDefined: () => ok(received !== undefined, `expected value to be defined`),
    toBeTruthy: () => ok(!!received, `expected ${show(received)} to be truthy`),
    toBeFalsy: () => ok(!received, `expected ${show(received)} to be falsy`),
    toHaveLength: (n) => ok(received && received.length === n, `expected length ${received && received.length} to be ${n}`),
    toContain: (s) => ok(received && received.includes(s), `expected ${show(received)} to contain ${show(s)}`),
  }
  return self
}

export function expect(received) {
  const api = matchers(received, false)
  api.not = matchers(received, true)

  // Async rejection matchers: expect(promise).rejects.toMatchObject(...) / .toThrow(...)
  api.rejects = {
    toMatchObject: async (subset) => {
      try { await received; assert.fail('expected promise to reject, but it resolved') }
      catch (err) {
        if (err instanceof assert.AssertionError) throw err
        for (const k of Object.keys(subset)) {
          assert.strictEqual(err[k], subset[k], `expected rejection .${k} to be ${subset[k]}, got ${err[k]}`)
        }
      }
    },
    toThrow: async (matcher) => {
      try { await received; assert.fail('expected promise to reject, but it resolved') }
      catch (err) {
        if (err instanceof assert.AssertionError) throw err
        if (matcher instanceof RegExp) assert.match(String(err.message), matcher)
        else if (typeof matcher === 'string') assert.ok(String(err.message).includes(matcher))
      }
    },
  }
  return api
}

export { describe, it, beforeEach, afterEach }
