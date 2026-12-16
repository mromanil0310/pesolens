import { useState } from 'react'
import { useToast } from '../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../lib/money.js'
import { formatDate } from '../lib/format.js'
import { Button, Field, Modal } from './ui.jsx'

/** Change what one unpaid installment costs, e.g. to add interest or a charge. */
export default function AdjustInstallmentModal({ name, dueDate, usual, current, onClose, onSave }) {
  const toast = useToast()
  const [amount, setAmount] = useState(String(toPesos(current)))

  function save() {
    const cents = toCentavos(amount)
    if (cents <= 0) return toast.push('Enter the amount to pay.', 'warn')
    return onSave(cents === usual ? null : cents)
  }

  return (
    <Modal title="Adjust this installment" onClose={onClose}
      footer={<>
        {current !== usual && <Button variant="ghost" onClick={() => onSave(null)}>Use usual {formatPeso(usual)}</Button>}
        <span className="spacer" />
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>Save</Button>
      </>}>
      <p className="small muted" style={{ marginTop: -4 }}>
        For {name}'s {formatDate(dueDate)} due only. Add any interest or charge your provider billed — PesoLens doesn't work out rates.
        This does not record a payment.
      </p>
      <Field label="Amount to pay (₱)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
    </Modal>
  )
}
