import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { IconTile, Panel, Money, Slot } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'
import { itemIcon, rarityColor, slotName } from './util.js'

const GEAR_ROWS = [
  ['head', 'neck', 'shoulders'],
  ['back', 'chest', 'wrists'],
  ['hands', 'waist', 'legs'],
  ['feet', 'ring1', 'ring2'],
  ['trinket1', 'trinket2'],
]
const WEAPON_SLOTS = ['mainHand', 'offHand', 'ranged']

function StatGroup({ title, rows }) {
  return (
    <section className="char-stat-group">
      <h3 className="char-stat-heading">{title}</h3>
      {rows.map(([label, value]) => (
        <div className="stat-line" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </section>
  )
}

export default function CharacterWindow() {
  const open = useStore((s) => s.windows.character)
  const player = useStore((s) => s.player)
  const closeWindow = useStore((s) => s.closeWindow)
  const [tip, setTip] = useState(null)
  if (!open || !player) return null
  const game = getGame()
  const st = player.stats || {}

  const renderSlot = (slot) => {
    const item = player.equipment?.[slot]
    const label = slotName(slot)
    return (
      <Slot
        as="button"
        type="button"
        key={slot}
        className={`doll-slot ${item ? 'has-item' : 'empty-slot'}`}
        style={item ? { borderColor: rarityColor(item) } : undefined}
        title={item ? `${item.name} — Click to unequip` : label}
        aria-label={item ? `${label}: ${item.name}. Click to unequip` : `${label}: empty`}
        onClick={() => {
          if (!item || !game) return
          game.player.unequip(slot)
          game.syncStore(true)
          setTip(null)
        }}
        onMouseMove={(e) => item && setTip({ item, x: e.clientX, y: e.clientY, hint: 'Click to unequip' })}
        onMouseLeave={() => setTip(null)}
        onFocus={(e) => item && setTip({ item, x: e.currentTarget.getBoundingClientRect().right, y: e.currentTarget.getBoundingClientRect().bottom, hint: 'Click to unequip' })}
        onBlur={() => setTip(null)}
        aria-describedby={item && tip?.item === item ? 'item-tooltip' : undefined}
      >
        {item ? (
          <IconTile className="bag-icon">{itemIcon(item)}</IconTile>
        ) : (
          <span className="doll-slot-label">{label}</span>
        )}
      </Slot>
    )
  }

  const vitality = [
    ['Health', `${player.hp} / ${player.maxHp}`],
    [player.resourceName, `${player.resource} / ${player.maxResource}`],
  ]
  const offense = [['Critical Strike', `${(player.crit * 100).toFixed(1)}%`]]
  const defense = [['Armor', player.armor]]
  const attributes = [
    ['Strength', st.str], ['Agility', st.agi], ['Intellect', st.int],
    ['Stamina', st.sta], ['Spirit', st.spi],
  ]

  return (
    <>
      <Panel title="Character" className="character-window" onClose={() => closeWindow('character')}>
        <div className="character-identity">
          <div className="char-stats-title" style={{ color: player.classDef?.color }}>{player.name}</div>
          <div className="char-stats-sub">Level {player.level} {player.classDef?.name}</div>
        </div>
        <div className="char-columns">
          <div className="paper-doll" aria-label="Equipment">
            <div className="equipment-label">Armor &amp; Accessories</div>
            {GEAR_ROWS.map((row, ri) => (
              <div className="doll-row" key={ri}>{row.map(renderSlot)}</div>
            ))}
            <div className="equipment-label weapon-label">Weapons</div>
            <div className="weapon-row">
              {WEAPON_SLOTS.map((slot) => (
                <div className="weapon-slot-cell" key={slot}>
                  <div className="weapon-slot-name">{slotName(slot)}</div>
                  {renderSlot(slot)}
                </div>
              ))}
            </div>
          </div>
          <div className="char-stats">
            <StatGroup title="Vitality" rows={vitality} />
            <StatGroup title="Offense" rows={offense} />
            <StatGroup title="Defense" rows={defense} />
            <StatGroup title="Attributes" rows={attributes} />
            <div className="stat-line char-money"><span>Coin</span><strong><Money value={player.money} /></strong></div>
          </div>
        </div>
      </Panel>
      {tip && <ItemTooltip {...tip} />}
    </>
  )
}
