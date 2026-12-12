import { useEffect, useState } from 'react'
import { onUpdateReady, applyUpdate } from '../lib/swUpdate.js'
import { Button } from './ui.jsx'

export default function UpdateBanner() {
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(false)
  useEffect(() => onUpdateReady(setReady), [])
  if (!ready || hidden) return null
  return (
    <div className="update-banner" role="status">
      <span>A new version of PesoLens is ready.</span>
      <Button size="sm" variant="primary" onClick={applyUpdate}>Reload</Button>
      <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>Later</Button>
    </div>
  )
}
