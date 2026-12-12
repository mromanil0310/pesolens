import { useState } from 'react'
import { Wallet, ArrowLeftRight, ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react'
import { Modal, Button } from './ui.jsx'

const SLIDES = [
  { icon: Wallet, title: 'Everything in one place', text: 'Add your accounts — GCash, Maya, banks, cash, credit cards — then import the CSV, Excel or PDF statements you export yourself. PesoLens reads them right here on your device.' },
  { icon: ArrowLeftRight, title: 'Transfers, budgets and bills — handled', text: 'Moving money between your own accounts isn’t counted as spending. Set simple monthly budgets, and PesoLens flags your subscriptions, insurance and loans so there are no surprises.' },
  { icon: ShieldCheck, title: 'Your data, under your control', text: 'No account, no cloud, no tracking. Your records stay in this browser. Back them up anytime — encrypted, with your own password.' },
]

export default function OnboardingTour({ onClose }) {
  const [i, setI] = useState(0)
  const slide = SLIDES[i]
  const Icon = slide.icon
  const last = i === SLIDES.length - 1

  return (
    <Modal title="Welcome to PesoLens" onClose={onClose}
      footer={
        <>
          {i > 0 && <Button variant="ghost" onClick={() => setI((n) => n - 1)}><ArrowLeft size={16} /> Back</Button>}
          <span className="spacer" />
          <span className="small muted" style={{ alignSelf: 'center' }}>{i + 1} / {SLIDES.length}</span>
          {last
            ? <Button variant="primary" onClick={onClose}>Get started</Button>
            : <Button variant="primary" onClick={() => setI((n) => n + 1)}>Next <ArrowRight size={16} /></Button>}
        </>
      }>
      <div style={{ textAlign: 'center', padding: '12px 10px 6px' }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: 'var(--teal-50)', color: 'var(--accent-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <Icon size={30} />
        </div>
        <h3 style={{ marginBottom: 8 }}>{slide.title}</h3>
        <p className="muted" style={{ maxWidth: 380, margin: '0 auto' }}>{slide.text}</p>
      </div>
    </Modal>
  )
}
