import { useStore } from '../state/store.js'
const BUTTONS = [
  ['character', 'Character', 'C'],
  ['talents', 'Talents', 'N'],
  ['quests', 'Quests', 'L'],
  ['bags', 'Bags', 'B'],
  ['map', 'Map', 'M'],
  ['help', 'Help', 'H'],
]

export default function MenuBar() {
  const windows = useStore((s) => s.windows)
  const toggleWindow = useStore((s) => s.toggleWindow)
  const connected = useStore((s) => s.connected)
  const playerCount = useStore((s) => s.playerCount)

  return (
    <div className="menu-bar">
      <span className="realm-status" role="status" aria-label={connected ? `Realm online, ${playerCount} players` : 'Realm offline, playing solo'} title={connected ? 'Connected to the realm' : 'Playing solo (realm offline)'}>
        <span className={`realm-dot ${connected ? 'online' : 'offline'}`} />
        <span className="realm-count">{playerCount}</span>
      </span>
      {BUTTONS.map(([key, label, bind]) => (
        <button
          type="button"
          key={key}
          className={`menu-button ${windows[key] ? 'active' : ''}`}
          title={`${label} (${bind})`}
          aria-pressed={!!windows[key]}
          onClick={() => toggleWindow(key)}
        >
          <span className="menu-label">{label}</span>
        </button>
      ))}
    </div>
  )
}
