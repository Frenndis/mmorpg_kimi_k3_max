import { useStore } from '../state/store.js'
import { CLASSES } from '../game/data/classes.js'
import { getGame } from '../game/Game.js'
import { Bar, StatusBadge } from './primitives.jsx'
import { LockOnIcon } from './icons.jsx'

export default function TargetFrame() {
  const target = useStore((s) => s.target)
  const lockOn = useStore((s) => s.lockOn)
  if (!target) return null

  let nameColor = '#e8c46a' // neutral npc / default
  if (target.cls && CLASSES[target.cls]) nameColor = CLASSES[target.cls].color
  else if (target.hostile) nameColor = '#e0483e'

  return (
    <div className="unit-frame target-frame">
      <div className="unit-frame-bars">
        <div className="unit-name" style={{ color: nameColor }}>
          {target.elite && <span className="elite-mark">✦ </span>}
          {target.name} <span className="unit-level">({target.level})</span>
          {lockOn && <StatusBadge tone="cyan" className="lock-on-indicator">LOCKED</StatusBadge>}
        </div>
        {target.dead ? (
          <div className="target-dead">Dead</div>
        ) : (
          <Bar kind="hp" value={target.hp} max={target.maxHp} text={`${target.hp}/${target.maxHp}`} />
        )}
      </div>
      {target.hostile && !target.dead && (
        <button
          type="button"
          className={`lock-on-button${lockOn ? ' active' : ''}`}
          title={lockOn ? 'Release lock-on (Numpad 5)' : 'Lock onto target (Numpad 5)'}
          aria-label={lockOn ? 'Release lock-on' : 'Lock onto target'}
          aria-pressed={lockOn}
          onClick={(e) => { e.stopPropagation(); getGame()?.toggleLockOn() }}
        >
          <LockOnIcon />
        </button>
      )}
    </div>
  )
}
