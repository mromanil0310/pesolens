import { useEffect, useId, isValidElement, cloneElement } from 'react'
import { X } from 'lucide-react'
import { splitPeso } from '../lib/money.js'

export function Card({ title, action, children, className = '', flat = false, ...rest }) {
  return (
    <div className={`card ${flat ? 'flat ' : ''}${className}`.trim()} {...rest}>
      {(title || action) && (
        <div className="card-title">
          {title ? <h2>{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * Gives a chart a name and a text version of its numbers. The chart itself is
 * only pixels (and hover tooltips), so screen readers and keyboard users read
 * the summary instead.
 */
export function ChartFrame({ label, summary, children, ...rest }) {
  return (
    <div role="img" aria-label={summary ? `${label}. ${summary}` : label} {...rest}>
      {children}
    </div>
  )
}

// Past this many characters a figure has shrunk to fit its box, and 0.6em of it would be under 12px: show it whole.
const RECEDE_MAX_CHARS = 13

/**
 * A peso amount in a stat card or summary strip. It never wraps and never breaks inside the number: the style shrinks it
 * to its own box by the length of the text, so ₱99,999,999,999.99 fits where ₱1,500.00 is full size.
 * `tone` is 'pos', 'neg' or empty; `color` overrides it with a theme colour.
 */
export function Figure({ text, tone = '', color }) {
  const style = { '--chars': text.length }
  if (color) style.color = color
  const tinted = tone || color ? ' tinted' : ''
  return <span className="figure"><span className={`value ${tone}${tinted}`.trim()} style={style}><Peso text={text} plain={text.length > RECEDE_MAX_CHARS} /></span></span>
}

/**
 * The Peso Figure: the pesos lead; the peso sign and the centavos are smaller, lighter and (for a neutral figure)
 * muted. The text is the same one formatPeso gives, in the same order, so copying or reading it aloud is unchanged.
 * Anything that is not a plain peso amount (a dash, "12 items") is shown as it is.
 */
export function Peso({ text, plain = false }) {
  const p = plain ? null : splitPeso(text)
  if (!p) return text
  return <>{p.sign}<span className="cur">{p.symbol}</span>{p.whole}{p.cents && <span className="cents">{p.cents}</span>}</>
}

export function Stat({ label, value, icon, delta, valueClass = '' }) {
  return (
    <div className="card stat">
      <span className="label">{icon}{label}</span>
      <Figure text={String(value)} tone={valueClass} />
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

const CONTROLS = new Set(['input', 'select', 'textarea'])

/**
 * A labelled form field. When the field holds a single input, select or
 * textarea, the label is tied to it (and the hint is read with it) even if the
 * caller gave neither an id — so every field has a name for assistive tech.
 */
export function Field({ label, hint, children, id }) {
  const auto = useId()
  const control = isValidElement(children) && CONTROLS.has(children.type) ? children : null
  const controlId = id || control?.props.id || auto
  const hintId = hint ? `${controlId}-hint` : undefined
  const described = [control?.props['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined
  return (
    <div className="field">
      {label && <label htmlFor={control ? controlId : id}>{label}</label>}
      {control ? cloneElement(control, { id: controlId, 'aria-describedby': described }) : children}
      {hint && <span className="hint" id={hintId}>{hint}</span>}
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
