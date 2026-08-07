// Procedural cartography shared by the world map and minimap. The terrain
// module is imported as a namespace so the atlas can use richer geography
// exports when present while remaining compatible during staged world updates.

import * as terrain from '../game/world/heightfield.js'

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const terrainExport = (name) => terrain[name]

const CONTRACT = {
  lake: { x: 80, z: -110, r: 29, bed: 21.2, water: 22.2 },
  islet: { x: 80, z: -110, r: 4.2, top: 23.6 },
  primary: [
    [0, 16], [0, -48], [34, -78], [43, -112], [58, -138],
    [105, -172], [165, -220], [145, -278], [105, -345], [90, -440],
    [145, -550], [108, -590], [35, -630], [-20, -650], [-18, -680],
  ],
  secondary: [
    [43, -112], [12, -157], [-70, -220], [-115, -255], [-155, -275],
    [-190, -285], [-162, -340], [-130, -405], [-105, -500], [-75, -550],
    [-42, -590], [-20, -650],
  ],
  descent: [
    [-18, -680], [-54, -700], [-8, -725], [-62, -750],
    [-12, -778], [-42, -800], [0, -820],
  ],
  emberRoad: [[0, -820], [0, -835], [38, -880], [60, -920], [20, -960], [0, -985]],
  creek: [
    [54, -119], [24, -165], [-24, -235], [-60, -320], [-92, -405],
    [-105, -500], [-75, -565], [-44, -625], [-28, -681],
  ],
}

const LAKE = terrainExport('LAKE') || CONTRACT.lake
const ISLET = terrainExport('ISLET') || CONTRACT.islet

function point2(point) {
  if (Array.isArray(point)) return [Number(point[0]), Number(point[1])]
  if (point?.pos) return point2(point.pos)
  return [Number(point?.x), Number(point?.z)]
}

function validPoints(points) {
  if (!Array.isArray(points)) return null
  const out = points.map(point2).filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z))
  return out.length > 1 ? out : null
}

const PRIMARY_ROUTE = validPoints(terrainExport('PRIMARY_ROUTE_POINTS')) || CONTRACT.primary
const SECONDARY_ROUTE = validPoints(terrainExport('SECONDARY_ROUTE_POINTS')) || CONTRACT.secondary
const EASTVALE_SPUR = validPoints(terrainExport('EASTVALE_SPUR_POINTS'))
const DESCENT_ROUTE = validPoints(terrainExport('DESCENT_POINTS')) || CONTRACT.descent
const EMBER_ROUTE = validPoints(terrainExport('EMBER_ROUTE_POINTS') || terrainExport('EMBER_ROAD_POINTS')) || CONTRACT.emberRoad

function exportedCreekPoints() {
  const candidates = [
    terrainExport('CREEK_POINTS'),
    terrainExport('PLATEAU_CREEK_POINTS'),
    terrainExport('CREEK_P_POINTS'),
  ]
  for (const points of candidates) {
    const valid = validPoints(points)
    if (valid) return valid
  }
  return CONTRACT.creek
}

const CREEK_ROUTE = exportedCreekPoints()
const CREEK_LOW_ROUTE = validPoints(terrainExport('CREEK_L_POINTS'))

function grain(x, z) {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function polylineDistance(points, x, z) {
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]
    const [bx, bz] = points[i]
    const dx = bx - ax, dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)))
  }
  return best
}

function creekDist(x, z) {
  const distances = []
  const creekPInfo = terrainExport('creekPInfo')
  const creekLInfo = terrainExport('creekLInfo')
  const creekInfo = terrainExport('creekInfo')
  if (typeof creekPInfo === 'function') distances.push(creekPInfo(x, z).d)
  if (typeof creekLInfo === 'function') distances.push(creekLInfo(x, z).d)
  if (typeof creekInfo === 'function') distances.push(creekInfo(x, z).d)
  return distances.length ? Math.min(...distances) : polylineDistance(CREEK_ROUTE, x, z)
}

function routeDist(x, z) {
  const pathDist = terrainExport('pathDist')
  if (typeof pathDist === 'function') return pathDist(x, z)
  return Math.min(
    polylineDistance(PRIMARY_ROUTE, x, z),
    polylineDistance(SECONDARY_ROUTE, x, z),
    polylineDistance(EMBER_ROUTE, x, z),
  )
}

