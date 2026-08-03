import { useEffect, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { SPELLS } from '../game/data/classes.js'

const KEYBINDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']

export default function ActionBar() {
  const player = useStore((s) => s.player)
  const cooldowns = useStore((s) => s.cooldowns)
  const gcdUntil = useStore((s) => s.gcdUntil)
  const [now, setNow] = useState(() => performance.now())

  // Tick ~10Hz while any cooldown/GCD is active so sweeps animate.
  useEffect(() => {
    const id = setInterval(() => {
      const t = performance.now()
      const s = useStore.getState()
      const active = t < s.gcdUntil || Object.values(s.cooldowns).some((ready) => ready > t)
      if (active) setNow(t)
    }, 100)
    return () => clearInterval(id)
  }, [])

  if (!player) return null
  const game = getGame()
  const gcdActive = now < gcdUntil

  return (
    <div className="action-bar">
      {(player.actionBar || []).map((spellId, i) => {
        const spell = spellId ? SPELLS[spellId] : null
        const known = spellId && (player.spells || []).includes(spellId)
        const readyAt = spellId ? cooldowns[spellId] || 0 : 0
        const onCd = spell && readyAt > now
        const cdTotal = spell ? (spell.cooldown || 0) * 1000 : 0
        const cdPct = onCd && cdTotal > 0 ? ((readyAt - now) / cdTotal) * 100 : 0
        const cdSecs = onCd ? Math.ceil((readyAt - now) / 1000) : 0
        const noResource = spell && known && (spell.cost || 0) > player.resource
        const cls = [
          'action-slot',
          !spell ? 'empty' : '',
          spell && !known ? 'unknown' : '',
          noResource ? 'no-resource' : '',
          gcdActive && !onCd ? 'gcd' : '',
        ].join(' ')
        return (
          <button
            type="button"
            key={i}
            className={cls}
            title={spell ? `${spell.name}${spell.desc ? `\n${spell.desc}` : ''}` : ''}
            onClick={() => {
              if (spellId && known) game?.player.startCast(spellId)
            }}
          >
            <span className="slot-key">{KEYBINDS[i]}</span>
            {spell && <span className="slot-icon">{spell.icon}</span>}
            {onCd && (
              <span
                className="cd-overlay"
                style={{ background: `conic-gradient(rgba(0,0,0,0.78) ${cdPct}%, transparent ${cdPct}%)` }}
              >
                <span className="cd-text">{cdSecs}</span>
              </span>
            )}
          </button>
        )
      })}
      <div className={`autoattack-flag ${game?.autoAttack ? 'on' : ''}`} title="Auto-attack (F)">
        F
      </div>
    </div>
  )
}
