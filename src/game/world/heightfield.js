// Analytic Dawnreach heightfield -- the single source of truth for terrain,
// roads, water and macro collision.  Coordinates are intentionally exported:
// the atlas/minimap and content data can share the physical world contract
// without duplicating magic numbers.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

const northward = (z, start, end) => smoothstep(start, end, -z);
const bell = (x, z, cx, cz, inner, outer) => 1 - smoothstep(inner, outer, Math.hypot(x - cx, z - cz));
const freezePoints = (points) => Object.freeze(points.map((point) => Object.freeze(point)));

function rectDist(x, z, x0, x1, z0, z1) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

// ---------------------------------------------------------------- world
export const WORLD_BOUNDS = Object.freeze({ minX: -285, maxX: 285, minZ: -1040, maxZ: 60 });
export const PLATEAU_BOUNDS = Object.freeze({ minX: -260, maxX: 260, minZ: -700, maxZ: 60, cornerRadius: 55 });
export const PLATEAU_H = 24; // Dawnshire's town terrace.

export const LANDMARKS = Object.freeze({
  dawnshire: Object.freeze({ x: 0, z: 10 }),
  lakeMira: Object.freeze({ x: 80, z: -110 }),
  eastvale: Object.freeze({ x: 165, z: -220 }),
  mistwoodGrove: Object.freeze({ x: -115, z: -255 }),
  cartographerPerch: Object.freeze({ x: -190, z: -285 }),
  amberstepBeacon: Object.freeze({ x: 105, z: -345 }),
  sunscarArchivist: Object.freeze({ x: 90, z: -440 }),
  sunscarSentinel: Object.freeze({ x: 145, z: -550 }),
  gloamfen: Object.freeze({ x: -105, z: -500 }),
  lostPatrol: Object.freeze({ x: -155, z: -520 }),
  crownwatch: Object.freeze({ x: -20, z: -650 }),
  wardenArena: Object.freeze({ x: 35, z: -665 }),
  crownOverlook: Object.freeze({ x: 150, z: -630 }),
  descentTop: Object.freeze({ x: -18, z: -680 }),
  emberwildCamp: Object.freeze({ x: 0, z: -835 }),
  karhold: Object.freeze({ x: 0, z: -985 }),
});

// Rounded rectangle centered at (0,-320): x +/-260, z +60..-700.
const PR = { cx: 0, cz: -320, hx: 260, hz: 380, r: 55 };

// True signed distance to the plateau boundary (negative inside, metres).
// This drives the cliff mesh, painting and the bidirectional rim sweep test.
export function plateauEdgeDist(x, z) {
  const qx = Math.abs(x - PR.cx) - (PR.hx - PR.r);
  const qz = Math.abs(z - PR.cz) - (PR.hz - PR.r);
  const ax = Math.max(qx, 0), az = Math.max(qz, 0);
  return Math.hypot(ax, az) + Math.min(Math.max(qx, qz), 0) - PR.r;
}

// ---------------------------------------------------------------- paths
function buildPath(points) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ ax: a[0], az: a[1], ay: a[2], bx: b[0], bz: b[1], by: b[2], len, start: total });
    total += len;
  }
  return { pts: points, segs, total };
}

function pathInfo(path, x, z) {
  let bestD = Infinity, bestT = 0, bestY;
  for (const s of path.segs) {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const l2 = s.len * s.len || 1;
    const u = clamp01(((x - s.ax) * dx + (z - s.az) * dz) / l2);
    const d = Math.hypot(x - (s.ax + dx * u), z - (s.az + dz * u));
    if (d < bestD) {
      bestD = d;
      bestT = (s.start + s.len * u) / path.total;
      bestY = s.ay === undefined || s.by === undefined ? undefined : lerp(s.ay, s.by, u);
    }
  }
  return { d: bestD, t: bestT, y: bestY };
}

function chaikin(points) {
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    out.push(
      [lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)],
      [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)],
    );
  }
  out.push(points[points.length - 1]);
  return out;
}

