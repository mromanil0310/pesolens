import { describe, it, expect } from '../testkit/expect.js'
import { rememberSource, initialSource, accountFor } from '../lib/importSource.js'

const accounts = [{ id: 1, name: 'GCash' }, { id: 2, name: 'BDO Savings' }]

describe('importSource — remembers the last bank and account used for statements', () => {
  it('remembers the account per bank, and which bank was used last', () => {
    let saved = rememberSource(null, 'gcash', 1)
    saved = rememberSource(saved, 'bdo', 2)
    expect(saved.last).toBe('bdo')
    expect(saved.accounts).toEqual({ gcash: 1, bdo: 2 })
  })

  it('starts the next import on the last bank and its account', () => {
    const saved = rememberSource(rememberSource(null, 'gcash', 1), 'bdo', 2)
    expect(initialSource(saved, accounts)).toEqual({ institution: 'bdo', accountId: '2' })
  })

  it('forgets an account that has since been deleted', () => {
    const saved = rememberSource(null, 'gcash', 99)
    expect(initialSource(saved, accounts)).toEqual({ institution: 'gcash', accountId: '' })
    expect(accountFor(saved, 'gcash', accounts)).toBe('')
  })

  it('starts empty when nothing was remembered', () => {
    expect(initialSource(null, accounts)).toEqual({ institution: '', accountId: '' })
  })

  it('does not remember a brand-new account that has no id yet', () => {
    expect(rememberSource(null, 'gcash', 'new')).toEqual({ last: 'gcash', accounts: {} })
  })
})
