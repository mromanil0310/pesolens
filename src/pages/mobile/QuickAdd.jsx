import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { createAccount } from '../../db/db.js'
import { saveQuickEntry, saveQuickTransfer, ensureCashWallet, PREFS_KEY } from '../../db/quickAdd.js'
import { QUICK_CATEGORIES, summarizeDay, suggestShortcut, frequentAmounts, dayTotalChoice } from '../../lib/quickAdd.js'
import { INCOME_CATEGORIES } from '../../lib/categories.js'
import { useAccounts, useTransactions, useRules, useMeta, useToast } from '../../state/store.jsx'
import { formatPeso, toCentavos, toPesos } from '../../lib/money.js'
import { todayISO, addDaysISO } from '../../lib/format.js'
import { Button, Field, Spinner } from '../../components/ui.jsx'

const NEW_ACCOUNT = 'new'

export default function QuickAdd() {
  const accounts = useAccounts()
  const txns = useTransactions()
  const prefs = useMeta(PREFS_KEY, null)
  const rules = useRules()
  const toast = useToast()

  const [type, setType] = useState('expense')
  const [amount, setAmount] = useState('')
  const [shortcut, setShortcut] = useState('')
  const [pickedByHand, setPickedByHand] = useState(false) // a tapped chip always beats a guess
  const [incomeCategory, setIncomeCategory] = useState(INCOME_CATEGORIES[0])
  const [accountId, setAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [newAccount, setNewAccount] = useState('')
  const [date, setDate] = useState(todayISO())
  const [addToDayTotal, setAddToDayTotal] = useState(false)
  const [description, setDescription] = useState('')
  const [merchant, setMerchant] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  // Quick Add always needs somewhere to put the money.
  useEffect(() => { ensureCashWallet() }, [])
  // Restore the last choices once they load.
  useEffect(() => {
    if (!prefs) return
    setShortcut((s) => s || prefs.shortcut || '')
    setAccountId((a) => a || String(prefs.accountId || ''))
  }, [prefs])

  // Guess the category from what was typed ("Jollibee" → Meals), unless the user tapped one.
  const guess = type === 'expense' && !pickedByHand ? suggestShortcut(merchant || description, rules || []) : ''
  const activeShortcut = type === 'expense' ? (guess || shortcut) : ''

  // "Add to the day's total" is remembered per category (fares: on; meals: off).
  const [totalFor, setTotalFor] = useState('') // category the checkbox was last set for
  useEffect(() => {
    if (!prefs || !activeShortcut || totalFor === activeShortcut) return
    setTotalFor(activeShortcut)
    setAddToDayTotal(dayTotalChoice(prefs, activeShortcut))
  }, [prefs, activeShortcut, totalFor])

  if (accounts === null || txns === null) return <Spinner />

  const usable = accounts.filter((a) => !a.archived)
  const chosenAccount = accountId === NEW_ACCOUNT || usable.some((a) => String(a.id) === accountId)
    ? accountId
    : String((usable.find((a) => a.type === 'cash') || usable[0])?.id || '')
  const today = todayISO()
  const spentToday = summarizeDay(txns, today).total
  const picked = QUICK_CATEGORIES.find((c) => c.id === activeShortcut)
  // Your own repeat amounts for this category — nothing is assumed.
  const amountChips = picked ? frequentAmounts(txns, picked.category) : []
  const pickShortcut = (id) => { setShortcut(id); setPickedByHand(true) }

  async function addAccount() {
    const name = newAccount.trim()
    if (!name) return toast.push('Name the account first.', 'warn')
    const wallet = /gcash|maya|grabpay|shopee/i.test(name)
    const id = await createAccount({ name, type: wallet ? 'ewallet' : 'other' })
    setAccountId(String(id))
    setNewAccount('')
  }

  async function save() {
    if (chosenAccount === NEW_ACCOUNT) return toast.push('Add the new account first.', 'warn')
    if (type === 'expense' && !picked) return toast.push('Pick a category.', 'warn')
    setBusy(true)
    try {
      const result = type === 'transfer'
        ? await saveQuickTransfer({ amountCentavos: toCentavos(amount), fromAccountId: chosenAccount, toAccountId, date, notes })
        : await saveQuickEntry({
          amount, type, date, accountId: chosenAccount, description, merchant, notes,
          category: type === 'income' ? incomeCategory : picked.category,
          label: type === 'income' ? incomeCategory : picked.label,
          shortcut: type === 'expense' ? picked.id : '',
          addToDayTotal: type === 'expense' && addToDayTotal,
          ...(type === 'expense' && picked.note && !description ? { description: picked.note } : {}),
        })
      if (result.error) return toast.push(result.error, 'warn')
      toast.push(
        result.merged
          ? `Added. ${picked.label} total is now ${formatPeso(result.total)}.`
          : `Saved ${formatPeso(Math.abs(toCentavos(amount)))}.`,
        'good'
      )
      setAmount(''); setDescription(''); setMerchant(''); setNotes('')
      if (guess) setShortcut(guess)
      setPickedByHand(false)
    } finally {
      setBusy(false)
    }
  }

  const accountOptions = usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)

  return (
    <>
      <div className="page-head compact"><h1>Add</h1></div>
      <Link to="/today" className="today-strip">
        <span>Spent today <span className="small">(this device only)</span></span>
        <b>{formatPeso(spentToday)}</b>
      </Link>

      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="chips mb" role="group" aria-label="Kind of entry">
          {[['expense', 'Money Out'], ['income', 'Money In'], ['transfer', 'Transfer']].map(([id, label]) => (
            <button type="button" key={id} className={`chip ${type === id ? 'active' : ''}`} aria-pressed={type === id} onClick={() => setType(id)}>{label}</button>
          ))}
        </div>

        <Field label="Amount (₱)" id="qa-amount">
          <input id="qa-amount" className="amount-big" inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>

        {type === 'expense' && (
          <div className="quick-cats mb" role="group" aria-label="Category">
            {QUICK_CATEGORIES.map((c) => (
              <button type="button" key={c.id} className={`chip ${activeShortcut === c.id ? 'active' : ''}`} aria-pressed={activeShortcut === c.id} onClick={() => pickShortcut(c.id)}>{c.label}</button>
            ))}
          </div>
        )}
        {amountChips.length > 0 && (
          <div className="chips mb" role="group" aria-label={`Amounts you often spend on ${picked?.label}`}>
            {amountChips.map((cents) => (
              <button type="button" key={cents} className={`chip ${toCentavos(amount) === cents ? 'active' : ''}`} onClick={() => setAmount(String(toPesos(cents)))}>{formatPeso(cents)}</button>
            ))}
          </div>
        )}
        {type !== 'transfer' && (
          <Field label="Where? (optional)" id="qa-where" hint={guess && picked ? `Looks like ${picked.label} — tap another category to change it.` : undefined}>
            <input id="qa-where" value={merchant} onChange={(e) => setMerchant(e.target.value)} autoComplete="off" placeholder="e.g. Jollibee, Grab, SM" />
          </Field>
        )}
        {type === 'income' && (
          <div className="quick-cats mb" role="group" aria-label="Category">
            {INCOME_CATEGORIES.map((c) => (
              <button type="button" key={c} className={`chip ${incomeCategory === c ? 'active' : ''}`} aria-pressed={incomeCategory === c} onClick={() => setIncomeCategory(c)}>{c}</button>
            ))}
          </div>
        )}

        <div className="inline-fields">
          <Field label={type === 'transfer' ? 'From' : 'Account'}>
            <select value={chosenAccount} onChange={(e) => setAccountId(e.target.value)}>
              {accountOptions}
              <option value={NEW_ACCOUNT}>+ New account…</option>
            </select>
          </Field>
          {type === 'transfer' && (
            <Field label="To"><select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              <option value="">Choose…</option>
              {accountOptions}
            </select></Field>
          )}
          <Field label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {chosenAccount === NEW_ACCOUNT && (
          <div className="row mb">
            <input aria-label="New account name" placeholder="e.g. GCash, Maya, BDO" value={newAccount} onChange={(e) => setNewAccount(e.target.value)} />
            <Button type="button" onClick={addAccount}>Add</Button>
          </div>
        )}
        <div className="chips mb">
          <button type="button" className={`chip ${date === today ? 'active' : ''}`} onClick={() => setDate(today)}>Today</button>
          <button type="button" className={`chip ${date === addDaysISO(today, -1) ? 'active' : ''}`} onClick={() => setDate(addDaysISO(today, -1))}>Yesterday</button>
        </div>

        {type === 'expense' && (
          <label className="check-row mb">
            <input type="checkbox" checked={addToDayTotal} onChange={(e) => setAddToDayTotal(e.target.checked)} />
            <span>Add to that day’s total for this category<span className="small muted">For repeat small spends like fares. Leave off to keep each one.</span></span>
          </label>
        )}

        <details className="mb">
          <summary>More details (optional)</summary>
          <div style={{ marginTop: 10 }}>
            {type !== 'transfer' && <Field label="Description"><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>}
            <Field label="Notes"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </details>

        <div className="qa-save"><Button type="submit" variant="primary" block disabled={busy}><Check size={18} /> Save</Button></div>
      </form>
    </>
  )
}
