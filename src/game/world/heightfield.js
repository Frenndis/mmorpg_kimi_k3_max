// Analytic world heightfield — SINGLE SOURCE OF TRUTH for terrain shape.
// World.groundHeight() evaluates groundHeight() here, and the terrain mesh is
// displaced with the exact same function, so they always match.
//
// Layout (units = meters, origin at abbey courtyard):
//   Dawnreach Plateau: rounded rect x∈[-160,160], z∈[-255,+50], corner r=40,
//     absolute height PLATEAU_H=18 (+ micro relief). Cliff band = edgeDist 0..12.
//   The Descent: switchback ramp carved through the cliff band (see DESCENT).
//   Lowland Emberwild: outside the plateau, y≈0, rugged noise, Karhold Keep.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function rectDist(x, z, x0, x1, z0, z1) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

// ---------------------------------------------------------------- plateau
export const PLATEAU_H = 18;
// Rounded rectangle: x∈[-160,160], z∈[-255,+50], corner radius 40.
const PR = { cx: 0, cz: -102.5, hx: 160, hz: 152.5, r: 40 };

// TRUE signed distance to the plateau boundary (negative inside, world units).
// This one function drives height blend, terrain coloring, and cliff collision.
export function plateauEdgeDist(x, z) {
  const qx = Math.abs(x - PR.cx) - (PR.hx - PR.r);
  const qz = Math.abs(z - PR.cz) - (PR.hz - PR.r);
  const ax = Math.max(qx, 0), az = Math.max(qz, 0);
  return Math.hypot(ax, az) + Math.min(Math.max(qx, qz), 0) - PR.r;
}

// ---------------------------------------------------------------- paths
function buildPath(pts) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, bx, bz, len, start: total });
    total += len;
  }
  return { pts, segs, total };
}

function pathInfo(path, x, z) {
  let bestD = Infinity, bestT = 0;
  for (const s of path.segs) {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const l2 = s.len * s.len || 1;
    const t = clamp01(((x - s.ax) * dx + (z - s.az) * dz) / l2);
    const d = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
    if (d < bestD) { bestD = d; bestT = (s.start + s.len * t) / path.total; }
  }
  return { d: bestD, t: bestT };
}

// One pass of Chaikin corner cutting (rounds the hairpins).
function chaikin(pts) {
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    out.push(
      [ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25],
      [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75],
    );
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// The Descent: switchback ramp, top terrace -> bottom terrace.
export const DESCENT_POINTS = [[-18, -240], [-20, -252], [-52, -268], [-14, -284], [-40, -300], [0, -316], [4, -322]];
const DESCENT_SMOOTH = buildPath(chaikin(DESCENT_POINTS));
const DESCENT_RAW = buildPath(DESCENT_POINTS);
// Turnouts: the carriageway widens to r≈6 near these hairpin points.
const TURNOUTS = [[-52, -268], [-14, -284], [-40, -300]];

// t (0 top -> 1 bottom) comes from the Chaikin-smoothed centerline; the
// distance also honors the raw polyline so the hairpin corners themselves
// stay carriageway-flat (they are the turnouts — wider by design).
export function descentInfo(x, z) {
  const s = pathInfo(DESCENT_SMOOTH, x, z);
  const r = pathInfo(DESCENT_RAW, x, z);
  return { d: Math.min(s.d, r.d), t: s.t };
}
export function descentDist(x, z) {
  return descentInfo(x, z).d;
}

// Roads on the plateau (dirt) and below (ash). Main road now ends at the
// watch post / descent entrance; the ember road starts at the descent bottom.
const MAIN_ROAD = buildPath([[0, 16], [0, -40], [-4, -90], [6, -140], [3, -190], [-10, -220], [-18, -240]]);
const BURROW_ROAD = buildPath([[6, -140], [45, -155], [80, -168], [102, -180]]);
const EAST_ROAD = buildPath([[45, -155], [80, -148], [120, -150]]);
const EMBER_ROAD = buildPath([[4, -322], [2, -340], [-4, -400], [0, -470]]);
// Short dirt spur from the plaza to the abbey door.
const SPUR_ROAD = buildPath([[-2, -14], [-8, -18], [-10, -21]]);

export function plateauPathDist(x, z) {
  return Math.min(
    pathInfo(MAIN_ROAD, x, z).d,
    pathInfo(BURROW_ROAD, x, z).d,
    pathInfo(EAST_ROAD, x, z).d,
    pathInfo(SPUR_ROAD, x, z).d,
  );
}
export function emberRoadDist(x, z) {
  return pathInfo(EMBER_ROAD, x, z).d;
}
export function pathDist(x, z) {
  return Math.min(plateauPathDist(x, z), emberRoadDist(x, z));
}

// ---------------------------------------------------------------- water
// Lake Mira + shrine islet + stepping stones.
export const LAKE = { x: 60, z: -60, r: 28, bed: 15.5, water: 16.4 };
export const ISLET = { x: 52, z: -62, r: 4.2, top: 17.8 };
// From the west shore (38,-58) to the islet's west edge — 5 stones, r≈1.2,
// gap ≈ 0.25m edge to edge (walkable hops; no swimming required).
export const STEPPING_STONES = (() => {
  const dir = [ISLET.x - 38, ISLET.z + 58];
  const len = Math.hypot(dir[0], dir[1]);
  dir[0] /= len; dir[1] /= len;
  const end = [ISLET.x - dir[0] * 4.0, ISLET.z - dir[1] * 4.0];
  const out = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    out.push([lerp(38, end[0], t), lerp(-58, end[1], t)]);
  }
  return out;
})();

