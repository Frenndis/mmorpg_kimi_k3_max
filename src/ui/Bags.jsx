import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Panel, Money } from './primitives.jsx'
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
            <button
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
            >
              {item && (
                <>
                  <span className="bag-icon">{itemIcon(item)}</span>
                  {item.count > 1 && <span className="bag-count">{item.count}</span>}
                </>
              )}
            </button>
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
