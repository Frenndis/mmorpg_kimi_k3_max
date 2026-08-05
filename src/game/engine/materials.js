// Shared materials & procedural texture helpers.
// House style (see docs/THREEJS_DETAIL_TECHNIQUES.md): MeshToonMaterial with a
// 4-step gradient ramp for characters/props, MeshStandardMaterial flat-shaded
// for terrain, canvas-painted textures where a surface needs "story".

import * as THREE from 'three';

let _gradient = null;
export function toonGradient() {
  if (_gradient) return _gradient;
  const data = new Uint8Array([90, 140, 200, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  _gradient = tex;
  return tex;
}

const _matCache = new Map();
export function toon(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (_matCache.has(key)) return _matCache.get(key);
  const mat = new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradient(),
    ...opts,
  });
  _matCache.set(key, mat);
  return mat;
}

export function flat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1, metalness: 0, ...opts });
}

// Paint a texture on a 2D canvas.
export function canvasTexture(size, drawFn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---- Procedural surfaces ----

export function woodTexture(base = '#7a5230', dark = '#5d3d22') {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = dark;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 1 + Math.random() * 2.5;
      ctx.beginPath();
      const y = (i / 14) * s + Math.random() * 6;
      ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.1 + i) * 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

export function stoneTexture(base = '#8d8578', dark = '#6e675c') {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    // Rough brick courses.
    const rows = 5;
    for (let r = 0; r <= rows; r++) {
      const y = (r / rows) * s;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const x = (((i + (r % 2) * 0.5) / 4) * s) % s;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + s / rows); ctx.stroke();
      }
    }
    // Speckle.
    ctx.globalAlpha = 0.15;
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? dark : '#fff';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
    ctx.globalAlpha = 1;
  });
}

export function roofTexture(base = '#4a6a8a', dark = '#3a5470') {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    for (let r = 0; r < 8; r++) {
      const y = (r / 8) * s;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const x = (((i + (r % 2) * 0.5) / 8) * s) % s;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + s / 8); ctx.stroke();
      }
    }
  });
}

// Simple face for NPCs/players (eyes + brows), painted per head side.
export function faceTexture(skin = '#e8b88a', mood = 'calm') {
  return canvasTexture(64, (ctx, s) => {
    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#2a2018';
    const ey = s * 0.42;
    // eyes
    ctx.beginPath(); ctx.arc(s * 0.32, ey, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.68, ey, 3.2, 0, Math.PI * 2); ctx.fill();
    // brows
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#4a3826';
    const tilt = mood === 'angry' ? 4 : mood === 'stern' ? 2 : 0;
    ctx.beginPath(); ctx.moveTo(s * 0.22, ey - 7 + tilt); ctx.lineTo(s * 0.42, ey - 8 - tilt); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.58, ey - 8 - tilt); ctx.lineTo(s * 0.78, ey - 7 + tilt); ctx.stroke();
    // mouth
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(s * 0.4, s * 0.68); ctx.lineTo(s * 0.6, s * 0.68); ctx.stroke();
  });
}

// Weapon mesh builders by category — attached to hand sockets.
export function buildWeaponMesh(itemId) {
  const g = new THREE.Group();
  const steel = flat(0xb8bcc4, { roughness: 0.35, metalness: 0.75 });
  const wood = new THREE.MeshToonMaterial({ color: 0x6a4526, gradientMap: toonGradient(), map: woodTexture() });
  const glowGold = new THREE.MeshStandardMaterial({ color: 0xffc861, emissive: 0xff9a2a, emissiveIntensity: 1.4 });

  const isStaff = /staff/i.test(itemId);
  const isMace = /mace/i.test(itemId);
  const isShiv = /shiv/i.test(itemId);
  // Exact ids only: 'emberwoldBow' is a warblade whose id happens to end in Bow.
  const isBow = /^(hunting|short|long)bow$/i.test(itemId);

  if (isBow) {
    // Two limbs angled off a short grip, plus a taut string down the front.
    const string = flat(0xd8d0bc, { roughness: 0.9 });
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.2, 6), wood);
    grip.position.y = 0.36;
    g.add(grip);
    for (const s of [1, -1]) {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.44, 5), wood);
      limb.position.set(0, 0.36 + s * 0.31, 0.05);
      limb.rotation.x = s * -0.26;
      g.add(limb);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.12, 5), steel);
      tip.position.set(0, 0.36 + s * 0.55, 0.12);
      tip.rotation.x = s * -0.5;
      g.add(tip);
    }
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.16, 3), string);
    cord.position.set(0, 0.36, 0.16);
    g.add(cord);
    g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    return g;
  }

  if (isStaff) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 6), wood);
    shaft.position.y = 0.35;
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), glowGold);
    orb.position.y = 1.16;
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 10), steel);
    crown.position.y = 1.16;
    crown.rotation.x = Math.PI / 2;
    g.add(shaft, orb, crown);
  } else if (isMace) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 6), wood);
    shaft.position.y = 0.3;
    const headM = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), steel);
    headM.position.y = 0.68;
    g.add(shaft, headM);
  } else {
    // Sword / shiv
    const L = isShiv ? 0.45 : 0.85;
    const W = isShiv ? 0.06 : 0.09;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(W, L, 0.02), steel);
    blade.position.y = 0.28 + L / 2;
    // Taper the tip.
    const tip = new THREE.Mesh(new THREE.ConeGeometry(W * 0.7, 0.14, 4), steel);
    tip.position.y = 0.28 + L + 0.06;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(isShiv ? 0.14 : 0.24, 0.035, 0.05), flat(0x8a6a2a, { metalness: 0.6, roughness: 0.4 }));
    guard.position.y = 0.27;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.22, 6), wood);
    grip.position.y = 0.15;
    g.add(blade, tip, guard, grip);
  }
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}
