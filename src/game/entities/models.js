// Character & creature models — everything procedural, built from primitives.
// House style per docs/THREEJS_DETAIL_TECHNIQUES.md §6: multi-material primitive
// bodies, socket-based weapon attachment, sine-driven node-hierarchy animation,
// canvas-texture faces, emissive accents. No external assets.
//
// Public API (the sim depends on this exact shape):
//   buildHumanoid(kind)             kind: 'warrior'|'mage'|'priest'|'ranger'|'guard'|'priestess'|'vendor'|'innkeeper'|'scout'
//   buildMob(type, tint, scale)     type: 'wolf'|'gnawrat'|'boar'|'spider'|'revenant'
//                                   (the ranger's wolf pup is buildMob('wolf', tint, 0.6))
//   -> ModelInstance { group, height, socket, animate(state, dt, t), setDead(dead), dispose() }
//   group origin is at the feet; the model FACES +Z when group.rotation.y === 0.
//
// PERFORMANCE: all primitive geometries are shared through a module-level cache
// (see geo() below) — two models of the same type reuse the exact same
// THREE.BufferGeometry instances, so spawning N mobs costs the geometry of one.
// Cached geometries are NEVER disposed. Materials come from the shared toon()
// cache (materials.js) or the flatShared() cache below; only materials that are
// mutated per-instance (emissive pulses) or carry a unique canvas texture
// (faces) are instance-owned, and only those are freed by dispose().

import * as THREE from 'three';
import { toon, flat, faceTexture, buildWeaponMesh, toonGradient } from '../engine/materials.js';

// ---------- shared geometry cache ----------
// Cached geometries are tagged userData.shared and are never disposed; they
// live for the lifetime of the module (same policy as the toon() material cache).
const _geoCache = new Map();
function geo(key, factory) {
  let g = _geoCache.get(key);
  if (!g) {
    g = factory();
    g.userData.shared = true;
    _geoCache.set(key, g);
  }
  return g;
}

const box = (x, y, z) => geo(`box|${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z));
const cyl = (rt, rb, h, s = 8, open = false) =>
  geo(`cyl|${rt}|${rb}|${h}|${s}|${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open));
// theta > 0 -> partial sphere (cap) covering theta * PI from the top; 0 -> full sphere
const sph = (r, w = 10, h = 8, theta = 0) =>
  geo(`sph|${r}|${w}|${h}|${theta}`, () =>
    theta > 0
      ? new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, Math.PI * theta)
      : new THREE.SphereGeometry(r, w, h));
const cone = (r, h, s = 6) => geo(`cone|${r}|${h}|${s}`, () => new THREE.ConeGeometry(r, h, s));
const circle = (r, s = 6) => geo(`circ|${r}|${s}`, () => new THREE.CircleGeometry(r, s));
const torus = (r, t, rs = 5, ts = 8) => geo(`torus|${r}|${t}|${rs}|${ts}`, () => new THREE.TorusGeometry(r, t, rs, ts));
const capsule = (r, l, c = 4, s = 8) => geo(`caps|${r}|${l}|${c}|${s}`, () => new THREE.CapsuleGeometry(r, l, c, s));

// Limb segment hanging down from its pivot (translate baked into the cached geo).
function segGeo(len, rTop, rBot) {
  return geo(`seg|${len}|${rTop}|${rBot}`, () => {
    const g = new THREE.CylinderGeometry(rTop, rBot, len, 7);
    g.translate(0, -len / 2, 0);
    return g;
  });
}
// Segment pointing along -Z (tails).
function segZGeo(len, rTop, rBot) {
  return geo(`segZ|${len}|${rTop}|${rBot}`, () => {
    const g = new THREE.CylinderGeometry(rTop, rBot, len, 6);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -len / 2);
    return g;
  });
}
// Cape panel hanging down from its hinge.
function capeGeo(w, len) {
  return geo(`cape|${w}|${len}`, () => {
    const g = new THREE.BoxGeometry(w, len, 0.015);
    g.translate(0, -len / 2, 0);
    return g;
  });
}
// Skirt / cloth cone hanging down from the waist, optionally open-ended.
function skirtGeo(rt, rb, h, s, open) {
  return geo(`skirt|${rt}|${rb}|${h}|${s}|${open}`, () => {
    const g = new THREE.CylinderGeometry(rt, rb, h, s, 1, open);
    g.translate(0, -h / 2, 0);
    return g;
  });
}

// ---------- shared flat-material cache ----------
// MeshStandardMaterial twins of the toon() cache, for materials that are never
// mutated per instance. Materials that ARE mutated (emissive pulses) or own a
// unique texture (faces) must stay instance-owned via own() instead.
const _flatCache = new Map();
function flatShared(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = _flatCache.get(key);
  if (!m) {
    m = flat(color, opts);
    _flatCache.set(key, m);
  }
  return m;
}

// ---------- small build helpers ----------

function M(geoObj, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geoObj, mat);
  m.position.set(x, y, z);
  m.castShadow = true;          // characters cast, but do not receive, shadows
  return m;
}