function descentDist(x, z) {
  const distance = terrainExport('descentDist')
  if (typeof distance === 'function') return distance(x, z)
  return polylineDistance(DESCENT_ROUTE, x, z)
}

function plateauEdgeDist(x, z) {
  const distance = terrainExport('plateauEdgeDist')
  if (typeof distance === 'function') return distance(x, z)
  const qx = Math.abs(x) - 220
  const qz = Math.abs(z + 320) - 340
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 40
}

// World bounds (the full Dawnreach opening region and northern Emberwild).
export const MAP = { X0: -285, X1: 285, Z0: 60, Z1: -1040 }
MAP.W = MAP.X1 - MAP.X0
MAP.H = MAP.Z0 - MAP.Z1

// North (-z) maps to the top of both canvases. One pixel remains one world
// unit so circular minimap range and bearing calculations stay undistorted.
export function worldToMapPx(x, z) { return [x - MAP.X0, z - MAP.Z1] }

const BIOMES = [
  { keys: ['dawnmeadow', 'dawn', 'meadow'], x: 0, z: -65, sx: 175, sz: 135, color: [112, 150, 72] },
  { keys: ['mistwood', 'mist'], x: -105, z: -275, sx: 120, sz: 160, color: [69, 111, 73] },
  { keys: ['amberstep', 'amberstephighlands', 'amber'], x: 115, z: -295, sx: 125, sz: 165, color: [154, 145, 68] },
  { keys: ['gloamfen', 'gloam', 'fen'], x: -105, z: -475, sx: 120, sz: 145, color: [65, 91, 72] },
  { keys: ['sunscar', 'sunscarexpanse'], x: 115, z: -490, sx: 125, sz: 145, color: [159, 111, 58] },
  { keys: ['crownspire', 'crown'], x: 0, z: -635, sx: 210, sz: 100, color: [119, 123, 108] },
]

function normalizedBiomeKey(key) {
  return String(key).toLowerCase().replace(/[^a-z]/g, '')
}

function exportedBiomeWeights(x, z) {
  const biomeWeightsAt = terrainExport('biomeWeightsAt')
  if (typeof biomeWeightsAt !== 'function') return null
  const weights = biomeWeightsAt(x, z)
  if (!weights) return null
  if (Array.isArray(weights) && weights.length >= BIOMES.length) return weights.slice(0, BIOMES.length)
  if (typeof weights !== 'object') return null
  return BIOMES.map((biome) => {
    for (const [key, value] of Object.entries(weights)) {
      if (biome.keys.includes(normalizedBiomeKey(key))) return Number(value) || 0
    }
    return 0
  })
}

function biomeColor(x, z, h) {
  let weights = exportedBiomeWeights(x, z)
  if (!weights || weights.every((weight) => weight <= 0)) {
    weights = BIOMES.map((biome) => {
      const dx = (x - biome.x) / biome.sx
      const dz = (z - biome.z) / biome.sz
      return Math.exp(-(dx * dx + dz * dz) * 1.55)
    })
  }
  const total = weights.reduce((sum, value) => sum + Math.max(0, value), 0) || 1
  const color = [0, 0, 0]
  for (let i = 0; i < BIOMES.length; i++) {
    const weight = Math.max(0, weights[i]) / total
    for (let channel = 0; channel < 3; channel++) color[channel] += BIOMES[i].color[channel] * weight
  }
  const relief = clamp((h - 22) / 28, 0, 1)
  return color.map((value, channel) => mix(value, channel === 2 ? 119 : 142, relief * 0.16))
}

let _base = null

