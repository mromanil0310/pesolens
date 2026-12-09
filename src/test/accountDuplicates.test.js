import { describe, it, expect } from '../testkit/expect.js'
import { findAccountMergeCandidates } from '../lib/accountDuplicates.js'

function acc(id, name, overrides = {}) {
  return { id, name, type: 'savings', archived: 0, ...overrides }
}

describe('accountDuplicates — group accounts that look like the same real account', () => {
  it('groups two accounts with the exact same name', () => {
    const groups = findAccountMergeCandidates([acc(1, 'GCash'), acc(2, 'GCash')])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(2)
  })

  it('is case- and whitespace-insensitive', () => {
    const groups = findAccountMergeCandidates([acc(1, '  GCash  '), acc(2, 'gcash')])
    expect(groups).toHaveLength(1)
  })

  it('groups a name against a looser form of the same name ("China Bank" vs. "China Bank Savings")', () => {
    const groups = findAccountMergeCandidates([acc(1, 'China Bank'), acc(2, 'China Bank Savings')])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(2)
  })

  it('does not group unrelated account names', () => {
    const groups = findAccountMergeCandidates([acc(1, 'GCash'), acc(2, 'Maya'), acc(3, 'Cash')])
    expect(groups).toHaveLength(0)
  })

  it('does not group two accounts whose name is ONLY a generic account-kind word', () => {
    // Nothing distinctive survives stripping filler words from either side —
    // "Savings" alone could be anyone's account, so it must not match.
    const groups = findAccountMergeCandidates([acc(1, 'Savings'), acc(2, 'Savings Account')])
    expect(groups).toHaveLength(0)
  })

  it('does not group an asset account with a liability account of the same name', () => {
    const groups = findAccountMergeCandidates([
      acc(1, 'BPI', { type: 'savings' }),
      acc(2, 'BPI', { type: 'credit' }),
    ])
    expect(groups).toHaveLength(0)
  })

  it('does not group an archived account', () => {
    const groups = findAccountMergeCandidates([acc(1, 'GCash'), acc(2, 'GCash', { archived: 1 })])
    expect(groups).toHaveLength(0)
  })

  it('finds three-way duplicates as a single group of three, not three pairs', () => {
    const groups = findAccountMergeCandidates([acc(1, 'Cash'), acc(2, 'Cash'), acc(3, 'Cash')])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(3)
  })

  it('groups a Sample account with a real account of the same name', () => {
    const groups = findAccountMergeCandidates([acc(1, 'GCash', { isSample: 1 }), acc(2, 'GCash', { isSample: 0 })])
    expect(groups).toHaveLength(1)
  })

  it('finds multiple independent duplicate groups at once', () => {
    const groups = findAccountMergeCandidates([
      acc(1, 'Cash'), acc(2, 'Cash'),
      acc(3, 'GCash'), acc(4, 'GCash'),
      acc(5, 'Maya'),
    ])
    expect(groups).toHaveLength(2)
  })

  it('returns an empty array for no input', () => {
    expect(findAccountMergeCandidates([])).toHaveLength(0)
    expect(findAccountMergeCandidates(undefined)).toHaveLength(0)
  })
})
