// Compact field tracker. It yields the interaction rail whenever a dialog is
// open so the two surfaces never compete for the same right-side read area.
import { useStore } from '../state/store.js'
import { QUESTS } from '../game/data/quests.js'

const MAX_QUESTS = 4
const MAX_OBJECTIVES = 3

export default function QuestTracker() {
  const quests = useStore((s) => s.quests)
  const dialog = useStore((s) => s.dialog)
  const active = Object.entries(quests || {}).filter(([, state]) => state.status === 'active')
  if (dialog || !active.length) return null

  return (
    <aside className="quest-tracker" aria-label="Quest tracker">
      <div className="quest-tracker-title">Tracked quests</div>
      {active.slice(0, MAX_QUESTS).map(([qid, state]) => {
        const quest = QUESTS[qid]
        if (!quest) return null
        const objectives = quest.objectives.slice(0, MAX_OBJECTIVES)
        const hiddenObjectives = Math.max(0, quest.objectives.length - objectives.length)
        return (
          <section key={qid} className="quest-tracker-quest" aria-label={quest.name}>
            <div className="quest-tracker-name" title={quest.name}>{quest.name}</div>
            {objectives.map((objective, index) => {
              const progress = Math.min(state.progress?.[index] || 0, objective.count)
              const done = progress >= objective.count
              return (
                <div
                  key={`${qid}-${index}`}
                  className={`quest-tracker-obj ${done ? 'done' : ''}`}
                  title={`${objective.label} ${progress}/${objective.count}`}
                >
                  <span className="qt-state" aria-hidden="true">{done ? '✓' : '○'}</span>
                  <span className="qt-label">{objective.label}</span>
                  <span className="qt-dim">{progress}/{objective.count}</span>
                </div>
              )
            })}
            {hiddenObjectives > 0 && <div className="quest-tracker-more">+{hiddenObjectives} more objective{hiddenObjectives === 1 ? '' : 's'}</div>}
          </section>
        )
      })}
      {active.length > MAX_QUESTS && <div className="quest-tracker-more">+{active.length - MAX_QUESTS} more quests</div>}
    </aside>
  )
}
