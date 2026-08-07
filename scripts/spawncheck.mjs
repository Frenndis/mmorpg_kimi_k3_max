// Deterministic spawn/wander contract check. This boots the procedural World
// without a renderer, then exercises the same World queries used by Game/Mob.
import * as THREE from 'three';
import { NPCS } from '../src/game/data/quests.js';
import { SPAWN_AREAS } from '../src/game/data/mobs.js';
import {
  chooseWanderPoint,
  generateSpawnAnchors,
  isWithinSpawnArea,
} from '../src/game/data/spawnPositions.js';

// World materials use a canvas when running in the browser. The tiny context
// stub keeps this check headless and matches the existing inspect-obstacles
// diagnostic pattern.
globalThis.document = {
  createElement: (tag) => {
    if (tag !== 'canvas') throw new Error(`spawncheck cannot create ${tag}`);
    const ctx = new Proxy({}, {
      get: (target, key) => {
        if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        return () => {};
      },
      set: () => true,
    });
    return { width: 0, height: 0, getContext: () => ctx };
  },
};
globalThis.window = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, addEventListener: () => {} };

const { World } = await import('../src/game/world/World.js');
const world = new World(new THREE.Scene());
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const forbiddenPoints = Object.values(NPCS).map((npc) => ({ x: npc.pos[0], z: npc.pos[2], r: 2.5 }));

const validSpawn = (area, point) => (
  world.zoneAt(point) === area.zone
  && world.isMobSpawnClear(point.x, point.z, 0.75, {
    avoidRoutes: area.avoidRoutes !== false,
    forbiddenPoints,
  })
);

function makeAnchors() {
  return SPAWN_AREAS.map((area, areaIndex) => generateSpawnAnchors(
    area,
    areaIndex,
    (candidate) => validSpawn(area, candidate),
  ));
}

const anchors = makeAnchors();
const repeat = makeAnchors();
check(JSON.stringify(anchors) === JSON.stringify(repeat), 'anchor generation is not deterministic');

let total = 0;
let globalMin = Infinity;
let youngWolfMin = Infinity;
let youngWolfWanderFloor = Infinity;
const wanderSamples = [];

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 0x100000000;
  };
}

for (const [areaIndex, area] of SPAWN_AREAS.entries()) {
  const areaAnchors = anchors[areaIndex];
  total += areaAnchors.length;
  check(areaAnchors.length === area.count, `area ${areaIndex} generated ${areaAnchors.length}/${area.count} anchors`);

  let areaMin = Infinity;
  for (let i = 0; i < areaAnchors.length; i++) {
    const anchor = areaAnchors[i];
    check(isWithinSpawnArea(area, anchor.x, anchor.z, area.wanderRadius + 0.75), `area ${areaIndex} anchor ${i} lacks wander boundary margin`);
    check(validSpawn(area, anchor), `area ${areaIndex} anchor ${i} is not World-valid`);
    check(Number.isFinite(world.groundHeight(anchor.x, anchor.z)), `area ${areaIndex} anchor ${i} has invalid terrain height`);
    for (let j = i + 1; j < areaAnchors.length; j++) {
      const distance = Math.hypot(anchor.x - areaAnchors[j].x, anchor.z - areaAnchors[j].z);
      areaMin = Math.min(areaMin, distance);
      globalMin = Math.min(globalMin, distance);
    }
  }
  if (Number.isFinite(areaMin)) check(areaMin + 1e-6 >= area.minSeparation, `area ${areaIndex} min separation ${areaMin.toFixed(2)} < ${area.minSeparation}`);
  if (area.mob === 'youngWolf' && Number.isFinite(areaMin)) {
    youngWolfMin = Math.min(youngWolfMin, areaMin);
    youngWolfWanderFloor = Math.min(youngWolfWanderFloor, areaMin - 2 * area.wanderRadius);
  }

  const random = seeded(0x9e3779b9 ^ areaIndex);
  const sampleTargets = [];
  for (const [mobIndex, anchor] of areaAnchors.entries()) {
    for (let sample = 0; sample < 12; sample++) {
      const target = chooseWanderPoint(area, anchor, random, (candidate) => (
        isWithinSpawnArea(area, candidate.x, candidate.z, 0.5)
        && world.zoneAt(candidate) === area.zone
        && world.isMobSpawnClear(candidate.x, candidate.z, 0.5, {
          avoidRoutes: area.avoidRoutes !== false,
          forbiddenPoints,
        })
        && world.isWalkable(candidate.x, candidate.z, 0.5, anchor.x, anchor.z)
      ));
      check(!!target, `area ${areaIndex} mob ${mobIndex} could not find a valid local wander target`);
      if (!target) continue;
      const localDistance = Math.hypot(target.x - anchor.x, target.z - anchor.z);
      check(localDistance <= area.wanderRadius + 1e-6, `area ${areaIndex} mob ${mobIndex} wandered beyond local radius`);
      check(isWithinSpawnArea(area, target.x, target.z, 0.5), `area ${areaIndex} mob ${mobIndex} wandered outside area`);
      check(Number.isFinite(world.groundHeight(target.x, target.z)), `area ${areaIndex} mob ${mobIndex} target has invalid height`);
      sampleTargets.push({ areaIndex, mobIndex, localDistance, target });
    }
  }
  wanderSamples.push(...sampleTargets);
}

check(total === SPAWN_AREAS.reduce((sum, area) => sum + area.count, 0), 'spawncheck instance total changed');
check(youngWolfMin >= 10, `Young Wolf anchors only reached ${youngWolfMin.toFixed(2)}m`);
check(youngWolfWanderFloor >= 4.5, `Young Wolf theoretical wander floor is ${youngWolfWanderFloor.toFixed(2)}m`);
check(wanderSamples.length > 0 && wanderSamples.some((sample) => sample.localDistance > 0.5), 'wander samples did not move around individual spawnPos anchors');

console.log(`spawn instances: ${total}`);
console.log(`global intra-area min separation: ${globalMin.toFixed(2)}m`);
console.log(`Young Wolves min anchor separation: ${youngWolfMin.toFixed(2)}m; theoretical wander floor: ${youngWolfWanderFloor.toFixed(2)}m`);
console.log(`wander samples: ${wanderSamples.length}; max local displacement: ${Math.max(...wanderSamples.map((sample) => sample.localDistance)).toFixed(2)}m`);

if (failures.length) {
  console.error(`\n${failures.length} spawn contract failure(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('spawn contracts passed');