function G(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

// Limb mesh: cylinder hanging down from its pivot group's origin,
// so rotating the group rotates around the joint (doc §6.3).
function seg(len, rTop, rBot, mat) {
  return M(segGeo(len, rTop, rBot), mat);
}

// Segment mesh pointing along -Z (tails, snouts).
function segZ(len, rTop, rBot, mat) {
  return M(segZGeo(len, rTop, rBot), mat);
}

// Mark a material as owned by one instance so dispose() can free it.
// toon()/flatShared() materials are shared via caches and must never be
// disposed per-instance.
function own(mat) {
  mat.userData.owned = true;
  return mat;
}

function dark(hex, f = 0.6) {
  return new THREE.Color(hex).multiplyScalar(f).getHex();
}

function css(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

function disposeGroup(group) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    // Shared cached geometries are never disposed (they outlive any instance).
    if (!(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m && m.userData && m.userData.owned) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}

// ---------- shared animation shell ----------
// poseFn(refs, ctx) does the model-specific work. ctx fields:
//   walk (0..1 blend), phase (walk cycle), swing = sin(phase), speed,
//   atk (-1 idle, else 0..1 over ~0.35s), casting, stunned, airborne,
//   deadK (0..1 fall), t, dt
// Optional animate() state flags (absent = no-op):
//   airborne  boolean — feet off the ground: humanoids swap the walk cycle for an air pose
//   flinch    number  — seconds of hit recoil left; drives an additive backward lean

// Hit recoil: full lean at FLINCH_REF seconds left, scaling down as flinch decays.
const FLINCH_LEAN = 0.12;
const FLINCH_REF = 0.25;

function createInstance(group, height, socket, refs, poseFn) {
  const S = { phase: 0, walk: 0, attackT: -1, deadT: 0, prevAttacking: false, flinchLean: 0 };
  const ctx = {};

  function animate(state, dt, t) {
    state = state || {};
    dt = typeof dt === 'number' && dt > 0 ? Math.min(dt, 0.1) : 0;
    t = typeof t === 'number' ? t : 0;

    // Death: fall over 0.5s (smoothstep) and stay.
    if (state.dead) {
      S.deadT += dt;
      const k = Math.min(S.deadT / 0.5, 1);
      ctx.deadK = k * k * (3 - 2 * k);
    } else {
      S.deadT = 0;
      ctx.deadK = 0;
    }

    // Attack: one-shot swing on the rising edge of state.attacking (~0.35s + settle).
    if (state.attacking && !S.prevAttacking) S.attackT = 0;
    S.prevAttacking = !!state.attacking;
    if (S.attackT >= 0) {
      S.attackT += dt;
      if (S.attackT >= 0.45) S.attackT = -1;
    }
    ctx.atk = S.attackT >= 0 ? Math.min(S.attackT / 0.35, 1) : -1;

    // Walk blend + speed-scaled phase (dt = 0 safe: no division anywhere).
    const targetW = state.moving && !state.dead ? 1 : 0;
    S.walk += (targetW - S.walk) * Math.min(1, dt * 8);
    if (Math.abs(S.walk - targetW) < 0.001) S.walk = targetW;
    const spd = state.moving ? Math.max(state.speed || 0, 0.5) : 0;
    S.phase += dt * (4 + spd * 1.8);

    ctx.walk = S.walk;
    ctx.phase = S.phase;
    ctx.swing = Math.sin(S.phase);
    ctx.speed = spd;
    ctx.casting = !!state.casting && !state.dead;
    ctx.stunned = !!state.stunned && !state.dead;
    ctx.airborne = !!state.airborne && !state.dead;
    ctx.t = t;
    ctx.dt = dt;

    // Flinch recoil is an additive offset on the shared fall pivot, so it composes
    // with whatever the walk/attack cycle poses. Undo the previous frame's offset
    // BEFORE posing: models that write fall.rotation.x absolutely overwrite it
    // anyway, and models that leave it alone get their base value back — so the
    // lean never accumulates and never outlives the flinch.
    if (refs.fall && S.flinchLean !== 0) {
      refs.fall.rotation.x -= S.flinchLean;
      S.flinchLean = 0;
    }

    poseFn(refs, ctx);

    const flinch = state.dead ? 0 : Math.min(Math.max(state.flinch || 0, 0), FLINCH_REF);
    if (flinch > 0 && refs.fall) {
      S.flinchLean = -FLINCH_LEAN * (flinch / FLINCH_REF); // negative = lean back
      refs.fall.rotation.x += S.flinchLean;
    }
  }

  function setDead(dead) {
    S.deadT = 0;
    S.attackT = -1;
    S.prevAttacking = false;
    if (refs.fall && S.flinchLean !== 0) { // drop any live recoil: the death pose wins
      refs.fall.rotation.x -= S.flinchLean;
      S.flinchLean = 0;
    }
    if (!dead && refs.fall) {
      refs.fall.rotation.set(0, 0, 0);
      refs.fall.position.set(0, 0, 0);
    }
  }

  return { group, height, socket, animate, setDead, dispose: () => disposeGroup(group) };
}

// Attack swing curve shared by weapon arms: wind-up back, then a fast strike.
function swingCurve(a) {
  if (a < 0.35) {
    const u = a / 0.35;
    return 0.3 + u * u * 1.7;      // wind up to +2.0 (arm raised back)
  }
  const u = (a - 0.35) / 0.65;
  return 2.0 - 3.4 * u * u;        // accelerating chop down to -1.4
}

// ---------- humanoids ----------

const HUMANOIDS = {
  warrior:   { skin: 0xe0aa78, mood: 'stern', cloth: 0x8a2f2f, trim: 0xc8a03a, hair: 0x3a2a18, style: 'plate' },
  mage:      { skin: 0xe8b88a, mood: 'calm',  cloth: 0x3a4a9a, trim: 0x7ab8d8, hair: 0x2a2a30, style: 'robe', hat: true, wideSleeves: true },
  priest:    { skin: 0xe0b088, mood: 'calm',  cloth: 0xe6dfc8, trim: 0xc8a03a, hair: 0x6a5a48, style: 'robe', hood: true, pads: true },
  ranger:    { skin: 0xd8a878, mood: 'stern', cloth: 0x44603a, trim: 0x8a6a42, hair: 0x4a3a22, style: 'leather', hood: true, cape: 0x2f4a2a, quiver: true },
  priestess: { skin: 0xf0c49a, mood: 'calm',  cloth: 0xdde4f0, trim: 0x8ab8d8, hair: 0x8a6a3a, style: 'robe', hood: true, pads: true, cape: 0x7a9cc0 },
  guard:     { skin: 0xd8a070, mood: 'stern', cloth: 0x707880, trim: 0x8a2f2f, hair: 0x4a3a28, style: 'mail', helmet: true, cape: 0x8a2f2f, spear: true },
  vendor:    { skin: 0xe0aa78, mood: 'calm',  cloth: 0x7a8a4a, trim: 0x8a6a42, hair: 0x5a4a38, style: 'apron' },
  innkeeper: { skin: 0xe8b88a, mood: 'calm',  cloth: 0x9a5a3a, trim: 0xd8cbb0, hair: 0x3a2a1a, style: 'apron' },
  scout:     { skin: 0xd8a878, mood: 'stern', cloth: 0x6a5238, trim: 0x4a5a3a, hair: 0x2a2018, style: 'leather', hood: true, cape: 0x4a5a3a },
};

// Cape: chain of hinged plane-like boxes that sway in animate (doc §6.3).
function buildCape(parent, mat, width, segLen, segs) {
  const joints = [];
  let p = G(parent, 0, 1.46, -0.165);
  joints.push(p);
  for (let i = 0; i < segs; i++) {
    p.add(M(capeGeo(width - i * 0.02, segLen), mat));
    if (i < segs - 1) {
      p = G(p, 0, -segLen, 0);
      joints.push(p);
    }
  }
  return joints;
}

function buildSpear() {
  const spear = new THREE.Group();
  const shaftMat = toon(0x6a4526);
  const steel = flatShared(0xb8bcc4, { metalness: 0.75, roughness: 0.35 });
  spear.add(M(cyl(0.022, 0.026, 1.9, 6), shaftMat, 0, 0.55, 0));
  spear.add(M(cone(0.05, 0.28, 6), steel, 0, 1.63, 0));
  spear.add(M(cyl(0.045, 0.045, 0.03, 6), steel, 0, 1.47, 0)); // socket collar
  const butt = M(cone(0.03, 0.1, 6), steel, 0, -0.45, 0);
  butt.rotation.x = Math.PI;
  spear.add(butt);
  return spear;
}

export function buildHumanoid(kind) {
  const pal = HUMANOIDS[kind] || HUMANOIDS.vendor;
  const group = new THREE.Group();
  const fall = G(group); // death fall + run lean pivot at the feet

  // Materials (3–5+ distinct per model; toon()/flatShared() are cache-shared,
  // only the face texture material is instance-owned).
  const skinMat = toon(pal.skin);
  const clothMat = toon(pal.cloth);
  const trimMat = toon(pal.trim);
  const leatherMat = toon(0x6a4a30);
  const hairMat = toon(pal.hair);
  const bootMat = toon(0x4a3524);
  const pantsMat = toon(0x5a4632);
  const metalMat = flatShared(0x9aa2ac, { metalness: 0.75, roughness: 0.4 });
  const mailMat = flatShared(0x707880, { metalness: 0.5, roughness: 0.6 });

  const isPlate = pal.style === 'plate';
  const isMail = pal.style === 'mail';
  const isRobe = pal.style === 'robe';
  const isLeather = pal.style === 'leather';
  const torsoMat = isPlate ? metalMat : isMail ? mailMat : isLeather ? leatherMat : clothMat;
  const legMat = isPlate || isMail ? metalMat : isRobe ? clothMat : pantsMat;

  // Pelvis + belt + buckle
  fall.add(M(box(0.3, 0.16, 0.2), torsoMat, 0, 0.94, 0));
  fall.add(M(cyl(0.175, 0.185, 0.07, 8), leatherMat, 0, 1.0, 0));
  fall.add(M(box(0.07, 0.05, 0.03), trimMat, 0, 1.0, 0.175));

  // Torso (wrapped in a group for breathing scale + twist)
  const torsoG = G(fall, 0, 1.22, 0);
  torsoG.add(M(cyl(0.175, 0.155, 0.46, 8), torsoMat));
  torsoG.add(M(cyl(0.19, 0.18, 0.08, 8), torsoMat, 0, 0.22, 0)); // collar

  // Legs: hip pivot -> thigh -> knee pivot -> shin -> boot + cuff
  function buildLeg(side) {
    const hip = G(fall, side * 0.11, 0.9, 0);
    hip.add(seg(0.42, 0.075, 0.06, legMat));
    const knee = G(hip, 0, -0.42, 0);
    knee.add(seg(0.36, 0.055, 0.05, isPlate ? metalMat : legMat));
    knee.add(M(cyl(0.075, 0.07, 0.06, 7), isPlate ? metalMat : leatherMat, 0, -0.32, 0)); // cuff
    knee.add(M(box(0.11, 0.12, 0.2), bootMat, 0, -0.4, 0.03)); // boot w/ toe
    return { hip, knee };
  }
  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  // Arms: shoulder pivot -> upper -> elbow pivot -> forearm -> hand (+socket on right)
  function buildArm(side) {
    const shoulder = G(fall, side * 0.26, 1.4, 0);
    const rolledSleeves = pal.style === 'apron';
    shoulder.add(seg(0.28, 0.06, 0.05, isPlate || isMail ? torsoMat : clothMat));
    const elbow = G(shoulder, 0, -0.28, 0);
    const foreR = pal.wideSleeves ? [0.08, 0.105] : [0.05, 0.042];
    elbow.add(seg(0.26, foreR[0], foreR[1], rolledSleeves ? skinMat : clothMat));
    elbow.add(M(box(0.07, 0.09, 0.07), skinMat, 0, -0.29, 0));
    return { shoulder, elbow };
  }
  const armL = buildArm(1);
  const armR = buildArm(-1); // facing +Z, the right hand is at -X
  const socket = G(armR.elbow, 0, -0.3, 0.02);

  // Head + canvas face plate on the +Z side
  const headG = G(fall, 0, 1.52, 0);
  headG.add(M(sph(0.15, 12, 10), skinMat, 0, 0.13, 0));
  const faceMat = own(new THREE.MeshToonMaterial({
    map: faceTexture(css(pal.skin), pal.mood),
    gradientMap: toonGradient(),
  }));
  headG.add(M(box(0.17, 0.16, 0.02), faceMat, 0, 0.12, 0.135));

  // Hair / hood / helmet / hat
  if (pal.helmet) {
    headG.add(M(sph(0.165, 10, 8, 0.62), metalMat, 0, 0.135, -0.01));
    headG.add(M(box(0.035, 0.12, 0.02), metalMat, 0, 0.08, 0.15)); // nose guard
    headG.add(M(cyl(0.17, 0.18, 0.05, 10), metalMat, 0, 0.05, 0)); // neck rim
  } else if (pal.hood) {
    const hood = M(sph(0.185, 10, 8, 0.6), clothMat, 0, 0.16, -0.04);
    hood.rotation.x = -0.4;
    headG.add(hood);
    headG.add(M(cone(0.06, 0.12, 6), clothMat, 0, 0.3, -0.06)); // hood peak
  } else if (pal.hat) {
    headG.add(M(cyl(0.27, 0.28, 0.02, 12), clothMat, 0, 0.235, 0)); // brim
    headG.add(M(cyl(0.165, 0.17, 0.05, 10), trimMat, 0, 0.26, 0)); // band
    const peak = M(cone(0.155, 0.42, 9), clothMat, 0, 0.44, 0);
    peak.rotation.z = 0.1;
    headG.add(peak);
  } else {
    const hair = M(sph(0.158, 10, 8, 0.55), hairMat, 0, 0.15, -0.01);
    hair.rotation.x = -0.3;
    headG.add(hair);
  }

  // Class / profession dressing
  let skirtG = null;
  let capeJoints = null;

  if (isPlate) {
    torsoG.add(M(box(0.4, 0.32, 0.28), metalMat, 0, 0.02, 0)); // chestplate
    torsoG.add(M(box(0.42, 0.05, 0.3), trimMat, 0, 0.18, 0)); // trim band
    // emissive rune accent (catches bloom)
    const runeMat = flatShared(0x1c2836, { emissive: 0x55aaff, emissiveIntensity: 1.4 });
    torsoG.add(M(circle(0.05, 6), runeMat, 0, 0.06, 0.145));
    // pauldrons
    for (const s of [1, -1]) {
      fall.add(M(sph(0.14, 8, 6, 0.5), metalMat, s * 0.29, 1.47, 0));
      fall.add(M(cone(0.03, 0.09, 5), metalMat, s * 0.31, 1.58, 0));
    }
    // tabard front + back
    torsoG.add(M(box(0.22, 0.42, 0.012), clothMat, 0, -0.26, 0.155));
    torsoG.add(M(box(0.22, 0.42, 0.012), clothMat, 0, -0.26, -0.155));
    torsoG.add(M(box(0.1, 0.1, 0.014), trimMat, 0, -0.1, 0.155)); // emblem
  }

  if (isMail) {
    torsoG.add(M(cyl(0.2, 0.17, 0.4, 8), mailMat, 0, 0, 0)); // hauberk
    torsoG.add(M(box(0.2, 0.3, 0.012), trimMat, 0, -0.2, 0.16)); // tabard
  }

  if (isRobe) {
    skirtG = G(fall, 0, 1.0, 0);
    skirtG.add(M(skirtGeo(0.19, 0.4, 0.74, 9, false), clothMat));
    skirtG.add(M(cyl(0.405, 0.41, 0.05, 9), trimMat, 0, -0.72, 0)); // hem
    // emissive amulet
    const amuletMat = flatShared(0x2a2416, { emissive: 0xffc861, emissiveIntensity: 1.3 });
    torsoG.add(M(circle(0.04, 6), amuletMat, 0, 0.08, 0.165));
  }

  if (pal.pads) {
    for (const s of [1, -1]) {
      const pad = M(sph(0.13, 8, 6, 0.5), trimMat, s * 0.27, 1.46, 0);
      pad.scale.y = 0.7;
      fall.add(pad);
    }
  }

  if (pal.style === 'apron') {
    torsoG.add(M(box(0.3, 0.44, 0.02), toon(pal.trim), 0, -0.22, 0.165));
    torsoG.add(M(box(0.12, 0.1, 0.025), toon(dark(pal.trim, 0.7)), 0, 0.05, 0.165)); // chest pocket
  }

  if (isLeather) {
    torsoG.add(M(box(0.36, 0.34, 0.26), leatherMat, 0, 0.02, 0)); // cuirass
    const strap = M(box(0.08, 0.4, 0.27), toon(0x3a2c1c), 0.08, 0.02, 0);
    strap.rotation.z = 0.4;
    torsoG.add(strap);
  }

  if (pal.quiver) {
    // Arrow quiver slung diagonally across the upper back, fletchings clearing
    // the right shoulder. The ranger's bow lives in the hand socket (the
    // equipped weapon), so the back carries the ammunition instead.
    const q = G(fall, -0.14, 1.28, -0.17);
    q.rotation.z = 0.4;
    q.rotation.x = -0.18;
    q.add(M(cyl(0.06, 0.07, 0.34, 7), leatherMat, 0, 0.17, 0));
    q.add(M(cyl(0.066, 0.066, 0.03, 7), trimMat, 0, 0.33, 0)); // rim
    const shaftMat = toon(0x8a7a5a);
    const fletchMat = toon(pal.cape || pal.trim);
    for (let i = 0; i < 3; i++) {
      const ax = (i - 1) * 0.032;
      q.add(M(cyl(0.006, 0.006, 0.26, 3), shaftMat, ax, 0.44, 0.006));
      q.add(M(cone(0.022, 0.07, 4), fletchMat, ax, 0.6, 0.006));
    }
    const strap = M(box(0.05, 0.52, 0.02), toon(0x3a2c1c), 0, 1.28, -0.155);
    strap.rotation.z = -0.5;
    fall.add(strap);
  }

  if (pal.cape) {
    const short = kind === 'scout' || kind === 'ranger';
    capeJoints = buildCape(fall, toon(pal.cape), short ? 0.3 : 0.36, short ? 0.24 : 0.3, short ? 2 : 3);
  }

  if (pal.spear) socket.add(buildSpear());

  const refs = { fall, torsoG, headG, legL, legR, armL, armR, capeJoints, skirtG };
  return createInstance(group, 1.8, socket, refs, poseHumanoid);
}

function poseHumanoid(R, c) {
  const w = c.walk, s = c.swing, t = c.t;

  if (c.deadK > 0) {
    const k = c.deadK;
    R.fall.rotation.x = -k * Math.PI / 2; // fall backward, pivoting at the feet
    R.fall.rotation.z = 0;
    R.fall.position.y = 0;
    R.torsoG.rotation.y = 0;
    R.legL.hip.rotation.x = -0.15 * k;
    R.legR.hip.rotation.x = 0.1 * k;
    R.legL.knee.rotation.x = 0.25 * k;
    R.legR.knee.rotation.x = 0.2 * k;
    R.armL.shoulder.rotation.set(-0.3 * k, 0, 0.5 * k);
    R.armR.shoulder.rotation.set(-0.3 * k, 0, -0.5 * k);
    R.armL.elbow.rotation.x = 0;
    R.armR.elbow.rotation.x = 0;
    R.headG.rotation.set(-0.3 * k, 0, 0);
    if (R.capeJoints) R.capeJoints.forEach((j, i) => { j.rotation.x = 0.1 - i * 0.03; });
    if (R.skirtG) R.skirtG.rotation.x = 0;
    return;
  }

  // Locomotion: opposite-phase legs/arms, knee lift, bob + lean (doc §6.3)
  const legSwing = s * 0.55 * w;
  R.legL.hip.rotation.x = legSwing;
  R.legR.hip.rotation.x = -legSwing;
  R.legL.knee.rotation.x = Math.max(0, s) * 0.85 * w + 0.03;
  R.legR.knee.rotation.x = Math.max(0, -s) * 0.85 * w + 0.03;

  let aLx = -s * 0.45 * w, aRx = s * 0.45 * w;
  let aLz = 0.09, aRz = -0.09;
  let eL = -(0.15 + Math.max(0, s) * 0.35 * w);
  let eR = -(0.15 + Math.max(0, -s) * 0.35 * w);
  let twist = s * 0.07 * w;
  let lean = 0.12 * w;
  let bob = Math.abs(Math.sin(c.phase)) * 0.05 * w;

  if (c.airborne) { // in the air: no walk cycle — legs tuck/trail, arms out to balance
    R.legL.hip.rotation.x = -0.4;
    R.legR.hip.rotation.x = 0.18;
    R.legL.knee.rotation.x = 0.75;
    R.legR.knee.rotation.x = 0.3;
    aLx = -0.3; aRx = -0.3;
    aLz = 0.5; aRz = -0.5;
    eL = eR = -0.2;
    twist = 0;
    lean = 0.05;
    bob = 0;
  }

  if (c.atk >= 0) { // right-arm weapon swing
    aRx = swingCurve(c.atk);
    aRz = -0.25;
    eR = -0.4;
    twist += -0.45 * Math.sin(c.atk * Math.PI);
  }
  if (c.casting) { // both arms raised forward, hover lean-in
    const pulse = Math.sin(t * 5) * 0.06;
    aLx = -1.85 + pulse;
    aRx = -1.85 - pulse;
    aLz = 0.22;
    aRz = -0.22;
    eL = eR = -0.35;
    bob += 0.04 + Math.sin(t * 3) * 0.015;
    lean += 0.06;
  }

  R.armL.shoulder.rotation.x = aLx;
  R.armR.shoulder.rotation.x = aRx;
  R.armL.shoulder.rotation.z = aLz;
  R.armR.shoulder.rotation.z = aRz;
  R.armL.elbow.rotation.x = eL;
  R.armR.elbow.rotation.x = eR;
  R.torsoG.rotation.y = twist;
  R.fall.rotation.x = lean;
  R.fall.position.y = bob;

  // Idle life: breathing, slow look-around, occasional head tilt
  const idle = 1 - w;
  R.torsoG.scale.y = 1 + Math.sin(t * 2.2) * 0.015 * idle;
  R.headG.rotation.y = Math.sin(t * 0.5) * 0.18 * idle + twist * 0.4;
  R.headG.rotation.x = Math.sin(t * 0.8) * 0.05 * idle + Math.sin(c.phase * 2) * 0.04 * w;
  R.headG.rotation.z = Math.sin(t * 0.31) * 0.05 * idle;

  R.fall.rotation.z = c.stunned ? Math.sin(t * 7) * 0.07 : 0;

  if (R.capeJoints) {
    R.capeJoints.forEach((j, i) => {
      j.rotation.x = 0.14 + w * 0.4 - i * 0.03 + Math.sin(t * 2 - i * 0.8) * (0.05 + w * 0.1);
    });
  }
  if (R.skirtG) R.skirtG.rotation.x = -lean * 0.4 + s * 0.04 * w;
}

// ---------- mobs ----------

const MOB_DEFAULT_TINT = {
  wolf: 0x8a8578,
  gnawrat: 0x9a7a5a,
  boar: 0x6a4a38,
  spider: 0x3a3230,
  revenant: 0x3d454f,
};

export function buildMob(type, tint, scale) {
  const color = typeof tint === 'number' ? tint : (MOB_DEFAULT_TINT[type] ?? 0x888888);
  let inst;
  switch (type) {
    case 'gnawrat': inst = buildGnawrat(color); break;
    case 'boar': inst = buildBoar(color); break;
    case 'spider': inst = buildSpider(color); break;
    case 'revenant': inst = buildRevenant(color); break;
    case 'wolf':
    default: inst = buildWolf(color); break;
  }
  const s = typeof scale === 'number' && scale > 0 ? scale : 1;
  inst.group.scale.setScalar(s);
  return inst;
}

// --- wolf (~1.2 m long): diagonal-pair trot, tail wag, head bob, bite attack ---
function buildWolf(tint) {
  const group = new THREE.Group();
  const fall = G(group);
  const fur = toon(tint);
  const furDark = toon(dark(tint, 0.6));
  const noseMat = toon(0x1c1610);

  const body = M(capsule(0.2, 0.45, 4, 8), fur, 0, 0.52, -0.05);
  body.rotation.x = Math.PI / 2;
  fall.add(body);
  fall.add(M(sph(0.22, 10, 8), fur, 0, 0.55, 0.26)); // chest ruff
  fall.add(M(sph(0.16, 8, 6), furDark, 0, 0.56, -0.38)); // haunch

  const head = G(fall, 0, 0.68, 0.4);
  head.add(M(box(0.2, 0.19, 0.2), fur, 0, 0.02, 0.04));
  head.add(M(box(0.11, 0.09, 0.17), furDark, 0, -0.02, 0.18)); // snout
  head.add(M(box(0.05, 0.04, 0.04), noseMat, 0, 0, 0.27)); // nose
  for (const sd of [1, -1]) {
    head.add(M(cone(0.045, 0.1, 5), furDark, sd * 0.08, 0.15, 0)); // ears
    head.add(M(sph(0.02, 6, 5), noseMat, sd * 0.065, 0.05, 0.13)); // eyes
  }
  const jaw = G(head, 0, -0.06, 0.08);
  jaw.add(M(box(0.09, 0.04, 0.16), furDark, 0, -0.02, 0.07));

  function buildLeg(side, front) {
    const hip = G(fall, side * 0.13, 0.5, front ? 0.26 : -0.28);
    hip.add(seg(0.26, 0.05, 0.04, fur));
    const knee = G(hip, 0, -0.26, 0);
    knee.add(seg(0.24, 0.035, 0.03, fur));
    knee.add(M(box(0.07, 0.06, 0.1), furDark, 0, -0.24, 0.02)); // paw
    return { hip, knee };
  }
  const legs = [buildLeg(1, true), buildLeg(-1, true), buildLeg(1, false), buildLeg(-1, false)];

  const tail = G(fall, 0, 0.6, -0.48);
  tail.add(segZ(0.24, 0.045, 0.03, fur));
  const tail2 = G(tail, 0, 0, -0.24);
  tail2.add(segZ(0.18, 0.03, 0.012, furDark));

  const refs = { fall, head, jaw, legs, tail, tail2 };
  return createInstance(group, 0.95, null, refs, poseWolf);
}

function poseWolf(R, c) {
  const w = c.walk, s = c.swing, t = c.t;

  if (c.deadK > 0) { // onto its side
    R.fall.rotation.z = c.deadK * Math.PI / 2 * 0.9;
    R.fall.position.y = -0.12 * c.deadK;
    R.legs.forEach((l) => { l.hip.rotation.x = 0.3 * c.deadK; l.knee.rotation.x = 0.5 * c.deadK; });
    R.tail.rotation.y = 0;
    R.jaw.rotation.x = 0.2 * c.deadK;
    return;
  }

  const A = 0.6 * w; // trot: diagonal pairs in phase
  R.legs[0].hip.rotation.x = s * A;
  R.legs[3].hip.rotation.x = s * A;
  R.legs[1].hip.rotation.x = -s * A;
  R.legs[2].hip.rotation.x = -s * A;
  R.legs[0].knee.rotation.x = Math.max(0, -s) * 0.7 * w;
  R.legs[3].knee.rotation.x = Math.max(0, -s) * 0.7 * w;
  R.legs[1].knee.rotation.x = Math.max(0, s) * 0.7 * w;
  R.legs[2].knee.rotation.x = Math.max(0, s) * 0.7 * w;
  R.fall.position.y = Math.abs(Math.sin(c.phase)) * 0.04 * w;

  let hx = Math.sin(c.phase * 2) * 0.06 * w + Math.sin(t * 0.9) * 0.08 * (1 - w);
  let jawOpen = 0;
  if (c.atk >= 0) { // bite lunge
    const lunge = Math.sin(Math.min(c.atk * 1.6, 1) * Math.PI);
    hx += lunge * 0.5;
    jawOpen = Math.sin(c.atk * Math.PI) * 0.55;
  }
  R.head.rotation.x = hx;
  R.head.rotation.y = Math.sin(t * 0.6) * 0.12 * (1 - w);
  R.jaw.rotation.x = jawOpen;

  R.tail.rotation.y = Math.sin(t * (3 + w * 5)) * 0.35;
  R.tail.rotation.x = 0.25 + Math.sin(t * 1.3) * 0.05;
  R.tail2.rotation.y = Math.sin(t * (3 + w * 5) - 0.8) * 0.3;
  R.fall.rotation.z = c.stunned ? Math.sin(t * 7) * 0.06 : 0;
}

// --- gnawrat (~1.2 m): hunched bipedal rat-person with a rusty dagger ---
function buildGnawrat(tint) {
  const group = new THREE.Group();
  const fall = G(group);
  const fur = toon(tint);
  const furDark = toon(dark(tint, 0.65));
  const pink = toon(0xc98a8a);
  const rag = toon(0x5a4a32);
  const rust = flatShared(0x8a5a30, { metalness: 0.5, roughness: 0.7 });
  const darkMat = toon(0x1c1610);

  // stubby legs
  function buildLeg(side) {
    const hip = G(fall, side * 0.09, 0.34, 0);
    hip.add(seg(0.17, 0.045, 0.035, furDark));
    const knee = G(hip, 0, -0.17, 0);
    knee.add(seg(0.15, 0.032, 0.026, furDark));
    knee.add(M(box(0.06, 0.04, 0.12), pink, 0, -0.15, 0.03)); // rat foot
    return { hip, knee };
  }
  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  fall.add(M(box(0.18, 0.12, 0.14), fur, 0, 0.4, 0)); // pelvis
  const loin = M(cyl(0.13, 0.19, 0.16, 7), rag, 0, 0.36, 0); // ragged loincloth
  fall.add(loin);
  fall.add(M(box(0.07, 0.12, 0.02), rag, 0.05, 0.28, 0.1)); // hanging rag strip

  // hunched torso
  const torso = G(fall, 0, 0.46, 0);
  torso.add(M(cyl(0.13, 0.11, 0.34, 8), fur, 0, 0.15, 0));
  const bellyMat = toon(new THREE.Color(tint).lerp(new THREE.Color(0xf0e6d2), 0.45).getHex());
  torso.add(M(box(0.14, 0.22, 0.03), bellyMat, 0, 0.14, 0.115)); // belly patch
  const rope = M(torus(0.12, 0.02, 5, 8), rag, 0, 0.05, 0);
  rope.rotation.x = Math.PI / 2; // rope belt
  torso.add(rope);

  // big head with snout, round ears, whiskers
  const head = G(torso, 0, 0.36, 0.04);
  head.add(M(sph(0.15, 10, 8), fur, 0, 0.02, 0.02));
  const snout = M(cone(0.055, 0.18, 7), furDark, 0, -0.03, 0.17);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  head.add(M(sph(0.024, 6, 5), pink, 0, -0.03, 0.26)); // nose
  for (const sd of [1, -1]) {
    const ear = M(sph(0.075, 8, 6), fur, sd * 0.1, 0.14, -0.02);
    ear.scale.z = 0.35;
    head.add(ear);
    const inner = M(sph(0.045, 6, 5), pink, sd * 0.1, 0.14, 0.005);
    inner.scale.z = 0.3;
    head.add(inner);
    head.add(M(sph(0.021, 6, 5), darkMat, sd * 0.062, 0.05, 0.13)); // eyes
    for (let i = 0; i < 3; i++) { // whiskers
      const wh = M(cyl(0.002, 0.002, 0.13, 3), toon(0xe8e0d0), sd * 0.09, -0.03 + (i - 1) * 0.02, 0.19);
      wh.rotation.z = sd * Math.PI / 2;
      wh.rotation.y = sd * (i - 1) * 0.3;
      head.add(wh);
    }
  }
  // tooth
  head.add(M(box(0.02, 0.03, 0.01), toon(0xe8e0d0), 0, -0.07, 0.22));

  // thin arms; right hand holds a rusty dagger
  function buildArm(side) {
    const shoulder = G(torso, side * 0.16, 0.26, 0.02);
    shoulder.add(seg(0.16, 0.035, 0.028, fur));
    const elbow = G(shoulder, 0, -0.16, 0);
    elbow.add(seg(0.14, 0.026, 0.022, furDark));
    elbow.add(M(box(0.05, 0.06, 0.05), pink, 0, -0.16, 0)); // hand
    return { shoulder, elbow };
  }
  const armL = buildArm(1);
  const armR = buildArm(-1);
  const socket = G(armR.elbow, 0, -0.17, 0.01);
  const dagger = new THREE.Group();
  dagger.add(M(box(0.045, 0.26, 0.014), rust, 0, 0.2, 0));
  dagger.add(M(cone(0.03, 0.08, 4), rust, 0, 0.36, 0));
  dagger.add(M(box(0.12, 0.025, 0.03), toon(0x4a3a24), 0, 0.06, 0));
  dagger.add(M(cyl(0.018, 0.02, 0.1, 5), toon(0x3a2c1c), 0, 0, 0));
  socket.add(dagger);

  // pink tail (segmented chain)
  const tail0 = G(fall, 0, 0.34, -0.12);
  tail0.add(segZ(0.15, 0.018, 0.014, pink));
  const tail1 = G(tail0, 0, 0, -0.15);
  tail1.add(segZ(0.14, 0.014, 0.01, pink));
  const tail2 = G(tail1, 0, 0, -0.14);
  tail2.add(segZ(0.12, 0.01, 0.004, pink));
  const tail = [tail0, tail1, tail2];

  const refs = { fall, torso, head, legL, legR, armL, armR, tail };
  return createInstance(group, 1.2, socket, refs, poseGnawrat);
}

function poseGnawrat(R, c) {
  const w = c.walk, s = c.swing, t = c.t;

  if (c.deadK > 0) {
    const k = c.deadK;
    R.fall.rotation.x = -k * Math.PI / 2;
    R.fall.position.y = 0;
    R.torso.rotation.x = 0.3 * (1 - k);
    R.legL.hip.rotation.x = -0.2 * k;
    R.legR.hip.rotation.x = 0.15 * k;
    R.armL.shoulder.rotation.set(-0.2 * k, 0, 0.4 * k);
    R.armR.shoulder.rotation.set(-0.2 * k, 0, -0.4 * k);
    R.tail.forEach((j) => { j.rotation.y = 0; });
    return;
  }

  R.legL.hip.rotation.x = s * 0.6 * w;
  R.legR.hip.rotation.x = -s * 0.6 * w;
  R.legL.knee.rotation.x = Math.max(0, s) * 0.8 * w + 0.05;
  R.legR.knee.rotation.x = Math.max(0, -s) * 0.8 * w + 0.05;
  R.fall.position.y = Math.abs(Math.sin(c.phase)) * 0.035 * w;

  // permanent hunch, deeper while running; breathing wobble
  R.torso.rotation.x = 0.45 + w * 0.15 + Math.sin(t * 2.4) * 0.03;
  R.head.rotation.x = -0.35 + Math.sin(t * 1.6) * 0.06;
  R.head.rotation.y = Math.sin(t * 0.7) * 0.2 * (1 - w); // skittish glances

  let aRx = 0.35 + s * 0.3 * w, aLx = 0.35 - s * 0.3 * w; // arms dangle forward
  if (c.atk >= 0) aRx = swingCurve(c.atk);
  if (c.casting) { aRx = aLx = -1.7 + Math.sin(t * 5) * 0.06; }
  R.armR.shoulder.rotation.x = aRx;
  R.armL.shoulder.rotation.x = aLx;
  R.armR.elbow.rotation.x = -0.3;
  R.armL.elbow.rotation.x = -0.3;

  R.tail.forEach((j, i) => {
    j.rotation.y = Math.sin(t * 3 - i * 0.7) * (0.2 + w * 0.2);
    j.rotation.x = 0.15;
  });
  R.fall.rotation.z = c.stunned ? Math.sin(t * 7) * 0.08 : 0;
}

// --- boar: bulky, tusks, mane ridge, stubby legs, head-swing attack ---
function buildBoar(tint) {
  const group = new THREE.Group();
  const fall = G(group);
  const hide = toon(tint);
  const hideDark = toon(dark(tint, 0.55));
  const snoutMat = toon(0x8a6a5a);
  const tuskMat = toon(0xe8dcc0);

  const body = M(sph(0.32, 12, 9), hide, 0, 0.44, -0.02);
  body.scale.set(1, 0.85, 1.25);
  fall.add(body);
  const shoulders = M(sph(0.26, 10, 8), hideDark, 0, 0.5, 0.22);
  shoulders.scale.set(1, 0.9, 1);
  fall.add(shoulders);

  // mane ridge along the spine
  for (let i = 0; i < 5; i++) {
    const spike = M(cone(0.05, 0.13, 5), hideDark, 0, 0.72, 0.15 - i * 0.15);
    spike.rotation.x = -0.25;
    fall.add(spike);
  }

  const head = G(fall, 0, 0.4, 0.42);
  const skull = M(sph(0.2, 10, 8), hide, 0, 0.02, 0.04);
  skull.scale.set(0.9, 0.85, 1);
  head.add(skull);
  const snout = M(cyl(0.085, 0.1, 0.14, 8), snoutMat, 0, -0.04, 0.22);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  const noseDisc = M(cyl(0.06, 0.06, 0.02, 8), toon(0x4a3028), 0, -0.04, 0.29);
  noseDisc.rotation.x = Math.PI / 2;
  head.add(noseDisc);
  for (const sd of [1, -1]) {
    const tusk = M(cone(0.024, 0.13, 6), tuskMat, sd * 0.09, -0.04, 0.17);
    tusk.rotation.x = -0.8; // curving up
    tusk.rotation.z = sd * -0.45;
    head.add(tusk);
    head.add(M(sph(0.021, 6, 5), toon(0x1c1610), sd * 0.09, 0.08, 0.15)); // eyes
    const ear = M(cone(0.05, 0.1, 5), hideDark, sd * 0.12, 0.17, -0.03);
    ear.rotation.z = sd * -0.5;
    head.add(ear);
  }

  function buildLeg(side, front) {
    const leg = G(fall, side * 0.16, 0.3, front ? 0.22 : -0.24);
    leg.add(seg(0.28, 0.055, 0.045, hide));
    leg.add(M(box(0.09, 0.07, 0.1), hideDark, 0, -0.27, 0.01)); // hoof
    return leg;
  }
  const legs = [buildLeg(1, true), buildLeg(-1, true), buildLeg(1, false), buildLeg(-1, false)];

  const tail = G(fall, 0, 0.44, -0.46);
  tail.add(segZ(0.14, 0.02, 0.008, hideDark));

  const refs = { fall, head, legs, tail };
  return createInstance(group, 0.85, null, refs, poseBoar);
}

function poseBoar(R, c) {
  const w = c.walk, s = c.swing, t = c.t;

  if (c.deadK > 0) {
    R.fall.rotation.z = c.deadK * Math.PI / 2 * 0.9;
    R.fall.position.y = -0.1 * c.deadK;
    R.legs.forEach((l) => { l.rotation.x = 0.4 * c.deadK; });
    return;
  }

  const A = 0.55 * w;
  R.legs[0].rotation.x = s * A;
  R.legs[3].rotation.x = s * A;
  R.legs[1].rotation.x = -s * A;
  R.legs[2].rotation.x = -s * A;
  R.fall.position.y = Math.abs(Math.sin(c.phase)) * 0.035 * w;

  // snuffling idle + head-swing attack with a short lunge
  let hy = Math.sin(t * 0.8) * 0.1 * (1 - w);
  let hx = Math.sin(t * 1.7) * 0.06 * (1 - w) + Math.sin(c.phase * 2) * 0.04 * w;
  let lunge = 0;
  if (c.atk >= 0) {
    const k = Math.sin(Math.min(c.atk * 1.5, 1) * Math.PI);
    hy += Math.sin(c.atk * Math.PI * 2) * 0.6 * k;
    lunge = k * 0.1;
  }
  R.head.rotation.y = hy;
  R.head.rotation.x = hx;
  R.fall.position.z = lunge;
  R.tail.rotation.y = Math.sin(t * 4) * 0.4;
  R.fall.rotation.z = c.stunned ? Math.sin(t * 7) * 0.06 : 0;
}

// --- spider: abdomen + cephalothorax, 8 articulated legs, skitter walk ---
function buildSpider(tint) {
  const group = new THREE.Group();
  const fall = G(group);
  const chitin = toon(tint);
  const chitinDark = toon(dark(tint, 0.6));
  const eyeMat = flatShared(0x140f0a, { roughness: 0.3 });

  const ceph = M(sph(0.16, 10, 8), chitin, 0, 0.28, 0.14);
  ceph.scale.set(1, 0.85, 1);
  fall.add(ceph);
  const abdomen = M(sph(0.24, 12, 9), chitinDark, 0, 0.3, -0.2);
  abdomen.scale.set(0.95, 0.85, 1.15);
  fall.add(abdomen);
  abdomen.add(M(sph(0.1, 8, 6), chitin, 0, 0.7, -0.3)); // marking bump

  // eyes: cluster of small dark spheres
  const eyePos = [
    [0.045, 0.05, 0.13, 0.022], [-0.045, 0.05, 0.13, 0.022],
    [0.015, 0.09, 0.135, 0.016], [-0.015, 0.09, 0.135, 0.016],
  ];
  for (const [x, y, z, r] of eyePos) fall.add(M(sph(r, 6, 5), eyeMat, x, 0.28 + y, 0.14 + z));

  // fangs
  const fangs = [];
  for (const sd of [1, -1]) {
    const fang = M(cone(0.018, 0.08, 5), chitinDark, sd * 0.04, 0.22, 0.27);
    fang.rotation.x = 0.5;
    fall.add(fang);
    fangs.push(fang);
  }

  // 8 legs: hip pivot (yaw fan + outward lift) -> upper -> knee pivot -> lower
  const legs = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const hip = G(fall, side * 0.14, 0.3, 0.16 - i * 0.11);
      const yawBase = side * (0.9 - i * 0.5);
      hip.rotation.y = yawBase;
      hip.rotation.z = side * 1.8; // upper leg points up and out
      hip.add(seg(0.3, 0.02, 0.015, chitin).translateY(0.3)); // mesh offset: points up
      const knee = G(hip, 0, 0.3, 0);
      knee.rotation.z = -side * 1.4; // lower leg comes back down to the ground
      knee.add(seg(0.34, 0.014, 0.008, chitinDark));
      const offset = i * (Math.PI / 2) + (side > 0 ? Math.PI : 0);
      legs.push({ hip, knee, yawBase, liftBase: side * 1.8, kneeBase: -side * 1.4, offset });
    }
  }

  const refs = { fall, legs, fangs, abdomen };
  return createInstance(group, 0.75, null, refs, poseSpider);
}

