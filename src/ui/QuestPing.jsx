// Center-screen quest progress indicator: "Vale Wolf Pelt: 2/6".
// Pings are queued + expired by the sim (Game.questPing); this component is a
// pure renderer — no local timers, so rapid sequences can't strand entries.

import { useStore } from '../state/store.js'

export default function QuestPing() {
  const pings = useStore((s) => s.questPings)
  if (!pings.length) return null
  return (
    <div className="quest-pings" aria-live="polite" aria-atomic="false">
      {pings.map((p) => (
        <div key={p.id} className="quest-ping" role="status">{p.text}</div>
      ))}
    </div>
  )
}
