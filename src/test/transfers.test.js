import { describe, it, expect } from '../testkit/expect.js'
import { findTransferCandidates } from '../lib/transfers.js'

describe('transfers — suggest matching pairs across accounts', () => {
  const txns = [
    { id: 1, accountId: 1, date: '2026-03-05', amount: -600000, description: 'FUND TRANSFER TO GCASH INSTAPAY' },
    { id: 2, accountId: 2, date: '2026-03-05', amount: 600000, description: 'CASH IN FROM BDO' },
    { id: 3, accountId: 1, date: '2026-03-07', amount: -50000, description: 'GRABFOOD' },
  ]

  it('matches an out/in pair of equal magnitude on the same day', () => {
    const pairs = findTransferCandidates(txns, { dayTolerance: 2 })
    expect(pairs).toHaveLength(1)
    expect(pairs[0].out.id).toBe(1)
    expect(pairs[0].in.id).toBe(2)
    expect(pairs[0].confidence).toBeGreaterThan(0.8) // same day + transfer wording
  })

  it('does not match within the same account', () => {
    const same = [
      { id: 1, accountId: 1, date: '2026-03-05', amount: -600000, description: 'x' },
      { id: 2, accountId: 1, date: '2026-03-05', amount: 600000, description: 'y' },
    ]
    expect(findTransferCandidates(same)).toHaveLength(0)
  })

  it('respects the date tolerance', () => {
    const far = [
      { id: 1, accountId: 1, date: '2026-03-01', amount: -600000, description: 'x' },
      { id: 2, accountId: 2, date: '2026-03-10', amount: 600000, description: 'y' },
    ]
    expect(findTransferCandidates(far, { dayTolerance: 2 })).toHaveLength(0)
    expect(findTransferCandidates(far, { dayTolerance: 9 })).toHaveLength(1)
  })

  it('ignores transactions already confirmed as transfers', () => {
    const confirmed = txns.map((t) => ({ ...t, transferGroupId: t.id <= 2 ? 'g' : null }))
    expect(findTransferCandidates(confirmed)).toHaveLength(0)
  })

  it('does not match unequal amounts', () => {
    const unequal = [
      { id: 1, accountId: 1, date: '2026-03-05', amount: -600000, description: 'x' },
      { id: 2, accountId: 2, date: '2026-03-05', amount: 500000, description: 'y' },
    ]
    expect(findTransferCandidates(unequal)).toHaveLength(0)
  })
})