// Road control points carry an explicit grade elevation.  Blending terrain to
// these centerlines keeps ordinary routes comfortably below the 18% contract.
export const PRIMARY_ROUTE_POINTS = freezePoints([
  [0, 16, 24], [0, -48, 24], [34, -78, 24], [43, -112, 23.8],
  [58, -138, 25], [105, -172, 28], [165, -220, 32], [145, -278, 35],
  [105, -345, 40], [90, -440, 34], [145, -550, 34],
  [108, -590, 37], [35, -630, 42], [-20, -650, 43], [-18, -680, 42],
]);
export const SECONDARY_ROUTE_POINTS = freezePoints([
  [43, -112, 23.8], [12, -157, 27], [-70, -220, 30], [-115, -255, 32],
  [-155, -275, 35], [-190, -285, 38], [-162, -340, 32], [-130, -405, 26],
  [-105, -500, 22.5], [-75, -550, 26], [-42, -590, 33], [-20, -650, 43],
]);
export const EASTVALE_SPUR_POINTS = freezePoints([
  [105, -172, 28], [132, -192, 30], [165, -220, 32], [200, -270, 34],
]);

const PRIMARY_ROAD = buildPath(PRIMARY_ROUTE_POINTS);
const SECONDARY_ROAD = buildPath(SECONDARY_ROUTE_POINTS);
const EASTVALE_SPUR = buildPath(EASTVALE_SPUR_POINTS);
const SPUR_ROAD = buildPath([[-2, -14, 24], [-8, -18, 24], [-10, -21, 24]]);
const PLATEAU_ROADS = [PRIMARY_ROAD, SECONDARY_ROAD, EASTVALE_SPUR, SPUR_ROAD];

export const DESCENT_POINTS = freezePoints([
  [-18, -680], [-22, -700], [-72, -720], [-20, -745],
  [-68, -772], [24, -800], [0, -820],
]);
const DESCENT_SMOOTH = buildPath(chaikin(DESCENT_POINTS));
const DESCENT_RAW = buildPath(DESCENT_POINTS);
const TURNOUTS = [DESCENT_POINTS[2], DESCENT_POINTS[3], DESCENT_POINTS[4]];

export const EMBER_ROAD_POINTS = freezePoints([
  [0, -820, 1.1], [0, -835, 1], [-12, -900, 0.8], [0, -985, 0.5], [0, -1030, 0.4],
]);
const EMBER_ROAD = buildPath(EMBER_ROAD_POINTS);

export function descentInfo(x, z) {
  const smooth = pathInfo(DESCENT_SMOOTH, x, z);
  const raw = pathInfo(DESCENT_RAW, x, z);
  return { d: Math.min(smooth.d, raw.d), t: smooth.t };
}
export function descentDist(x, z) { return descentInfo(x, z).d; }

function nearestRoadInfo(roads, x, z) {
  let best = { d: Infinity, t: 0, y: undefined };
  for (const road of roads) {
    const info = pathInfo(road, x, z);
    if (info.d < best.d) best = info;
  }
  return best;
}

export function plateauPathInfo(x, z) { return nearestRoadInfo(PLATEAU_ROADS, x, z); }
export function plateauPathDist(x, z) { return plateauPathInfo(x, z).d; }
export function emberRoadDist(x, z) { return pathInfo(EMBER_ROAD, x, z).d; }
export function pathDist(x, z) { return Math.min(plateauPathDist(x, z), emberRoadDist(x, z)); }

// ---------------------------------------------------------------- water
export const LAKE = Object.freeze({ x: 80, z: -110, r: 34, surfaceR: 31, deepR: 25, bed: 21.15, water: 22.2 });
export const ISLET = Object.freeze({ x: 80, z: -112, r: 4.6, top: 23.35 });

