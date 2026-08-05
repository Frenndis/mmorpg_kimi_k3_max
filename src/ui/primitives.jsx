// Tiny "headless UI" primitives reused by all windows for a consistent look.
import { moneyParts } from './util.js'

// React 19: function components accept `ref` as a plain prop, no forwardRef
// needed. LootWindow uses this to measure the panel for cursor-position clamping.
export function Panel({ title, onClose, className = '', style, children, ref }) {
  return (
    <div ref={ref} className={`panel ${className}`} style={style}>
      {(title || onClose) && (
        <div className="panel-header">
          <span className="panel-title">{title}</span>
          {onClose && (
            <button type="button" className="panel-close" onClick={onClose}>✕</button>
          )}
        </div>
      )}
      <div className="panel-body">{children}</div>
    </div>
  )
}

export function Bar({ value, max, kind = 'hp', text, className = '' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className={`bar bar-${kind} ${className}`}>
      <div className="bar-fill" style={{ width: `${pct}%` }} />
      {text != null && <span className="bar-text">{text}</span>}
    </div>
  )
}

export function GameButton({ className = '', children, ...rest }) {
  return (
    <button type="button" className={`game-button ${className}`} {...rest}>
      {children}
    </button>
  )
}

// WoW-style gold/silver/copper display with colored coin dots. `value` is
// copper (integer). Use this anywhere money renders as JSX; use formatMoney()
// from util.js for plain-text spots (tooltips, chat lines).
const COIN_COLORS = { g: '#ffd700', s: '#c0c0c0', c: '#b87333' }

export function Money({ value, className = '' }) {
  return (
    <span className={`money ${className}`}>
      {moneyParts(value).map((p) => (
        <span className="money-part" key={p.unit}>
          <span className="money-dot" style={{ background: COIN_COLORS[p.unit] }} />
          {p.amount}{p.unit}
        </span>
      ))}
    </span>
  )
}
