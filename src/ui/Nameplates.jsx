import { useEffect, useRef, useState } from 'react'
import { getGame } from '../game/Game.js'
import { CLASSES } from '../game/data/classes.js'

// Nameplate positions and dynamic emphasis are deliberately kept out of
// React's render loop. React rebuilds only when the entity id set changes;
// requestAnimationFrame mutates transforms, HP, target/aggro state, and NPC
// quest markers directly on the already-mounted nodes.
export default function Nameplates() {
  const [plates, setPlates] = useState([])
  const rootRefs = useRef({})
  const hpRefs = useRef({})
  const markerRefs = useRef({})
  const lastKeyRef = useRef('')

  useEffect(() => {
    let raf
    const loop = () => {
      const game = getGame()
      const list = game ? game.getNameplates() : []

      // The list is small and the key is only used to detect spawn/despawn;
      // values that change every frame never enter React state.
      const key = list.map((n) => n.id).sort().join('|')
      if (key !== lastKeyRef.current) {
        lastKeyRef.current = key
        setPlates(list.map(({ id, name, level, kind, elite, cls, reaction, role }) => ({
          id, name, level, kind, elite, cls, reaction, role,
        })))
      }

      const seen = new Set()
      for (const np of list) {
        seen.add(np.id)
        const root = rootRefs.current[np.id]
        if (!root) continue
        root.style.display = ''
        root.style.transform = `translate(${np.x}px, ${np.y}px) translate(-50%, -100%)`
        root.classList.toggle('targeted', !!np.targeted)
        root.classList.toggle('aggro', !!np.aggro)
        root.classList.toggle('elite', !!np.elite)
        root.classList.toggle('reaction-hostile', np.reaction === 'hostile')
        root.classList.toggle('reaction-neutral', np.reaction === 'neutral')
        root.classList.toggle('reaction-friendly', np.reaction === 'friendly')
        const hp = hpRefs.current[np.id]
        if (hp) {
          const hpPct = np.kind === 'mob' ? np.hpPct : null
          hp.style.width = `${Math.max(0, Math.min(100, (hpPct ?? 0) * 100))}%`
          hp.parentElement?.classList.toggle('is-hidden', hpPct == null)
        }
        const marker = markerRefs.current[np.id]
        if (marker) {
          const markerText = np.questMarker === 'available' ? '!' : np.questMarker === 'complete' ? '?' : ''
          marker.textContent = markerText
          marker.classList.toggle('is-hidden', !markerText)
          marker.setAttribute('aria-label', markerText ? `${np.name} quest ${markerText === '!' ? 'available' : 'ready to turn in'}` : '')
        }
      }

      // Hide a node immediately when its entity leaves the projection list;
      // React will remove/rebuild it on the next id-set change.
      for (const [id, root] of Object.entries(rootRefs.current)) {
        if (root && !seen.has(id)) root.style.display = 'none'
      }

      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="nameplates" aria-hidden="true">
      {plates.map((p) => {
        const nameColor = p.kind === 'player'
          ? CLASSES[p.cls]?.color || '#d8cfba'
          : p.kind === 'npc'
            ? '#c9d2b2'
            : p.reaction === 'neutral' ? '#d6b96d' : '#e4d7be'
        return (
          <div
            key={p.id}
            className={`nameplate nameplate-${p.kind} reaction-${p.reaction || 'friendly'}`}
            ref={(el) => {
              if (el) rootRefs.current[p.id] = el
              else delete rootRefs.current[p.id]
            }}
          >
            <div className="np-heading">
              <span className="np-name" style={{ color: nameColor }}>
                {p.elite && <span className="elite-mark">✦ </span>}
                {p.name}
                {p.kind === 'mob' && <span className="np-level"> · {p.level}</span>}
              </span>
              {p.kind === 'npc' && <span
                className="np-quest-marker is-hidden"
                ref={(el) => {
                  if (el) markerRefs.current[p.id] = el
                  else delete markerRefs.current[p.id]
                }}
              />}
            </div>
            {p.kind === 'mob' && <div className="np-hp" aria-label="Health">
              <div
                className="np-hp-fill"
                ref={(el) => {
                  if (el) hpRefs.current[p.id] = el
                  else delete hpRefs.current[p.id]
                }}
              />
            </div>}
          </div>
        )
      })}
    </div>
  )
}
