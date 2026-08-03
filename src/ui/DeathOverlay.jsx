import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { GameButton } from './primitives.jsx'

export default function DeathOverlay() {
  const dead = useStore((s) => s.player?.dead)
  if (!dead) return null
  return (
    <div className="death-overlay">
      <div className="death-text">You have died.</div>
      <GameButton className="death-release" onClick={() => getGame()?.releaseSpirit()}>
        Release Spirit
      </GameButton>
    </div>
  )
}
