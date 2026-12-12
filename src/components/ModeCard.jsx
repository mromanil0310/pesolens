import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setMeta } from '../db/db.js'
import { MODE_KEY } from '../lib/deviceMode.js'
import { Card, Button, Modal } from './ui.jsx'
import { MODE_INFO } from './ModeSetup.jsx'

/** Settings card for deliberately switching this device's mode. */
export default function ModeCard({ mode }) {
  const [confirming, setConfirming] = useState(false)
  const navigate = useNavigate()
  const other = mode === 'mobile' ? 'desktop' : 'mobile'

  async function switchMode() {
    await setMeta(MODE_KEY, other)
    navigate('/')
  }

  return (
    <Card title="How this device is used" className="mb">
      <p className="small muted" style={{ marginTop: -6 }}><b>{MODE_INFO[mode].title}.</b> {MODE_INFO[mode].text}</p>
      <Button variant="ghost" onClick={() => setConfirming(true)}>Switch to {other === 'mobile' ? 'Mobile' : 'Desktop'} mode</Button>
      {confirming && (
        <Modal title={`Switch to ${other === 'mobile' ? 'Mobile' : 'Desktop'} mode?`} onClose={() => setConfirming(false)}
          footer={<><Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button><Button variant="primary" onClick={switchMode}>Switch</Button></>}>
          <p style={{ margin: 0 }}>
            The screens and menus on this device will change. {MODE_INFO[other].text} No records are deleted.
          </p>
        </Modal>
      )}
    </Card>
  )
}
