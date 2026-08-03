import { RARITY } from '../game/data/items.js'
import { formatMoney, rarityColor, slotName, statLines } from './util.js'

// Fixed-position tooltip following the mouse (position clamped in CSS via max sizes).
export default function ItemTooltip({ item, x, y, hint, price }) {
  if (!item) return null
  const rarity = RARITY[item.rarity] || RARITY.common
  const lines = statLines(item)
  const left = Math.min(x + 18, window.innerWidth - 280)
  const top = Math.min(y + 14, window.innerHeight - 220)
  return (
    <div className="item-tooltip" style={{ left, top }}>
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
    </div>
  )
}
