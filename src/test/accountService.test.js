// accountService.test.js — exercises the REAL `db` singleton against
// fake-indexeddb, like transfer.test.js: what's being proven (transactions
// correctly reassigned, balances preserved, transfer linkage kept
// consistent) is a property of real Dexie transactions, not of mocked ones.
import 'fake-indexeddb/auto'
import { describe, it, expect, afterEach } from '../testkit/expect.js'
import { db, deleteAllData, accountBalance } from '../db/db.js'
import { mergeAccounts } from '../db/accountService.js'
import { transferLegs } from '../db/transferService.js'

afterEach(async () => {
  await deleteAllData()
})

async function addAccount(data) {
  return db.accounts.add({ institution: '', isSample: 0, archived: 0, openingBalance: 0, ...data })
}

describe('mergeAccounts', () => {
  it('moves every transaction from the merged account onto the kept account', async () => {
    const keepId = await addAccount({ name: 'GCash', type: 'ewallet' })
    const mergeId = await addAccount({ name: 'GCash (2)', type: 'ewallet' })
    const t1 = await db.transactions.add({ accountId: mergeId, date: '2026-12-01', type: 'expense', category: 'Food and Dining', description: 'Jollibee', amount: -25000 })
    const t2 = await db.transactions.add({ accountId: mergeId, date: '2026-12-02', type: 'income', category: 'Salary', description: 'Payroll', amount: 500000 })

    const { movedCount } = await mergeAccounts(keepId, [mergeId])

    expect(movedCount).toBe(2)
    expect((await db.transactions.get(t1)).accountId).toBe(keepId)
    expect((await db.transactions.get(t2)).accountId).toBe(keepId)
  })

  it('deletes the merged account(s) and leaves only the kept account', async () => {
    const keepId = await addAccount({ name: 'Cash', type: 'cash' })
    const mergeId = await addAccount({ name: 'Cash', type: 'cash' })

    await mergeAccounts(keepId, [mergeId])

    expect(await db.accounts.get(mergeId)).toBe(undefined)
    expect(await db.accounts.get(keepId)).not.toBe(undefined)
  })

  it('combines opening balances so the merged total balance is unchanged', async () => {
    const keepId = await addAccount({ name: 'China Bank', type: 'savings', openingBalance: 7000000 })
    const mergeId = await addAccount({ name: 'China Bank Savings', type: 'savings', openingBalance: 300000 })
    // 2 txns on the kept account, netting -50000; the merged account has none.
    await db.transactions.add({ accountId: keepId, date: '2026-12-01', type: 'expense', category: 'Shopping', description: 'x', amount: -50000 })

    const before =
      accountBalance({ openingBalance: 7000000, type: 'savings' }, [{ amount: -50000 }]) +
      accountBalance({ openingBalance: 300000, type: 'savings' }, [])

    await mergeAccounts(keepId, [mergeId])

    const kept = await db.accounts.get(keepId)
    const txns = await db.transactions.where('accountId').equals(keepId).toArray()
    expect(accountBalance(kept, txns)).toBe(before)
  })

  it('removes a transfer whose two legs both land on the same account after the merge, instead of leaving a self-transfer', async () => {
    const keepId = await addAccount({ name: 'China Bank', type: 'savings' })
    const mergeId = await addAccount({ name: 'China Bank Savings', type: 'savings' })
    const gcashId = await addAccount({ name: 'GCash', type: 'ewallet' })

    // A transfer directly between the two accounts being merged.
    const { out, in: inLeg } = transferLegs({
      groupId: 'TG-manual-x', date: '2026-12-01', amountCentavos: 500000,
      fromAccountId: mergeId, toAccountId: keepId,
    })
    const outId = await db.transactions.add(out)
    const inId = await db.transactions.add(inLeg)

    // A separate, real transfer touching the merged account and an unrelated
    // account — its partner leg must be left alone.
    const { out: realOut, in: realIn } = transferLegs({
      groupId: 'TG-manual-y', date: '2026-12-02', amountCentavos: 100000,
      fromAccountId: mergeId, toAccountId: gcashId,
    })
    const realOutId = await db.transactions.add(realOut)
    const realInId = await db.transactions.add(realIn)

    const { deletedSelfTransferLegCount } = await mergeAccounts(keepId, [mergeId])

    expect(deletedSelfTransferLegCount).toBe(1)
    expect(await db.transactions.get(outId)).toBe(undefined)
    expect(await db.transactions.get(inId)).toBe(undefined)
    // The real transfer to GCash survives: its merged-account leg moves to
    // the kept account, and its GCash leg is untouched.
    expect((await db.transactions.get(realOutId)).accountId).toBe(keepId)
    expect((await db.transactions.get(realInId)).accountId).toBe(gcashId)
  })

  it('does nothing when given no accounts to merge', async () => {
    const keepId = await addAccount({ name: 'GCash', type: 'ewallet' })
    const { movedCount, deletedSelfTransferLegCount } = await mergeAccounts(keepId, [])
    expect(movedCount).toBe(0)
    expect(deletedSelfTransferLegCount).toBe(0)
  })
})
