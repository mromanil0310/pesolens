import { useSearchParams } from 'react-router-dom'
import Import from './Import.jsx'
import Receipts from './Receipts.jsx'

const TABS = [
  ['receipts', 'Receipts & screenshots'],
  ['statements', 'Statements'],
]

/**
 * Desktop home for everything that is brought in from a file: statements (CSV,
 * Excel, PDF) and receipt or screenshot pictures. Both stay mounted so a
 * half-finished statement import isn't lost when switching tabs.
 */
export default function ReceiptInbox() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'statements' ? 'statements' : 'receipts'

  return (
    <>
      <div className="page-head wide">
        <h1>Receipt Inbox</h1>
        <p>Bring in statements, receipts and screenshots. Everything is read on this computer — nothing is uploaded.</p>
      </div>
      <div className="chips mb" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`chip ${tab === id ? 'active' : ''}`}
            onClick={() => setParams(id === 'receipts' ? {} : { tab: id }, { replace: true })}>{label}</button>
        ))}
      </div>
      <div hidden={tab !== 'receipts'}><Receipts desktop embedded /></div>
      <div hidden={tab !== 'statements'}><Import embedded /></div>
    </>
  )
}
