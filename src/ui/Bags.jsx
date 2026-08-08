import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { ItemSlot, Panel, Money, SectionLabel } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'

export default function Bags() {
  const open = useStore((s) => s.windows.bags)
  const player = useStore((s) => s.player)
  const closeWindow = useStore((s) => s.closeWindow)
  const [tip, setTip] = useState(null)
  if (!open || !player) return null
  const game = getGame()

  return (
    <>
      <Panel title="Bags" className="bags-window" onClose={() => closeWindow('bags')}>
        <SectionLabel className="bags-section-label">Inventory · 16 slots</SectionLabel>
        <div className="bags-grid" aria-label="Inventory slots">
          {(player.bags || []).map((item, i) => (
            <ItemSlot
              as="button"
              type="button"
              key={i}
              item={item}
              count={item?.count}
              className="bag-slot"
              aria-label={item ? `${item.name}${item.count > 1 ? `, ${item.count} items` : ''}. Click to equip or use` : `Empty bag slot ${i + 1}`}
              onClick={() => {
                if (!item || !game) return
                game.player.useItem(i)
                game.syncStore(true)
                setTip(null)
              }}
              onPointerEnter={(e) => e.pointerType !== 'touch' && item && setTip({ item, anchor: e.currentTarget, hint: 'Click to equip/use' })}
              onPointerLeave={() => setTip(null)}
              onFocus={(e) => item && setTip({ item, anchor: e.currentTarget, hint: 'Click to equip/use' })}
              onBlur={() => setTip(null)}
              aria-describedby={item && tip?.item === item ? 'item-tooltip' : undefined}
            />
          ))}
        </div>
        <div className="bags-footer">
          <Money value={player.money} />
        </div>
      </Panel>
      {tip && <ItemTooltip {...tip} />}
    </>
  )
}
