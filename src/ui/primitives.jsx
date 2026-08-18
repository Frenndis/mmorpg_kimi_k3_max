// Tiny "headless UI" primitives reused by all windows for a consistent look.
import { createPortal } from 'react-dom'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { itemIcon, moneyParts, rarityColor } from './util.js'
import { CloseIcon } from './icons.jsx'

export function Surface({ as: Tag = 'div', variant = 'default', className = '', children, ...rest }) {
  return (
    <Tag className={`surface surface-${variant} ${className}`} {...rest}>
      {children}
    </Tag>
  )
}

export function WindowHeader({ title, titleId, onClose, children }) {
  return (
    <header className="panel-header window-header">
      <span id={titleId} className="panel-title window-title">{title}</span>
      {children}
      {onClose && (
        <IconButton className="panel-close" label={`Close ${title || 'window'}`} onClick={onClose}>
          <CloseIcon />
        </IconButton>
      )}
    </header>
  )
}

export function IconButton({ className = '', label, children, ...rest }) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} {...rest}>
      {children}
    </button>
  )
}

// React 19: function components accept `ref` as a plain prop, no forwardRef
// needed. LootWindow uses this to measure the panel for cursor-position clamping.
export function Panel({ title, titleId, onClose, className = '', style, children, ref, variant = 'default', ...rest }) {
  return (
    <Surface as="section" ref={ref} variant={variant} className={`panel ${className}`} style={style} {...rest}>
      {(title || onClose) && <WindowHeader title={title} titleId={titleId} onClose={onClose} />}
      <div className="panel-body">{children}</div>
    </Surface>
  )
}

export function Meter({ value, max, kind = 'hp', text, className = '' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className={`bar meter bar-${kind} ${className}`} role="meter" aria-valuenow={value} aria-valuemin="0" aria-valuemax={max}>
      <div className="bar-fill" style={{ width: `${pct}%` }} />
      {text != null && <span className="bar-text">{text}</span>}
    </div>
  )
}

export function Bar(props) {
  return <Meter {...props} />
}

export function GameButton({ className = '', children, ...rest }) {
  return (
    <button type="button" className={`game-button ${className}`} {...rest}>
      {children}
    </button>
  )
}

export function StatusBadge({ tone = 'neutral', children, className = '' }) {
  return <span className={`status-badge status-badge-${tone} ${className}`}>{children}</span>
}

export function Slot({ as: Tag = 'button', className = '', children, ...rest }) {
  return <Tag className={`slot ${className}`} {...rest}>{children}</Tag>
}

export function ItemSlot({ item, count, emptyLabel, className = '', children, style, ...rest }) {
  const slotStyle = item ? { borderColor: rarityColor(item), ...style } : style
  return (
    <Slot className={`item-slot ${className}`} style={slotStyle} {...rest}>
      {item ? (
        <>
          <IconTile className="item-slot-icon">{children || itemIcon(item)}</IconTile>
          {(count ?? item.count) > 1 && <span className="item-slot-count">{count ?? item.count}</span>}
        </>
      ) : emptyLabel ? <span className="item-slot-empty">{emptyLabel}</span> : children}
    </Slot>
  )
}

export function SectionLabel({ as: Tag = 'div', children, className = '', ...rest }) {
  return <Tag className={`section-label ${className}`} {...rest}>{children}</Tag>
}

export function Keycap({ children, className = '' }) {
  return <kbd className={`keycap ${className}`}>{children}</kbd>
}

export function IconTile({ children, label, className = '' }) {
  return <span className={`icon-tile ${className}`} aria-label={label}>{children}</span>
}

const REACTION_META = {
  hostile: { icon: '⚔', label: 'Hostile' },
  neutral: { icon: '◆', label: 'Neutral' },
  friendly: { icon: '✚', label: 'Friendly' },
}

const UNIT_KIND_LABELS = {
  mob: 'Mob',
  npc: 'NPC',
  player: 'Player',
  pet: 'Pet',
}

// Shared frame shell. Unit-specific components own the data and intents; this
// primitive only gives every unit the same accessible surface and grammar.
export function UnitFrame({ kind = 'unit', className = '', children, ...rest }) {
  return (
    <section className={`unit-frame unit-frame-${kind} ${className}`} data-unit-kind={kind} {...rest}>
      {children}
    </section>
  )
}

export function UnitIdentity({
  name,
  level,
  kind = 'unit',
  reaction = null,
  showReaction = false,
  showKind = false,
  elite = false,
  classLabel,
  roleLabel,
  status,
  nameColor,
  className = '',
}) {
  const meta = reaction ? REACTION_META[reaction] : null
  const kindLabel = UNIT_KIND_LABELS[kind]
  return (
    <div className={`unit-identity${reaction ? ` unit-identity-${reaction}` : ''} ${className}`}>
      {showReaction && meta && <span className="unit-reaction" title={meta.label} aria-label={meta.label}>{meta.icon}</span>}
      <span className="unit-name" style={nameColor ? { color: nameColor } : undefined}>{name || 'Unknown unit'}</span>
      {elite && <span className="unit-elite" title="Elite" aria-label="Elite">✦</span>}
      {level != null && <span className="unit-level">Lv {level}</span>}
      {classLabel && <span className="unit-class">{classLabel}</span>}
      {roleLabel && <span className="unit-role">{roleLabel}</span>}
      {showKind && kindLabel && <span className="unit-kind">{kindLabel}</span>}
      {status && <span className="unit-identity-status">{status}</span>}
    </div>
  )
}