// A continuous walkable chain from the west/south-west bank to the islet.
export const STEPPING_STONES = Object.freeze((() => {
  const start = [50.5, -104.5];
  const dx = ISLET.x - start[0], dz = ISLET.z - start[1];
  const len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const end = [ISLET.x - ux * (ISLET.r - 0.2), ISLET.z - uz * (ISLET.r - 0.2)];
  return Array.from({ length: 10 }, (_, i) => {
    const t = i / 9;
    return Object.freeze([lerp(start[0], end[0], t), lerp(start[1], end[1], t)]);
  });
})());

// Lake Mira feeds the Mistwood gully, broadens through Gloamfen and reaches
// the rim beside the descent.  Its surface drops 2.65m over ~650m.
export const FALLS_LIP = Object.freeze({ x: -36, z: -696 });
const CREEK_P = buildPath([
  [50, -116], [25, -154], [-18, -205], [-68, -270], [-103, -345],
  [-95, -420], [-70, -500], [-50, -570], [-40, -635], [-36, -696],
]);
export const CREEK_P_POINTS = Object.freeze(CREEK_P.pts.map((p) => Object.freeze(p.slice(0, 2))));
export function creekPInfo(x, z) { return pathInfo(CREEK_P, x, z); }
export function creekPBedY(t) { return 21.35 - 2.65 * t; }

const CREEK_L = buildPath([
  [-36, -708], [-88, -732], [-116, -780], [-91, -835], [-70, -905], [-94, -1028],
]);
export const CREEK_L_POINTS = Object.freeze(CREEK_L.pts.map((p) => Object.freeze(p.slice(0, 2))));
export function creekLInfo(x, z) { return pathInfo(CREEK_L, x, z); }

// ---------------------------------------------------------------- biomes
// Smooth weights are used for terrain/palette blending; biomeAt is the stable,
// discrete public classifier used by zone labels and the atlas.
export function biomeWeightsAt(x, z) {
  if (plateauEdgeDist(x, z) > 0) {
    return { dawnmeadow: 0, mistwood: 0, amberstep: 0, gloamfen: 0, sunscar: 0, crownspire: 0, emberwild: 1 };
  }

  const west = 1 - smoothstep(-18, 42, x);
  const east = smoothstep(-30, 48, x);
  // A sheltered meadow arm follows the lake road into Eastvale. It keeps the
  // level 3–5 hamlet and burrow visually connected to Dawnshire while the
  // higher, drier Amberstep shelves remain visible beyond it.
  const eastvaleMeadow = 1 - smoothstep(48, 85, Math.hypot((x - 175) * 0.7, z + 240));
  const eastvaleApproach = bell(x, z, 115, -180, 18, 60);
  const mistBand = northward(z, 120, 185) * (1 - northward(z, 365, 435));
  const amberBand = northward(z, 135, 200) * (1 - northward(z, 390, 455));
  const fenBand = northward(z, 350, 430) * (1 - northward(z, 560, 630));
  const sunBand = northward(z, 375, 445) * (1 - northward(z, 565, 635));
  const crown = northward(z, 535, 625) * 2.5;
  const raw = {
    dawnmeadow: Math.max(0.025, 1 - northward(z, 110, 205))
      + eastvaleMeadow * 2.2 + eastvaleApproach * 1.8,
    mistwood: mistBand * west,
    amberstep: amberBand * east,
    gloamfen: fenBand * west * 1.25,
    sunscar: sunBand * east * 1.2,
    crownspire: crown,
    emberwild: 0,
  };
  const total = Object.values(raw).reduce((sum, value) => sum + value, 0) || 1;
  for (const key of Object.keys(raw)) raw[key] /= total;
  return raw;
}

export function biomeAt(x, z) {
  if (descentDist(x, z) < 8 && z <= -676) return 'descent';
  const weights = biomeWeightsAt(x, z);
  let best = 'dawnmeadow', value = -1;
  for (const [name, weight] of Object.entries(weights)) {
    if (weight > value) { best = name; value = weight; }
  }
  return best;
}

