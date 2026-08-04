// WoW-style circular minimap (top-right): live terrain view centered on the
// player, TRUE NORTH UP (-z is up — matches the world map exactly), with dots
// for mobs/NPCs/players and numbered quest objective markers. Uses the clean
// shared base terrain — no baked labels scrolling through the view.

import { useEffect, useRef } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { baseTerrain, worldToMapPx } from './mapTerrain.js'
import { CLASSES } from '../game/data/classes.js'

const SIZE = 196          // css pixels (diameter)
const VIEW_UNITS = 130    // world meters shown across the diameter

export default function Minimap() {
  const zoneName = useStore((s) => s.zoneName)
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const scale = SIZE / VIEW_UNITS
    const C = SIZE / 2
    let raf
    let lastMarkers = 0
    let markers = []

    const draw = (ts) => {
      raf = requestAnimationFrame(draw)
      const game = getGame()
      if (!game?.player) return
      const terrain = baseTerrain()
      const p = game.player
      const [pTx, pTy] = worldToMapPx(p.pos.x, p.pos.z)

      // Refresh quest markers at 2Hz.
      if (ts - lastMarkers > 500) {
        lastMarkers = ts
        markers = game.getQuestMarkers()
      }

      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.save()
      // Circular clip.
      ctx.beginPath()
      ctx.arc(C, C, C - 2, 0, Math.PI * 2)
      ctx.clip()

      // Terrain region centered on the player (clamped at world edges).
      const srcSize = VIEW_UNITS // base canvas is 1px per world unit
      const sx = Math.max(0, Math.min(terrain.width - srcSize, pTx - srcSize / 2))
      const sy = Math.max(0, Math.min(terrain.height - srcSize, pTy - srcSize / 2))
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(terrain, sx, sy, srcSize, srcSize, 0, 0, SIZE, SIZE)

      const toMini = (x, z) => {
        const [tx, ty] = worldToMapPx(x, z)
        return [(tx - sx) * scale, (ty - sy) * scale]
      }
      const inCircle = (mx, my, pad = 4) => {
        const dx = mx - C, dy = my - C
        return dx * dx + dy * dy < (C - pad) * (C - pad)
      }

      // Mobs: red dots (alive, hostile; brighter when aggroed).
      for (const mob of game.mobs.values()) {
        if (mob.dead) continue
        const [mx, my] = toMini(mob.pos.x, mob.pos.z)
        if (!inCircle(mx, my)) continue
        ctx.fillStyle = mob.aggroed ? '#ff3020' : '#c03028'
        ctx.beginPath(); ctx.arc(mx, my, mob.elite ? 3.5 : 2.5, 0, Math.PI * 2); ctx.fill()
      }
      // Corpses with loot: dim gold dots.
      for (const mob of game.mobs.values()) {
        if (!mob.dead || !mob.lootItems) continue
        const [mx, my] = toMini(mob.pos.x, mob.pos.z)
        if (!inCircle(mx, my)) continue
        ctx.fillStyle = '#a8933a'
        ctx.beginPath(); ctx.arc(mx, my, 2.5, 0, Math.PI * 2); ctx.fill()
      }
      // NPCs: gold dots.
      for (const npc of game.npcs.values()) {
        const [mx, my] = toMini(npc.pos.x, npc.pos.z)
        if (!inCircle(mx, my)) continue
        ctx.fillStyle = '#ffd100'
        ctx.beginPath(); ctx.arc(mx, my, 2.5, 0, Math.PI * 2); ctx.fill()
      }
      // Other players: class-colored dots.
      for (const rp of game.remotePlayers.values()) {
        const [mx, my] = toMini(rp.pos.x, rp.pos.z)
        if (!inCircle(mx, my)) continue
        ctx.fillStyle = CLASSES[rp.cls]?.color || '#fff'
        ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke()
      }
      // Quest objective markers: numbered yellow circles (clamped to rim).
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const m of markers) {
        let [mx, my] = toMini(m.x, m.z)
        if (!inCircle(mx, my, 10)) {
          const dx = mx - C, dy = my - C
          const d = Math.hypot(dx, dy) || 1
          mx = C + (dx / d) * (C - 12)
          my = C + (dy / d) * (C - 12)
        }
        ctx.beginPath()
        ctx.arc(mx, my, 6, 0, Math.PI * 2)
        ctx.fillStyle = m.turnIn ? 'rgba(255,210,60,0.95)' : 'rgba(255,210,60,0.85)'
        ctx.fill()
        ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 1; ctx.stroke()
        ctx.fillStyle = '#3a2a00'
        ctx.font = `bold ${m.turnIn ? 9 : 8}px Georgia, serif`
        ctx.fillText(m.turnIn ? '?' : String(m.n), mx, my + 0.5)
      }

      // Player arrow at its TRUE position: near the world edges the terrain
      // source rect is clamped, so the player is not at the view center
      // (previously the arrow always drew centered, misplacing it in the
      // courtyard at the south end of the world).
      const arrowX = (pTx - sx) * scale
      const arrowY = (pTy - sy) * scale
      ctx.save()
      ctx.translate(arrowX, arrowY)
      ctx.rotate(Math.PI - p.group.rotation.y)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(0, -7); ctx.lineTo(4.5, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-4.5, 5)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()

      ctx.restore()

      // North indicator (true north: toward the North Gate).
      ctx.fillStyle = '#ffd100'
      ctx.font = 'bold 12px Georgia, serif'
      ctx.textAlign = 'center'
      ctx.fillText('N', C, 11)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="minimap-wrap">
      <div className="minimap-zone">{zoneName || 'Emberfall'}</div>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} className="minimap" />
    </div>
  )
}