function poseSpider(R, c) {
  const w = c.walk, t = c.t;

  if (c.deadK > 0) { // flips onto its back, legs curl
    R.fall.rotation.z = c.deadK * Math.PI;
    R.fall.position.y = 0.1 * c.deadK;
    R.legs.forEach((l) => {
      l.hip.rotation.z = l.liftBase * (1 - c.deadK * 0.4);
      l.knee.rotation.z = l.kneeBase * (1 - c.deadK * 0.6);
    });
    return;
  }

  // skitter: alternating leg yaw steps, slight body jolt
  R.legs.forEach((l) => {
    const ph = c.phase * 2 + l.offset;
    l.hip.rotation.y = l.yawBase + Math.sin(ph) * 0.3 * w;
    l.hip.rotation.z = l.liftBase + Math.max(0, Math.cos(ph)) * 0.25 * w * (l.liftBase > 0 ? 1 : -1);
  });
  R.fall.position.y = Math.abs(Math.sin(c.phase * 2)) * 0.03 * w + Math.sin(t * 1.7) * 0.008;
  R.abdomen.rotation.x = Math.sin(t * 2.1) * 0.04; // breathing pulse

  let rear = 0;
  if (c.atk >= 0) rear = Math.sin(Math.min(c.atk * 1.5, 1) * Math.PI);
  R.fall.rotation.x = -rear * 0.35; // rear up and strike
  R.fangs[0].rotation.x = 0.5 + rear * 0.6;
  R.fangs[1].rotation.x = 0.5 + rear * 0.6;
  R.fall.rotation.z = c.stunned ? Math.sin(t * 7) * 0.08 : 0;
}

