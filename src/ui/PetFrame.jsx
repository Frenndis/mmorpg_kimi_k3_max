// WoW-style pet frame: sits under the player frame for any active companion.
// Shows the pet's health and the two commands (Attack / Follow).
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Bar, UnitFrame } from './primitives.jsx'

const PET_STATES = {
  following: { label: 'Following', icon: '↝' },
  passive: { label: 'Passive', icon: '◌' },
  attacking: { label: 'Attacking', icon: '⚔' },
  reviving: { label: 'Reviving', icon: '✦' },
}

export default function PetFrame() {
  const pet = useStore((s) => s.pet)
  if (!pet) return null
  const game = getGame()
  const state = PET_STATES[pet.petState] || PET_STATES.following
  const stateId = pet.petState || 'following'
  const attackActive = stateId === 'attacking'
  const followActive = stateId === 'following' || stateId === 'passive'

  return (
    <UnitFrame kind="pet" className={`pet-frame pet-state-${stateId}`}>
      <div className="unit-frame-bars pet-frame-bars">
        <div className="pet-heading">
          <span className="unit-name">{pet.name} <span className="unit-level">Lv {pet.level}</span></span>
          <span className={`pet-state pet-state-${stateId}`} title={state.label} aria-label={state.label}>{state.icon}</span>
        </div>
        <Bar kind="hp" value={pet.hp} max={pet.maxHp} text={`${Math.round(pet.hp)}/${Math.round(pet.maxHp)}`} />
        <div className="pet-commands">
          <button
            type="button"
            className={`pet-cmd pet-command-attack${attackActive ? ' active' : ''}`}
            onClick={() => game?.petAttack()}
            title="Send your pet at your current target"
            aria-label="Attack with pet"
            aria-pressed={attackActive}
            disabled={pet.dead}
          >
            <span aria-hidden="true">⚔</span>
          </button>
          <button
            type="button"
            className={`pet-cmd pet-command-follow${followActive ? ' active' : ''}`}
            onClick={() => game?.petFollow()}
            title="Recall your pet; it stays passive until ordered to attack"
            aria-label="Follow with pet"
            aria-pressed={followActive}
            disabled={pet.dead}
          >
            <span aria-hidden="true">↩</span>
          </button>
        </div>
      </div>
    </UnitFrame>
  )
}