// Plateau creek: drains Lake Mira's west shore north along the west fields
// to the waterfall lip at (-30,-252). Sampled longitudinal profile:
// bed 15.6 -> 15.45, water surface bed+0.8 (16.4 -> 16.25).
export const FALLS_LIP = { x: -30, z: -252 };
const CREEK_P = buildPath([[32, -60], [8, -88], [-10, -130], [-22, -175], [-28, -215], [-30, -252]]);
export const CREEK_P_POINTS = CREEK_P.pts;
export function creekPInfo(x, z) { return pathInfo(CREEK_P, x, z); }
// The bed profile — the water ribbon is built at creekPBedY(t) + 0.8.
export function creekPBedY(t) { return 15.6 - 0.15 * t; }

// Lowland creek: starts at the waterfall pool and winds into the Emberwild.
const CREEK_L = buildPath([[-33, -261], [-62, -282], [-72, -315], [-60, -350], [-70, -400]]);
export const CREEK_L_POINTS = CREEK_L.pts;
export function creekLInfo(x, z) { return pathInfo(CREEK_L, x, z); }

// ---------------------------------------------------------------- noise
function rolling(x, z) {
  return (
    Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017 - 0.6) * 1.5 +
    Math.sin(x * 0.043 - 0.4) * Math.sin(z * 0.031 + 2.1) * 0.8 +
    Math.cos(x * 0.011 + z * 0.008 + 0.9) * 1.1
  );
}

function rugged(x, z) {
  return (
    Math.sin(x * 0.05 + 3.1) * Math.cos(z * 0.043 + 0.7) * 1.6 +
    Math.sin(x * 0.09 - 1.2) * Math.sin(z * 0.07 + 2.4) * 0.7
  );
}

