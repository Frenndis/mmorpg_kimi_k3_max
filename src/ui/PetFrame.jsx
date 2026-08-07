// WoW-style pet frame: sits under the player frame for any active companion.
// Shows the pet's health and the two commands (Attack / Follow).
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Bar, GameButton } from './primitives.jsx'

export default function PetFrame() {
  const pet = useStore((s) => s.pet)
  if (!pet) return null
  const game = getGame()

  return (
    <div className="unit-frame pet-frame">
      <div className="unit-frame-bars pet-frame-bars">
        <div className="unit-name">
          {pet.name} <span className="unit-level">Lv {pet.level}</span>
          {pet.dead ? <span className="pet-state"> — reviving…</span>
            : pet.passive ? <span className="pet-state"> — following</span> : null}
        </div>
        <div className="unit-meter"><span className="meter-label">HP</span><Bar kind="hp" value={pet.hp} max={pet.maxHp} text={`${pet.hp}/${pet.maxHp}`} /></div>
        <div className="pet-commands">
          <GameButton className="pet-cmd" onClick={() => game?.petAttack()} title="Send your pet at your current target">Attack</GameButton>
          <GameButton className="pet-cmd" onClick={() => game?.petFollow()} title="Recall your pet; it stays passive until ordered to attack">Follow</GameButton>
        </div>
      </div>
    </div>
  )
}
