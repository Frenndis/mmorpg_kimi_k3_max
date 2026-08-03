import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Panel, GameButton } from './primitives.jsx'
import { itemIcon, rarityColor } from './util.js'

export default function LootWindow() {
  const loot = useStore((s) => s.loot)
  if (!loot) return null
  const game = getGame()
  return (
    <Panel title="Loot" className="loot-window" onClose={() => useStore.setState({ loot: null })}>
      {loot.items.map((item, i) => (
        <button type="button" key={`${item.uid}-${i}`} className="loot-row" onClick={() => game?.takeLoot(i)}>
          <span className="loot-icon">{itemIcon(item)}</span>
          <span className="loot-name" style={{ color: rarityColor(item) }}>
            {item.name}
            {item.count > 1 ? ` x${item.count}` : ''}
          </span>
        </button>
      ))}
      <GameButton className="loot-all" onClick={() => game?.takeAllLoot()}>Loot All</GameButton>
    </Panel>
  )
}
