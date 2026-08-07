import { useEffect, useState } from 'react'
import { useStore } from '../state/store.js'
import { Bar, IconTile } from './primitives.jsx'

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
  const buffs = (player.buffs || []).filter((b) => b.until > now)

  return (
    <div className="unit-frame player-frame">
      <div className="portrait" style={{ background: color }}>
        {player.name?.[0]?.toUpperCase() || '?'}
        <span className="portrait-level">{player.level}</span>
      </div>
      <div className="unit-frame-bars">
        <div className="unit-name">{player.name}</div>
        <div className="unit-meter"><span className="meter-label">HP</span><Bar kind="hp" value={player.hp} max={player.maxHp} text={`${player.hp}/${player.maxHp}`} /></div>
        <div className="unit-meter"><span className="meter-label">{player.resourceName}</span><Bar
          kind={resourceKind}
          value={player.resource}
          max={player.maxResource}
          text={`${player.resource}/${player.maxResource}`}
        /></div>
        {(player.eating || player.drinking) && (
          <div className="eat-drink">
            {player.eating && <span>🍞 Eating…</span>}
            {player.drinking && <span>💧 Drinking…</span>}
          </div>
        )}
        {buffs.length > 0 && (
          <div className="buff-row">
            {buffs.map((b) => (
              <IconTile key={b.id} className="buff-icon" label={b.name}>
                {b.icon}
                <span className="buff-time">{Math.ceil((b.until - now) / 1000)}</span>
              </IconTile>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
