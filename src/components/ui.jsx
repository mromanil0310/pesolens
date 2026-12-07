import { useEffect } from 'react'
import { X } from 'lucide-react'

export function Card({ title, action, children, className = '', ...rest }) {
  return (
    <div className={`card ${className}`} {...rest}>
      {(title || action) && (
        <div className="card-title">
          <span>{title}</span>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

export function Stat({ label, value, icon, delta, valueClass = '' }) {
  return (
    <div className="card stat">
      <span className="label">{icon}{label}</span>
      <span className={`value ${valueClass}`}>{value}</span>
      {delta && <span className={`delta ${delta.dir}`}>{delta.text}</span>}
    </div>
  )
}

export function Button({ children, variant = '', size = '', block = false, ...rest }) {
  return (
    <button className={`btn ${variant} ${size} ${block ? 'block' : ''}`} {...rest}>
      {children}
    </button>
  )
}

export function Field({ label, hint, children, id }) {
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="empty">
      {icon && <div className="icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Progress({ value, max }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  const cls = max > 0 && value > max ? 'over' : pct >= 80 ? 'warn' : ''
  return (
    <div className={`progress ${cls}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  )
}

export function CatDot({ color }) {
  return <span className="cat-dot" style={{ background: color }} />
}

export function Badge({ children, tone = '' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Spinner({ label = 'Loading…' }) {
  return <div className="empty"><p className="muted">{label}</p></div>
}
