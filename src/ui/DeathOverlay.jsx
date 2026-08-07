import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { GameButton } from './primitives.jsx'

export default function DeathOverlay() {
  const dead = useStore((s) => s.player?.dead)
  if (!dead) return null
  return (
    <div className="death-overlay" role="dialog" aria-modal="true" aria-labelledby="death-title">
      <div className="death-kicker">FIELD STATUS · CRITICAL</div>
      <div className="death-text" id="death-title">You have died.</div>
      <GameButton className="death-release" onClick={() => getGame()?.releaseSpirit()}>
        Release Spirit
      </GameButton>
    </div>
  )
}
