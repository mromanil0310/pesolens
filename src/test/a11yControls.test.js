// a11yControls.test.js — something you can click must also be reachable by keyboard. The statement file picker was a
// <div onClick>, so choosing a file needed a mouse.
import { describe, it } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { expect } from '../testkit/expect.js'

const src = fileURLToPath(new URL('..', import.meta.url))
const jsx = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? jsx(join(dir, e.name)) : e.name.endsWith('.jsx') ? [join(dir, e.name)] : [])

describe('clickable things are real controls', () => {
  it('no <div> or <span> carries its own onClick', () => {
    const offenders = jsx(src).filter((f) => /<(div|span)\b(?:=>|[^>])*\sonClick=/.test(readFileSync(f, 'utf8')))
    expect(offenders.map((f) => f.slice(src.length))).toEqual([])
  })
})
