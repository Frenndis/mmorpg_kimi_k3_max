import { useMemo, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { IconTile, Panel, Money, Slot } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'
import { itemIcon, rarityColor } from './util.js'

export default function VendorWindow() {
  const vendor = useStore((s) => s.vendor)
  const player = useStore((s) => s.player)
  const [tip, setTip] = useState(null) // { item, x, y, hint, price }
  const game = getGame()

  // Stock is static per vendor; compute once per open.
  const stock = useMemo(() => (vendor && game ? game.vendorStock() : []), [vendor, game])
  if (!vendor || !player) return null

  const hover = (e, item, hint, price) =>
    setTip({ item, x: e.clientX, y: e.clientY, hint, price })

  return (
    <>
      <Panel
        title={vendor.name}
        className="vendor-window"
        onClose={() => useStore.setState({ vendor: null })}
      >
        <div className="vendor-money">Your coin: <Money value={player.money} /></div>
        <div className="vendor-columns">
          <div className="vendor-buy">
            <div className="vendor-section-title">Buy</div>
            {stock.map((tpl) => {
              const price = tpl.buyPrice || tpl.sellPrice * 4
              return (
                <Slot
                  as="button"
                  type="button"
                  key={tpl.id}
                  className="vendor-row"
                  onClick={() => game?.buyItem(tpl.id)}
                  onMouseMove={(e) => hover(e, tpl, 'Click to buy', price)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(e) => hover(e, tpl, 'Click to buy', price)}
                  onBlur={() => setTip(null)}
                  aria-describedby={tip?.item === tpl ? 'item-tooltip' : undefined}
                >
                  <IconTile className="loot-icon">{itemIcon(tpl)}</IconTile>
                  <span className="loot-name" style={{ color: rarityColor(tpl) }}>{tpl.name}</span>
                  <Money value={price} className="vendor-price" />
                </Slot>
              )
            })}
          </div>
          <div className="vendor-sell">
            <div className="vendor-section-title">Sell (click an item)</div>
            <div className="sell-grid">
              {(player.bags || []).map((item, i) => (
                <Slot
                  as="button"
                  type="button"
                  key={i}
                  className="bag-slot"
                  style={item ? { borderColor: rarityColor(item) } : undefined}
                  onClick={() => { if (item) { game?.sellItem(i); setTip(null) } }}
                  onMouseMove={(e) => item && hover(e, item, 'Click to sell')}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(e) => item && hover(e, item, 'Click to sell')}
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
          </div>
        </div>
      </Panel>
      {tip && <ItemTooltip {...tip} />}
    </>
  )
}
