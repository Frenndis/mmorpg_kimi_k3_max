import { useStore } from '../state/store.js'
import { CLASSES } from '../game/data/classes.js'
import { Bar } from './primitives.jsx'

export default function TargetFrame() {
  const target = useStore((s) => s.target)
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
        </div>
        {target.dead ? (
          <div className="target-dead">Dead</div>
        ) : (
          <Bar kind="hp" value={target.hp} max={target.maxHp} text={`${target.hp}/${target.maxHp}`} />
        )}
      </div>
    </div>
  )
}
