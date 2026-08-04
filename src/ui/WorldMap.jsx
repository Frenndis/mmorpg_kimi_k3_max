// WoW-style world map (M key). Terrain is painted from the SAME analytic
// functions that build the 3D world (heightfield.js), so it always matches.
// Overlays: roads, creek, town/keep/gate glyphs, player arrow, other players,
// NPCs, and numbered pulsing markers for active quest objectives.

import { useEffect, useRef } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { groundHeight, pathDist, creekDist } from '../game/world/heightfield.js'
import { NPCS } from '../game/data/quests.js'
import { CLASSES } from '../game/data/classes.js'
import { Panel } from './primitives.jsx'

// World bounds (must match World.js terrain extents).
const X0 = -175, X1 = 175, Z0 = 30, Z1 = -565
const W = X1 - X0, H = Z0 - Z1

const toPx = (x, z) => [x - X0, Z0 - z]

function paintTerrain() {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(W, H)
  const d = img.data
  for (let py = 0; py < H; py++) {
    const z = Z0 - py
    for (let px = 0; px < W; px++) {
      const x = X0 + px
      const h = groundHeight(x, z)
      const pd = pathDist(x, z)
      const cd = creekDist(x, z)
      let r, g, b
      if (x >= -24 && x <= 24 && z >= -16 && z <= 22) {
        // Courtyard cobble
        r = 148; g = 142; b = 130
      } else if (z <= -240) {
        // Emberwild: burnt palette, darker when rugged/low
        const k = 0.75 + Math.max(-0.2, Math.min(0.25, h * 0.08))
        r = 118 * k; g = 74 * k; b = 52 * k
      } else {
        // Vale: greens by height
        const k = 0.8 + Math.max(-0.25, Math.min(0.3, h * 0.12))
        r = 88 * k; g = 140 * k; b = 58 * k
      }
      // Wall ridge line
      if (Math.abs(z + 238) < 3.5 && Math.abs(x) > 5) { r = 104; g = 98; b = 88 }
      // Dirt roads
      if (pd < 3.2) { r = 160; g = 133; b = 92 }
      else if (pd < 5) {
        const t = (pd - 3.2) / 1.8
        r = r * t + 160 * (1 - t); g = g * t + 133 * (1 - t); b = b * t + 92 * (1 - t)
      }
      // Creek water
      if (cd < 3.2) { r = 58; g = 122; b = 186 }
      else if (cd < 4.6) { r = 96; g = 140; b = 120 }
      const i = (py * W + px) * 4
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  // Static glyphs: abbey, keep, gate, burrow.
  const glyph = (x, z, draw) => { ctx.save(); ctx.translate(...toPx(x, z)); draw(); ctx.restore() }
  // Abbey (house)
  glyph(-14, -21, () => {
    ctx.fillStyle = '#c8b28a'
    ctx.fillRect(-5, -4, 10, 8)
    ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(0, -10); ctx.lineTo(6, -4); ctx.fill()
  })
  // Karhold Keep (ruin square)
  glyph(0, -480, () => {
    ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 2
    ctx.strokeRect(-6, -6, 12, 12)
    ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(6, -6); ctx.stroke()
  })
  // North Gate (two towers)
  glyph(0, -238, () => {
    ctx.fillStyle = '#8d8578'
    ctx.fillRect(-8, -3, 5, 6); ctx.fillRect(3, -3, 5, 6)
  })
  // Burrow (mound)
  glyph(100, -180, () => {
    ctx.fillStyle = '#6a5238'
    ctx.beginPath(); ctx.arc(0, 0, 5, Math.PI, 0); ctx.fill()
  })
  // Zone labels
  ctx.font = 'italic 20px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,240,200,0.75)'
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'
  ctx.lineWidth = 3
  const label = (text, x, z) => { const [lx, ly] = toPx(x, z); ctx.strokeText(text, lx, ly); ctx.fillText(text, lx, ly) }
  label('Dawnshire Abbey', -14, -32)
  label('Dawnshire Vale', 0, -130)
  label('The Emberwild', 0, -340)
  label('Karhold Keep', 0, -455)
  return c
}

// Terrain is static for the whole session — compute it once, lazily,
// and reuse across map openings (painting is 208k heightfield samples).
let _terrainCanvas = null
export function terrainCanvas() {
  if (!_terrainCanvas) _terrainCanvas = paintTerrain()
  return _terrainCanvas
}

// Shared world→pixel transform for the full terrain canvas.
export const MAP_BOUNDS = { X0, X1, Z0, Z1, W, H }
export function worldToMapPx(x, z) { return [x - X0, Z0 - z] }

export default function WorldMap() {
  const open = useStore((s) => s.windows.map)
  const base = open ? terrainCanvas() : null
  const canvasRef = useRef(null)
  const stateRef = useRef({ markers: [], t: 0 })

  useEffect(() => {
    if (!open || !base) return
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
        const [x, y] = toPx(npc.pos[0], npc.pos[2])
        ctx.fillStyle = '#ffd100'
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill()
      }

      // Other players: class-colored dots.
      for (const rp of game.remotePlayers.values()) {
        const [x, y] = toPx(rp.pos.x, rp.pos.z)
        ctx.fillStyle = CLASSES[rp.cls]?.color || '#fff'
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke()
      }

      // Quest objective markers: pulsing numbered circles.
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const m of stateRef.current.markers) {
        const [x, y] = toPx(m.x, m.z)
        ctx.beginPath()
        ctx.arc(x, y, (m.turnIn ? 7 : 6) * pulse, 0, Math.PI * 2)
        ctx.fillStyle = m.turnIn ? 'rgba(255,210,60,0.95)' : 'rgba(255,210,60,0.85)'
        ctx.fill()
        ctx.strokeStyle = '#4a3600'; ctx.lineWidth = 1.5; ctx.stroke()
        ctx.fillStyle = '#3a2a00'
        ctx.font = `bold ${m.turnIn ? 11 : 9}px Georgia, serif`
        ctx.fillText(m.turnIn ? '?' : String(m.n), x, y + 0.5)
      }

      // Player arrow.
      const p = game.player
      const [px, py] = toPx(p.pos.x, p.pos.z)
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(p.group.rotation.y)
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
  }, [open, base])

  if (!open) return null
  return (
    <Panel title="World Map" className="world-map" onClose={() => useStore.getState().closeWindow('map')}>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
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
