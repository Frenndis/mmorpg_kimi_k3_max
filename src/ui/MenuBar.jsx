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
      <span
        className={`realm-dot ${connected ? 'online' : 'offline'}`}
        title={connected ? 'Connected to the realm' : 'Playing solo (realm offline)'}
      />
      <span className="realm-count" title="Players online">{playerCount}</span>
      {BUTTONS.map(([key, label, bind]) => (
        <button
          type="button"
          key={key}
          className={`menu-button ${windows[key] ? 'active' : ''}`}
          title={`${label} (${bind})`}
          onClick={() => toggleWindow(key)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