// ---------------------------------------------------------------- height
export function groundHeight(x, z) {
  const edge = plateauEdgeDist(x, z);
  const di = descentInfo(x, z);
  const eRoad = emberRoadDist(x, z);
  const shoulderD = 1 - smoothstep(4.5, 11, di.d);
  const shoulderE = 1 - smoothstep(4.5, 11, eRoad);
  const cp = creekPInfo(x, z);

  // ---------- lowland macro ----------
  let fLow = 1;
  fLow = Math.min(fLow, smoothstep(0, 18, Math.hypot(x, z + 480) - 30)); // keep clearing
  fLow = Math.min(fLow, smoothstep(3, 9, eRoad));                        // ember road
  let hLow = rolling(x, z) * fLow;

  // Emberwild ruggedness, fading in away from the cliff, FULLY suppressed
  // within the shoulder masks of the descent and of the ember road.
  const ruggedScale = 1 - Math.max(shoulderD, shoulderE);
  const ew = smoothstep(4, 30, edge);
  if (ew > 0 && ruggedScale > 0) hLow += ew * rugged(x, z) * (0.3 + 0.7 * fLow) * ruggedScale;

  // Lowland camp pads.
  hLow = lerp(hLow, 1.0, 1 - smoothstep(9, 14, Math.hypot(x, z + 310)));   // Rella's camp
  hLow = lerp(hLow, 0.6, 1 - smoothstep(6, 10, Math.hypot(x + 15, z + 330))); // Scout Vex

  // Lowland creek: banks flattened toward 1.0, bed carved to ≈-0.3 (water 0.2).
  const cl = creekLInfo(x, z);
  if (cl.d < 9) {
    const fade = 1 - smoothstep(0.85, 1, cl.t);
    hLow = lerp(hLow, 1.0, (1 - smoothstep(3, 7, cl.d)) * fade);
    hLow -= 1.3 * (1 - smoothstep(0.9, 3.2, cl.d)) * fade;
  }

  // ---------- plateau (absolute height, NOT additive) ----------
  let fMicro = 1;
  fMicro = Math.min(fMicro, smoothstep(0, 12, rectDist(x, z, -27, 24, -28, 22))); // courtyard + abbey
  fMicro = Math.min(fMicro, smoothstep(0, 10, Math.hypot(x - 100, z + 180) - 13)); // burrow
  fMicro = Math.min(fMicro, smoothstep(0, 6, rectDist(x, z, 108, 141, -161, -139))); // Eastvale hamlet
  fMicro = Math.min(fMicro, smoothstep(0, 5, Math.hypot(x + 18, z + 244) - 8));    // watch post
  fMicro = Math.min(fMicro, smoothstep(2.5, 8, plateauPathDist(x, z)));            // roads
  fMicro = Math.min(fMicro, smoothstep(3.5, 6, cp.d));                             // creek banks
  let hPlat = PLATEAU_H + rolling(x, z) * 0.35 * fMicro;

  // Lake Mira: bed carved from the absolute plateau height, gentle banks.
  hPlat = lerp(hPlat, LAKE.bed, 1 - smoothstep(20, 27, Math.hypot(x - LAKE.x, z - LAKE.z)));
  // Shrine islet rises above the water; stepping stones walk out to it.
  hPlat = lerp(hPlat, ISLET.top, 1 - smoothstep(4.2, 5.8, Math.hypot(x - ISLET.x, z - ISLET.z)));
  for (const s of STEPPING_STONES) {
    hPlat = lerp(hPlat, 16.6, 1 - smoothstep(1.0, 1.45, Math.hypot(x - s[0], z - s[1])));
  }
  // Plateau creek: sampled longitudinal bed profile, terminates at the lip.
  // Sharper channel wall (1.2 -> 3.2) so the bed reads incised ≥0.8 below the
  // banks. Where a road crosses, the bed rises to just under the water
  // surface AND the channel profile widens — a gentle shallow wading ford.
  if (cp.d < 5) {
    const prof = creekPBedY(cp.t);
    const ford = 1 - smoothstep(2, 3.5, pathDist(x, z));
    const wall = lerp(3.2, 7, ford);
    hPlat = lerp(hPlat, prof + 0.15 * ford, 1 - smoothstep(1.2, wall, cp.d));
  }

  // ---------- plateau <-> lowland blend over the 12m cliff band ----------
  const mask = 1 - smoothstep(0, 12, edge);
  let h = lerp(hLow, hPlat, mask);

  // ---------- descent ramp (applied AFTER the macro terrain) ----------
  if (di.d < 12) {
    let dTurn = Infinity;
    for (const tp of TURNOUTS) dTurn = Math.min(dTurn, Math.hypot(x - tp[0], z - tp[1]));
    const dEff = di.d - 1.5 * (1 - smoothstep(4, 7, dTurn)); // turnout widening
    const carriageway = 1 - smoothstep(3.5, 4.5, dEff);      // flat ≈8m road
    const rampH = 18.2 - 17.9 * di.t;                        // smooth ~12% grade
    // The creek channel wins over the ramp shoulder — the bed must not be
    // pushed uphill near the waterfall lip.
    const creekMask = 1 - smoothstep(1.2, 4.0, cp.d);
    const blend = Math.max(carriageway, shoulderD * 0.55) * (1 - creekMask);
    h = lerp(h, rampH, blend);
  }

  return h;
}
