import { useRef } from 'react'
import { useStore } from './state/store.js'
import { createGame, getGame } from './game/Game.js'
import CharacterSelect from './ui/CharacterSelect.jsx'
import HUD from './ui/HUD.jsx'
import './ui/ui.css'

export default function App() {
  const phase = useStore((s) => s.phase)
  const enteringRef = useRef(false)

  // Create the game exactly once (lazy), then start it. game.start is async
  // (connects to the realm, falls back to solo) and flips phase itself.
  const enterWorld = async (name, cls, save) => {
    if (enteringRef.current) return
    enteringRef.current = true
    try {
      const game = getGame() ?? createGame(document.getElementById('game-canvas'))
      if (!game._started) await game.start(name, cls, save ?? null)
    } finally {
      enteringRef.current = false
    }
  }

  return (
    <div className="app-root">
      {/* The canvas must never unmount after game creation. */}
      <canvas id="game-canvas" />
      {phase === 'character-select' && <CharacterSelect onEnter={enterWorld} />}
      {phase === 'playing' && <HUD />}
    </div>
  )
}
