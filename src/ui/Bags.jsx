import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { IconTile, Panel, Money, Slot } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'
import { itemIcon, rarityColor } from './util.js'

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
        <div className="bags-grid">
          {(player.bags || []).map((item, i) => (
            <Slot
              as="button"
              type="button"
              key={i}
              className="bag-slot"
              style={item ? { borderColor: rarityColor(item) } : undefined}
              onClick={() => {
                if (!item || !game) return
                game.player.useItem(i)
                game.syncStore(true)
                setTip(null)
              }}
              onMouseMove={(e) =>
                item && setTip({ item, x: e.clientX, y: e.clientY, hint: 'Click to equip/use' })
              }
              onMouseLeave={() => setTip(null)}
              onFocus={(e) => item && setTip({ item, x: e.currentTarget.getBoundingClientRect().right, y: e.currentTarget.getBoundingClientRect().bottom, hint: 'Click to equip/use' })}
              onBlur={() => setTip(null)}
              aria-describedby={item && tip?.item === item ? 'item-tooltip' : undefined}
            >
              {item && (
                <>
                  <IconTile className="bag-icon">{itemIcon(item)}</IconTile>
                  {item.count > 1 && <span className="bag-count">{item.count}</span>}
                </>
              )}
            </Slot>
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
