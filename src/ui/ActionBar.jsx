import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { SPELLS } from '../game/data/classes.js'
import { Keycap, Slot, TooltipLayer } from './primitives.jsx'

const KEYBINDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
const GCD_MS = 1500

// Rich spell tooltip: cost, cast time, cooldown, range, description, and
// damage/heal numbers computed from the player's CURRENT stats.
// Rendered INSIDE the hovered slot (position:absolute above it) — a fixed
// position would resolve against .hud-bottom-center's transform, not the viewport.
function SpellTooltip({ spell, player, game, anchor }) {
  const p = game?.player
  const cost = p ? p.spellCost(spell) : spell.cost || 0
  const castTime = p ? p.spellCastTime(spell) : spell.castTime || 0
  const resourceName = player.resourceName || 'Mana'

  const lines = []
  if (spell.damage) {
    // MMO-style (WoW/SWTOR): the computed hit range from CURRENT stats is
    // the primary line; weapon-% stays as flavor in the description below.
    const [lo, hi] = p ? p.spellDamageRange(spell) : [0, 0]
    const school = spell.damage.school
    const schoolName = school === 'physical' ? 'Physical' : school[0].toUpperCase() + school.slice(1)
    lines.push(`${lo}–${hi} ${schoolName} damage`)
  }
  if (spell.dot) {
    const ticks = spell.dot.ticks
    const dotTotal = spell.dot.mult
      ? Math.round((p?.swingDamageMean() || 0) * spell.dot.mult)
      : Math.round(spell.dot.base + (spell.dot.intScale || 0) * (p?.stats.int || 0))
    const perTick = Math.max(1, Math.round(dotTotal / ticks))
    lines.push(`${perTick} damage every ${spell.dot.interval} sec for ${ticks * spell.dot.interval} sec (~${dotTotal} total)`)
  }
  if (spell.heal && p) lines.push(`Heals ~${Math.round(p.spellHealAmount(spell))}`)
  if (spell.hot && p) lines.push(`Heals ~${Math.round(p.spellHealAmount(spell))} over ${spell.hot.ticks * spell.hot.interval}s`)
  if (spell.shield && p) lines.push(`Absorbs ~${Math.round(p.spellHealAmount(spell))} damage`)
  if (spell.charge) lines.push(`Charge to the target, stun ${spell.stun}s`)
  if (spell.root) lines.push(`Roots enemies for ${spell.root}s`)
  if (spell.blink) lines.push(`Teleport ${spell.blink}y forward`)
  if (spell.buff) lines.push(`-${Math.round((1 - spell.buff.mult) * 100)}% damage taken for ${spell.buff.duration}s`)

  return (
    <TooltipLayer anchor={anchor} placement="top" id="spell-tooltip" className="spell-tooltip">
      <div className="spell-tt-head">
        <span className="spell-tt-icon">{spell.icon}</span>
        <span className="spell-tt-name">{spell.name}</span>
      </div>
      <div className="spell-tt-meta">
        {cost > 0 && <span>{cost} {resourceName}</span>}
        <span>{castTime > 0 ? `${castTime.toFixed(1)} sec cast` : 'Instant'}</span>
        {spell.cooldown > 0 && <span>{spell.cooldown} sec cooldown</span>}
        {spell.range > 0 && <span>{spell.range <= 3 ? 'Melee range' : `${spell.range} yd range`}</span>}
      </div>
      {lines.map((l, i) => <div key={i} className="spell-tt-effect">{l}</div>)}
      <div className="spell-tt-desc">{spell.desc}</div>
    </TooltipLayer>
  )
}

export default function ActionBar() {
  const player = useStore((s) => s.player)
  const cooldowns = useStore((s) => s.cooldowns)
  const gcdUntil = useStore((s) => s.gcdUntil)
  const [now, setNow] = useState(() => performance.now())
  const [tip, setTip] = useState(null) // { spell, anchor } currently hovered
  const wasActive = useRef(false)

  // Tick ~10Hz while any cooldown/GCD is active so sweeps animate. Also fire
  // one final tick on the active→inactive transition — otherwise the last
  // stored `now` (from the tick just before expiry) stays < gcdUntil/readyAt
  // forever once we stop ticking, freezing a dark sweep wedge on the slot.
  useEffect(() => {
    const id = setInterval(() => {
      const t = performance.now()
      const s = useStore.getState()
      const active = t < s.gcdUntil || Object.values(s.cooldowns).some((ready) => ready > t)
      if (active || wasActive.current) setNow(t)
      wasActive.current = active
    }, 100)
    return () => clearInterval(id)
  }, [])

  if (!player) return null
  const game = getGame()
  const gcdActive = now < gcdUntil
  const gcdPct = gcdActive ? Math.min(100, ((gcdUntil - now) / GCD_MS) * 100) : 0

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
        const showGcd = gcdActive && !onCd && spell && known
        const cls = [
          'action-slot',
          !spell ? 'empty' : '',
          spell && !known ? 'unknown' : '',
          noResource ? 'no-resource' : '',
        ].join(' ')
        return (
          <Slot
            as="button"
            type="button"
            key={i}
            className={cls}
            onMouseEnter={(e) => spell && known && setTip({ spell, anchor: e.currentTarget })}
            onMouseLeave={() => setTip(null)}
            onFocus={(e) => spell && known && setTip({ spell, anchor: e.currentTarget })}
            onBlur={() => setTip(null)}
            aria-label={spell ? `${spell.name}, key ${KEYBINDS[i]}${noResource ? ', insufficient resource' : ''}` : `Empty action slot ${KEYBINDS[i]}`}
            aria-describedby={tip?.spell === spell ? 'spell-tooltip' : undefined}
            onClick={() => {
              if (spellId && known) game?.castSlot(i)
            }}
          >
            <Keycap className="slot-key">{KEYBINDS[i]}</Keycap>
            {spell && <span className="slot-icon">{spell.icon}</span>}
            {onCd && (
              <span
                className="cd-overlay"
                style={{ background: `conic-gradient(color-mix(in srgb, var(--color-charcoal-950) 78%, transparent) ${cdPct}%, transparent ${cdPct}%)` }}
              >
                <span className="cd-text">{cdSecs}</span>
              </span>
            )}
            {showGcd && (
              <span
                className="gcd-overlay"
                style={{ background: `conic-gradient(color-mix(in srgb, var(--color-charcoal-950) 75%, transparent) ${gcdPct}%, transparent ${gcdPct}%)` }}
              />
            )}
            {tip?.spell === spell && <SpellTooltip spell={spell} player={player} game={game} anchor={tip.anchor} />}
          </Slot>
        )
      })}
      <div className={`autoattack-flag ${game?.autoAttack ? 'on' : ''}`} title="Auto-attack (F)" role="status" aria-label={`Auto-attack ${game?.autoAttack ? 'active' : 'inactive'}`}>
        F
      </div>
    </div>
  )
}
