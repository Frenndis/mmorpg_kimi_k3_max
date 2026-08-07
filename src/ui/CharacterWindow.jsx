import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { IconTile, Panel, Money, Slot } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'
import { itemIcon, rarityColor, slotName } from './util.js'

// Roughly body-shaped arrangement for the paper-doll.
const DOLL_LAYOUT = [
  ['head'],
  ['chest'],
  ['legs'],
  ['feet'],
  ['weapon', 'offhand', 'trinket'],
]

export default function CharacterWindow() {
  const open = useStore((s) => s.windows.character)
  const player = useStore((s) => s.player)
  const closeWindow = useStore((s) => s.closeWindow)
  const [tip, setTip] = useState(null)
  if (!open || !player) return null
  const game = getGame()
  const st = player.stats || {}

  return (
    <>
      <Panel title={player.name} className="character-window" onClose={() => closeWindow('character')}>
        <div className="char-columns">
          <div className="paper-doll">
            {DOLL_LAYOUT.map((row, ri) => (
              <div className="doll-row" key={ri}>
                {row.map((slot) => {
                  const item = player.equipment?.[slot]
                  return (
                    <Slot
                      as="button"
                      type="button"
                      key={slot}
                      className="doll-slot"
                      style={item ? { borderColor: rarityColor(item) } : undefined}
                      title={item ? undefined : slotName(slot)}
                      onClick={() => {
                        if (!item || !game) return
                        game.player.unequip(slot)
                        game.syncStore(true)
                        setTip(null)
                      }}
                      onMouseMove={(e) =>
                        item && setTip({ item, x: e.clientX, y: e.clientY, hint: 'Click to unequip' })
                      }
                      onMouseLeave={() => setTip(null)}
                      onFocus={(e) => item && setTip({ item, x: e.currentTarget.getBoundingClientRect().right, y: e.currentTarget.getBoundingClientRect().bottom, hint: 'Click to unequip' })}
                      onBlur={() => setTip(null)}
                      aria-describedby={item && tip?.item === item ? 'item-tooltip' : undefined}
                    >
                      {item ? (
                        <IconTile className="bag-icon">{itemIcon(item)}</IconTile>
                      ) : (
                        <span className="doll-slot-label">{slotName(slot)}</span>
                      )}
                    </Slot>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="char-stats">
            <div className="char-stats-title" style={{ color: player.classDef?.color }}>
              {player.name}
            </div>
            <div className="char-stats-sub">
              Level {player.level} {player.classDef?.name}
            </div>
            <div className="stat-line">Health: {player.hp} / {player.maxHp}</div>
            <div className="stat-line">
              {player.resourceName}: {player.resource} / {player.maxResource}
            </div>
            <div className="quest-section">Attributes</div>
            <div className="stat-line">Strength: {st.str}</div>
            <div className="stat-line">Agility: {st.agi}</div>
            <div className="stat-line">Intellect: {st.int}</div>
            <div className="stat-line">Stamina: {st.sta}</div>
            <div className="stat-line">Spirit: {st.spi}</div>
            <div className="stat-line">Armor: {player.armor}</div>
            <div className="stat-line">Crit: {(player.crit * 100).toFixed(1)}%</div>
            <div className="stat-line char-money">Coin: <Money value={player.money} /></div>
          </div>
        </div>
      </Panel>
      {tip && <ItemTooltip {...tip} />}
    </>
  )
}
