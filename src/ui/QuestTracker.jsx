// Quest tracker: persistent objective list on the right side of the HUD,
// classic-style. Updates live from store.quests.

import { useStore } from '../state/store.js'
import { QUESTS } from '../game/data/quests.js'

export default function QuestTracker() {
  const quests = useStore((s) => s.quests)
  const active = Object.entries(quests || {}).filter(([, st]) => st.status === 'active')
  if (!active.length) return null

  return (
    <div className="quest-tracker">
      <div className="quest-tracker-title">Quests</div>
      {active.map(([qid, st]) => {
        const q = QUESTS[qid]
        if (!q) return null
        return (
          <div key={qid} className="quest-tracker-quest">
            <div className="quest-tracker-name">{q.name}</div>
            {q.objectives.map((o, i) => {
              const prog = Math.min(st.progress[i] || 0, o.count)
              const done = prog >= o.count
              return (
                <div key={i} className={`quest-tracker-obj ${done ? 'done' : ''}`}>
                  - {o.label} <span className="qt-dim">{prog}/{o.count}</span>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