// --- revenant (~2.6 m elite): floating spectral armor, ember core, greatsword ---
function buildRevenant(tint) {
  const group = new THREE.Group();
  const fall = G(group);
  const bob = G(fall); // hover node

  const steel = flatShared(tint, { metalness: 0.8, roughness: 0.45 });
  const steelDark = flatShared(dark(tint, 0.55), { metalness: 0.7, roughness: 0.55 });
  const spectral = flatShared(0x232a33, { transparent: true, opacity: 0.92 });
  const spectralDark = flatShared(0x161c24, { transparent: true, opacity: 0.9 });
  // Instance-owned: emissiveIntensity is animated per instance (cast pulse, death fade).
  const coreMat = own(flat(0x30180a, { emissive: 0xff7a20, emissiveIntensity: 2.4 }));
  const eyeMat = own(flat(0x30180a, { emissive: 0xff8a30, emissiveIntensity: 3.0 }));

  // tattered cloth cone instead of legs (layered)
  const cloth = G(bob, 0, 1.28, 0);
  cloth.add(M(skirtGeo(0.16, 0.5, 1.2, 9, true), spectral));
  cloth.add(M(skirtGeo(0.12, 0.36, 0.9, 7, true), spectralDark));
  // ragged strips
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const strip = M(box(0.09, 0.3, 0.015), spectralDark, Math.cos(a) * 0.42, -1.15, Math.sin(a) * 0.42);
    strip.rotation.y = -a;
    strip.rotation.z = Math.cos(a) * 0.2;
    cloth.add(strip);
  }

  // chestplate with an ember core visible at the sternum
  const torso = G(bob, 0, 1.55, 0);
  torso.add(M(cyl(0.26, 0.21, 0.55, 8), steel));
  torso.add(M(cyl(0.27, 0.26, 0.08, 8), steelDark, 0, 0.24, 0)); // collar
  torso.add(M(cyl(0.22, 0.23, 0.07, 8), steelDark, 0, -0.26, 0)); // waist band
  torso.add(M(sph(0.1, 8, 6), coreMat, 0, -0.02, 0.15)); // ember core
  torso.add(M(torus(0.11, 0.02, 5, 8), steelDark, 0, -0.02, 0.15)); // core cage

  // pauldrons with spikes
  for (const sd of [1, -1]) {
    bob.add(M(sph(0.2, 8, 6, 0.5), steel, sd * 0.36, 1.88, 0));
    const spike = M(cone(0.045, 0.16, 5), steelDark, sd * 0.4, 2.05, 0);
    spike.rotation.z = sd * -0.35;
    bob.add(spike);
  }

  // horned helmet, glowing eyes
  const helm = G(bob, 0, 2.2, 0);
  helm.add(M(sph(0.19, 10, 8, 0.65), steel, 0, 0, 0));
  helm.add(M(box(0.3, 0.12, 0.02), steelDark, 0, -0.04, 0.15)); // face guard
  helm.add(M(box(0.05, 0.2, 0.03), steelDark, 0, -0.08, 0.16)); // nasal
  for (const sd of [1, -1]) {
    const horn = M(cone(0.05, 0.36, 6), steelDark, sd * 0.17, 0.16, 0);
    horn.rotation.z = sd * -0.55;
    horn.rotation.x = -0.15;
    helm.add(horn);
    helm.add(M(sph(0.028, 6, 5), eyeMat, sd * 0.065, 0.0, 0.155)); // eyes
  }

  // armored arms; right hand socket with a two-handed sword
  function buildArm(side) {
    const shoulder = G(bob, side * 0.38, 1.82, 0);
    shoulder.add(seg(0.34, 0.07, 0.055, steel));
    const elbow = G(shoulder, 0, -0.34, 0);
    elbow.add(seg(0.3, 0.055, 0.045, steelDark));
    elbow.add(M(box(0.1, 0.12, 0.1), steel, 0, -0.33, 0)); // gauntlet
    return { shoulder, elbow };
  }
  const armL = buildArm(1);
  const armR = buildArm(-1);
  const socket = G(armR.elbow, 0, -0.34, 0.02);
  const sword = buildWeaponMesh('greatsword'); // built in materials.js — per-instance, freed by dispose()
  sword.scale.setScalar(1.5);
  socket.add(sword);

  const refs = { fall, bob, torso, cloth, armL, armR, coreMat, eyeMat };
  return createInstance(group, 2.6, socket, refs, poseRevenant);
}

