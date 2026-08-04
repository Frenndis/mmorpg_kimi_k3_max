// WoW-style world map (M key). Terrain comes from the shared cached painter
// (mapTerrain.js) — true north up, matching the minimap exactly.
// Overlays: player arrow, other players, NPCs, numbered pulsing markers for
// active quest objectives.

import { useEffect, useRef } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { worldMapCanvas, worldToMapPx, MAP } from './mapTerrain.js'
import { NPCS } from '../game/data/quests.js'
import { CLASSES } from '../game/data/classes.js'
import { Panel } from './primitives.jsx'

export default function WorldMap() {
  const open = useStore((s) => s.windows.map)
  const canvasRef = useRef(null)
  const stateRef = useRef({ markers: [], t: 0 })

  useEffect(() => {
    if (!open) return
    const base = worldMapCanvas()
    let raf
    let last = 0
    const draw = (ts) => {
      raf = requestAnimationFrame(draw)
      const canvas = canvasRef.current
      const game = getGame()
      if (!canvas || !game?.player) return
      const ctx = canvas.getContext('2d')
      ctx.drawImage(base, 0, 0)
      const pulse = 1 + Math.sin(ts / 300) * 0.25

      // Refresh quest markers at 2Hz.
      if (ts - last > 500) {
        last = ts
        stateRef.current.markers = game.getQuestMarkers()
      }

      // NPCs: gold dots.
      for (const npc of Object.values(NPCS)) {
        const [x, y] = worldToMapPx(npc.pos[0], npc.pos[2])
        ctx.fillStyle = '#ffd100'
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill()
      }

      // Other players: class-colored dots.
      for (const rp of game.remotePlayers.values()) {
        const [x, y] = worldToMapPx(rp.pos.x, rp.pos.z)
        ctx.fillStyle = CLASSES[rp.cls]?.color || '#fff'
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke()
      }

      // Quest objective markers: pulsing numbered circles.
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const m of stateRef.current.markers) {
        const [x, y] = worldToMapPx(m.x, m.z)
        ctx.beginPath()
        ctx.arc(x, y, (m.turnIn ? 7 : 6) * pulse, 0, Math.PI * 2)
        ctx.fillStyle = m.turnIn ? 'rgba(255,210,60,0.95)' : 'rgba(255,210,60,0.85)'
        ctx.fill()
        ctx.strokeStyle = '#4a3600'; ctx.lineWidth = 1.5; ctx.stroke()
        ctx.fillStyle = '#3a2a00'
        ctx.font = `bold ${m.turnIn ? 11 : 9}px Georgia, serif`
        ctx.fillText(m.turnIn ? '?' : String(m.n), x, y + 0.5)
      }

      // Player arrow (map coords: north-up => rotate by PI - ry).
      const p = game.player
      const [px, py] = worldToMapPx(p.pos.x, p.pos.z)
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(Math.PI - p.group.rotation.y)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [open])

  if (!open) return null
  return (
    <Panel title="World Map" className="world-map" onClose={() => useStore.getState().closeWindow('map')}>
      <canvas
        ref={canvasRef}
        width={MAP.W}
        height={MAP.H}
        className="world-map-canvas"
      />
      <div className="world-map-legend">
        <span><i style={{ background: '#fff' }} /> You</span>
        <span><i style={{ background: '#ffd100' }} /> NPC</span>
        <span><i style={{ background: '#ffd24a' }} /> Quest objective</span>
      </div>
    </Panel>
  )
}
