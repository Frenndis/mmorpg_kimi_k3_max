import { RARITY } from '../game/data/items.js'
import { formatMoney, rarityColor, slotName, statLines } from './util.js'
import { TooltipLayer } from './primitives.jsx'

// Shared fixed tooltip. The layer remains viewport-clamped even when its
// trigger lives inside a scrolling panel or an overflow-hidden window.
export default function ItemTooltip({ item, x, y, hint, price }) {
  if (!item) return null
  const rarity = RARITY[item.rarity] || RARITY.common
  const lines = statLines(item)
  return (
    <TooltipLayer anchor={x != null || y != null ? { x, y } : null} placement="auto" id="item-tooltip" className="item-tooltip">
      <div className="tt-name" style={{ color: rarityColor(item) }}>{item.name}</div>
      <div className="tt-sub">
        {rarity.name}
        {slotName(item.slot) ? ` · ${slotName(item.slot)}` : ''}
        {item.questItem ? ' · Quest Item' : ''}
      </div>
      {lines.map((l, i) => (
        <div key={i} className={`tt-stat ${l.startsWith('Use:') ? 'tt-use' : ''}`}>{l}</div>
      ))}
      {price != null && <div className="tt-price">Price: {formatMoney(price)}</div>}
      {item.sellPrice != null && price == null && (
        <div className="tt-price">Sell Price: {formatMoney(item.sellPrice)}</div>
      )}
      {hint && <div className="tt-hint">{hint}</div>}
    </TooltipLayer>
  )
}
