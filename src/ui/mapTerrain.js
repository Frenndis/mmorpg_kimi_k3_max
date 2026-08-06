// Procedural cartography shared by the world map and minimap. It follows the
// real heightfield, roads and waterways, but presents them as an illustrated
// MMORPG atlas instead of a raw top-down terrain render.

import {
  groundHeight,
  pathDist,
  creekPInfo,
  creekLInfo,
  plateauEdgeDist,
  descentDist,
  LAKE,
  ISLET,
} from '../game/world/heightfield.js'

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t

function grain(x, z) {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function creekDist(x, z) {
  return Math.min(creekPInfo(x, z).d, creekLInfo(x, z).d)
}

// World bounds (must match World.js terrain extents).
export const MAP = { X0: -175, X1: 175, Z0: 30, Z1: -565 }
MAP.W = MAP.X1 - MAP.X0
MAP.H = MAP.Z0 - MAP.Z1

// North (-z) maps to the top of both canvases.
export function worldToMapPx(x, z) { return [x - MAP.X0, z - MAP.Z1] }

let _base = null

function paintTerrainPixels(ctx) {
  const heights = new Float32Array(MAP.W * MAP.H)
  for (let py = 0; py < MAP.H; py++) {
    const z = MAP.Z1 + py
    for (let px = 0; px < MAP.W; px++) {
      heights[py * MAP.W + px] = groundHeight(MAP.X0 + px, z)
    }
  }

  const image = ctx.createImageData(MAP.W, MAP.H)
  const data = image.data
  for (let py = 0; py < MAP.H; py++) {
    const z = MAP.Z1 + py
    const y0 = Math.max(0, py - 1), y1 = Math.min(MAP.H - 1, py + 1)
    for (let px = 0; px < MAP.W; px++) {
      const x = MAP.X0 + px
      const x0 = Math.max(0, px - 1), x1 = Math.min(MAP.W - 1, px + 1)
      const h = heights[py * MAP.W + px]
      const dx = heights[py * MAP.W + x0] - heights[py * MAP.W + x1]
      const dz = heights[y0 * MAP.W + px] - heights[y1 * MAP.W + px]
      const slope = Math.hypot(dx, dz)
      const light = clamp(dx * 6.5 + dz * 5.2, -24, 24)
      const texture = (grain(x, z) - 0.5) * 9
      const edge = plateauEdgeDist(x, z)
      const road = pathDist(x, z)
      const creek = creekDist(x, z)
      const lake = Math.hypot(x - LAKE.x, z - LAKE.z)
      let color

      if (x >= -24 && x <= 24 && z >= -16 && z <= 22) {
        color = [177, 158, 121]
      } else if (edge >= 0 && edge < 13) {
        const cliffLight = clamp(0.45 + (13 - edge) * 0.025, 0.42, 0.72)
        color = [150 * cliffLight + 46, 132 * cliffLight + 39, 108 * cliffLight + 32]
      } else if (edge >= 13) {
        const ember = clamp((h + 3) / 8, 0, 1)
        color = [mix(103, 135, ember), mix(66, 77, ember), mix(49, 51, ember)]
      } else {
        const upland = clamp((h - 16) / 5, 0, 1)
        color = [mix(92, 118, upland), mix(126, 145, upland), mix(65, 76, upland)]
      }

      // Switchback and roads read as authored routes, with a dark cartographic
      // shoulder and a lighter packed-earth center.
      const descent = descentDist(x, z)
      if (descent < 5.8) color = descent < 3.6 ? [174, 137, 83] : [125, 103, 74]
      if (road < 5.2) {
        if (road < 3.1) color = edge > 12 ? [143, 105, 72] : [176, 142, 91]
        else {
          const t = (road - 3.1) / 2.1
          const shoulder = edge > 12 ? [104, 76, 58] : [112, 101, 69]
          color = color.map((v, i) => mix(shoulder[i], v, t))
        }
      }

      // Water remains geographically exact, but uses a desaturated ink-blue
      // palette that fits both the parchment world map and the live minimap.
      if (lake < LAKE.r - 1.5 || creek < 3.1) color = [54, 103, 122]
      else if (lake < LAKE.r + 1.2 || creek < 4.6) color = [92, 127, 106]

      let contour = 1
      if (slope > 0.08) {
        const phase = Math.abs(h / 2.25 - Math.round(h / 2.25))
        if (phase < 0.035) contour = 0.82
      }
      const parchment = 0.05
      const i = (py * MAP.W + px) * 4
      data[i] = clamp((color[0] + light + texture) * contour * (1 - parchment) + 188 * parchment)
      data[i + 1] = clamp((color[1] + light + texture) * contour * (1 - parchment) + 157 * parchment)
      data[i + 2] = clamp((color[2] + light * 0.75 + texture) * contour * (1 - parchment) + 105 * parchment)
      data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
}

function strokeRoute(ctx, points, color, width, dash = []) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash(dash)
  ctx.beginPath()
  points.forEach(([x, z], i) => {
    const [px, py] = worldToMapPx(x, z)
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.stroke()
  ctx.restore()
}

function addCartographicInk(ctx) {
  // Fine route ink turns the heightfield roads into readable atlas paths.
  const roads = [
    [[0, 16], [0, -40], [-4, -90], [6, -140], [3, -190], [-10, -220], [-18, -240]],
    [[6, -140], [45, -155], [80, -168], [102, -180]],
    [[45, -155], [80, -148], [120, -150]],
    [[4, -322], [2, -340], [-4, -400], [0, -470]],
  ]
  for (const road of roads) {
    strokeRoute(ctx, road, 'rgba(68,49,31,0.32)', 1.25)
    strokeRoute(ctx, road, 'rgba(242,207,137,0.32)', 0.55, [2, 4])
  }
  strokeRoute(ctx, [[-18, -240], [-20, -252], [-52, -268], [-14, -284], [-40, -300], [0, -316], [4, -322]], 'rgba(63,45,31,0.58)', 1.4)

  // Cliff hatching follows the actual signed-distance rim.
  ctx.save()
  ctx.strokeStyle = 'rgba(64,48,35,0.35)'
  ctx.lineWidth = 0.75
  for (let z = MAP.Z1 + 4; z < MAP.Z0 - 4; z += 7) {
    for (let x = MAP.X0 + 4; x < MAP.X1 - 4; x += 7) {
      const edge = plateauEdgeDist(x, z)
      if (Math.abs(edge) > 2 || descentDist(x, z) < 8) continue
      const gx = plateauEdgeDist(x + 1, z) - plateauEdgeDist(x - 1, z)
      const gz = plateauEdgeDist(x, z + 1) - plateauEdgeDist(x, z - 1)
      const len = Math.hypot(gx, gz) || 1
      const [px, py] = worldToMapPx(x, z)
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px + (gx / len) * 5, py + (gz / len) * 5)
      ctx.stroke()
    }
  }
  ctx.restore()

  // Lake shore and quiet wave ink.
  const [lx, ly] = worldToMapPx(LAKE.x, LAKE.z)
  ctx.save()
  ctx.beginPath(); ctx.arc(lx, ly, LAKE.r - 2, 0, Math.PI * 2); ctx.clip()
  ctx.strokeStyle = 'rgba(202,226,218,0.28)'
  ctx.lineWidth = 0.8
  for (let y = ly - 21; y <= ly + 21; y += 6) {
    ctx.beginPath()
    for (let x = lx - 25; x <= lx + 25; x += 3) {
      const waveY = y + Math.sin((x - lx) * 0.35 + y) * 0.8
      if (x === lx - 25) ctx.moveTo(x, waveY)
      else ctx.lineTo(x, waveY)
    }
    ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(48,71,66,0.72)'
  ctx.lineWidth = 1.25
  ctx.beginPath(); ctx.arc(lx, ly, LAKE.r, 0, Math.PI * 2); ctx.stroke()
  const [ix, iy] = worldToMapPx(ISLET.x, ISLET.z)
  ctx.fillStyle = '#8a9a55'; ctx.strokeStyle = '#3d4f35'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.arc(ix, iy, ISLET.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()

  // Slight edge darkening makes the base read like a printed map tile.
  const vignette = ctx.createRadialGradient(MAP.W / 2, MAP.H / 2, MAP.W * 0.18, MAP.W / 2, MAP.H / 2, MAP.H * 0.62)
  vignette.addColorStop(0, 'rgba(255,235,182,0)')
  vignette.addColorStop(1, 'rgba(38,25,16,0.22)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, MAP.W, MAP.H)
}

export function baseTerrain() {
  if (_base) return _base
  const canvas = document.createElement('canvas')
  canvas.width = MAP.W
  canvas.height = MAP.H
  const ctx = canvas.getContext('2d')
  paintTerrainPixels(ctx)
  addCartographicInk(ctx)
  _base = canvas
  return canvas
}

function drawPoi(ctx, x, z, type) {
  const [px, py] = worldToMapPx(x, z)
  ctx.save()
  ctx.translate(px, py)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#332719'
  ctx.fillStyle = '#e0c787'
  ctx.lineWidth = 1.25
  ctx.shadowColor = 'rgba(245,210,125,0.42)'
  ctx.shadowBlur = 3
  if (type === 'abbey') {
    ctx.fillRect(-5, -3, 10, 8); ctx.strokeRect(-5, -3, 10, 8)
    ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(0, -10); ctx.lineTo(7, -3); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#6a5130'; ctx.fillRect(-1, 1, 2, 4)
  } else if (type === 'hamlet') {
    ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-2, -4); ctx.lineTo(2, 2); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(5, -3); ctx.lineTo(8, 3); ctx.closePath(); ctx.fill(); ctx.stroke()
  } else if (type === 'camp') {
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 5); ctx.stroke()
  } else if (type === 'keep') {
    ctx.fillRect(-6, -5, 12, 10); ctx.strokeRect(-6, -5, 12, 10)
    ctx.fillRect(-8, -7, 4, 5); ctx.strokeRect(-8, -7, 4, 5)
    ctx.fillRect(4, -7, 4, 5); ctx.strokeRect(4, -7, 4, 5)
    ctx.fillStyle = '#7e4735'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill()
  } else if (type === 'shrine') {
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(3.5, 3); ctx.lineTo(-3.5, 3); ctx.closePath(); ctx.fill(); ctx.stroke()
  } else if (type === 'watch') {
    ctx.fillRect(-3, -5, 6, 10); ctx.strokeRect(-3, -5, 6, 10)
    ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(5, -5); ctx.stroke()
  } else if (type === 'cave') {
    ctx.fillStyle = '#6c5137'
    ctx.beginPath(); ctx.arc(0, 2, 6, Math.PI, 0); ctx.lineTo(6, 4); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#2c241c'; ctx.beginPath(); ctx.arc(0, 2, 2.5, Math.PI, 0); ctx.fill()
  }
  ctx.restore()
}

function drawLabel(ctx, text, x, z, { size = 13, color = '#f1dfaf', align = 'center', caps = false } = {}) {
  const [px, py] = worldToMapPx(x, z)
  ctx.save()
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = `${caps ? '600' : 'italic 600'} ${size}px Georgia, serif`
  ctx.lineWidth = Math.max(2, size * 0.18)
  ctx.strokeStyle = 'rgba(37,27,19,0.8)'
  ctx.fillStyle = color
  ctx.strokeText(text, px, py)
  ctx.fillText(text, px, py)
  ctx.restore()
}

let _worldMap = null
export function worldMapCanvas() {
  if (_worldMap) return _worldMap
  const base = baseTerrain()
  const canvas = document.createElement('canvas')
  canvas.width = base.width
  canvas.height = base.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(base, 0, 0)

  drawPoi(ctx, -17, -21, 'abbey')
  drawPoi(ctx, 52, -62, 'shrine')
  drawPoi(ctx, -18, -246, 'watch')
  drawPoi(ctx, 0, -310, 'camp')
  drawPoi(ctx, 120, -150, 'hamlet')
  drawPoi(ctx, 0, -480, 'keep')
  drawPoi(ctx, 100, -180, 'cave')

  drawLabel(ctx, 'KARHOLD KEEP', 0, -506, { size: 13, color: '#f0c8a0', caps: true })
  drawLabel(ctx, 'THE EMBERWILD', 0, -407, { size: 16, color: '#e6b695', caps: true })
  drawLabel(ctx, "Rella's Camp", 42, -315, { size: 12 })
  drawLabel(ctx, 'THE DESCENT', -58, -286, { size: 13, color: '#e7cfaa', caps: true })
  drawLabel(ctx, 'DAWNREACH PLATEAU', -35, -188, { size: 15, caps: true })
  drawLabel(ctx, 'Eastvale', 118, -129, { size: 12 })
  drawLabel(ctx, 'Whiskerfang Burrow', 84, -204, { size: 10, color: '#d6c297' })
  drawLabel(ctx, 'Lake Mira', 72, -94, { size: 12 })
  drawLabel(ctx, 'Dawnshire Abbey', -26, -43, { size: 12 })

  _worldMap = canvas
  return canvas
}
