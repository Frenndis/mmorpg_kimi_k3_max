import { useStore } from '../state/store.js'
import { CLASSES } from '../game/data/classes.js'
import { getGame } from '../game/Game.js'
import { Bar, UnitFrame } from './primitives.jsx'

export default function TargetFrame() {
  const target = useStore((s) => s.target)
  const lockOn = useStore((s) => s.lockOn)
  if (!target) return null

  const reaction = target.reaction || (target.hostile ? 'hostile' : 'neutral')
  const hpAvailable = Number.isFinite(target.hp) && Number.isFinite(target.maxHp) && target.maxHp > 0
  let nameColor = '#d1bd87'
  if (target.cls && CLASSES[target.cls]) nameColor = CLASSES[target.cls].color
  else if (reaction === 'hostile') nameColor = '#d76a5f'
  const locked = lockOn && target.lockable

  return (
    <UnitFrame kind={target.kind || 'unit'} className={`target-frame target-reaction-${reaction}`}>
      <div className="unit-frame-bars">
        <div className="unit-name target-name" style={{ color: nameColor }}>
          {target.elite && <span className="elite-mark">✦ </span>}
          {target.name} <span className="unit-level">Lv {target.level}</span>
          {locked && <span className="lock-on-indicator">Locked</span>}
        </div>
        {target.dead ? (
          <div className="target-dead" role="status">Dead</div>
        ) : hpAvailable ? (
          <Bar kind="hp" value={target.hp} max={target.maxHp} text={`${target.hp}/${target.maxHp}`} />
        ) : (
          <div className="target-health-unavailable" role="status">Health unavailable</div>
        )}
      </div>
      {target.lockable && !target.dead && (
        <button
          type="button"
          className={`lock-on-button${lockOn ? ' active' : ''}`}
          title={lockOn ? 'Release lock-on (Numpad 5)' : 'Lock onto target (Numpad 5)'}
          aria-label={lockOn ? 'Release lock-on' : 'Lock onto target'}
          aria-pressed={!!locked}
          onClick={(e) => { e.stopPropagation(); getGame()?.toggleLockOn() }}
        >
          ◎
        </button>
      )}
    </UnitFrame>
  )
}
