import { useEffect, useRef, useState } from 'react'
import { getGame } from '../game/Game.js'
import { CLASSES } from '../game/data/classes.js'

// Nameplate overlay. Positions change every frame, so a rAF loop calls
// getNameplates() and writes transform/hp/class changes DIRECTLY to DOM refs.
// React state (the plate list itself) is only rebuilt when the id-set changes.
export default function Nameplates() {
  const [plates, setPlates] = useState([]) // [{id,name,level,kind,elite,cls}]
  const rootRefs = useRef({})
  const hpRefs = useRef({})
  const lastKeyRef = useRef('')

  useEffect(() => {
    let raf
    const loop = () => {
      const game = getGame()
      const list = game ? game.getNameplates() : []

      // Rebuild the rendered plate list only when the id-set changes.
      const key = list.map((n) => n.id).sort().join('|')
      if (key !== lastKeyRef.current) {
        lastKeyRef.current = key
        setPlates(list.map(({ id, name, level, kind, elite, cls }) => ({ id, name, level, kind, elite, cls })))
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
        const hp = hpRefs.current[np.id]
        if (hp && np.kind === 'mob') hp.style.width = `${Math.max(0, Math.min(100, (np.hp ?? 1) * 100))}%`
      }
      // Hide plates whose entity vanished before React re-renders.
      for (const [id, root] of Object.entries(rootRefs.current)) {
        if (root && !seen.has(id)) root.style.display = 'none'
      }

      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="nameplates">
      {plates.map((p) => {
        const color =
          p.kind === 'player' ? CLASSES[p.cls]?.color || '#fff'
          : p.kind === 'npc' ? '#b8f0b0'
          : '#f0e6d0'
        return (
          <div
            key={p.id}
            className={`nameplate nameplate-${p.kind}`}
            ref={(el) => {
              if (el) rootRefs.current[p.id] = el
              else delete rootRefs.current[p.id]
            }}
          >
            <div className="np-name" style={{ color }}>
              {p.elite && <span className="elite-mark">✦ </span>}
              {p.name}
            </div>
            {p.kind === 'mob' && (
              <>
                <div className="np-level">Level {p.level}</div>
                <div className="np-hp">
                  <div
                    className="np-hp-fill"
                    ref={(el) => {
                      if (el) hpRefs.current[p.id] = el
                      else delete hpRefs.current[p.id]
                    }}
                  />
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
