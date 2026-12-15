// AccountModal.jsx — add or edit an account. By default it offers only money-you-have types (cash, wallets, savings,
// checking), because that is all the Accounts page holds. A loan kept as an account is edited from Loans & Cards,
// which passes its own list of types.
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { db, createAccount, ACCOUNT_TYPES } from '../db/db.js'
import { isLiability } from '../lib/ledger.js'
import { deleteAccountWithTransactions } from '../db/transferService.js'
import { useToast } from '../state/store.jsx'
import { toCentavos, toPesos } from '../lib/money.js'
import { Button, Field, Modal } from './ui.jsx'

export const ASSET_TYPES = ACCOUNT_TYPES.filter((t) => t.group === 'asset')

export default function AccountModal({ account, onClose, onSaved, types = ASSET_TYPES }) {
  const toast = useToast()
  const [name, setName] = useState(account?.name || '')
  const [institution, setInstitution] = useState(account?.institution || '')
  const [type, setType] = useState(account?.type || 'ewallet')
  const [opening, setOpening] = useState(account ? String(toPesos(account.openingBalance)) : '')
  const [notes, setNotes] = useState(account?.notes || '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const liability = isLiability(type)

  async function save() {
    if (!name.trim()) return toast.push('Please give the account a name.', 'warn')
    const data = { name: name.trim(), institution: institution.trim(), type, openingBalance: toCentavos(opening), notes }
    if (account) {
      await db.accounts.update(account.id, data)
      onSaved('Account updated.')
    } else {
      await createAccount(data)
      onSaved('Account added.')
    }
  }

  async function remove() {
    const count = await deleteAccountWithTransactions(account.id)
    onSaved(`Account deleted${count ? ` with ${count} transaction${count === 1 ? '' : 's'}` : ''}.`)
  }

  return (
    <Modal title={account ? 'Edit account' : 'Add account'} onClose={onClose}
      footer={
        <>
          {account && !account.isSample && (confirmDelete
            ? <Button variant="danger" onClick={remove}><Trash2 size={16} /> Confirm delete</Button>
            : <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> Delete</Button>)}
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{account ? 'Save changes' : 'Add account'}</Button>
        </>
      }>
      <Field label="Account name" id="acc-name">
        <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. GCash, BDO Savings, Cash" autoFocus />
      </Field>
      <div className="inline-fields">
        <Field label="Type" id="acc-type">
          <select id="acc-type" value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Institution (optional)" id="acc-inst">
          <input id="acc-inst" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="e.g. BDO, Maya" />
        </Field>
      </div>
      <Field label={liability ? 'Amount currently owed (₱)' : 'Opening balance (₱)'} id="acc-open"
        hint={liability ? 'How much you owe on this card/loan right now.' : 'The balance before any transactions you track here. Leave 0 if unsure.'}>
        <input id="acc-open" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00" />
      </Field>
      <Field label="Notes (optional)" id="acc-notes">
        <textarea id="acc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {account?.isSample && <div className="banner sample">This is sample data. Remove all sample data from Settings.</div>}
    </Modal>
  )
}
