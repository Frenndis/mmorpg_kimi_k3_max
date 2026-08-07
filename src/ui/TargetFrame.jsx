import { useStore } from '../state/store.js'
import { CLASSES } from '../game/data/classes.js'
import { getGame } from '../game/Game.js'
import { Bar, IconButton, StatusBadge, UnitFrame, UnitIdentity } from './primitives.jsx'
import { LockOnIcon } from './icons.jsx'

export default function TargetFrame() {
  const target = useStore((s) => s.target)
  const lockOn = useStore((s) => s.lockOn)
  if (!target) return null

  const reaction = target.reaction || (target.hostile ? 'hostile' : 'friendly')
  const hpAvailable = Number.isFinite(target.hp) && Number.isFinite(target.maxHp) && target.maxHp > 0
  const hpPct = Number.isFinite(target.hpPct)
    ? Math.max(0, Math.min(1, target.hpPct))
    : hpAvailable ? Math.max(0, Math.min(1, target.hp / target.maxHp)) : null
  const classLabel = target.cls && CLASSES[target.cls]?.name
  const locked = lockOn && target.lockable

  return (
    <UnitFrame kind={target.kind || 'unit'} className={`target-frame target-reaction-${reaction}`}>
      <div className="unit-frame-bars">
        <UnitIdentity
          name={target.name}
          level={target.level}
          kind={target.kind || 'unit'}
          reaction={reaction}
          elite={target.elite}
          classLabel={classLabel}
          nameColor={reaction === 'friendly' && target.cls ? CLASSES[target.cls]?.color : undefined}
          status={locked && <StatusBadge tone="cyan" className="lock-on-indicator">Locked</StatusBadge>}
        />
        {target.dead ? (
          <div className="target-dead" role="status">Dead</div>
        ) : hpAvailable ? (
          <div className="target-health">
            <Bar kind="hp" value={target.hp} max={target.maxHp} text={`${target.hp}/${target.maxHp}`} />
            <span className="target-hp-percent">{Math.round((hpPct ?? 0) * 100)}%</span>
          </div>
        ) : (
          <div className="target-health-unavailable" role="status">Health unavailable</div>
        )}
      </div>
      {target.lockable && !target.dead && (
        <IconButton
          className={`lock-on-button${lockOn ? ' active' : ''}`}
          title={lockOn ? 'Release lock-on (Numpad 5)' : 'Lock onto target (Numpad 5)'}
          aria-label={lockOn ? 'Release lock-on' : 'Lock onto target'}
          aria-pressed={!!locked}
          onClick={(e) => { e.stopPropagation(); getGame()?.toggleLockOn() }}
        >
          <LockOnIcon />
        </IconButton>
      )}
    </UnitFrame>
  )
}