// ---------------------------------------------------------------- noise
function rolling(x, z) {
  return (
    Math.sin(x * 0.018 + 1.7) * Math.cos(z * 0.014 - 0.6) * 1.45 +
    Math.sin(x * 0.039 - 0.4) * Math.sin(z * 0.027 + 2.1) * 0.72 +
    Math.cos(x * 0.009 + z * 0.007 + 0.9) * 0.9
  );
}

function rugged(x, z) {
  return (
    Math.sin(x * 0.046 + 3.1) * Math.cos(z * 0.038 + 0.7) * 1.6 +
    Math.sin(x * 0.083 - 1.2) * Math.sin(z * 0.064 + 2.4) * 0.7
  );
}

function plateauMacroHeight(x, z) {
  const noise = rolling(x, z);
  const dawn = 24.8 + noise * 0.5 + 1.2 * northward(z, 60, 145);

  // Pine shelves climb west and north; the perch is a deliberate high shelf.
  const mist = 27.2 + noise * 0.75
    + 3.2 * smoothstep(28, 125, -x)
    + 3.4 * northward(z, 205, 345)
    + 3.2 * bell(x, z, -190, -285, 10, 42);

  // Broad stacked sandstone terraces rise toward the east and beacon shelf.
  const amber = 29.2 + noise * 0.62
    + 3.5 * smoothstep(30, 145, x)
    + 4.8 * northward(z, 190, 350)
    + 4.0 * bell(x, z, 105, -345, 10, 52);

  // A rain-catching floor, enclosed by raised banks with dry navigable islands.
  const fenCenterD = Math.hypot((x + 78) * 0.75, (z + 485) * 0.55);
  const fen = 20.7 + noise * 0.34
    + 3.1 * smoothstep(42, 108, fenCenterD)
    + 2.5 * bell(x, z, -62, -468, 8, 26)
    + 2.2 * bell(x, z, -124, -515, 7, 24);

  // Rain-shadow shelves are high and warm, with readable shallow ravines.
  const gullies = Math.max(0, Math.sin((x + z * 0.36) * 0.045)) * northward(z, 405, 570);
  const sun = 28.8 + noise * 0.72
    + 4.4 * smoothstep(25, 165, x)
    + 2.8 * northward(z, 420, 555)
    - 3.5 * gullies;

  // The crown converges into a 48m alpine spine, then eases to the road lip.
  const crown = 34.5 + noise * 0.55
    + 10.5 * northward(z, 550, 680)
    + 3.1 * bell(x, z, -20, -650, 12, 72)
    - 2.5 * smoothstep(125, 240, Math.abs(x));

  const w = biomeWeightsAt(x, z);
  return dawn * w.dawnmeadow + mist * w.mistwood + amber * w.amberstep
    + fen * w.gloamfen + sun * w.sunscar + crown * w.crownspire;
}

