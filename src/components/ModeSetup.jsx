import { useEffect, useState } from 'react'
import { Smartphone, Monitor } from 'lucide-react'
import { db, setMeta } from '../db/db.js'
import { MODE_KEY, suggestMode, readDeviceSignals } from '../lib/deviceMode.js'
import { Button, Spinner, Badge } from './ui.jsx'

export const MODE_INFO = {
  mobile: {
    icon: Smartphone, title: 'Mobile — record expenses',
    text: 'Quick Add, screenshot and receipt scanning, today’s total, and sending records to your computer. Best for your phone.',
  },
  desktop: {
    icon: Monitor, title: 'Desktop — manage your money',
    text: 'Accounts, statement imports, budgets, bills, reports, and receiving records from your phone. Best for your computer.',
  },
}

/** Ask the browser not to clear our data when storage runs low (best effort). */
export function keepStorage() {
  navigator.storage?.persist?.().catch(() => {})
}

/** First-time setup: recommend a mode and let the user confirm it. */
export default function ModeSetup() {
  const [suggested, setSuggested] = useState(null)
  const [chosen, setChosen] = useState(null)

  useEffect(() => {
    let live = true
    db.transactions.where('isSample').equals(0).count().then((n) => {
      if (!live) return
      const mode = suggestMode({ ...readDeviceSignals(window), hasRealData: n > 0 })
      setSuggested(mode)
      setChosen(mode)
    })
    return () => { live = false }
  }, [])

  if (!suggested) return <Spinner />

  async function confirm() {
    keepStorage()
    await setMeta(MODE_KEY, chosen)
  }

  return (
    <main className="mode-setup">
      <img src="./icons/icon-192.png" alt="" width="56" height="56" />
      <h1>How will you use PesoLens here?</h1>
      <p className="muted">Your records stay on this device either way. You can change this later in Settings.</p>
      {['mobile', 'desktop'].map((id) => {
        const { icon: Icon, title, text } = MODE_INFO[id]
        return (
          <button key={id} type="button" className={`mode-option ${chosen === id ? 'active' : ''}`} onClick={() => setChosen(id)} aria-pressed={chosen === id}>
            <Icon size={26} />
            <span>
              <b>{title}</b> {suggested === id && <Badge tone="teal">Recommended</Badge>}
              <span className="small muted">{text}</span>
            </span>
          </button>
        )
      })}
      <Button variant="primary" block onClick={confirm}>Continue</Button>
    </main>
  )
}
