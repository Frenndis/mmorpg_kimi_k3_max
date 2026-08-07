import { useEffect, useState } from 'react'
import { useStore } from '../state/store.js'
import { AuraTray, Bar, UnitFrame, UnitIdentity } from './primitives.jsx'

export default function PlayerFrame() {
  const player = useStore((s) => s.player)
  const [, setTick] = useState(0)

  // Tick so buff remaining-time labels count down.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 500)
    return () => clearInterval(id)
  }, [])

  if (!player) return null
  const now = performance.now()
  const color = player.classDef?.color || '#fff'
  const resourceKind = player.classDef?.resource === 'rage' ? 'rage' : 'mana'
  const buffs = player.buffs || []

  return (
    <UnitFrame kind="player" className="player-frame">
      <div className="portrait" style={{ background: color }}>
        {player.name?.[0]?.toUpperCase() || '?'}
        <span className="portrait-level">{player.level}</span>
      </div>
      <div className="unit-frame-bars">
        <UnitIdentity
          name={player.name}
          level={player.level}
          kind="player"
          reaction="friendly"
          classLabel={player.classDef?.name}
          nameColor={color}
        />
        <div className="unit-meter"><span className="meter-label">HP</span><Bar kind="hp" value={player.hp} max={player.maxHp} text={`${player.hp}/${player.maxHp}`} /></div>
        <div className="unit-meter"><span className="meter-label">{player.resourceName}</span><Bar
          kind={resourceKind}
          value={player.resource}
          max={player.maxResource}
          text={`${player.resource}/${player.maxResource}`}
        /></div>
        {(player.eating || player.drinking) && (
          <div className="unit-status-tray eat-drink" role="status" aria-label="Recovery state">
            {player.eating && <span>🍞 Eating…</span>}
            {player.drinking && <span>💧 Drinking…</span>}
          </div>
        )}
        <AuraTray buffs={buffs} now={now} />
      </div>
    </UnitFrame>
  )
}
