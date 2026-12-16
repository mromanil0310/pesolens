import { useState, useMemo } from 'react'
import { ArrowLeftRight, Check, X } from 'lucide-react'
import { db } from '../db/db.js'
import { useAccounts, useTransactions, useToast } from '../state/store.jsx'
import { findTransferCandidates } from '../lib/transfers.js'
import { formatPeso } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Modal, Button, EmptyState, Badge } from './ui.jsx'

/**
 * Transfer reconciliation. Shows SUGGESTED pairs of money-out / money-in across
 * the user's own accounts. Nothing is confirmed automatically — the user
 * accepts each pair, which marks both as an Internal Transfer so they're not
 * counted as income or expense.
 */
export default function TransferReconcile({ onClose }) {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const [tolerance, setTolerance] = useState(2)
  const [dismissed, setDismissed] = useState(new Set())

  const names = useMemo(() => new Map((accounts || []).map((a) => [a.id, a.name])), [accounts])
  const candidates = useMemo(
    () => findTransferCandidates(txns || [], { dayTolerance: tolerance }),
    [txns, tolerance]
  )
  const visible = candidates.filter((c) => !dismissed.has(c.out.id + '-' + c.in.id))

  async function confirm(pair) {
    const groupId = `TG-${Date.now()}-${pair.out.id}`
    await db.transaction('rw', db.transactions, async () => {
      await db.transactions.update(pair.out.id, { type: 'transfer', category: 'Internal Transfer', transferGroupId: groupId, reviewed: 1 })
      await db.transactions.update(pair.in.id, { type: 'transfer', category: 'Internal Transfer', transferGroupId: groupId, reviewed: 1 })
    })
    toast.push('Marked as internal transfer — it won\'t count as income or expense.', 'good')
  }

  function dismiss(pair) {
    setDismissed((s) => new Set(s).add(pair.out.id + '-' + pair.in.id))
  }

  return (
    <Modal title="Reconcile transfers" onClose={onClose} wide
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        These look like money moving between your own accounts. Confirm each one so it isn't counted as spending or income.
      </p>
      <div className="row mb" style={{ gap: 10 }}>
        <span className="small muted">Match dates within</span>
        <select aria-label="Match dates within" style={{ width: 'auto' }} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))}>
          <option value={0}>same day</option>
          <option value={1}>1 day</option>
          <option value={2}>2 days</option>
          <option value={3}>3 days</option>
          <option value={5}>5 days</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<ArrowLeftRight size={24} />} title="No transfers to reconcile">
          We didn't find any unmatched money-out and money-in pairs across your accounts. Transfers you've already confirmed are excluded.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>From → To</th><th>Date</th><th style={{ textAlign: 'right' }}>Amount</th><th>Confidence</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.out.id + '-' + p.in.id}>
                  <td className="small">
                    <b>{names.get(p.out.accountId)}</b> → <b>{names.get(p.in.accountId)}</b>
                    <div className="muted">{p.out.description}</div>
                  </td>
                  <td className="small nowrap">{formatDate(p.out.date)}{p.dayGap > 0 ? ` → ${formatDate(p.in.date)}` : ''}</td>
                  <td className="amt" style={{ textAlign: 'right' }}>{formatPeso(Math.abs(p.out.amount))}</td>
                  <td><Badge tone={p.confidence >= 0.8 ? 'good' : ''}>{Math.round(p.confidence * 100)}%</Badge></td>
                  <td className="nowrap" style={{ textAlign: 'right' }}>
                    <Button size="sm" variant="primary" onClick={() => confirm(p)}><Check size={14} /> Confirm</Button>{' '}
                    <Button size="sm" variant="ghost" onClick={() => dismiss(p)}><X size={14} /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
