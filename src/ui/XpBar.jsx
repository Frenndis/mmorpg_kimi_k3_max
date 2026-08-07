import { useStore } from '../state/store.js'
import { Bar } from './primitives.jsx'

export default function XpBar() {
  const player = useStore((s) => s.player)
  if (!player) return null
  return (
    <div className="xp-bar" role="status" aria-label={`Level ${player.level}, ${player.xp} of ${player.xpToNext} experience`} title={`Level ${player.level} — ${player.xp}/${player.xpToNext} XP`}>
      <Bar
        kind="xp"
        value={player.xp}
        max={player.xpToNext}
        text={`Level ${player.level} — ${player.xp}/${player.xpToNext} XP`}
      />
    </div>
  )
}
