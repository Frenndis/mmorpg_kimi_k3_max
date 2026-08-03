// Tiny "headless UI" primitives reused by all windows for a consistent look.

export function Panel({ title, onClose, className = '', style, children }) {
  return (
    <div className={`panel ${className}`} style={style}>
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
