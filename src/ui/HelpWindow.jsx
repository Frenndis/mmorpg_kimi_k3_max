import { useStore } from '../state/store.js'
import { Keycap, Panel, SectionLabel } from './primitives.jsx'

const CONTROLS = [
  ['W / S', 'Move forward / backpedal'],
  ['A / D', 'Turn left / right'],
  ['Q / E', 'Strafe left / right'],
  ['Left mouse (hold)', 'Look around (character stays put)'],
  ['Right mouse (hold)', 'Steer camera + character (A/D or Q/E strafe)'],
  ['Right mouse (click enemy)', 'Target + auto-attack'],
  ['Right mouse (click NPC)', 'Talk'],
  ['Mouse wheel', 'Zoom camera'],
  ['Space', 'Jump'],
  ['Left mouse / Tab', 'Select enemy (never attacks)'],
  ['F', 'Toggle auto-attack on a live hostile target'],
  ['Numpad 5', 'Toggle explicit target lock-on'],
  ['1 – 0', 'Cast action bar spells'],
  ['G', 'Interact / loot'],
  ['B', 'Toggle bags'],
  ['C', 'Toggle character panel'],
  ['L', 'Toggle quest log'],
  ['N', 'Toggle talents'],
  ['M', 'Toggle world map'],
  ['H', 'Toggle this help'],
  ['Enter', 'Open chat'],
  ['/who, /help', 'Chat commands'],
]

export default function HelpWindow() {
  const open = useStore((s) => s.windows.help)
  const closeWindow = useStore((s) => s.closeWindow)
  if (!open) return null
  return (
    <Panel title="Help — Controls" className="help-window" onClose={() => closeWindow('help')}>
      <SectionLabel className="help-section-label">Field controls</SectionLabel>
      {CONTROLS.map(([key, desc]) => (
        <div className="help-row" key={key}>
          <Keycap className="help-key">{key}</Keycap>
          <span className="help-desc">{desc}</span>
        </div>
      ))}
    </Panel>
  )
}
