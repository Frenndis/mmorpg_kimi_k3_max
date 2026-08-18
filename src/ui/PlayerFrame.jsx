import { useEffect, useState } from 'react'
import { useStore } from '../state/store.js'
import { AuraTray, Bar, UnitFrame } from './primitives.jsx'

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
  const buffs = (player.buffs || []).filter((buff) => buff.until > now)

  return (
    <UnitFrame kind="player" className="player-frame">
      <div className="portrait" style={{ background: color }}>
        {player.name?.[0]?.toUpperCase() || '?'}
        <span className="portrait-level">{player.level}</span>
      </div>
      <div className="unit-frame-bars">
        <div className="unit-name" style={{ color }}>{player.name}</div>
        <Bar kind="hp" value={player.hp} max={player.maxHp} text={`${player.hp}/${player.maxHp}`} />
        <Bar
          kind={resourceKind}
          value={player.resource}
          max={player.maxResource}
          text={`${player.resource}/${player.maxResource}`}
        />
        {(player.eating || player.drinking) && (
          <div className="eat-drink" role="status" aria-label="Recovery state">
            {player.eating && <span>🍞 Eating…</span>}
            {player.drinking && <span>💧 Drinking…</span>}
          </div>
        )}
      </div>
      <AuraTray buffs={buffs} now={now} />
    </UnitFrame>
  )
}