function paintTerrainPixels(ctx) {
  const heights = new Float32Array(MAP.W * MAP.H)
  for (let py = 0; py < MAP.H; py++) {
    const z = MAP.Z1 + py
    for (let px = 0; px < MAP.W; px++) {
      heights[py * MAP.W + px] = terrain.groundHeight(MAP.X0 + px, z)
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
      const light = clamp(dx * 6.2 + dz * 5, -25, 25)
      const texture = (grain(x, z) - 0.5) * 8
      const edge = plateauEdgeDist(x, z)
      const road = routeDist(x, z)
      const creek = creekDist(x, z)
      const lake = Math.hypot(x - LAKE.x, z - LAKE.z)
      let color

      if (x >= -24 && x <= 24 && z >= -16 && z <= 22) {
        color = [177, 158, 121]
      } else if (edge >= 0 && edge < 15) {
        const cliffLight = clamp(0.44 + (15 - edge) * 0.022, 0.44, 0.75)
        color = [150 * cliffLight + 43, 132 * cliffLight + 38, 108 * cliffLight + 31]
      } else if (edge >= 15) {
        const ember = clamp((-z - 720) / 230, 0, 1)
        color = [mix(91, 132, ember), mix(89, 70, ember), mix(65, 49, ember)]
      } else {
        color = biomeColor(x, z, h)
      }

      // Authored routes have a dark cartographic shoulder and lighter center.
      const descent = descentDist(x, z)
      if (descent < 6.2) color = descent < 3.8 ? [177, 139, 84] : [121, 101, 74]
      if (road < 5.4) {
        if (road < 3.15) color = edge > 12 ? [144, 105, 72] : [179, 145, 91]
        else {
          const t = (road - 3.15) / 2.25
          const shoulder = edge > 12 ? [104, 76, 58] : [111, 99, 67]
          color = color.map((value, i) => mix(shoulder[i], value, t))
        }
      }

      if (lake < LAKE.r - 1.4 || creek < 3.2) color = [52, 102, 123]
      else if (lake < LAKE.r + 1.4 || creek < 4.8) color = [91, 127, 107]

      let contour = 1
      if (slope > 0.08) {
        const phase = Math.abs(h / 2.5 - Math.round(h / 2.5))
        if (phase < 0.032) contour = 0.81
      }
      const parchment = 0.045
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
  if (!points?.length) return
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
  for (const road of [PRIMARY_ROUTE, SECONDARY_ROUTE, EASTVALE_SPUR, EMBER_ROUTE]) {
    strokeRoute(ctx, road, 'rgba(61,43,28,0.54)', 2.2)
    strokeRoute(ctx, road, 'rgba(244,209,139,0.5)', 0.85, [3, 4])
  }
  strokeRoute(ctx, DESCENT_ROUTE, 'rgba(54,40,29,0.72)', 2.6)
  strokeRoute(ctx, DESCENT_ROUTE, 'rgba(224,177,108,0.5)', 0.9, [2, 3])
  strokeRoute(ctx, CREEK_ROUTE, 'rgba(39,83,105,0.7)', 1.35)
  strokeRoute(ctx, CREEK_LOW_ROUTE, 'rgba(39,83,105,0.7)', 1.35)

  // Cliff hatching follows the actual signed-distance rim and leaves the
  // descent corridor visually open.
  ctx.save()
  ctx.strokeStyle = 'rgba(64,48,35,0.38)'
  ctx.lineWidth = 0.8
  for (let z = MAP.Z1 + 4; z < MAP.Z0 - 4; z += 7) {
    for (let x = MAP.X0 + 4; x < MAP.X1 - 4; x += 7) {
      const edge = plateauEdgeDist(x, z)
      if (Math.abs(edge) > 2 || descentDist(x, z) < 9) continue
      const gx = plateauEdgeDist(x + 1, z) - plateauEdgeDist(x - 1, z)
      const gz = plateauEdgeDist(x, z + 1) - plateauEdgeDist(x, z - 1)
      const len = Math.hypot(gx, gz) || 1
      const [px, py] = worldToMapPx(x, z)
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(px + (gx / len) * 6, py + (gz / len) * 6)
      ctx.stroke()
    }
  }
  ctx.restore()

  // Lake shore and quiet wave ink.
  const [lx, ly] = worldToMapPx(LAKE.x, LAKE.z)
  ctx.save()
  ctx.beginPath(); ctx.arc(lx, ly, LAKE.r - 2, 0, Math.PI * 2); ctx.clip()
  ctx.strokeStyle = 'rgba(202,226,218,0.32)'
  ctx.lineWidth = 0.85
  for (let y = ly - LAKE.r; y <= ly + LAKE.r; y += 6) {
    ctx.beginPath()
    for (let x = lx - LAKE.r; x <= lx + LAKE.r; x += 3) {
      const waveY = y + Math.sin((x - lx) * 0.35 + y) * 0.8
      if (x === lx - LAKE.r) ctx.moveTo(x, waveY)
      else ctx.lineTo(x, waveY)
    }
    ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(48,71,66,0.75)'
  ctx.lineWidth = 1.35
  ctx.beginPath(); ctx.arc(lx, ly, LAKE.r, 0, Math.PI * 2); ctx.stroke()
  const [ix, iy] = worldToMapPx(ISLET.x, ISLET.z)
  ctx.fillStyle = '#8a9a55'; ctx.strokeStyle = '#3d4f35'; ctx.lineWidth = 1.1
  ctx.beginPath(); ctx.arc(ix, iy, ISLET.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()

  const vignette = ctx.createRadialGradient(MAP.W / 2, MAP.H / 2, MAP.W * 0.2, MAP.W / 2, MAP.H / 2, MAP.H * 0.58)
  vignette.addColorStop(0, 'rgba(255,235,182,0)')
  vignette.addColorStop(1, 'rgba(38,25,16,0.23)')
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

function landmark(aliases, fallback) {
  const landmarks = terrainExport('LANDMARKS')
  if (!landmarks || typeof landmarks !== 'object') return fallback
  const names = Array.isArray(aliases) ? aliases : [aliases]
  for (const [key, value] of Object.entries(landmarks)) {
    if (!names.includes(normalizedBiomeKey(key))) continue
    const [x, z] = point2(value)
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z]
  }
  return fallback
}

function drawPoi(ctx, x, z, type) {
  const [px, py] = worldToMapPx(x, z)
  ctx.save()
  ctx.translate(px, py)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#332719'
  ctx.fillStyle = '#e0c787'
  ctx.lineWidth = 1.6
  ctx.shadowColor = 'rgba(245,210,125,0.42)'
  ctx.shadowBlur = 4
  if (type === 'abbey') {
    ctx.fillRect(-7, -4, 14, 11); ctx.strokeRect(-7, -4, 14, 11)
    ctx.beginPath(); ctx.moveTo(-9, -4); ctx.lineTo(0, -13); ctx.lineTo(9, -4); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#6a5130'; ctx.fillRect(-1.5, 2, 3, 5)
  } else if (type === 'hamlet') {
    ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(-3, -6); ctx.lineTo(3, 3); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(7, -5); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill(); ctx.stroke()
  } else if (type === 'camp') {
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(8, 7); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 7); ctx.stroke()
  } else if (type === 'keep') {
    ctx.fillRect(-8, -7, 16, 14); ctx.strokeRect(-8, -7, 16, 14)
    ctx.fillRect(-11, -10, 5, 7); ctx.strokeRect(-11, -10, 5, 7)
    ctx.fillRect(6, -10, 5, 7); ctx.strokeRect(6, -10, 5, 7)
    ctx.fillStyle = '#7e4735'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill()
  } else if (type === 'shrine') {
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill(); ctx.stroke()
  } else if (type === 'watch') {
    ctx.fillRect(-4, -8, 8, 16); ctx.strokeRect(-4, -8, 8, 16)
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, -8); ctx.stroke()
  } else if (type === 'beacon') {
    ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(-3, -6); ctx.lineTo(3, -6); ctx.lineTo(7, 7); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#ee8f32'; ctx.beginPath(); ctx.arc(0, -10, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  } else if (type === 'ruins') {
    ctx.fillRect(-8, -7, 4, 14); ctx.strokeRect(-8, -7, 4, 14)
    ctx.fillRect(3, -3, 5, 10); ctx.strokeRect(3, -3, 5, 10)
    ctx.beginPath(); ctx.moveTo(-10, 8); ctx.lineTo(10, 8); ctx.stroke()
  } else if (type === 'cave') {
    ctx.fillStyle = '#6c5137'
    ctx.beginPath(); ctx.arc(0, 3, 8, Math.PI, 0); ctx.lineTo(8, 6); ctx.lineTo(-8, 6); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#2c241c'; ctx.beginPath(); ctx.arc(0, 3, 3.5, Math.PI, 0); ctx.fill()
  }
  ctx.restore()
}

function drawLabel(ctx, text, x, z, { size = 19, color = '#f1dfaf', align = 'center', caps = false } = {}) {
  const [px, py] = worldToMapPx(x, z)
  ctx.save()
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = `${caps ? '600' : 'italic 600'} ${size}px Georgia, serif`
  ctx.lineWidth = Math.max(3, size * 0.18)
  ctx.strokeStyle = 'rgba(37,27,19,0.82)'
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

  const dawnshire = landmark(['dawnshire', 'town'], [0, 10])
  const lake = landmark(['lakemira', 'lake'], [LAKE.x, LAKE.z])
  const eastvale = landmark('eastvale', [165, -220])
  const grove = landmark(['mistwoodgrove', 'grove'], [-78, -245])
  const perch = landmark(['cartographerperch', 'perch'], [-145, -330])
  const amberBeacon = landmark(['amberstepbeacon', 'beacon'], [105, -345])
  const sunscar = landmark(['sunscarruins', 'ruins'], [155, -485])
  const gloamfen = landmark('gloamfen', [-105, -500])
  const crownwatch = landmark('crownwatch', [-20, -650])
  const camp = landmark(['rellascamp', 'rellacamp', 'rellastagingcamp', 'camp'], [0, -835])
  const karhold = landmark(['karhold', 'karholdkeep'], [0, -985])

  drawPoi(ctx, dawnshire[0], dawnshire[1], 'abbey')
  drawPoi(ctx, lake[0], lake[1], 'shrine')
  drawPoi(ctx, eastvale[0], eastvale[1], 'hamlet')
  drawPoi(ctx, grove[0], grove[1], 'watch')
  drawPoi(ctx, perch[0], perch[1], 'watch')
  drawPoi(ctx, amberBeacon[0], amberBeacon[1], 'beacon')
  drawPoi(ctx, sunscar[0], sunscar[1], 'ruins')
  drawPoi(ctx, gloamfen[0], gloamfen[1], 'watch')
  drawPoi(ctx, crownwatch[0], crownwatch[1], 'beacon')
  drawPoi(ctx, camp[0], camp[1], 'camp')
  drawPoi(ctx, karhold[0], karhold[1], 'keep')
  drawPoi(ctx, 200, -270, 'cave')

  drawLabel(ctx, 'DAWNMEADOW', -100, -72, { size: 24, caps: true })
  drawLabel(ctx, 'MISTWOOD', -115, -238, { size: 24, caps: true })
  drawLabel(ctx, 'AMBERSTEP HIGHLANDS', 88, -290, { size: 19, color: '#f0d797', caps: true })
  drawLabel(ctx, 'GLOAMFEN', -120, -468, { size: 24, color: '#d8d4a5', caps: true })
  drawLabel(ctx, 'SUNSCAR EXPANSE', 95, -505, { size: 21, color: '#f2c18f', caps: true })
  drawLabel(ctx, 'CROWNSPIRE', 92, -610, { size: 24, color: '#e2ddcd', caps: true })
  drawLabel(ctx, 'THE DESCENT', -105, -752, { size: 22, color: '#e7cfaa', caps: true })
  drawLabel(ctx, 'THE EMBERWILD', 96, -884, { size: 25, color: '#e6b695', caps: true })

  drawLabel(ctx, 'Dawnshire', -42, 36, { size: 19 })
  drawLabel(ctx, 'Lake Mira', 129, -112, { size: 19, align: 'left' })
  drawLabel(ctx, 'Eastvale', 158, -196, { size: 18 })
  drawLabel(ctx, 'Mistwood Grove', -112, -214, { size: 16 })
  drawLabel(ctx, "Pell's Perch", -190, -310, { size: 15 })
  drawLabel(ctx, 'Dawnward Beacon', 100, -369, { size: 16 })
  drawLabel(ctx, 'Sunscar Ruins', 150, -458, { size: 16 })
  drawLabel(ctx, 'Crownwatch', -76, -645, { size: 17 })
  drawLabel(ctx, "Rella's Camp", 42, -835, { size: 17, align: 'left' })
  drawLabel(ctx, 'KARHOLD KEEP', 0, -1014, { size: 20, color: '#f0c8a0', caps: true })

  _worldMap = canvas
  return canvas
}
