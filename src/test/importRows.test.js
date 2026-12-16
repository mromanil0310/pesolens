// importRows.test.js — a statement row is left out only when the file row itself is empty. A row with text but an
// unreadable date AND amount used to vanish between the column preview and the review, which broke "don't silently
// drop data": it must reach the review step, flagged.
import { describe, it } from 'node:test'
import { expect } from '../testkit/expect.js'
import { isBlankRow, draftRows } from '../lib/importAdapters.js'

const mapping = { date: 0, description: 1, amount: 2, reference: 3, amountMode: 'single', postingDate: -1, debit: -1, credit: -1 }

describe('which statement rows are blank', () => {
  it('only a row with nothing in any cell', () => {
    expect(isBlankRow([])).toBe(true)
    expect(isBlankRow(['', '  ', null, undefined])).toBe(true)
    expect(isBlankRow(new Array(3))).toBe(true)
    expect(isBlankRow(['', 0])).toBe(false)
    expect(isBlankRow(['', 'TOTAL'])).toBe(false)
  })
})

describe('rows sent to the review step', () => {
  const rows = [
    ['2026-12-10', 'JOLLIBEE', '-199.00', 'A1'],
    ['not a date', 'BROKEN ROW', 'abc', 'A4'],
    ['', '', '', ''],
  ]

  it('keeps the unreadable row, marked invalid, and drops only the empty one', () => {
    const drafts = draftRows(rows, mapping, 'gcash')
    expect(drafts.length).toBe(2)
    expect(drafts[1].valid).toBe(false)
    expect(drafts[1].description).toBe('BROKEN ROW')
  })
})