// ---------------------------------------------------------------- height
export function groundHeight(x, z) {
  const edge = plateauEdgeDist(x, z);
  const di = descentInfo(x, z);
  const eRoad = pathInfo(EMBER_ROAD, x, z);
  const roadShoulder = 1 - smoothstep(4.5, 13, eRoad.d);
  const descentShoulder = 1 - smoothstep(4.8, 13, di.d);

  // Emberwild lowland: rugged but with a controlled road and readable pads.
  let hLow = 0.7 + rolling(x, z) * 0.45 + rugged(x, z) * 0.65;
  hLow = lerp(hLow, eRoad.y ?? hLow, roadShoulder);
  hLow = lerp(hLow, 1.0, bell(x, z, 0, -835, 9, 17));
  hLow = lerp(hLow, 0.5, bell(x, z, 0, -985, 18, 26));

  const cl = creekLInfo(x, z);
  if (cl.d < 11) {
    hLow = lerp(hLow, 0.8, 1 - smoothstep(3.2, 8.5, cl.d));
    hLow -= 1.0 * (1 - smoothstep(1.2, 3.4, cl.d));
  }

  // Plateau macro, then landmark pads and controlled road grades.
  let hPlat = plateauMacroHeight(x, z);
  hPlat = lerp(hPlat, PLATEAU_H, 1 - smoothstep(0, 12, rectDist(x, z, -27, 24, -28, 22)));
  hPlat = lerp(hPlat, 32, bell(x, z, 165, -220, 13, 24));
  hPlat = lerp(hPlat, 34, bell(x, z, 200, -270, 9, 17));
  hPlat = lerp(hPlat, 40, bell(x, z, 105, -345, 8, 18));
  hPlat = lerp(hPlat, 38, bell(x, z, -190, -285, 7, 15));
  hPlat = lerp(hPlat, 43, bell(x, z, -20, -650, 9, 20));
  hPlat = lerp(hPlat, 44, bell(x, z, 35, -665, 13, 26));
  hPlat = lerp(hPlat, 45, bell(x, z, 150, -630, 9, 22));

  const pRoad = plateauPathInfo(x, z);
  // Lake basin, shrine islet and its walkable stone chain.
  const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
  hPlat = lerp(hPlat, LAKE.bed, 1 - smoothstep(29, 38, lakeD));
  hPlat = lerp(hPlat, ISLET.top, 1 - smoothstep(ISLET.r, ISLET.r + 1.8, Math.hypot(x - ISLET.x, z - ISLET.z)));
  for (const [sx, sz] of STEPPING_STONES) {
    hPlat = lerp(hPlat, LAKE.water + 0.18, 1 - smoothstep(1.25, 1.65, Math.hypot(x - sx, z - sz)));
  }

  // Roads are laid over the macro/basin terrain so their authored elevation
  // is the final walking grade, rather than inheriting steep lake banks.
  hPlat = lerp(hPlat, pRoad.y ?? hPlat, 1 - smoothstep(4.2, 13, pRoad.d));

  // Creek channel.  Road crossings become broad ankle-deep fords; elsewhere
  // the 0.8m channel remains a collision-blocked geographic divider.
  const cp = creekPInfo(x, z);
  if (cp.d < 60) {
    const bed = creekPBedY(cp.t);
    const ford = 1 - smoothstep(4.5, 8, plateauPathDist(x, z));
    // The transverse Lake Mira crossing is a genuine ankle-deep ford. Farther
    // north, where roads meet the deep fen ravine, the authored road profile
    // remains a raised causeway instead of plunging several metres.
    const lakeFord = bell(x, z, 47.5, -119.8, 5, 30);
    const wall = lerp(3.5, lakeFord > 0 ? 55 : 7.5, ford);
    const raisedCrossing = Math.max(bed + 0.52, (pRoad.y ?? bed) - 0.18);
    const fordBed = lerp(raisedCrossing, bed + 0.58, lakeFord);
    hPlat = lerp(hPlat, lerp(bed, fordBed, ford), 1 - smoothstep(1.25, wall, cp.d));
  }

  // Plateau-to-lowland cliff band.  Outside the signed rim it falls over 16m.
  const plateauMask = 1 - smoothstep(0, 16, edge);
  let h = lerp(hLow, hPlat, plateauMask);

  // The switchback is applied last, carving a continuous ramp below the 18%
  // route contract from Crownspire to the lowland. Turnouts widen the lane.
  if (di.d < 14 && z <= -679.75) {
    let dTurn = Infinity;
    for (const [tx, tz] of TURNOUTS) dTurn = Math.min(dTurn, Math.hypot(x - tx, z - tz));
    const widenedD = di.d - 1.7 * (1 - smoothstep(4, 8, dTurn));
    const carriageway = 1 - smoothstep(4.2, 5.2, widenedD);
    const rampH = lerp(42, 1.1, di.t);
    const creekMask = 1 - smoothstep(1.5, 4.2, cp.d);
    const blend = Math.max(carriageway, descentShoulder * 0.48) * (1 - creekMask);
    h = lerp(h, rampH, blend);
  }

  return h;
}
