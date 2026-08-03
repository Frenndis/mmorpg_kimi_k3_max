// Dump world obstacles near a point. Usage: node scripts/inspect-obstacles.mjs [x z r]
// Stubs just enough DOM for canvas textures.
globalThis.document = {
  createElement: (tag) => {
    if (tag !== 'canvas') throw new Error('only canvas');
    const ctx = new Proxy({}, {
      get: (t, k) => {
        if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        return () => {};
      },
      set: () => true,
    });
    return { width: 0, height: 0, getContext: () => ctx };
  },
};
globalThis.window = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, addEventListener: () => {} };

const THREE = await import('three');
const { World } = await import('../src/game/world/World.js');

const scene = new THREE.Scene();
const w = new World(scene);
const [qx, qz, qr] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? -17), Number(process.argv[4] ?? 15)];
const near = w.obstacles
  .map((o) => ({ ...o, d: Math.hypot(o.x - qx, o.z - qz) }))
  .filter((o) => d => true)
  .filter((o) => o.d - o.r < qr)
  .sort((a, b) => a.d - b.d);
console.log(`obstacles near (${qx},${qz}) within ${qr}u:`, near.length);
for (const o of near.slice(0, 40)) console.log(`  x=${o.x.toFixed(1)} z=${o.z.toFixed(1)} r=${o.r.toFixed(2)} d=${o.d.toFixed(1)}`);
console.log('total obstacles:', w.obstacles.length, 'colliders:', w.colliders.length);
// Simulate walking north from spawn along x=0.
let z = 10, blocked = 0;
for (; z > -240; z -= 0.1) {
  if (w.obstacles.some((o) => Math.hypot(0 - o.x, z - o.z) < o.r + 0.45)) { blocked++; }
}
console.log(`x=0 column: blocked samples from z=10..-240: ${blocked}`);
// Find corridor: for each z row, free x ranges near 0.
for (let zz = -12; zz > -30; zz -= 2) {
  const free = [];
  for (let x = -20; x <= 20; x += 0.5) {
    if (!w.obstacles.some((o) => Math.hypot(x - o.x, zz - o.z) < o.r + 0.45)) free.push(x);
  }
  const min = Math.min(...free), max = Math.max(...free);
  console.log(`z=${zz}: free x [${min} .. ${max}] (${free.length} samples)`);
}
