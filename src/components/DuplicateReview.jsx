import { useState, useMemo } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import { db, addDismissedGroup } from '../db/db.js'
import { deleteTransaction } from '../db/transferService.js'
import { useAccounts, useTransactions, useToast, useMeta } from '../state/store.jsx'
import { findDuplicateGroups, groupId, DUPLICATE_TRANSACTIONS_DISMISSED_KEY } from '../lib/duplicates.js'
import { formatPeso } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Modal, Button, EmptyState, Card } from './ui.jsx'

/**
 * Duplicate review. Shows groups of transactions that share the same
 * account, date, category and description — likely duplicates (e.g. a
 * statement imported twice, or the same purchase entered by hand and then
 * again from an import). Nothing is deleted automatically: the user picks
 * which one to KEEP in each group, and only then can remove the rest. Same
 * "suggest, never auto-confirm" shape as TransferReconcile.jsx.
 */
export default function DuplicateReview({ onClose }) {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const dismissedIds = useMeta(DUPLICATE_TRANSACTIONS_DISMISSED_KEY, [])
  const dismissedSet = useMemo(() => new Set(dismissedIds), [dismissedIds])
  const [keepId, setKeepId] = useState({})

  const names = useMemo(() => new Map((accounts || []).map((a) => [a.id, a.name])), [accounts])
  const groups = useMemo(() => {
    const found = findDuplicateGroups(txns || [])
    // Oldest (lowest id) first within a group, so the default "keep" choice
    // is stable and predictable rather than whatever order Dexie returned.
    return found.map((g) => [...g].sort((a, b) => a.id - b.id))
  }, [txns])
  const visible = groups.filter((g) => !dismissedSet.has(groupId(g)))

  function keptId(group) {
    return keepId[groupId(group)] ?? group[0].id
  }

  function setKept(group, id) {
    setKeepId((k) => ({ ...k, [groupId(group)]: id }))
  }

  async function dismiss(group) {
    await addDismissedGroup(DUPLICATE_TRANSACTIONS_DISMISSED_KEY, groupId(group))
  }

  async function removeOthers(group) {
    const keep = keptId(group)
    const toRemove = group.filter((t) => t.id !== keep)
    await db.transaction('rw', db.transactions, async () => {
      for (const t of toRemove) await deleteTransaction(t)
    })
    await dismiss(group)
    toast.push(`Removed ${toRemove.length} duplicate${toRemove.length === 1 ? '' : 's'}.`, 'good')
  }

  return (
    <Modal title="Review duplicates" onClose={onClose} wide
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        These transactions share the same account, date, category and description — they may be
        the same entry more than once. (A transfer is matched by its two accounts, amount and date
        plus a looser check on description — "Fund transfer" and "Money transfer from Chinabank to
        GCash" still match, but a generic "Account transfer" won't be assumed to be the same as a
        specifically-worded one.) Pick which one to keep in each group before removing the rest.
      </p>

      {visible.length === 0 ? (
        <EmptyState icon={<Copy size={24} />} title="No duplicates found">
          We didn't find any transactions that look like repeats of each other.
        </EmptyState>
      ) : (
        visible.map((group) => {
          const keep = keptId(group)
          return (
            <Card key={groupId(group)} className="mb">
              <div className="row between wrap small muted" style={{ marginBottom: 6 }}>
                <span>
                  <b>{names.get(group[0].accountId) || '—'}</b> · {formatDate(group[0].date)} · {group[0].category}
                  {group[0].type === 'transfer' && ` · ${formatPeso(Math.abs(group[0].amount))} each`}
                </span>
                <span>{group.length} matching entries</span>
              </div>
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>Keep</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th><th>Reviewed</th></tr></thead>
                  <tbody>
                    {group.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
                            <input type="radio" style={{ width: 'auto' }} name={`keep-${groupId(group)}`}
                              checked={keep === t.id} onChange={() => setKept(group, t.id)} />
                          </label>
                        </td>
                        <td className="small">{t.description}{t.notes ? <div className="muted">{t.notes}</div> : null}</td>
                        <td className="amt" style={{ textAlign: 'right' }}>{formatPeso(t.amount, { sign: true })}</td>
                        <td className="small muted">{t.reviewed ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <Button size="sm" variant="ghost" onClick={() => dismiss(group)}>Not duplicates — keep all</Button>
                <Button size="sm" variant="danger" onClick={() => removeOthers(group)}>
                  <Trash2 size={14} /> Remove other {group.length - 1}
                </Button>
              </div>
            </Card>
          )
        })
      )}
    </Modal>
  )
}
