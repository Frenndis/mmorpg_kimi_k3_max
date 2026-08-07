// Analytic geography QA for the expanded Dawnreach Plateau. This intentionally
// imports the heightfield directly: it checks the simulation source of truth,
// not a rendered terrain mesh or a duplicated test-only elevation model.

import * as terrain from '../src/game/world/heightfield.js'

const failures = []
const notes = []
const pass = (name, detail) => console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
const fail = (name, detail) => {
  failures.push({ name, detail })
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
}
const check = (name, condition, detail) => (condition ? pass(name, detail) : fail(name, detail))
const note = (message) => {
  notes.push(message)
  console.log(`INFO  ${message}`)
}
const near = (actual, expected, tolerance) => Math.abs(actual - expected) <= tolerance
const fmt = (value, digits = 2) => Number(value).toFixed(digits)
const norm = (value) => String(value).toLowerCase().replace(/[^a-z]/g, '')

if (typeof terrain.groundHeight !== 'function') {
  console.error('FAIL  heightfield must export groundHeight(x, z)')
  process.exit(1)
}

function point3(point) {
  if (Array.isArray(point)) return { x: Number(point[0]), z: Number(point[1]), y: Number(point[2]) }
  if (point?.pos) return point3(point.pos)
  return { x: Number(point?.x), z: Number(point?.z), y: Number(point?.y ?? point?.height) }
}

function points(value) {
  if (!Array.isArray(value)) return null
  const out = value.map(point3).filter(({ x, z }) => Number.isFinite(x) && Number.isFinite(z))
  return out.length > 1 ? out : null
}

function percentile(values, amount) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * amount))]
}

function sampleRoute(route, interval = 2) {
  const samples = []
  let travelled = 0
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(1, Math.ceil(length / interval))
    for (let step = i === 1 ? 0 : 1; step <= steps; step++) {
      const t = step / steps
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      if (samples.length) travelled += Math.hypot(x - samples.at(-1).x, z - samples.at(-1).z)
      samples.push({ x, z, y: terrain.groundHeight(x, z), s: travelled })
    }
  }
  return samples
}

// Road grade is measured over a rolling 10m run. Point-to-point one-meter
// differences exaggerate procedural microrelief and are not representative of
// the grade a player, mount, or cart experiences.
function routeGrades(route, window = 10) {
  const samples = sampleRoute(route)
  const grades = []
  let start = 0
  for (let end = 1; end < samples.length; end++) {
    while (start + 1 < end && samples[end].s - samples[start + 1].s >= window) start++
    const run = samples[end].s - samples[start].s
    if (run >= window * 0.85) grades.push(Math.abs(samples[end].y - samples[start].y) / run)
  }
  return grades
}

function routeCheck(name, route, limit) {
  const grades = routeGrades(route)
  const max = Math.max(...grades)
  const p95 = percentile(grades, 0.95)
  check(`${name} grade`, max <= limit, `max ${fmt(max * 100, 1)}%, p95 ${fmt(p95 * 100, 1)}%, limit ${fmt(limit * 100, 0)}%`)

  const authored = route.filter(({ y }) => Number.isFinite(y))
  if (authored.length) {
    const deviations = authored.map(({ x, z, y }) => Math.abs(terrain.groundHeight(x, z) - y))
    check(`${name} authored profile`, Math.max(...deviations) <= 2.25, `maximum centerline deviation ${fmt(Math.max(...deviations))}m`)
  }
}

function findBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null
  const entries = new Map(Object.entries(bounds).map(([key, value]) => [norm(key), Number(value)]))
  const value = (...keys) => {
    for (const key of keys) if (Number.isFinite(entries.get(key))) return entries.get(key)
    return undefined
  }
  const result = {
    x0: value('x0', 'xmin', 'minx', 'west'),
    x1: value('x1', 'xmax', 'maxx', 'east'),
    z0: value('z0', 'zmax', 'maxz', 'south'),
    z1: value('z1', 'zmin', 'minz', 'north'),
  }
  return Object.values(result).every(Number.isFinite) ? result : null
}

console.log('Dawnreach expanded-world geography QA\n')

const worldBounds = findBounds(terrain.WORLD_BOUNDS)
if (worldBounds) {
  check(
    'playable world bounds',
    worldBounds.x0 <= -285 && worldBounds.x1 >= 285 && worldBounds.z0 >= 60 && worldBounds.z1 <= -1040,
    `x ${worldBounds.x0}..${worldBounds.x1}, z ${worldBounds.z0}..${worldBounds.z1}`,
  )
} else {
  note('WORLD_BOUNDS export not detected; coordinate probes remain active')
}

