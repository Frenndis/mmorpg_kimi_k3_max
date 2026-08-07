import { useStore } from '../state/store.js'
import { BagIcon, CharacterIcon, HelpIcon, MapIcon, QuestIcon, TalentIcon } from './icons.jsx'
import { Keycap } from './primitives.jsx'

const BUTTONS = [
  ['character', 'Character', 'C', CharacterIcon],
  ['talents', 'Talents', 'N', TalentIcon],
  ['quests', 'Quests', 'L', QuestIcon],
  ['bags', 'Bags', 'B', BagIcon],
  ['map', 'Map', 'M', MapIcon],
  ['help', 'Help', 'H', HelpIcon],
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
      {BUTTONS.map(([key, label, bind, Icon]) => (
        <button
          type="button"
          key={key}
          className={`menu-button ${windows[key] ? 'active' : ''}`}
          title={`${label} (${bind})`}
          aria-pressed={!!windows[key]}
          onClick={() => toggleWindow(key)}
        >
          <Icon className="menu-icon" />
          <span className="menu-label">{label}</span>
          <Keycap className="menu-key">{bind}</Keycap>
        </button>
      ))}
    </div>
  )
}
