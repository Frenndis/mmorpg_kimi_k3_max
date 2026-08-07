// Live north-up minimap. It shares the illustrated terrain with the atlas and
// adds MMO-standard zoom, edge-clamped objectives, compass points and a direct
// M-map affordance without turning into a noisy radar.

import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.js'
import { getGame } from '../game/Game.js'
import { baseTerrain, worldToMapPx } from './mapTerrain.js'
import { CLASSES } from '../game/data/classes.js'

const SIZE = 212
const VIEW_OPTIONS = [170, 130, 96]

function drawDiamond(ctx, x, y, radius, fill, stroke = '#261c11') {
  ctx.beginPath()
  ctx.moveTo(x, y - radius)
  ctx.lineTo(x + radius, y)
  ctx.lineTo(x, y + radius)
  ctx.lineTo(x - radius, y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1
  ctx.stroke()
}

export default function Minimap() {
  const zoneName = useStore((s) => s.zoneName)
  const canvasRef = useRef(null)
  const coordsRef = useRef(null)
  const [zoomIndex, setZoomIndex] = useState(1)
  const viewUnits = VIEW_OPTIONS[zoomIndex]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    const scale = SIZE / viewUnits
    const center = SIZE / 2
    let raf
    let lastMarkers = -Infinity
    let lastCoords = -Infinity
    let markers = []

    const inCircle = (x, y, pad = 4) => {
      const dx = x - center, dy = y - center
      return dx * dx + dy * dy < (center - pad) * (center - pad)
    }

    const clampToCircle = (x, y, pad) => {
      const dx = x - center, dy = y - center
      const distance = Math.hypot(dx, dy) || 1
      const radius = center - pad
      if (distance <= radius) return [x, y]
      return [center + (dx / distance) * radius, center + (dy / distance) * radius]
    }

    const draw = (ts) => {
      raf = requestAnimationFrame(draw)
      const game = getGame()
      if (!game?.player) return
      const terrain = baseTerrain()
      const player = game.player
      const [playerMapX, playerMapY] = worldToMapPx(player.pos.x, player.pos.z)

      if (ts - lastMarkers > 500) {
        lastMarkers = ts
        markers = game.getQuestMarkers()
      }
      if (ts - lastCoords > 400 && coordsRef.current) {
        lastCoords = ts
        const eastWest = player.pos.x >= 0 ? 'E' : 'W'
        const northSouth = player.pos.z <= 0 ? 'N' : 'S'
        coordsRef.current.textContent = `${eastWest} ${Math.abs(Math.round(player.pos.x))} · ${northSouth} ${Math.abs(Math.round(player.pos.z))}`
      }

      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.save()
      ctx.beginPath(); ctx.arc(center, center, center - 2, 0, Math.PI * 2); ctx.clip()

      const srcSize = viewUnits
      const sx = Math.max(0, Math.min(terrain.width - srcSize, playerMapX - srcSize / 2))
      const sy = Math.max(0, Math.min(terrain.height - srcSize, playerMapY - srcSize / 2))
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(terrain, sx, sy, srcSize, srcSize, 0, 0, SIZE, SIZE)

      const toMini = (x, z) => {
        const [mapX, mapY] = worldToMapPx(x, z)
        return [(mapX - sx) * scale, (mapY - sy) * scale]
      }

      // Readability veil: center stays clear while the rim darkens under edge
      // objectives and the compass frame.
      const vignette = ctx.createRadialGradient(center, center, center * 0.35, center, center, center)
      vignette.addColorStop(0, 'rgba(16,20,17,0)')
      vignette.addColorStop(0.72, 'rgba(22,20,16,0.04)')
      vignette.addColorStop(1, 'rgba(17,13,10,0.42)')
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, SIZE, SIZE)

      // Hostiles are intentionally small: the minimap supports navigation,
      // not omniscient tactical radar.
      for (const mob of game.mobs.values()) {
        if (mob.dead) continue
        const [x, y] = toMini(mob.pos.x, mob.pos.z)
        if (!inCircle(x, y, 7)) continue
        ctx.save()
        if (mob.aggroed) { ctx.shadowColor = '#ff3b25'; ctx.shadowBlur = 5 }
        ctx.fillStyle = mob.aggroed ? '#ff4c34' : '#b83f32'
        ctx.beginPath(); ctx.arc(x, y, mob.elite ? 3.5 : 2.5, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#3b1712'; ctx.lineWidth = 0.8; ctx.stroke()
        ctx.restore()
      }

      // Lootable corpses and friendly NPCs use distinct shapes and colors.
      for (const mob of game.mobs.values()) {
        if (!mob.dead || !mob.lootItems) continue
        const [x, y] = toMini(mob.pos.x, mob.pos.z)
        if (!inCircle(x, y, 7)) continue
        ctx.fillStyle = '#9f8c57'
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill()
      }
      for (const npc of game.npcs.values()) {
        const [x, y] = toMini(npc.pos.x, npc.pos.z)
        if (!inCircle(x, y, 8)) continue
        drawDiamond(ctx, x, y, 3.4, '#efc657')
      }
      for (const remote of game.remotePlayers.values()) {
        const [x, y] = toMini(remote.pos.x, remote.pos.z)
        if (!inCircle(x, y, 8)) continue
        ctx.save()
        ctx.shadowColor = CLASSES[remote.cls]?.color || '#fff'; ctx.shadowBlur = 4
        ctx.fillStyle = CLASSES[remote.cls]?.color || '#fff'
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = '#111'; ctx.lineWidth = 1; ctx.stroke()
        ctx.restore()
      }

      // Quest markers remain visible at any distance. Off-map objectives pin
      // to the inside of the compass ring in their true direction.
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const marker of markers) {
        let [x, y] = toMini(marker.x, marker.z)
        let offscreen = false
        if (!inCircle(x, y, 14)) {
          offscreen = true
          // Bearing is relative to the player, not the clamped terrain crop.
          // This matters along every expanded-world edge and at the corners.
          const dx = (marker.x - player.pos.x) * scale
          const dy = (marker.z - player.pos.z) * scale
          const distance = Math.hypot(dx, dy) || 1
          x = center + (dx / distance) * (center - 15)
          y = center + (dy / distance) * (center - 15)
        }
        ctx.save()
        ctx.shadowColor = 'rgba(255,196,45,0.95)'; ctx.shadowBlur = 7
        ctx.beginPath(); ctx.arc(x, y, marker.turnIn ? 7 : 6.4, 0, Math.PI * 2)
        ctx.fillStyle = marker.turnIn ? '#ffe17a' : '#efb93f'; ctx.fill()
        ctx.shadowBlur = 0
        ctx.strokeStyle = offscreen ? '#fff0b5' : '#4b3212'; ctx.lineWidth = 1.2; ctx.stroke()
        ctx.fillStyle = '#342109'
        ctx.font = `bold ${marker.turnIn ? 10 : 8}px Georgia, serif`
        ctx.fillText(marker.turnIn ? '?' : String(marker.n), x, y + 0.3)
        ctx.restore()
      }

      // Keep the player readable inside the compass when the terrain source
      // crop reaches a rectangular world edge or corner.
      const rawPlayerX = (playerMapX - sx) * scale
      const rawPlayerY = (playerMapY - sy) * scale
      const [playerX, playerY] = clampToCircle(rawPlayerX, rawPlayerY, 11)
      ctx.save()
      ctx.translate(playerX, playerY)
      ctx.rotate(Math.PI - player.group.rotation.y)
      ctx.shadowColor = 'rgba(83,221,235,0.95)'; ctx.shadowBlur = 6
      ctx.fillStyle = '#f6fbf4'; ctx.strokeStyle = '#172c31'; ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(0, -8.5); ctx.lineTo(5.4, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.4, 6)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.fillStyle = '#66d3df'; ctx.beginPath(); ctx.arc(0, 1, 1.6, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
      ctx.restore()
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [viewUnits])

  const openWorldMap = () => useStore.getState().toggleWindow('map')

  return (
    <div className="minimap-wrap">
      <div className="minimap-zone-plate">
        <span>{zoneName || 'Emberfall'}</span>
        <small>EMBERFALL</small>
      </div>
      <div className="minimap-shell">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} className="minimap" aria-label={`Minimap of ${zoneName || 'Emberfall'}`} />
        <span className="minimap-cardinal minimap-north">N</span>
        <span className="minimap-cardinal minimap-east">E</span>
        <span className="minimap-cardinal minimap-south">S</span>
        <span className="minimap-cardinal minimap-west">W</span>
        <div className="minimap-zoom" aria-label="Minimap zoom controls">
          <button type="button" onClick={() => setZoomIndex((i) => Math.max(0, i - 1))} disabled={zoomIndex === 0} aria-label="Zoom minimap out">−</button>
          <button type="button" onClick={() => setZoomIndex((i) => Math.min(VIEW_OPTIONS.length - 1, i + 1))} disabled={zoomIndex === VIEW_OPTIONS.length - 1} aria-label="Zoom minimap in">+</button>
        </div>
        <button type="button" className="minimap-map-button" onClick={openWorldMap} aria-label="Open world map">M</button>
      </div>
      <div className="minimap-footer"><span ref={coordsRef}>E 0 · N 0</span><i />NORTH FIXED</div>
    </div>
  )
}
