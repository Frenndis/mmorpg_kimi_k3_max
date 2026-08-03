// Analytic world heightfield — SINGLE SOURCE OF TRUTH for terrain shape.
// World.groundHeight() evaluates groundHeight() here, and the terrain mesh is
// displaced with the exact same function, so they always match.
//
// Layout (units = meters, origin at abbey courtyard):
//   courtyard  x∈[-24,24],  z∈[-16,22]   (flattened to y≈0)
//   vale       z∈(-240,-16)              (rolling hills, amp ≤ ~3.4 off-path)
//   wall/gate  z = -238                  (ridge dips to 0 at the gate pass)
//   emberwild  z∈[-565,-240]             (same fn + extra ruggedness term)

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function rectDist(x, z, x0, x1, z0, z1) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return Math.hypot(dx, dz);
}

function segDist(x, z, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const len2 = abx * abx + abz * abz || 1;
  const t = clamp01(((x - ax) * abx + (z - az) * abz) / len2);
  return Math.hypot(x - (ax + abx * t), z - (az + abz * t));
}

// Roads. Main road: abbey (0,10) north through (0,-120) curving to the gate.
// Branch east to the Gnawrat Burrow. Ash road: gate -> Karhold Keep.
const MAIN_ROAD = [[0, 16], [0, -40], [-4, -90], [6, -140], [3, -190], [0, -238]];
const BURROW_ROAD = [[6, -140], [40, -158], [75, -170], [102, -180]];
const EMBER_ROAD = [[0, -238], [2, -320], [-4, -400], [0, -470]];

function polyDist(x, z, pts) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    d = Math.min(d, segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  }
  return d;
}

// Distance to the nearest dirt road (used for flattening + vertex painting).
export function pathDist(x, z) {
  return Math.min(
    polyDist(x, z, MAIN_ROAD),
    polyDist(x, z, BURROW_ROAD),
    polyDist(x, z, EMBER_ROAD),
  );
}

// Winding creek through the vale; crosses the main road (a ford) near z≈-95.
export const CREEK_Z0 = -18;   // north end fade start
export const CREEK_Z1 = -236;  // south end (before the wall)
export function creekCenterX(z) {
  return 26 * Math.sin((z + 95) * 0.028) + 10 * Math.sin((z + 40) * 0.06);
}
export function creekDist(x, z) {
  if (z > CREEK_Z0 || z < CREEK_Z1) return Infinity;
  return Math.abs(x - creekCenterX(z));
}

// Gentle rolling hills, max amplitude ≈ 3.4 before flattening masks.
function rolling(x, z) {
  return (
    Math.sin(x * 0.021 + 1.7) * Math.cos(z * 0.017 - 0.6) * 1.5 +
    Math.sin(x * 0.043 - 0.4) * Math.sin(z * 0.031 + 2.1) * 0.8 +
    Math.cos(x * 0.011 + z * 0.008 + 0.9) * 1.1
  );
}

// Rugged extra term blended in across the Emberwild.
function rugged(x, z) {
  return (
    Math.sin(x * 0.05 + 3.1) * Math.cos(z * 0.043 + 0.7) * 1.6 +
    Math.sin(x * 0.09 - 1.2) * Math.sin(z * 0.07 + 2.4) * 0.7
  );
}

export function groundHeight(x, z) {
  // Flatten factor: 0 = perfectly flat, 1 = full rolling hills.
  let f = 1;
  f = Math.min(f, smoothstep(0, 12, rectDist(x, z, -24, 24, -16, 22)));    // abbey courtyard
  f = Math.min(f, smoothstep(0, 8, rectDist(x, z, -12, 12, -248, -228)));  // gate pass
  f = Math.min(f, smoothstep(0, 10, Math.hypot(x - 100, z + 180) - 13));   // burrow clearing
  f = Math.min(f, smoothstep(0, 18, Math.hypot(x, z + 480) - 30));         // keep clearing
  f = Math.min(f, smoothstep(3.5, 10, pathDist(x, z)));                    // roads

  // Creek bed: flatten the surroundings so the channel reads at any hill phase.
  const cd = creekDist(x, z);
  if (cd !== Infinity) {
    const endFade = smoothstep(CREEK_Z0, CREEK_Z0 - 12, z) * (1 - smoothstep(CREEK_Z1 + 12, CREEK_Z1, z));
    f = Math.min(f, 1 - endFade * (1 - smoothstep(2, 7, cd)));
  }

  let h = rolling(x, z) * f;

  // Low ridge along the wall line; dips to exactly 0 at the gate pass (x≈0).
  h += 2.2 * Math.exp(-(((z + 238) / 14) ** 2)) * smoothstep(6, 18, Math.abs(x));

  // Emberwild ruggedness (fades in past the wall; roads/keep stay tamed by f).
  const ew = smoothstep(-246, -300, z);
  if (ew > 0) h += ew * rugged(x, z) * (0.3 + 0.7 * f);

  // Carve the creek channel (reduced at road crossings -> shallow ford).
  if (cd !== Infinity) {
    const endFade = smoothstep(CREEK_Z0, CREEK_Z0 - 12, z) * (1 - smoothstep(CREEK_Z1 + 12, CREEK_Z1, z));
    const ford = 0.35 + 0.65 * smoothstep(2, 5, pathDist(x, z));
    h -= 1.5 * (1 - smoothstep(0.8, 3.8, cd)) * endFade * ford;
  }

  return h;
}