const BIOMES = [
  { name: 'Dawnmeadow', key: 'dawnmeadow', x: 0, z: -60, lo: 23, hi: 27 },
  { name: 'Mistwood', key: 'mistwood', x: -115, z: -255, lo: 26, hi: 35 },
  { name: 'Amberstep Highlands', key: 'amberstep', x: 105, z: -345, lo: 29, hi: 42 },
  { name: 'Gloamfen', key: 'gloamfen', x: -105, z: -500, lo: 19, hi: 24 },
  { name: 'Sunscar Expanse', key: 'sunscar', x: 120, z: -500, lo: 27, hi: 38 },
  { name: 'Crownspire', key: 'crownspire', x: -20, z: -650, lo: 35, hi: 48 },
]

const centerHeights = []
const neighborhoodHeights = []
for (const biome of BIOMES) {
  const height = terrain.groundHeight(biome.x, biome.z)
  centerHeights.push(height)
  check(
    `${biome.name} center elevation`,
    height >= biome.lo - 0.75 && height <= biome.hi + 0.75,
    `y=${fmt(height)}m at (${biome.x}, ${biome.z}); expected about ${biome.lo}–${biome.hi}m`,
  )

  for (const dx of [-24, 0, 24]) {
    for (const dz of [-24, 0, 24]) neighborhoodHeights.push(terrain.groundHeight(biome.x + dx, biome.z + dz))
  }

  if (typeof terrain.biomeAt === 'function') {
    const actual = norm(terrain.biomeAt(biome.x, biome.z))
    check(`${biome.name} identity`, actual.includes(biome.key), `biomeAt returned “${actual || 'empty'}”`)
  }
}

const centerSpread = Math.max(...centerHeights) - Math.min(...centerHeights)
check('biome center elevation spread', centerSpread >= 8, `${fmt(centerSpread)}m across six biome centers`)
const neighborhoodSpread = Math.max(...neighborhoodHeights) - Math.min(...neighborhoodHeights)
check('basin-to-overlook relief', Math.min(...neighborhoodHeights) <= 24.75 && Math.max(...neighborhoodHeights) >= 40, `${fmt(neighborhoodSpread)}m sampled relief`)

const FALLBACK_PRIMARY = points([
  [0, 16, 24], [0, -48, 24], [34, -78, 24], [43, -112, 23.8], [58, -138, 25],
  [105, -172, 28], [165, -220, 32], [145, -278, 35], [105, -345, 40],
  [90, -440, 34], [145, -550, 34], [108, -590, 37], [35, -630, 42],
  [-20, -650, 43], [-18, -680, 42],
])
const FALLBACK_SECONDARY = points([
  [43, -112, 23.8], [12, -157, 27], [-70, -220, 30], [-115, -255, 32],
  [-155, -275, 35], [-190, -285, 38], [-162, -340, 32], [-130, -405, 26],
  [-105, -500, 22.5], [-75, -550, 26], [-42, -590, 33], [-20, -650, 43],
])
const primary = points(terrain.PRIMARY_ROUTE_POINTS) || FALLBACK_PRIMARY
const secondary = points(terrain.SECONDARY_ROUTE_POINTS) || FALLBACK_SECONDARY
if (!terrain.PRIMARY_ROUTE_POINTS) note('PRIMARY_ROUTE_POINTS export not detected; checking the documented primary polyline')
if (!terrain.SECONDARY_ROUTE_POINTS) note('SECONDARY_ROUTE_POINTS export not detected; checking the documented secondary polyline')
routeCheck('primary route', primary, 0.18)
routeCheck('secondary route', secondary, 0.18)

if (typeof terrain.plateauEdgeDist === 'function') {
  const rim = [[0, 60], [260, -320], [-260, -320], [0, -700]]
  const errors = rim.map(([x, z]) => Math.abs(terrain.plateauEdgeDist(x, z)))
  check('plateau rim coordinates', Math.max(...errors) <= 18, `maximum boundary offset ${fmt(Math.max(...errors))}m`)
  check('plateau interior sign', terrain.plateauEdgeDist(0, -300) < -20, `center signed distance ${fmt(terrain.plateauEdgeDist(0, -300))}m`)
  check('plateau exterior sign', terrain.plateauEdgeDist(280, -300) > 0, `outer signed distance ${fmt(terrain.plateauEdgeDist(280, -300))}m`)
} else {
  note('plateauEdgeDist export not detected; rim signed-distance checks skipped')
}

const descent = points(terrain.DESCENT_POINTS)
if (descent && typeof terrain.descentDist === 'function') {
  const centerlineErrors = descent.map(({ x, z }) => terrain.descentDist(x, z))
  check('descent centerline coordinates', Math.max(...centerlineErrors) <= 2.5, `maximum distance ${fmt(Math.max(...centerlineErrors))}m`)
  routeCheck('descent switchbacks', descent, 0.20)
} else {
  note('DESCENT_POINTS/descentDist pair not detected; endpoint checks remain active')
}

