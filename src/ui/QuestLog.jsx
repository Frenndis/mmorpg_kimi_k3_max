import { useStore } from '../state/store.js'
import { QUESTS } from '../game/data/quests.js'
import { isQuestComplete } from '../game/data/quests.js'
import { Panel } from './primitives.jsx'

export default function QuestLog() {
  const open = useStore((s) => s.windows.quests)
  const quests = useStore((s) => s.quests) || {}
  const closeWindow = useStore((s) => s.closeWindow)
  if (!open) return null

  const active = []
  const completed = []
  for (const [qid, st] of Object.entries(quests)) {
    const q = QUESTS[qid]
    if (!q) continue
    if (st.status === 'completed') completed.push([qid, st, q])
    else active.push([qid, st, q])
  }

  return (
    <Panel title="Quest Log" className="quest-log" onClose={() => closeWindow('quests')}>
      {active.length === 0 && completed.length === 0 && (
        <div className="dialog-none">You have no quests. Seek out the folk of Dawnshire Abbey.</div>
      )}
      {active.map(([qid, st, q]) => {
        const done = isQuestComplete(st, q)
        return (
          <div key={qid} className={`quest-entry ${done ? 'quest-ready' : ''}`}>
            <div className="quest-name">{q.name}{done ? ' (Complete)' : ''}</div>
            <div className="quest-text-small">{q.text}</div>
            <ul className="quest-objectives">
              {q.objectives.map((o, i) => {
                const cur = Math.min(st.progress?.[i] || 0, o.count)
                const full = cur >= o.count
                return (
                  <li key={i} className={full ? 'obj-done' : 'obj-open'}>
                    {cur}/{o.count} {o.label}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      {completed.length > 0 && <div className="quest-section">Completed</div>}
      {completed.map(([qid, , q]) => (
        <div key={qid} className="quest-entry quest-completed">
          <div className="quest-name">{q.name}</div>
        </div>
      ))}
    </Panel>
  )
}
