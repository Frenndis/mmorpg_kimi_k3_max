import { useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { IconTile, Money, Panel, Slot } from './primitives.jsx'
import ItemTooltip from './ItemTooltip.jsx'
import { itemIcon, rarityColor, slotName } from './util.js'

const LEFT_SLOTS = ['head', 'neck', 'shoulders', 'back', 'chest', 'wrists', 'hands']
const RIGHT_SLOTS = ['waist', 'legs', 'feet', 'ring1', 'ring2', 'trinket1', 'trinket2']
const WEAPON_SLOTS = ['mainHand', 'offHand', 'ranged']

function StatGroup({ title, rows }) {
  return (
    <section className="char-stat-group">
      <h3 className="char-stat-heading">{title}</h3>
      {rows.map(([label, value]) => (
        <div className="stat-line" key={label}><span>{label}</span><strong>{value}</strong></div>
      ))}
    </section>
  )
}

export default function CharacterWindow() {
  const open = useStore((state) => state.windows.character)
  const player = useStore((state) => state.player)
  const closeWindow = useStore((state) => state.closeWindow)
  const [tip, setTip] = useState(null)
  if (!open || !player) return null

  const game = getGame()
  const stats = player.stats || {}
  const renderSlot = (slot, side = 'center') => {
    const item = player.equipment?.[slot]
    const label = slotName(slot)
    return (
      <div className={`doll-slot-row doll-slot-row-${side}`} key={slot}>
        {side === 'right' && <span className="doll-slot-name">{label}</span>}
        <Slot
          as="button"
          type="button"
          className={`doll-slot${item ? ' has-item' : ' empty-slot'}`}
          style={item ? { borderColor: rarityColor(item) } : undefined}
          title={item ? `${item.name} — Click to unequip` : label}
          aria-label={item ? `${label}: ${item.name}. Click to unequip` : `${label}: empty`}
          onClick={() => {
            if (!item || !game) return
            game.player.unequip(slot)
            game.syncStore(true)
            setTip(null)
          }}
          onPointerEnter={(event) => event.pointerType !== 'touch' && item && setTip({ item, anchor: event.currentTarget, hint: 'Click to unequip' })}
          onPointerLeave={() => setTip(null)}
          onFocus={(event) => item && setTip({ item, anchor: event.currentTarget, hint: 'Click to unequip' })}
          onBlur={() => setTip(null)}
          aria-describedby={item && tip?.item === item ? 'item-tooltip' : undefined}
        >
          {item ? <IconTile className="bag-icon">{itemIcon(item)}</IconTile> : <span className="doll-slot-glyph" aria-hidden="true">·</span>}
        </Slot>
        {side === 'left' && <span className="doll-slot-name">{label}</span>}
      </div>
    )
  }

  return (
    <>
      <Panel title="Character" className="character-window" onClose={() => closeWindow('character')}>
        <div className="character-identity">
          <div><strong style={{ color: player.classDef?.color }}>{player.name}</strong><span>Level {player.level} {player.classDef?.name}</span></div>
          <Money value={player.money} />
        </div>
        <div className="paper-doll" aria-label="Equipment paper doll">
          <div className="doll-slot-column doll-slot-column-left">{LEFT_SLOTS.map((slot) => renderSlot(slot, 'left'))}</div>
          <div className="doll-center">
            <div className="doll-silhouette" aria-hidden="true">
              <span className="doll-head" />
              <span className="doll-body" />
              <span className="doll-arm doll-arm-left" />
              <span className="doll-arm doll-arm-right" />
              <span className="doll-leg doll-leg-left" />
              <span className="doll-leg doll-leg-right" />
            </div>
            <div className="weapon-slots" aria-label="Weapons">
              {WEAPON_SLOTS.map((slot) => (
                <div className="weapon-slot-cell" key={slot}>
                  {renderSlot(slot)}
                  <span className="weapon-slot-name">{slotName(slot)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="doll-slot-column doll-slot-column-right">{RIGHT_SLOTS.map((slot) => renderSlot(slot, 'right'))}</div>
        </div>
        <div className="char-stats-grid">
          <StatGroup title="Vitals" rows={[
            ['Health', `${player.hp} / ${player.maxHp}`],
            [player.resourceName, `${player.resource} / ${player.maxResource}`],
            ['Armor', player.armor],
            ['Critical', `${(player.crit * 100).toFixed(1)}%`],
          ]} />
          <StatGroup title="Attributes" rows={[
            ['Strength', stats.str], ['Agility', stats.agi], ['Intellect', stats.int],
            ['Stamina', stats.sta], ['Spirit', stats.spi],
          ]} />
        </div>
      </Panel>
      {tip && <ItemTooltip {...tip} />}
    </>
  )
}