const top = { x: -18, z: -680, y: terrain.groundHeight(-18, -680) }
const bottom = { x: 0, z: -820, y: terrain.groundHeight(0, -820) }
check('descent vertical transition', top.y - bottom.y >= 28, `top ${fmt(top.y)}m, bottom ${fmt(bottom.y)}m, drop ${fmt(top.y - bottom.y)}m`)
if (typeof terrain.descentDist === 'function') {
  check('descent contract endpoints', terrain.descentDist(top.x, top.z) <= 4 && terrain.descentDist(bottom.x, bottom.z) <= 5, `top d=${fmt(terrain.descentDist(top.x, top.z))}, bottom d=${fmt(terrain.descentDist(bottom.x, bottom.z))}`)
}

const lake = terrain.LAKE
if (lake) {
  check('Lake Mira location', near(lake.x, 80, 2) && near(lake.z, -110, 2), `center (${lake.x}, ${lake.z})`)
  check('Lake Mira water level', Number.isFinite(lake.water) && near(lake.water, 22.2, 1), `water y=${lake.water}`)
  if (terrain.ISLET) {
    const islandDistance = Math.hypot(terrain.ISLET.x - lake.x, terrain.ISLET.z - lake.z)
    check('Lake Mira islet containment', islandDistance + terrain.ISLET.r < lake.r + 1, `islet edge ${fmt(islandDistance + terrain.ISLET.r)}m from lake center`)
  }
  const stones = points(terrain.STEPPING_STONES)
  if (stones && terrain.ISLET) {
    const gaps = stones.slice(1).map((stone, i) => Math.hypot(stone.x - stones[i].x, stone.z - stones[i].z))
    const firstRadius = Math.hypot(stones[0].x - lake.x, stones[0].z - lake.z)
    const lastIslandDistance = Math.hypot(stones.at(-1).x - terrain.ISLET.x, stones.at(-1).z - terrain.ISLET.z)
    check('Lake Mira stepping-stone continuity', Math.max(...gaps) <= 3.75, `largest center gap ${fmt(Math.max(...gaps))}m`)
    const deepRadius = Number.isFinite(lake.deepR) ? lake.deepR : lake.r * 0.75
    check('Lake Mira walkable endpoints', firstRadius >= deepRadius - 1 && lastIslandDistance <= terrain.ISLET.r + 1, `bank radius ${fmt(firstRadius)}m, islet gap ${fmt(lastIslandDistance)}m`)
  }
} else {
  fail('Lake Mira export', 'LAKE is required for terrain, water, collision, and atlas agreement')
}

const creek = points(terrain.CREEK_POINTS || terrain.PLATEAU_CREEK_POINTS || terrain.CREEK_P_POINTS)
if (creek && lake) {
  const first = creek[0], last = creek.at(-1)
  const headDistance = Math.hypot(first.x - lake.x, first.z - lake.z)
  const gaps = creek.slice(1).map((point, i) => Math.hypot(point.x - creek[i].x, point.z - creek[i].z))
  check('creek connection to Lake Mira', headDistance <= lake.r + 16, `head ${fmt(headDistance)}m from lake center`)
  check('creek control-point continuity', Math.max(...gaps) <= 120, `largest control gap ${fmt(Math.max(...gaps))}m`)
  if (terrain.FALLS_LIP) {
    const fallsDistance = Math.hypot(last.x - terrain.FALLS_LIP.x, last.z - terrain.FALLS_LIP.z)
    check('creek connection to falls', fallsDistance <= 16, `tail ${fmt(fallsDistance)}m from FALLS_LIP`)
  } else {
    note('FALLS_LIP export not detected; creek tail-to-falls check skipped')
  }

  const profile = creek.map(({ x, z }) => terrain.groundHeight(x, z))
  const uphill = profile.slice(1).map((height, i) => height - profile[i])
  note(`creek ground profile ${profile.map((height) => fmt(height, 1)).join(' → ')}m; largest uphill step ${fmt(Math.max(...uphill), 1)}m`)
} else {
  note('creek point export not detected; water continuity checks are limited to Lake Mira')
}

const lowlandCreek = points(terrain.CREEK_L_POINTS)
if (lowlandCreek && terrain.FALLS_LIP) {
  const first = lowlandCreek[0], last = lowlandCreek.at(-1)
  const fallsGap = Math.hypot(first.x - terrain.FALLS_LIP.x, first.z - terrain.FALLS_LIP.z)
  const gaps = lowlandCreek.slice(1).map((point, i) => Math.hypot(point.x - lowlandCreek[i].x, point.z - lowlandCreek[i].z))
  check('falls-to-lowland water continuity', fallsGap <= 20, `lowland head ${fmt(fallsGap)}m from FALLS_LIP`)
  check('lowland creek control continuity', Math.max(...gaps) <= 140, `largest control gap ${fmt(Math.max(...gaps))}m`)
  check('lowland creek reaches world north', last.z <= -1015, `tail at (${last.x}, ${last.z})`)
}

console.log(`\n${failures.length ? `${failures.length} geography check(s) failed` : 'All geography checks passed'}${notes.length ? ` (${notes.length} informational note${notes.length === 1 ? '' : 's'})` : ''}.`)
if (failures.length) process.exitCode = 1