function poseRevenant(R, c) {
  const w = c.walk, t = c.t;

  if (c.deadK > 0) { // crumples backward, embers die out
    R.fall.rotation.x = -c.deadK * Math.PI / 2 * 0.8;
    R.bob.position.y = 0.1 * (1 - c.deadK);
    R.coreMat.emissiveIntensity = 2.4 * (1 - c.deadK) + 0.2;
    R.eyeMat.emissiveIntensity = 3.0 * (1 - c.deadK);
    R.armL.shoulder.rotation.x = -0.2;
    R.armR.shoulder.rotation.x = -0.2;
    return;
  }

  R.coreMat.emissiveIntensity = c.casting ? 2.4 + Math.sin(t * 6) * 1.2 : 2.4;
  R.eyeMat.emissiveIntensity = 3.0;

  // hover bob instead of a walk cycle
  R.bob.position.y = 0.14 + Math.sin(t * 1.6) * 0.06 + w * 0.04 + Math.sin(c.phase * 2) * 0.02 * w;
  R.fall.rotation.x = 0.08 * w; // drifts forward when moving
  R.fall.rotation.z = Math.sin(t * 1.1) * 0.03 + (c.stunned ? Math.sin(t * 7) * 0.06 : 0);
  R.cloth.rotation.x = -0.05 * w + Math.sin(t * 1.4) * 0.03;

  let aRx = -0.15 + Math.sin(t * 1.3) * 0.05;
  let aLx = -0.15 + Math.cos(t * 1.2) * 0.05;
  let twist = Math.sin(t * 0.7) * 0.05;
  if (c.atk >= 0) { // heavy two-handed overhead swing
    const a = c.atk;
    if (a < 0.35) {
      const u = a / 0.35;
      aRx = 0.4 + u * u * 1.8;
    } else {
      const u = (a - 0.35) / 0.65;
      aRx = 2.2 - 3.8 * u * u;
    }
    twist += -0.3 * Math.sin(a * Math.PI);
  }
  if (c.casting) {
    aRx = aLx = -1.9 + Math.sin(t * 5) * 0.07;
  }
  R.armR.shoulder.rotation.x = aRx;
  R.armL.shoulder.rotation.x = aLx;
  R.torso.rotation.y = twist;
}
