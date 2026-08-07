// Deterministic mob placement helpers.
//
// Initial anchors are generated from a golden-angle spiral and accepted only
// after deterministic rejection. The world-specific validator is supplied by
// the caller so this module stays usable by both the game and content checks.

export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const DEFAULT_WANDER_RADIUS = 3.5;
const DEFAULT_ANCHOR_MARGIN = 0.75;

function hashSeed(value) {
  let h = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 0x100000000;
}

export function isWithinSpawnArea(area, x, z, margin = 0) {
  const usableRadius = area.radius - margin;
  return usableRadius >= 0 && Math.hypot(x - area.cx, z - area.cz) <= usableRadius + 1e-7;
}

// `isValid` receives the candidate and the anchors already accepted for this
// area. It should query World for terrain, obstacles, water and zone rules.
export function generateSpawnAnchors(area, areaIndex, isValid = () => true) {
  const count = area.count;
  if (!Number.isInteger(count) || count < 1) throw new Error(`Cannot place ${area.mob}: invalid count ${count}`);

  const minSeparation = area.minSeparation ?? 0;
  const wanderRadius = area.wanderRadius ?? DEFAULT_WANDER_RADIUS;
  const anchorMargin = area.anchorMargin ?? DEFAULT_ANCHOR_MARGIN;
  const usableRadius = area.radius - wanderRadius - anchorMargin;
  if (usableRadius <= 0) {
    throw new Error(`Cannot place ${area.mob}: radius ${area.radius} leaves no room for wander`);
  }

  const attempts = Math.max(4096, count * 1024);
  const phase = hashSeed(`${areaIndex}:${area.mob}`) * Math.PI * 2;
  const ringSize = 64;
  const ringCount = Math.ceil(attempts / ringSize);
  const anchors = [];
  for (let candidateIndex = 0; candidateIndex < attempts && anchors.length < count; candidateIndex++) {
    // Probe the outside rings first so a small intentional pair cannot consume
    // the centre before its opposite anchor is considered. sqrt distributes
    // the rings by area; the golden angle distributes each ring's candidates.
    const ring = Math.floor(candidateIndex / ringSize);
    const slot = candidateIndex % ringSize;
    const radialFraction = 1 - (ring + 0.5) / ringCount;
    const radial = Math.sqrt(Math.max(0, radialFraction)) * usableRadius;
    const angle = phase + slot * GOLDEN_ANGLE + ring * 0.17320508075688773;
    const candidate = {
      x: area.cx + Math.cos(angle) * radial,
      z: area.cz + Math.sin(angle) * radial,
    };
    if (!isWithinSpawnArea(area, candidate.x, candidate.z, wanderRadius + anchorMargin)) continue;
    if (!isValid(candidate, anchors, candidateIndex)) continue;
    if (anchors.some((anchor) => Math.hypot(candidate.x - anchor.x, candidate.z - anchor.z) < minSeparation - 1e-7)) continue;
    anchors.push(candidate);
  }

  if (anchors.length !== count) {
    throw new Error(`Could not place ${count} ${area.mob} anchors in area ${areaIndex} with ${minSeparation}m separation`);
  }
  return anchors;
}

// Wander uses this bounded, local sampler. Runtime callers pass Math.random;
// checks can pass a seeded function to replay the exact same samples.
export function chooseWanderPoint(area, spawnPos, random = Math.random, isValid = () => true) {
  const radius = area.wanderRadius ?? DEFAULT_WANDER_RADIUS;
  for (let attempt = 0; attempt < 12; attempt++) {
    const angle = random() * Math.PI * 2;
    const distance = radius * (0.35 + 0.65 * Math.sqrt(random()));
    const candidate = {
      x: spawnPos.x + Math.cos(angle) * distance,
      z: spawnPos.z + Math.sin(angle) * distance,
    };
    if (isValid(candidate)) return candidate;
  }
  return null;
}

// Low-discrepancy samples used by spawncheck to exercise the full local
// wander disk without relying on a frame loop or random state.
export function sampleWanderDisk(area, spawnPos, count = 32) {
  const radius = area.wanderRadius ?? DEFAULT_WANDER_RADIUS;
  return Array.from({ length: count }, (_, i) => {
    const distance = radius * Math.sqrt((i + 0.5) / count);
    const angle = i * GOLDEN_ANGLE;
    return {
      x: spawnPos.x + Math.cos(angle) * distance,
      z: spawnPos.z + Math.sin(angle) * distance,
    };
  });
}
