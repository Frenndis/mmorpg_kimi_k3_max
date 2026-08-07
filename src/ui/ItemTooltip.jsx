import { RARITY } from '../game/data/items.js'
import { equippedForItem, formatMoney, normalizeEquipmentSlot, rarityColor, slotName, statDeltaLines, statLines } from './util.js'
import { TooltipLayer } from './primitives.jsx'

// Shared fixed tooltip. The layer remains viewport-clamped even when its
// trigger lives inside a scrolling panel or an overflow-hidden window.
export default function ItemTooltip({ item, x, y, anchor, boundary, hint, price, id, questReward }) {
  if (!item) return null
  const rarity = RARITY[item.rarity] || RARITY.common
  const lines = statLines(item)
  const displaySlot = slotName(normalizeEquipmentSlot(item.slot, item))
  const rewardContext = questReward === true ? {} : (questReward || null)
  const equipped = rewardContext?.equipped || (rewardContext ? equippedForItem(rewardContext.player, item) : null)
  const deltaLines = rewardContext ? statDeltaLines(item, equipped) : []
  const tooltipAnchor = anchor || (x != null || y != null ? { x, y } : null)
  return (
    <TooltipLayer anchor={tooltipAnchor} boundary={boundary} placement="auto" id={id || 'item-tooltip'} className="item-tooltip" data-item-id={item.id}>
      <div className="tt-name" style={{ color: rarityColor(item) }}>{item.name}</div>
      <div className="tt-sub">
        {rarity.name}
        {displaySlot ? ` · ${displaySlot}` : ''}
        {item.questItem ? ' · Quest Item' : ''}
      </div>
      {rewardContext && <div className="tt-context">{rewardContext.fixed ? 'Fixed reward' : 'Quest reward'} · inspect before selecting</div>}
      {lines.map((l, i) => (
        <div key={i} className={`tt-stat ${l.startsWith('Use:') ? 'tt-use' : ''}`}>{l}</div>
      ))}
      {rewardContext && (
        <div className="tt-comparison">
          <div className="tt-section">Compared with {displaySlot || 'this slot'}</div>
          <div className="tt-equipped">{equipped ? `Equipped: ${equipped.name}` : 'Empty slot'}</div>
          {deltaLines.length > 0 ? deltaLines.map((line) => (
            <div key={line.key} className={`tt-delta ${line.positive ? 'positive' : 'negative'}`}>
              {line.label}: {line.amount}
            </div>
          )) : <div className="tt-equipped">No stat change</div>}
        </div>
      )}
      {price != null && <div className="tt-price">Price: {formatMoney(price)}</div>}
      {item.sellPrice != null && price == null && (
        <div className="tt-price">Sell Price: {formatMoney(item.sellPrice)}</div>
      )}
      {!rewardContext && hint && <div className="tt-hint">{hint}</div>}
    </TooltipLayer>
  )
}