export function AuraTray({ buffs = [], now = 0, className = '' }) {
  const activeBuffs = buffs.filter((buff) => buff?.until > now)
  if (!activeBuffs.length) return null
  return (
    <div className={`aura-tray buff-row ${className}`} role="list" aria-label="Active buffs">
      {activeBuffs.map((buff) => (
        <IconTile key={buff.id} className="buff-icon" label={buff.name}>
          {buff.icon}
          <span className="buff-time">{Math.ceil((buff.until - now) / 1000)}</span>
        </IconTile>
      ))}
    </div>
  )
}

function anchorRect(anchor) {
  if (!anchor) return null
  if (typeof anchor.getBoundingClientRect === 'function') return anchor.getBoundingClientRect()
  if (anchor.current?.getBoundingClientRect) return anchor.current.getBoundingClientRect()
  if (anchor.x != null || anchor.y != null) {
    const x = Number(anchor.x) || 0
    const y = Number(anchor.y) || 0
    return { left: x, top: y, right: x, bottom: y, width: 0, height: 0 }
  }
  if (anchor.left != null || anchor.top != null) {
    const left = Number(anchor.left) || 0
    const top = Number(anchor.top) || 0
    const width = Number(anchor.width) || 0
    const height = Number(anchor.height) || 0
    return { left, top, right: anchor.right ?? left + width, bottom: anchor.bottom ?? top + height, width, height }
  }
  return null
}

function placeTooltip(rect, size, placement, margin = 8, boundary = null) {
  const viewportWidth = window.visualViewport?.width || window.innerWidth
  const viewportHeight = window.visualViewport?.height || window.innerHeight
  const bounds = anchorRect(boundary)
  const minLeft = bounds ? Math.max(margin, bounds.left + margin) : margin
  const minTop = bounds ? Math.max(margin, bounds.top + margin) : margin
  const maxLeft = bounds ? Math.min(viewportWidth - size.width - margin, bounds.right - size.width - margin) : viewportWidth - size.width - margin
  const maxTop = bounds ? Math.min(viewportHeight - size.height - margin, bounds.bottom - size.height - margin) : viewportHeight - size.height - margin
  const candidates = placement === 'auto'
    ? ['top', 'right', 'bottom', 'left']
    : [placement, 'top', 'right', 'bottom', 'left']
  const point = (side) => {
    const gap = 10
    if (side === 'right') return { left: rect.right + gap, top: rect.top + (rect.height - size.height) / 2 }
    if (side === 'bottom') return { left: rect.left + (rect.width - size.width) / 2, top: rect.bottom + gap }
    if (side === 'left') return { left: rect.left - size.width - gap, top: rect.top + (rect.height - size.height) / 2 }
    return { left: rect.left + (rect.width - size.width) / 2, top: rect.top - size.height - gap }
  }
  const fits = ({ left, top }) => (
    left >= minLeft && top >= minTop && left + size.width <= maxLeft + size.width && top + size.height <= maxTop + size.height
  )
  const preferred = candidates.find((side) => fits(point(side))) || candidates[0]
  const raw = point(preferred)
  return {
    left: Math.round(Math.max(minLeft, Math.min(raw.left, Math.max(minLeft, maxLeft)))),
    top: Math.round(Math.max(minTop, Math.min(raw.top, Math.max(minTop, maxTop)))),
    placement: preferred,
  }
}

// Shared fixed tooltip layer. The anchor can be a pointer ({ x, y }), a DOMRect,
// an HTMLElement, or a ref. It listens in capture phase so scrolled panels do
// not leave a tooltip behind, and it tries all four sides before clamping.
export function TooltipLayer({ anchor, boundary, placement = 'auto', id, className = '', children, ...rest }) {
  const generatedId = useId().replace(/:/g, '')
  const tooltipId = id || `tooltip-${generatedId}`
  const ref = useRef(null)
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return undefined
    const update = () => {
      const rect = anchorRect(anchor)
      const el = ref.current
      if (!rect || !el) return
      const next = placeTooltip(rect, { width: el.offsetWidth, height: el.offsetHeight }, placement, 8, boundary)
      setPosition(next)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [anchor, boundary, placement])

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={ref}
      id={tooltipId}
      role="tooltip"
      className={`tooltip-layer ${className}`}
      {...rest}
      data-placement={position?.placement || placement}
      style={{
        left: position?.left ?? 8,
        top: position?.top ?? 8,
        visibility: position ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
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
