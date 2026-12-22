import BackupNudge from '../../components/BackupNudge.jsx'
import InstallPrompt from '../../components/InstallPrompt.jsx'
import RecordReminder from '../../components/RecordReminder.jsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash2, ReceiptText } from 'lucide-react'
import { deleteTransaction } from '../../db/transferService.js'
import { summarizeDay } from '../../lib/quickAdd.js'
import { useAccounts, useTransactions, useToast } from '../../state/store.jsx'
import { formatPeso } from '../../lib/money.js'
import { formatDate, todayISO, addDaysISO } from '../../lib/format.js'
import { Card, Button, Modal, EmptyState, Spinner, Badge, CatDot, Figure, Peso } from '../../components/ui.jsx'
import { categoryColor } from '../../state/store.jsx'
import { amountTone } from '../../lib/analytics.js'

export default function Today() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const toast = useToast()
  const [day, setDay] = useState(todayISO())
  const [removing, setRemoving] = useState(null)

  if (accounts === null || txns === null) return <Spinner />

  const today = todayISO()
  const yesterday = addDaysISO(today, -1)
  const summary = summarizeDay(txns, day)
  const accountName = new Map(accounts.map((a) => [a.id, a.name]))

  async function remove() {
    await deleteTransaction(removing)
    setRemoving(null)
    toast.push('Deleted.', 'good')
  }

  return (
    <>
      <div className="page-head">
        <h1>{day === today ? 'Today' : 'Yesterday'}</h1>
        <p>{formatDate(day)} · only what was recorded on this device, not your full finances.</p>
      </div>
      <InstallPrompt />
      <BackupNudge mode="mobile" />
      <RecordReminder mode="mobile" />

      <div className="chips mb">
        <button type="button" className={`chip ${day === today ? 'active' : ''}`} onClick={() => setDay(today)}>Today</button>
        <button type="button" className={`chip ${day === yesterday ? 'active' : ''}`} onClick={() => setDay(yesterday)}>Yesterday</button>
      </div>

      <div className="card stat hero mb">
        <span className="label">Spent {day === today ? 'today' : 'yesterday'}</span>
        <Figure text={formatPeso(summary.total)} />
        <span className="small muted">{summary.count} {summary.count === 1 ? 'expense' : 'expenses'}</span>
      </div>

      {summary.categories.length > 0 && (
        <Card flat title="By category" className="mb">
          {summary.categories.map((c) => (
            <div key={c.name} className="row between" style={{ padding: '6px 0' }}>
              <span className="row" style={{ gap: 8 }}><CatDot color={categoryColor(c.name)} />{c.name}</span>
              <b className="amt"><Peso text={formatPeso(c.amount)} /></b>
            </div>
          ))}
        </Card>
      )}

      <Card flat title="Entries">
        {summary.entries.length === 0 ? (
          <EmptyState icon={<ReceiptText size={24} />} title="Nothing recorded" action={<Link className="btn primary" to="/add">Add an expense</Link>} />
        ) : summary.entries.map((t) => (
          <div key={t.id} className="entry-row">
            <div>
              <div className="row-title">{t.description}</div>
              <div className="small muted">
                {t.type === 'transfer' ? 'Transfer' : t.category} · {accountName.get(t.accountId) || 'Unknown account'}
                {t.exportedAt ? <> · <Badge>Sent</Badge></> : null}
              </div>
            </div>
            <b className={`amt ${amountTone(t)}`}><Peso text={formatPeso(t.amount, { sign: true })} /></b>
            <button className="icon-btn" onClick={() => setRemoving(t)} aria-label={`Delete ${t.description}`}><Trash2 size={17} /></button>
          </div>
        ))}
      </Card>

      {removing && (
        <Modal title="Delete this entry?" onClose={() => setRemoving(null)}
          footer={<><Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="danger" onClick={remove}>Delete</Button></>}>
          <p style={{ margin: 0 }}>
            {removing.description}, {formatPeso(removing.amount)}.
            {removing.type === 'transfer' ? ' Both sides of the transfer are removed.' : ''}
            {removing.exportedAt ? ' It was already sent, so delete it on your computer too.' : ''}
          </p>
        </Modal>
      )}
    </>
  )
}
