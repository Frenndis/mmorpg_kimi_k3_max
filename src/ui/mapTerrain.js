// Shared minimap/world-map terrain painter.
// ONE cached base canvas, 1px per world unit, TRUE NORTH UP (-z is up, so the
// North Gate is toward the top). No labels or glyphs baked in — the world map
// composes those on top, and the minimap uses the clean base, so text never
// scrolls through the minimap.

import { groundHeight, pathDist, creekPInfo, creekLInfo, plateauEdgeDist, descentDist, LAKE } from '../game/world/heightfield.js'

// Distance to the nearest creek channel (plateau or lowland body).
function creekDist(x, z) {
  return Math.min(creekPInfo(x, z).d, creekLInfo(x, z).d)
}

// World bounds (must match World.js terrain extents).
export const MAP = { X0: -175, X1: 175, Z0: 30, Z1: -565 }
MAP.W = MAP.X1 - MAP.X0
MAP.H = MAP.Z0 - MAP.Z1

// world -> base-canvas pixels. North (-z) maps to smaller py (up).
export function worldToMapPx(x, z) { return [x - MAP.X0, z - MAP.Z1] }

let _base = null

export function baseTerrain() {
  if (_base) return _base
  const c = document.createElement('canvas')
  c.width = MAP.W
  c.height = MAP.H
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(MAP.W, MAP.H)
  const d = img.data
  for (let py = 0; py < MAP.H; py++) {
    const z = MAP.Z1 + py
    for (let px = 0; px < MAP.W; px++) {
      const x = MAP.X0 + px
      const h = groundHeight(x, z)
      const pd = pathDist(x, z)
      const cd = creekDist(x, z)
      let r, g, b
      const edge = plateauEdgeDist(x, z)
      if (x >= -24 && x <= 24 && z >= -16 && z <= 22) {
        r = 148; g = 142; b = 130 // courtyard cobble
      } else if (edge >= 0 && edge < 12) {
        // Cliff band: bare rock.
        const k = 0.85 + Math.max(-0.15, Math.min(0.15, h * 0.05))
        r = 122 * k; g = 112 * k; b = 100 * k
      } else if (edge >= 12) {
        // Lowlands: burnt palette.
        const k = 0.75 + Math.max(-0.2, Math.min(0.25, h * 0.08))
        r = 118 * k; g = 74 * k; b = 52 * k
      } else {
        // Plateau: greens by height above the 18m base.
        const k = 0.8 + Math.max(-0.25, Math.min(0.3, (h - 18) * 0.35))
        r = 88 * k; g = 140 * k; b = 58 * k
      }
      // The Descent: dirt ramp.
      const dd = descentDist(x, z)
      if (dd < 4) { r = 158; g = 130; b = 94 }
      // Dirt roads.
      if (pd < 3.2) { r = 160; g = 133; b = 92 }
      else if (pd < 5) {
        const t = (pd - 3.2) / 1.8
        r = r * t + 160 * (1 - t); g = g * t + 133 * (1 - t); b = b * t + 92 * (1 - t)
      }
      // Lake Mira + creek water.
      const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z)
      if (lakeD < LAKE.r - 2) { r = 58; g = 122; b = 186 }
      else if (lakeD < LAKE.r + 0.5) { r = 96; g = 140; b = 120 }
      if (cd < 3.2) { r = 58; g = 122; b = 186 }
      else if (cd < 4.6) { r = 96; g = 140; b = 120 }
      const i = (py * MAP.W + px) * 4
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  _base = c
  return c
}

// The full world-map canvas: base + glyphs + zone labels, composed once.
let _worldMap = null
export function worldMapCanvas() {
  if (_worldMap) return _worldMap
  const base = baseTerrain()
  const c = document.createElement('canvas')
  c.width = base.width
  c.height = base.height
  const ctx = c.getContext('2d')
  ctx.drawImage(base, 0, 0)

  const glyph = (x, z, draw) => { ctx.save(); ctx.translate(...worldToMapPx(x, z)); draw(); ctx.restore() }
  glyph(-14, -21, () => { // abbey
    ctx.fillStyle = '#c8b28a'
    ctx.fillRect(-5, -4, 10, 8)
    ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(0, -10); ctx.lineTo(6, -4); ctx.fill()
  })
  glyph(52, -62, () => { // Lake Mira shrine islet
    ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = '#ffe9a8'
    ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill()
  })
  glyph(-30, -252, () => { // Fall of Mira (waterfall tick)
    ctx.strokeStyle = '#9fd4e8'; ctx.lineWidth = 2.5
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke()
  })
  glyph(-18, -246, () => { // watch post
    ctx.fillStyle = '#a8874f'
    ctx.fillRect(-3, -5, 6, 10)
  })
  glyph(0, -310, () => { // Rella's camp
    ctx.fillStyle = '#c8a86a'
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill()
  })
  glyph(120, -150, () => { // Eastvale camp
    ctx.fillStyle = '#c8a86a'
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill()
  })
  glyph(0, -480, () => { // Karhold Keep
    ctx.strokeStyle = '#d8d0c0'; ctx.lineWidth = 2
    ctx.strokeRect(-6, -6, 12, 12)
    ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(6, -6); ctx.stroke()
  })
  glyph(100, -180, () => { // burrow mound
    ctx.fillStyle = '#6a5238'
    ctx.beginPath(); ctx.arc(0, 0, 5, Math.PI, 0); ctx.fill()
  })

  ctx.font = 'italic 18px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,240,200,0.75)'
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'
  ctx.lineWidth = 3
  const label = (text, x, z) => { const [lx, ly] = worldToMapPx(x, z); ctx.strokeText(text, lx, ly); ctx.fillText(text, lx, ly) }
  label('Karhold Keep', 0, -455)
  label('The Emberwild', 0, -360)
  label("Rella's Camp", 40, -316)
  label('The Descent', -60, -282)
  label('Lake Mira', 70, -98)
  label('Eastvale', 120, -128)
  label('Dawnreach Plateau', -43, -150)
  label('Dawnshire Abbey', -35, -32)

  _worldMap = c
  return c
}
