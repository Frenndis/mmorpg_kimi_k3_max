// WoW-style pet frame: sits under the player frame for any active companion.
// Shows the pet's health and the two commands (Attack / Follow).
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Bar, IconButton, UnitFrame, UnitIdentity } from './primitives.jsx'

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
        <UnitIdentity
          name={pet.name}
          level={pet.level}
          kind="pet"
          reaction="friendly"
          status={<span className={`pet-state pet-state-${stateId}`}><span className="pet-state-icon" aria-hidden="true">{state.icon}</span>{state.label}</span>}
        />
        <div className="unit-meter"><span className="meter-label">HP</span><Bar kind="hp" value={pet.hp} max={pet.maxHp} text={`${Math.round(pet.hp)}/${Math.round(pet.maxHp)}`} /></div>
        <div className="pet-commands">
          <IconButton
            className={`pet-cmd pet-command-attack${attackActive ? ' active' : ''}`}
            onClick={() => game?.petAttack()}
            title="Send your pet at your current target"
            label="Attack with pet"
            aria-pressed={attackActive}
            disabled={pet.dead}
          >
            <span className="pet-cmd-icon" aria-hidden="true">⚔</span><span>Attack</span>
          </IconButton>
          <IconButton
            className={`pet-cmd pet-command-follow${followActive ? ' active' : ''}`}
            onClick={() => game?.petFollow()}
            title="Recall your pet; it stays passive until ordered to attack"
            label="Follow with pet"
            aria-pressed={followActive}
            disabled={pet.dead}
          >
            <span className="pet-cmd-icon" aria-hidden="true">↩</span><span>Follow</span>
          </IconButton>
        </div>
      </div>
    </UnitFrame>
  )
}
