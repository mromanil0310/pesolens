import { useState, useMemo } from 'react'
import { Merge } from 'lucide-react'
import { mergeAccounts } from '../db/accountService.js'
import { useAccounts, useTransactions, useToast, useMeta } from '../state/store.jsx'
import { findAccountMergeCandidates, groupId, ACCOUNT_MERGE_DISMISSED_KEY } from '../lib/accountDuplicates.js'
import { formatPeso } from '../lib/money.js'
import { ACCOUNT_TYPES, addDismissedGroup } from '../db/db.js'
import { accountBalance, groupByAccount, isLiability } from '../lib/ledger.js'
import { Modal, Button, EmptyState, Card } from './ui.jsx'

/**
 * Account-merge review. Shows groups of accounts that look like the same
 * real-world account entered more than once (same name, or a looser version
 * of the same name — "China Bank" vs. "China Bank Savings"). Nothing is
 * merged automatically: the user picks which one to KEEP in each group, and
 * only then can merge the rest into it. Same "suggest, never auto-confirm"
 * shape as DuplicateReview.jsx / TransferReconcile.jsx.
 */
export default function AccountMergeReview({ onClose }) {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const dismissedIds = useMeta(ACCOUNT_MERGE_DISMISSED_KEY, [])
  const dismissedSet = useMemo(() => new Set(dismissedIds), [dismissedIds])
  const [keepId, setKeepId] = useState({})

  const txnsByAccount = useMemo(() => groupByAccount(txns), [txns])

  const groups = useMemo(() => {
    // Only accounts that hold money you have; cards and loans are managed on Financial Dues.
    const found = findAccountMergeCandidates((accounts || []).filter((a) => !isLiability(a.type)))
    // Most-used account first, so the default "keep" choice is whichever
    // has actually been in use, not just whichever has the lower id.
    return found.map((g) =>
      [...g].sort((a, b) => (txnsByAccount.get(b.id)?.length || 0) - (txnsByAccount.get(a.id)?.length || 0))
    )
  }, [accounts, txnsByAccount])

  const visible = groups.filter((g) => !dismissedSet.has(groupId(g)))

  function keptId(group) {
    return keepId[groupId(group)] ?? group[0].id
  }

  function setKept(group, id) {
    setKeepId((k) => ({ ...k, [groupId(group)]: id }))
  }

  async function dismiss(group) {
    await addDismissedGroup(ACCOUNT_MERGE_DISMISSED_KEY, groupId(group))
  }

  async function merge(group) {
    const keep = keptId(group)
    const others = group.filter((a) => a.id !== keep)
    const { movedCount } = await mergeAccounts(keep, others.map((a) => a.id))
    await dismiss(group)
    const moved = movedCount ? ` — ${movedCount} transaction${movedCount === 1 ? '' : 's'} moved` : ''
    toast.push(`Merged ${others.length} account${others.length === 1 ? '' : 's'}${moved}.`, 'good')
  }

  return (
    <Modal title="Merge duplicate accounts" onClose={onClose} wide
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        These look like the same real account entered more than once — the same name, or a name
        that's just a looser version of another (e.g. "China Bank" and "China Bank Savings"). Pick
        which one to keep; every transaction on the others moves onto it, and the others are removed.
      </p>

      {visible.length === 0 ? (
        <EmptyState icon={<Merge size={24} />} title="No duplicate accounts found">
          We didn't find any accounts that look like repeats of each other.
        </EmptyState>
      ) : (
        visible.map((group) => {
          const keep = keptId(group)
          return (
            <Card key={groupId(group)} className="mb">
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr><th>Keep</th><th>Name</th><th>Type</th><th style={{ textAlign: 'right' }}>Transactions</th><th style={{ textAlign: 'right' }}>Balance</th></tr>
                  </thead>
                  <tbody>
                    {group.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                            <input type="radio" style={{ width: 'auto' }} name={`keep-acct-${groupId(group)}`}
                              checked={keep === a.id} onChange={() => setKept(group, a.id)} />
                          </label>
                        </td>
                        <td className="small">{a.name}{a.isSample ? <span className="muted"> · Sample</span> : null}</td>
                        <td className="small muted">{a.institution || ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}</td>
                        <td className="small" style={{ textAlign: 'right' }}>{(txnsByAccount.get(a.id) || []).length}</td>
                        <td className="amt" style={{ textAlign: 'right' }}>{formatPeso(accountBalance(a, txnsByAccount.get(a.id) || []))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <Button size="sm" variant="ghost" onClick={() => dismiss(group)}>Not duplicates — keep all</Button>
                <Button size="sm" variant="danger" onClick={() => merge(group)}>
                  <Merge size={14} /> Merge other {group.length - 1} into this
                </Button>
              </div>
            </Card>
          )
        })
      )}
    </Modal>
  )
}
