import { useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { Panel, GameButton, SectionLabel } from './primitives.jsx'
import { itemIcon, rarityColor } from './util.js'

const VIEWPORT_MARGIN = 8
// WoW opens the loot window with the cursor over the first row, not the
// window's corner — nudge up/left a touch so the pointer lands there.
const CURSOR_OFFSET_X = -14
const CURSOR_OFFSET_Y = -10

export default function LootWindow() {
  const loot = useStore((s) => s.loot)
  const panelRef = useRef(null)
  const [pos, setPos] = useState(null)
  const hasCursor = !!loot && loot.x != null && loot.y != null

  // Measure the panel once it has real content, clamp to the viewport, and
  // freeze there — this deliberately does NOT track the mouse afterward, so
  // the window stays put while it's open (matches takeLoot() preserving x/y
  // across partial-loot updates in Game.js).
  useLayoutEffect(() => {
    if (!hasCursor) { setPos(null); return; }
    const el = panelRef.current;
    const w = el?.offsetWidth || 240;
    const h = el?.offsetHeight || 160;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(loot.x + CURSOR_OFFSET_X, window.innerWidth - w - VIEWPORT_MARGIN));
    const top = Math.max(VIEWPORT_MARGIN, Math.min(loot.y + CURSOR_OFFSET_Y, window.innerHeight - h - VIEWPORT_MARGIN));
    setPos({ left, top });
  }, [hasCursor, loot?.x, loot?.y]);

  if (!loot) return null
  const game = getGame()
  return (
    <Panel
      ref={panelRef}
      title="Loot"
      className={`loot-window${hasCursor ? ' loot-window-cursor' : ''}`}
      style={hasCursor && pos ? { left: pos.left, top: pos.top } : undefined}
      onClose={() => useStore.setState({ loot: null })}
    >
      <SectionLabel className="loot-section-label">Recovered items</SectionLabel>
      {loot.items.map((item, i) => (
        <button type="button" key={`${item.uid}-${i}`} className="loot-row" aria-label={`Loot ${item.name}${item.count > 1 ? `, ${item.count} items` : ''}`} onClick={() => game?.takeLoot(i)}>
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
