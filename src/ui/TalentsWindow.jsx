import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { TALENTS } from '../game/data/classes.js'
import { Panel, SectionLabel, StatusBadge } from './primitives.jsx'

const TIER_NAMES = { 1: 'Tier I', 2: 'Tier II', 3: 'Tier III' }

export default function TalentsWindow() {
  const open = useStore((s) => s.windows.talents)
  const player = useStore((s) => s.player)
  const closeWindow = useStore((s) => s.closeWindow)
  if (!open || !player) return null
  const game = getGame()
  const talents = TALENTS[player.cls] || []
  const tiers = [1, 2, 3].map((t) => talents.filter((x) => x.tier === t))

  return (
    <Panel title="Talents" className="talents-window" onClose={() => closeWindow('talents')}>
      {player.level < 10 ? (
        <div className="talents-locked">Unlocks at level 10</div>
      ) : (
        <div className="talents-points">Talent Points: {player.talentPoints}</div>
      )}
      {tiers.map((row, i) => {
        const tier = i + 1
        const hasPreviousTier = tier === 1 || player.talents.some((id) => talents.find((talent) => talent.id === id)?.tier === tier - 1)
        return (
        <div className={`talent-tier talent-tier-${tier}`} key={tier}>
          <div className="talent-tier-heading">
            <SectionLabel className="talent-tier-name">{TIER_NAMES[tier]}</SectionLabel>
            <StatusBadge tone={player.level < 10 ? 'locked' : hasPreviousTier || tier === 1 ? 'available' : 'locked'}>
              {player.level < 10 ? 'Locked' : tier === 1 || hasPreviousTier ? 'Open' : 'Requires prior tier'}
            </StatusBadge>
          </div>
          <div className="talent-row">
            {row.map((t) => {
              const learned = player.talents.includes(t.id)
              const canLearn = !learned && player.talentPoints > 0 && player.level >= 10 && hasPreviousTier
              const state = learned ? 'Learned' : player.level < 10 ? 'Unlocks at level 10' : !hasPreviousTier ? `Requires ${TIER_NAMES[tier - 1]}` : player.talentPoints > 0 ? 'Available' : 'No points'
              return (
                <button
                  type="button"
                  key={t.id}
                  className={`talent-box ${learned ? 'learned' : ''} ${canLearn ? 'available' : ''}`}
                  disabled={!canLearn}
                  aria-label={`${t.name}: ${state}. ${t.desc}`}
                  onClick={() => game?.spendTalent(t.id)}
                >
                  <div className="talent-name">{t.name}</div>
                  <div className="talent-desc">{t.desc}</div>
                  <div className="talent-state">{state}</div>
                </button>
              )
            })}
          </div>
        </div>
        )
      })}
    </Panel>
  )
}
