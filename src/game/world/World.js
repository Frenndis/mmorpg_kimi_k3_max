// World: terrain, sky, lighting, town, wall/gate, burrow, keep, vegetation.
// House style per docs/THREEJS_DETAIL_TECHNIQUES.md: gradient sky dome matched
// to FogExp2, hemisphere+sun rig with a texel-snapped follow shadow camera,
// vertex-color painted flat-shaded terrain, InstancedMesh clutter, canvas
// textures, merged static geometry per material. Detail through layering.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  toon, flat, canvasTexture, woodTexture, stoneTexture, roofTexture,
} from '../engine/materials.js';
import { SPAWN_AREAS } from '../data/mobs.js';
import { groundHeight, pathDist, creekDist, creekCenterX, smoothstep } from './heightfield.js';

const GATE_Z = -238;
const WALL_Z = -238;
const BURROW = { x: 114, z: -184 }; // mound; spawn camp centered near (100,-180)
const KEEP = { x: 0, z: -480 };

// Zone atmosphere palettes (fog color == sky horizon color, per the bible).
const ATMO_VALE = {
  top: new THREE.Color(0x2f6bb3), horizon: new THREE.Color(0xbfd9e8),
  bottom: new THREE.Color(0x6b7f6a), density: 0.0035,
};
const ATMO_EMBER = {
  top: new THREE.Color(0x3d3350), horizon: new THREE.Color(0xc98a5e),
  bottom: new THREE.Color(0x4a3428), density: 0.0044,
};

const rand = (a, b) => a + Math.random() * (b - a);

// ---- shared base geometries (cloned + transformed into merge buckets) ----
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8);
const CYL6 = new THREE.CylinderGeometry(1, 1, 1, 6);
const CONE8 = new THREE.ConeGeometry(1, 1, 8);
const SPHERE = new THREE.SphereGeometry(1, 10, 8);

// Merge bucket: collects transformed geometry clones, builds one mesh.
class Bucket {
  constructor() { this.geos = []; }
  add(geo, x, y, z, o = {}) {
    let g = geo.clone();
    if (g.index) g = g.toNonIndexed(); // consistent indexing for mergeGeometries
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0));
    const s = o.s !== undefined ? o.s : 1;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), q,
      new THREE.Vector3(o.sx !== undefined ? o.sx : s, o.sy !== undefined ? o.sy : s, o.sz !== undefined ? o.sz : s),
    );
    g.applyMatrix4(m);
    this.geos.push(g);
    return this;
  }
  build(material, { castShadow = true, receiveShadow = true } = {}) {
    if (!this.geos.length) return null;
    const mesh = new THREE.Mesh(mergeGeometries(this.geos, false), material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }
}

// Attach a flat 'color' attribute so unrelated primitives can merge into one
// vertex-colored geometry (trees, mountains).
function withColor(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// Gabled roof: ridge along x, base w(x) × d(z), height h. Non-indexed, uv'd.
function gableRoofGeo(w, h, d) {
  const hw = w / 2, hd = d / 2;
  const A = [-hw, 0, -hd], B = [hw, 0, -hd], C = [hw, 0, hd], D = [-hw, 0, hd];
  const R1 = [-hw, h, 0], R2 = [hw, h, 0];
  const tris = [
    // south slope (D,C,R2,R1)
    D, C, R2, D, R2, R1,
    // north slope (B,A,R1,R2)
    B, A, R1, B, R1, R2,
    // gable ends
    A, D, R1, C, B, R2,
  ];
  const pos = new Float32Array(tris.flat());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    uv[i * 2] = (pos[i * 3] + hw) / w * 3;
    uv[i * 2 + 1] = (pos[i * 3 + 2] + hd) / d * 2 + pos[i * 3 + 1] / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function stripedTexture(c1 = '#a83a32', c2 = '#e8ddc8') {
  const tex = canvasTexture(64, (ctx, s) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? c1 : c2;
      ctx.fillRect((i / 8) * s, 0, s / 8 + 1, s);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function bannerTexture(field = '#2a4a8a', border = '#d8c060') {
  return canvasTexture(64, (ctx, s) => {
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, s - 6, s - 6);
    ctx.fillStyle = border;
    ctx.beginPath();
    ctx.arc(s / 2, s * 0.42, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
  });
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'world';
    scene.add(this.group);

    this.colliders = [];     // camera occlusion props ONLY — terrain is clamped
                             // analytically against groundHeight(), never raycast.
    this.obstacles = [];
    this.gate = { open: false, z: GATE_Z };
    this._gateT = 0; // 0 closed, 1 fully open

    this._flames = [];       // { mesh, phase } — scale flicker
    this._swayers = [];      // { mesh, phase, amp } — banner sway
    this._torchLights = [];  // { light, base, phase } — intensity flicker
    this._zoneBlend = 0;     // 0 vale -> 1 emberwild
    this._targetZ = 0;

    // Material buckets shared by every builder below (one draw call each).
    this._stone = new Bucket();
    this._wood = new Bucket();
    this._roof = new Bucket();
    this._iron = new Bucket();
    this._cloth = new Bucket();
    this._glow = new Bucket();   // emissive windows / lamp heads
    this._bone = new Bucket();
    this._dirt = new Bucket();

    this._buildLights();
    this._buildSky();
    this._buildTerrain();
    this._buildWater();
    this._buildTown();
    this._buildWallAndGate();
    this._buildBurrow();
    this._buildKeep();
    this._buildVegetation();
    this._buildMountains();
    this._buildEmberFx();
    this._finalizeBuckets();
  }

  // ---------------------------------------------------------------- lights
  _buildLights() {
    const hemi = new THREE.HemisphereLight(0x87b7e8, 0x5a4a35, 0.9);
    this.group.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
    sun.position.set(40, 60, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 180;
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    sun.shadow.normalBias = 0.02;
    sun.shadow.bias = -0.0002;
    this.group.add(sun);
    this.group.add(sun.target);
    this._sun = sun;
    this._sunOffset = new THREE.Vector3(40, 60, 25);
    this._shadowTexel = 60 / 2048;

    // Cool counter-fill so silhouettes read; no shadow cost.
    const fill = new THREE.DirectionalLight(0x8fb6ff, 0.5);
    fill.position.set(-30, 20, -40);
    this.group.add(fill);
  }

  _addPointLight(x, y, z, color, intensity, distance) {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    this.group.add(l);
    this._torchLights.push({ light: l, base: intensity, phase: Math.random() * 10 });
    return l;
  }

  // ------------------------------------------------------------------- sky
  _buildSky() {
    this.scene.fog = new THREE.FogExp2(ATMO_VALE.horizon.getHex(), ATMO_VALE.density);
    this._skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: ATMO_VALE.top.clone() },
        uHorizon: { value: ATMO_VALE.horizon.clone() },
        uBottom: { value: ATMO_VALE.bottom.clone() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uBottom;
        varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 col = h > 0.0
            ? mix(uHorizon, uTop, pow(h, 0.6))
            : mix(uHorizon, uBottom, pow(-h, 0.8));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    // Follows the shadow target (player) so it always wraps the camera.
    this._sky = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), this._skyMat);
    this._sky.renderOrder = -10;
    this.group.add(this._sky);
  }

  // --------------------------------------------------------------- terrain
  _buildTerrain() {
    // Covers x±175, z +30..-565. 2m quads, displaced by the analytic field.
    const geo = new THREE.PlaneGeometry(350, 595, 175, 297);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -267.5);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, groundHeight(pos.getX(i), pos.getZ(i)));
    }
    const g = geo.toNonIndexed();
    g.computeVertexNormals();
    this._paintTerrain(g);

    const mesh = new THREE.Mesh(g, flat(0xffffff, { vertexColors: true }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
    // Deliberately NOT a collider: the camera clamps against groundHeight()
    // instead of raycasting these ~104k triangles every frame.

    // Stone-paved courtyard patch on top of the (flattened) terrain.
    const paveTex = stoneTexture('#9a917f', '#7c7466');
    paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping;
    paveTex.repeat.set(7, 6);
    const pave = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 30),
      flat(0xffffff, { map: paveTex }),
    );
    pave.rotation.x = -Math.PI / 2;
    pave.position.set(0, 0.045, 3);
    pave.receiveShadow = true;
    this.group.add(pave);
  }

  _paintTerrain(g) {
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grassA = new THREE.Color(0x5d8f3e), grassB = new THREE.Color(0x7fae54);
    const dryGrass = new THREE.Color(0x8a9a4a), mud = new THREE.Color(0x6f6248);
    const dirtVale = new THREE.Color(0xa8895e), dirtEmber = new THREE.Color(0x7a6a58);
    const rockVale = new THREE.Color(0x7d7a72), rockEmber = new THREE.Color(0x4a4340);
    const emberA = new THREE.Color(0x74502f), emberB = new THREE.Color(0x8a5c33);
    const ash = new THREE.Color(0x5e564d), cobble = new THREE.Color(0x98928a);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const ny = (nrm.getY(i) + nrm.getY(i + 1) + nrm.getY(i + 2)) / 3;

      const n1 = 0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07) * Math.sin(x * 0.05 - z * 0.09 + 1.3);
      const n2 = 0.5 + 0.5 * Math.sin(x * 0.23 - 2.1) * Math.cos(z * 0.19 + 0.7);
      const ew = smoothstep(-238, -252, z); // zone blend across the wall

      // Base grass / scorched palette
      c.lerpColors(grassA, grassB, n1);
      if (n2 > 0.72) c.lerp(dryGrass, (n2 - 0.72) * 2);
      tmp.lerpColors(emberA, emberB, n1);
      if (n2 > 0.6) tmp.lerp(ash, Math.min(1, (n2 - 0.6) * 2.5));
      c.lerp(tmp, ew);

      // Steep slopes -> rock
      const steep = smoothstep(0.78, 0.62, ny);
      if (steep > 0) c.lerp(tmp.lerpColors(rockVale, rockEmber, ew), steep);

      // Creek banks -> mud
      const cd = creekDist(x, z);
      if (cd < 5) c.lerp(mud, (1 - smoothstep(2.5, 5, cd)) * 0.8 * (1 - ew));

      // Dirt roads
      const pm = 1 - smoothstep(2.2, 4.4, pathDist(x, z));
      if (pm > 0) c.lerp(tmp.lerpColors(dirtVale, dirtEmber, ew), pm);

      // Cobbled courtyard
      const cdx = Math.max(-22 - x, x - 22, 0);
      const cdz = Math.max(-14 - z, z - 20, 0);
      const courtD = Math.hypot(cdx, cdz);
      if (courtD < 2.5) c.lerp(cobble, 1 - smoothstep(0.5, 2.5, courtD));

      // Per-face jitter to break banding
      const j = 0.94 + 0.12 * (0.5 + 0.5 * Math.sin(x * 12.9898 + z * 78.233));
      c.multiplyScalar(j);
      for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  // ------------------------------------------------------------------ creek
  _buildWater() {
    const N = 68;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const z = -30 - (i / N) * 196; // -30 .. -226
      const cx = creekCenterX(z);
      const y = -0.55;
      positions.set([cx - 3.2, y, z, cx + 3.2, y, z], i * 6);
      uvs.set([0, i * 0.35, 1, i * 0.35], i * 4);
      if (i < N) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    const waterTex = canvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#3a7a9a';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#7fc4d8';
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 10; i++) {
        ctx.lineWidth = 1.5 + Math.random() * 2;
        ctx.beginPath();
        const y = Math.random() * s;
        ctx.moveTo(0, y);
        for (let x = 0; x <= s; x += 12) ctx.lineTo(x, y + Math.sin(x * 0.2 + i * 2) * 4);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
    this._waterTex = waterTex;

    const mat = new THREE.MeshStandardMaterial({
      color: 0x9fd4e8, map: waterTex, transparent: true, opacity: 0.78,
      roughness: 0.2, metalness: 0.1, depthWrite: false,
    });
    const water = new THREE.Mesh(geo, mat);
    water.renderOrder = 2;
    this.group.add(water);
  }

  // ------------------------------------------------------------------- town
  _buildTown() {
    const S = this._stone, W = this._wood, R = this._roof, I = this._iron;
    const G = this._glow, C = this._cloth;
    const gh = groundHeight;

    // === Dawnshire Abbey (-14,-21), door faces south into the courtyard ===
    S.add(BOX, -14, 3, -21, { sx: 14, sy: 6, sz: 9 });                      // hall
    R.add(gableRoofGeo(15.5, 4.6, 10.5), -14, 6, -21);                       // steep blue roof
    S.add(BOX, -5.5, 5.5, -22, { sx: 3.4, sy: 11, sz: 3.4 });               // bell tower
    R.add(CONE8, -5.5, 12.6, -22, { sx: 2.6, sy: 3.2, sz: 2.6, ry: Math.PI / 4 });
    W.add(BOX, -5.5, 15.1, -22, { sx: 0.16, sy: 1.6, sz: 0.16 });           // cross post
    W.add(BOX, -5.5, 15.35, -22, { sx: 0.9, sy: 0.16, sz: 0.16 });          // cross bar
    // Arched belfry openings (dark insets) + gold bell
    for (const [dx, dz, ry] of [[0, 1.75, 0], [0, -1.75, Math.PI], [1.75, 0, Math.PI / 2], [-1.75, 0, -Math.PI / 2]]) {
      I.add(BOX, -5.5 + dx, 9.6, -22 + dz, { sx: dx ? 0.1 : 1.5, sy: 2, sz: dz ? 0.1 : 1.5, ry });
    }
    G.add(CYL8, -5.5, 9.4, -22, { sx: 0.45, sy: 0.7, sz: 0.45 });           // bell glows warm
    // Door + steps + torches
    W.add(BOX, -14, 1.5, -16.42, { sx: 2.4, sy: 3, sz: 0.25 });             // wooden door
    S.add(BOX, -14, 0.15, -15.6, { sx: 4, sy: 0.3, sz: 1.6 });              // steps
    S.add(BOX, -14, 0.42, -16.1, { sx: 3.2, sy: 0.25, sz: 1 });
    // Warm windows: hall sides + rose window over the door
    for (const wx of [-18.5, -15.5, -12.5, -9.5]) {
      G.add(BOX, wx, 3.4, -16.44, { sx: 1, sy: 1.6, sz: 0.12 });
      G.add(BOX, wx, 3.4, -25.56, { sx: 1, sy: 1.6, sz: 0.12 });
    }
    G.add(CYL8, -14, 4.9, -16.44, { sx: 0.8, sy: 0.12, sz: 0.8, rx: Math.PI / 2 });
    // Door torches (flames + one shared point light)
    this._addTorch(-15.8, 2.6, -16.2);
    this._addTorch(-12.2, 2.6, -16.2);
    this._addPointLight(-14, 3, -15.2, 0xffb060, 22, 15);
    this.obstacles.push(
      { x: -18, z: -21, r: 4.8 }, { x: -10, z: -21, r: 4.8 }, { x: -5.5, z: -22, r: 2.7 },
    );

    // === Inn hut (17,-6), door faces the courtyard ===
    S.add(BOX, 17, 1.8, -6, { sx: 6, sy: 3.6, sz: 5 });
    R.add(gableRoofGeo(7, 2.4, 6), 17, 3.6, -6, {});
    S.add(BOX, 19.2, 5.2, -7.5, { sx: 0.9, sy: 2.4, sz: 0.9 });            // chimney
    W.add(BOX, 13.94, 1.1, -6, { sx: 0.2, sy: 2.2, sz: 1.3 });             // door (-x face)
    G.add(BOX, 13.94, 2, -4, { sx: 0.12, sy: 0.9, sz: 0.9 });
    G.add(BOX, 13.94, 2, -8, { sx: 0.12, sy: 0.9, sz: 0.9 });
    G.add(BOX, 17, 2, -3.44, { sx: 1, sy: 0.9, sz: 0.12 });
    this.obstacles.push({ x: 17, z: -6, r: 4 });

    // === Vendor stall (15,3) behind Bram Goodbarrel (12,2) ===
    for (const [px, pz] of [[13.8, 1.6], [16.2, 1.6], [13.8, 4.4], [16.2, 4.4]]) {
      W.add(CYL6, px, 1.1, pz, { sx: 0.09, sy: 2.2, sz: 0.09 });
    }
    W.add(BOX, 15, 0.95, 3, { sx: 2.8, sy: 0.35, sz: 2 });                 // counter
    W.add(BOX, 16.6, 0.5, 1, { s: 0.8 });                                  // crate
    W.add(BOX, 16.9, 1.2, 1.3, { s: 0.55 });                               // crate
    W.add(CYL8, 13.2, 0.5, 4.8, { sx: 0.45, sy: 1, sz: 0.45 });            // barrel
    // Striped awning (sloped cloth)
    C.add(BOX, 15, 2.5, 3, { sx: 3.2, sy: 0.08, sz: 3.4, rx: -0.18 });
    this.obstacles.push({ x: 15, z: 3, r: 2.2 }, { x: 16.6, z: 1, r: 0.9 }, { x: 13.2, z: 4.8, r: 0.7 });

    // === Training dummies (west side, near trainer at (-12,2)) ===
    for (const [dx, dz, ry] of [[-16, 4, 0.3], [-18, 7, -0.4], [-16, 10, 0.9]]) {
      W.add(CYL6, dx, gh(dx, dz) + 0.7, dz, { sx: 0.14, sy: 1.4, sz: 0.14 });
      W.add(CYL6, dx, gh(dx, dz) + 1.35, dz, { sx: 0.09, sy: 1.5, sz: 0.09, rz: Math.PI / 2, ry });
      W.add(SPHERE, dx, gh(dx, dz) + 1.75, dz, { sx: 0.28, sy: 0.34, sz: 0.28 });
      this.obstacles.push({ x: dx, z: dz, r: 0.6 });
    }

    // === Well (-4,-8) ===
    S.add(CYL8, -4, 0.5, -8, { sx: 1.15, sy: 1, sz: 1.15 });
    W.add(CYL6, -4.9, 1.4, -8, { sx: 0.08, sy: 1.8, sz: 0.08 });
    W.add(CYL6, -3.1, 1.4, -8, { sx: 0.08, sy: 1.8, sz: 0.08 });
    R.add(gableRoofGeo(2.6, 0.9, 1.6), -4, 2.3, -8, { ry: Math.PI / 2 });
    W.add(CYL6, -4, 1.9, -8, { sx: 0.06, sy: 1.8, sz: 0.06, rz: Math.PI / 2 });
    W.add(BOX, -4, 1.1, -8, { s: 0.3 });                                   // bucket
    this.obstacles.push({ x: -4, z: -8, r: 1.4 });

    // === Lamp posts (emissive heads; no extra point lights) ===
    for (const [lx, lz] of [[-8, 14], [8, 14], [-8, -10], [8, -10]]) {
      I.add(CYL6, lx, 1.4, lz, { sx: 0.09, sy: 2.8, sz: 0.09 });
      I.add(BOX, lx, 2.85, lz, { sx: 0.5, sy: 0.1, sz: 0.5 });
      G.add(BOX, lx, 2.6, lz, { sx: 0.32, sy: 0.42, sz: 0.32 });
      this.obstacles.push({ x: lx, z: lz, r: 0.3 });
    }

    // === Flower beds ===
    for (const [bx, bz] of [[8, 12], [-9, 13]]) {
      this._dirt.add(BOX, bx, 0.14, bz, { sx: 4, sy: 0.28, sz: 1.6 });
      W.add(BOX, bx, 0.28, bz - 0.85, { sx: 4.2, sy: 0.18, sz: 0.12 });
      W.add(BOX, bx, 0.28, bz + 0.85, { sx: 4.2, sy: 0.18, sz: 0.12 });
      this.obstacles.push({ x: bx, z: bz, r: 1.9 });
      this._flowerBeds = this._flowerBeds || [];
      this._flowerBeds.push({ x: bx, z: bz });
    }

    // === Courtyard perimeter fence (gap at the north road exit) ===
    const fenceLine = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 2.2));
      const ry = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const fx = x0 + (x1 - x0) * t, fz = z0 + (z1 - z0) * t;
        W.add(BOX, fx, 0.55, fz, { sx: 0.14, sy: 1.1, sz: 0.14 });
        this.obstacles.push({ x: fx, z: fz, r: 0.35 });
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      W.add(BOX, cx, 0.85, cz, { sx: 0.08, sy: 0.1, sz: len, ry });
      W.add(BOX, cx, 0.45, cz, { sx: 0.08, sy: 0.1, sz: len, ry });
    };
    fenceLine(-21, -13, -3.2, -13);   // north, west of gate gap
    fenceLine(3.2, -13, 21, -13);     // north, east of gate gap
    fenceLine(-21, -13, -21, 19);     // west
    fenceLine(21, -13, 21, 19);       // east
    fenceLine(-21, 19, 21, 19);       // south
  }

  _addTorch(x, y, z) {
    this._iron.add(CYL6, x, y - 0.3, z, { sx: 0.06, sy: 0.7, sz: 0.06 });
    this._flameAt(x, y + 0.25, z, 0.55);
  }

  // Flame cone registered for flicker; shared material pulses in update().
  _flameAt(x, y, z, scale = 1, light = null) {
    if (!this._flameMat) {
      this._flameMat = new THREE.MeshStandardMaterial({
        color: 0x301505, emissive: 0xff8a2a, emissiveIntensity: 2.4,
        roughness: 1, metalness: 0,
      });
    }
    if (!this._flameGeo) this._flameGeo = new THREE.ConeGeometry(0.26, 0.85, 6);
    const m = new THREE.Mesh(this._flameGeo, this._flameMat);
    m.position.set(x, y, z);
    m.scale.setScalar(scale);
    this.group.add(m);
    this._flames.push({ mesh: m, phase: Math.random() * 10, base: scale });
    if (light) this._addPointLight(x, y + 0.4, z, light.color, light.intensity, light.distance);
    return m;
  }

  _addBrazier(x, z, withLight) {
    const y = groundHeight(x, z);
    this._stone.add(CYL8, x, y + 0.25, z, { sx: 0.5, sy: 0.5, sz: 0.5 });
    this._iron.add(CYL8, x, y + 0.85, z, { sx: 0.55, sy: 0.45, sz: 0.55 });
    this._iron.add(CYL8, x, y + 0.55, z, { sx: 0.12, sy: 0.5, sz: 0.12 });
    this._flameAt(x, y + 1.45, z, 1.15, withLight ? { color: 0xff9a3a, intensity: 26, distance: 20 } : null);
    this.obstacles.push({ x, z, r: 0.7 });
  }

  _addBanner(x, y, z, ry, tex, w = 1.1, h = 2.2) {
    if (!this._bannerGeos) this._bannerGeos = new Map();
    const key = `${w}x${h}`;
    if (!this._bannerGeos.has(key)) {
      const g = new THREE.PlaneGeometry(w, h);
      g.translate(0, -h / 2, 0); // pivot at the hanging edge
      this._bannerGeos.set(key, g);
    }
    const mat = new THREE.MeshToonMaterial({ map: tex, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this._bannerGeos.get(key), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.group.add(m);
    this._swayers.push({ mesh: m, phase: Math.random() * 10, amp: 0.14 });
    return m;
  }

  // ------------------------------------------------------------ wall + gate
  _buildWallAndGate() {
    const S = this._stone, R = this._roof;

    // Wall segments with battlements, skipping the gate opening.
    for (let x = -170; x <= 170; x += 8) {
      if (Math.abs(x) < 8) continue;
      const base = groundHeight(x, WALL_Z) - 1;
      S.add(BOX, x, base + 3.5, WALL_Z, { sx: 8.3, sy: 7, sz: 2.4 });
      S.add(BOX, x, base + 7.2, WALL_Z, { sx: 8.3, sy: 0.9, sz: 2.9 });
      S.add(BOX, x, base + 7.9, WALL_Z, { sx: 1.4, sy: 0.7, sz: 2.9 }); // merlon
      this.obstacles.push({ x, z: WALL_Z, r: 4.3 });
    }

    // Gatehouse: two towers + lintel arch over the opening.
    for (const tx of [-6.5, 6.5]) {
      const base = groundHeight(tx, WALL_Z) - 0.5;
      S.add(CYL8, tx, base + 5.5, WALL_Z, { sx: 3, sy: 11, sz: 3 });
      S.add(CYL8, tx, base + 11.2, WALL_Z, { sx: 3.5, sy: 0.9, sz: 3.5 });
      R.add(CONE8, tx, base + 13, WALL_Z, { sx: 3.4, sy: 3, sz: 3.4 });
      this.obstacles.push({ x: tx, z: WALL_Z, r: 3.4 });
    }
    S.add(BOX, 0, 7.6, WALL_Z, { sx: 8.6, sy: 2.6, sz: 2.6 });            // arch lintel
    S.add(BOX, -3.9, 3, WALL_Z, { sx: 1.2, sy: 6, sz: 2.6 });             // jambs
    S.add(BOX, 3.9, 3, WALL_Z, { sx: 1.2, sy: 6, sz: 2.6 });

    // The wooden gate itself (rises into the arch when opened).
    this._gateGroup = new THREE.Group();
    const gateWood = new Bucket();
    gateWood.add(BOX, 0, 2.8, 0, { sx: 6.6, sy: 5.6, sz: 0.5 });
    gateWood.add(BOX, 0, 2.8, 0.28, { sx: 6.6, sy: 0.4, sz: 0.06 });      // brace
    gateWood.add(BOX, 0, 1.2, 0.28, { sx: 6.6, sy: 0.4, sz: 0.06 });
    const gateIron = new Bucket();
    gateIron.add(BOX, 0, 4.6, 0.3, { sx: 6.7, sy: 0.3, sz: 0.08 });
    gateIron.add(BOX, 0, 2.0, 0.3, { sx: 6.7, sy: 0.3, sz: 0.08 });
    const woodMat = flat(0xffffff, { map: woodTexture('#6a4a2c', '#4e3420') });
    const gm = gateWood.build(woodMat);
    const gi = gateIron.build(flat(0x3a3f46, { metalness: 0.6, roughness: 0.5 }));
    this._gateGroup.add(gm, gi);
    this._gateGroup.position.set(0, 0, WALL_Z);
    this.group.add(this._gateGroup);
    this._gateObstacle = { x: 0, z: WALL_Z, r: 4 };
    this.obstacles.push(this._gateObstacle);
    this.colliders.push(gm);

    // Braziers flanking the gate (2 of the point-light budget).
    this._addBrazier(-5, WALL_Z + 4.5, true);
    this._addBrazier(5, WALL_Z + 4.5, true);

    // Dawnshire banners on the gatehouse.
    const tex = bannerTexture('#2a4a8a', '#d8c060');
    this._addBanner(-3.2, 7.2, WALL_Z + 1.5, 0, tex);
    this._addBanner(3.2, 7.2, WALL_Z + 1.5, 0, tex);
  }

  // ----------------------------------------------------------------- burrow
  _buildBurrow() {
    const { x: bx, z: bz } = BURROW;
    const y = groundHeight(bx, bz);

    // Dirt mound (squashed, jittered sphere).
    const moundGeo = new THREE.SphereGeometry(1, 12, 9);
    const mp = moundGeo.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const j = 1 + 0.14 * Math.sin(mp.getX(i) * 5.1 + mp.getY(i) * 7.7 + mp.getZ(i) * 3.3);
      mp.setXYZ(i, mp.getX(i) * j, mp.getY(i) * j, mp.getZ(i) * j);
    }
    moundGeo.computeVertexNormals();
    const mound = new THREE.Mesh(moundGeo, flat(0x6b5238));
    mound.position.set(bx, y - 0.4, bz);
    mound.scale.set(7.5, 3.6, 7.5);
    mound.castShadow = mound.receiveShadow = true;
    this.group.add(mound);
    this.colliders.push(mound);
    this.obstacles.push({ x: bx, z: bz, r: 6.5 });

    // Dark entrance hole facing the camp (SW, toward (105,-195)).
    const ang = Math.atan2(-9, -11); // from mound toward whiskerfang camp
    const ex = bx + Math.sin(ang) * 6.2, ez = bz + Math.cos(ang) * 6.2;
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(1.7, 12),
      new THREE.MeshBasicMaterial({ color: 0x0a0605 }),
    );
    hole.position.set(ex, groundHeight(ex, ez) + 1.5, ez);
    hole.rotation.y = ang;
    hole.rotation.x = -0.25;
    this.group.add(hole);
    this._addPointLight(ex, groundHeight(ex, ez) + 1.6, ez, 0xffa050, 14, 11);

    // Scattered bones.
    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2), d = rand(5.5, 9);
      const px = bx + Math.sin(a) * d, pz = bz + Math.cos(a) * d;
      this._bone.add(CYL6, px, groundHeight(px, pz) + 0.08, pz, {
        sx: 0.06, sy: rand(0.5, 1.1), sz: 0.06, rz: Math.PI / 2, ry: rand(0, 3),
      });
    }
    this._bone.add(SPHERE, bx - 5, groundHeight(bx - 5, bz + 6) + 0.25, bz + 6, { sx: 0.35, sy: 0.3, sz: 0.4 }); // skull-ish

    // Tattered rat flags on poles.
    const flagTex = bannerTexture('#5d2a1e', '#8a6a3a');
    for (const [fx, fz] of [[bx - 6, bz - 5], [bx + 4, bz - 7], [bx - 8, bz + 3]]) {
      const fy = groundHeight(fx, fz);
      this._wood.add(CYL6, fx, fy + 1.6, fz, { sx: 0.07, sy: 3.2, sz: 0.07 });
      this._addBanner(fx + 0.05, fy + 3.1, fz, rand(0, Math.PI * 2), flagTex, 0.8, 1.1);
      this.obstacles.push({ x: fx, z: fz, r: 0.3 });
    }
  }

  // -------------------------------------------------------------------- keep
  _buildKeep() {
    const S = this._stone, I = this._iron;
    const kx = KEEP.x, kz = KEEP.z;

    // Broken perimeter walls (|dx|=13, |dz|=13 — inner r<10 stays prop-free
    // for the Karhold Revenant spawn circle).
    const wallRun = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.round(len / 3);
      const ry = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) {
        if (Math.random() < 0.22) continue; // collapsed gaps
        const t = i / n;
        const wx = x0 + (x1 - x0) * t, wz = z0 + (z1 - z0) * t;
        const h = rand(2, 5.2);
        S.add(BOX, wx, groundHeight(wx, wz) + h / 2 - 0.3, wz, { sx: 3.2, sy: h, sz: 1.8, ry });
        this.obstacles.push({ x: wx, z: wz, r: 2 });
      }
    };
    wallRun(kx - 13, kz - 13, kx + 13, kz - 13);
    wallRun(kx - 13, kz + 13, kx + 13, kz + 13);
    wallRun(kx - 13, kz - 13, kx - 13, kz + 13);
    wallRun(kx + 13, kz - 13, kx + 13, kz + 13);

    // Collapsed tower: tilted broken cylinder + fallen chunks.
    const tx = kx + 9, tz = kz - 9;
    S.add(CYL8, tx, groundHeight(tx, tz) + 3, tz, { sx: 3.6, sy: 8, sz: 3.6, rz: 0.42 });
    S.add(CYL8, tx + 5, groundHeight(tx + 5, tz + 3) + 0.8, tz + 3, { sx: 2.8, sy: 4, sz: 2.8, rz: Math.PI / 2 - 0.2, ry: 0.7 });
    this.obstacles.push({ x: tx, z: tz, r: 4.4 }, { x: tx + 5, z: tz + 3, r: 3.2 });

    // Rubble inside and around.
    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2), d = rand(11, 16);
      const px = kx + Math.sin(a) * d, pz = kz + Math.cos(a) * d;
      S.add(BOX, px, groundHeight(px, pz) + 0.3, pz, { s: rand(0.6, 1.4), ry: rand(0, 3), rx: rand(0, 0.6) });
    }

    // Scorched banners + balefire braziers (2 point lights).
    const charTex = bannerTexture('#2a1e16', '#7a3a1a');
    for (const [px, pz] of [[kx - 12, kz], [kx + 12, kz + 4], [kx, kz - 12.6]]) {
      const py = groundHeight(px, pz);
      I.add(CYL6, px, py + 2.5, pz, { sx: 0.09, sy: 5, sz: 0.09 });
      this._addBanner(px + 0.06, py + 4.9, pz, rand(0, Math.PI * 2), charTex, 1, 1.9);
      this.obstacles.push({ x: px, z: pz, r: 0.3 });
    }
    this._addBrazier(kx - 6, kz - 6, true);
    this._addBrazier(kx + 6, kz + 7, true);
  }

  // ------------------------------------------------------------- vegetation
  // Placement guard: keeps props off roads, creek, spawn circles, clearings.
  _clearForProp(x, z, { path = 6, creek = 6, spawnPad = 2 } = {}) {
    if (Math.abs(x) > 168) return false;
    if (x > -27 && x < 27 && z > -19 && z < 25) return false;                 // courtyard
    if (Math.abs(x) < 16 && z > GATE_Z - 14 && z < GATE_Z + 14) return false; // gate area
    if (Math.hypot(x - BURROW.x, z - BURROW.z) < 10.5) return false;          // burrow mound
    if (Math.hypot(x - KEEP.x, z - KEEP.z) < 17.5) return false;              // keep walls
    if (pathDist(x, z) < path) return false;
    if (creekDist(x, z) < creek) return false;
    for (const a of SPAWN_AREAS) {
      if (Math.hypot(x - a.cx, z - a.cz) < a.radius + spawnPad) return false;
    }
    return true;
  }

  _pineGeo() {
    const parts = [
      withColor(new THREE.CylinderGeometry(0.14, 0.26, 1.8, 6).translate(0, 0.9, 0), 0x6a4a2e),
      withColor(new THREE.ConeGeometry(1.5, 2.3, 7).translate(0, 2.6, 0), 0x3d6b35),
      withColor(new THREE.ConeGeometry(1.1, 1.9, 7).translate(0, 4.0, 0), 0x46783c),
      withColor(new THREE.ConeGeometry(0.68, 1.5, 7).translate(0, 5.2, 0), 0x528544),
    ];
    return mergeGeometries(parts, false);
  }

  _deadTreeGeo() {
    const parts = [
      withColor(new THREE.CylinderGeometry(0.1, 0.3, 3.4, 6).translate(0, 1.7, 0), 0x2b241e),
      withColor(new THREE.ConeGeometry(0.09, 1.6, 5).translate(0, 0.8, 0).rotateZ(0.9).translate(0.4, 2.2, 0), 0x1f1a16),
      withColor(new THREE.ConeGeometry(0.08, 1.3, 5).translate(0, 0.65, 0).rotateZ(-0.8).translate(-0.35, 2.8, 0.1), 0x241e19),
      withColor(new THREE.ConeGeometry(0.07, 1.1, 5).translate(0, 0.55, 0).rotateX(0.85).translate(0, 3.2, -0.3), 0x1f1a16),
    ];
    return mergeGeometries(parts, false);
  }

  _scatterInstanced(geo, mat, count, opts) {
    // opts: { zMin, zMax, place(opts)->bool, scale:[a,b], color:()->Color, ySink }
    const im = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 40) {
      tries++;
      const x = rand(-166, 166);
      const z = rand(opts.zMin, opts.zMax);
      if (!opts.place(x, z)) continue;
      const s = rand(opts.scale[0], opts.scale[1]);
      dummy.position.set(x, groundHeight(x, z) - (opts.ySink || 0), z);
      dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
      dummy.scale.set(s, s * rand(0.9, 1.15), s);
      dummy.updateMatrix();
      im.setMatrixAt(placed, dummy.matrix);
      im.setColorAt(placed, opts.color(c));
      if (opts.obstacle) this.obstacles.push({ x, z, r: opts.obstacle * s });
      placed++;
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = !!opts.castShadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    this.group.add(im);
    return im;
  }

  _buildVegetation() {
    const c = new THREE.Color();

    // Pines (vale) — vertex-colored merged geo, per-instance brightness jitter.
    const pineMat = flat(0xffffff, { vertexColors: true });
    this._scatterInstanced(this._pineGeo(), pineMat, 170, {
      zMin: -232, zMax: -22, castShadow: true, scale: [0.75, 1.6], obstacle: 0.55,
      place: (x, z) => this._clearForProp(x, z),
      color: (col) => col.setScalar(rand(0.8, 1.1)).lerp(c.set(0x9ab86a), Math.random() * 0.15),
    });

    // Charred dead trees (emberwild).
    const deadMat = flat(0xffffff, { vertexColors: true });
    this._scatterInstanced(this._deadTreeGeo(), deadMat, 90, {
      zMin: -545, zMax: -246, castShadow: true, scale: [0.8, 1.7], obstacle: 0.5,
      place: (x, z) => this._clearForProp(x, z, { creek: 0 }),
      color: (col) => col.setScalar(rand(0.75, 1.1)),
    });

    // Rocks.
    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const j = 1 + 0.25 * Math.sin(rp.getX(i) * 4.7 + rp.getY(i) * 6.1 + rp.getZ(i) * 3.9);
      rp.setXYZ(i, rp.getX(i) * j, rp.getY(i) * 0.7 * j, rp.getZ(i) * j);
    }
    rockGeo.computeVertexNormals();
    const rockMat = flat(0xffffff);
    this._scatterInstanced(rockGeo, rockMat, 70, {
      zMin: -232, zMax: -24, castShadow: true, scale: [0.35, 1.7], ySink: 0.15,
      place: (x, z) => this._clearForProp(x, z, { path: 5, creek: 4.5 }),
      color: (col) => col.setHSL(0.08, rand(0.02, 0.08), rand(0.42, 0.6)),
      obstacle: 0.85,
    });
    this._scatterInstanced(rockGeo, rockMat, 55, {
      zMin: -545, zMax: -246, castShadow: true, scale: [0.35, 1.9], ySink: 0.15,
      place: (x, z) => this._clearForProp(x, z, { path: 5, creek: 0 }),
      color: (col) => col.setHSL(0.05, rand(0.02, 0.1), rand(0.25, 0.42)),
      obstacle: 0.85,
    });

    // Grass tufts: crossed planes, thousands, one draw call per zone.
    const tuft = mergeGeometries([
      new THREE.PlaneGeometry(0.7, 0.55).translate(0, 0.26, 0),
      new THREE.PlaneGeometry(0.7, 0.55).translate(0, 0.26, 0).rotateY(Math.PI / 2),
    ], false);
    const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this._scatterInstanced(tuft, grassMat, 3400, {
      zMin: -234, zMax: -16, scale: [0.7, 1.5],
      place: (x, z) =>
        !(x > -25 && x < 25 && z > -17 && z < 23) &&
        pathDist(x, z) > 3.5 && creekDist(x, z) > 4 &&
        Math.hypot(x - BURROW.x, z - BURROW.z) > 8,
      color: (col) => col.setHSL(0.26 + Math.random() * 0.05, 0.5, 0.26 + Math.random() * 0.14),
    });
    this._scatterInstanced(tuft, grassMat, 700, {
      zMin: -545, zMax: -246, scale: [0.6, 1.2],
      place: (x, z) => pathDist(x, z) > 3.5 && Math.hypot(x - KEEP.x, z - KEEP.z) > 15,
      color: (col) => col.setHSL(0.07 + Math.random() * 0.04, 0.25, 0.2 + Math.random() * 0.1),
    });

    // Flowers (vale + the two courtyard beds).
    const flowerGeo = mergeGeometries([
      new THREE.PlaneGeometry(0.3, 0.34).translate(0, 0.3, 0),
      new THREE.PlaneGeometry(0.3, 0.34).translate(0, 0.3, 0).rotateY(Math.PI / 2),
    ], false);
    const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const flowerHues = [0.0, 0.12, 0.65, 0.8, 0.55];
    this._scatterInstanced(flowerGeo, flowerMat, 280, {
      zMin: -230, zMax: -18, scale: [0.7, 1.3],
      place: (x, z) =>
        !(x > -25 && x < 25 && z > -17 && z < 23) &&
        pathDist(x, z) > 4 && creekDist(x, z) > 4.5,
      color: (col) => col.setHSL(flowerHues[(Math.random() * flowerHues.length) | 0], 0.75, 0.6),
    });
    // Dense flowers in the beds (scattered anywhere, then repositioned below).
    const bedIm = this._scatterInstanced(flowerGeo, flowerMat, 60, {
      zMin: 0, zMax: 0, scale: [0.6, 1.1],
      place: () => true,
      color: (col) => col.setHSL(flowerHues[(Math.random() * flowerHues.length) | 0], 0.8, 0.62),
    });
    const beds = this._flowerBeds || [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bedIm.count; i++) {
      const bed = beds[i % beds.length];
      const x = bed.x + rand(-1.8, 1.8), z = bed.z + rand(-0.6, 0.6);
      dummy.position.set(x, 0.28, z);
      dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
      dummy.scale.setScalar(rand(0.6, 1.1));
      dummy.updateMatrix();
      bedIm.setMatrixAt(i, dummy.matrix);
    }
    bedIm.instanceMatrix.needsUpdate = true;
    bedIm.computeBoundingSphere();
  }

  // -------------------------------------------------------------- mountains
  _buildMountains() {
    // Far-ground skirt: hides the terrain edge and the mountain bases.
    const skirt = new THREE.Mesh(
      new THREE.CircleGeometry(900, 40),
      flat(0x6f7a5a),
    );
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.set(0, -1.6, -267);
    this.group.add(skirt);

    const parts = [];
    const center = { x: 0, z: -267 };
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + rand(-0.06, 0.06);
      const d = rand(350, 430);
      const x = center.x + Math.sin(a) * d;
      const z = center.z + Math.cos(a) * d;
      const h = rand(55, 115), r = rand(35, 70);
      const ember = z < GATE_Z;
      const g = withColor(
        new THREE.ConeGeometry(r, h, 7).translate(0, h / 2 - 14, 0),
        ember ? 0x554a44 : 0x6a7a88,
      );
      g.rotateY(rand(0, 3));
      g.translate(x, 0, z);
      parts.push(g);
    }
    const mat = flat(0xffffff, { vertexColors: true });
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), mat);
    this.group.add(mesh);
  }

  // -------------------------------------------------------------- ember fx
  _buildEmberFx() {
    // Ember-glowing cracks: instanced emissive patches, pulsed in update().
    this._emberMat = new THREE.MeshStandardMaterial({
      color: 0x1a0d06, emissive: 0xff6a1a, emissiveIntensity: 1.6, roughness: 1,
    });
    const crackGeo = new THREE.PlaneGeometry(1.7, 1.1);
    const count = 34;
    const im = new THREE.InstancedMesh(crackGeo, this._emberMat, count);
    const dummy = new THREE.Object3D();
    let placed = 0, tries = 0;
    while (placed < count && tries < 800) {
      tries++;
      const x = rand(-160, 160), z = rand(-540, -248);
      if (pathDist(x, z) < 4) continue;
      dummy.position.set(x, groundHeight(x, z) + 0.06, z);
      dummy.rotation.set(-Math.PI / 2, 0, rand(0, Math.PI * 2));
      dummy.scale.setScalar(rand(0.6, 1.8));
      dummy.updateMatrix();
      im.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.group.add(im);

    // Drifting ash motes over the Emberwild.
    const N = 240;
    this._ashBase = new Float32Array(N * 3);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this._ashBase.set([rand(-170, 170), rand(0.5, 24), rand(-555, -245)], i * 3);
    }
    pos.set(this._ashBase);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this._ash = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xbcae9e, size: 0.32, transparent: true, opacity: 0.55,
      sizeAttenuation: true, depthWrite: false,
    }));
    this.group.add(this._ash);
  }

  // ------------------------------------------------------ merged material
  // buckets -> one mesh per material for the whole world.
  _finalizeBuckets() {
    const add = (mesh, collide = false) => {
      if (!mesh) return;
      this.group.add(mesh);
      if (collide) this.colliders.push(mesh);
    };
    add(this._stone.build(flat(0xffffff, { map: stoneTexture() })), true);
    add(this._wood.build(flat(0xffffff, { map: woodTexture() })));
    add(this._roof.build(flat(0xffffff, { map: roofTexture() })), true);
    add(this._iron.build(flat(0x3a3f46, { metalness: 0.55, roughness: 0.55 })));
    add(this._cloth.build(new THREE.MeshToonMaterial({ map: stripedTexture(), side: THREE.DoubleSide })));
    add(this._glow.build(new THREE.MeshStandardMaterial({
      color: 0x201510, emissive: 0xffa040, emissiveIntensity: 1.8,
    })), false);
    add(this._bone.build(toon(0xd8d0c0)));
    add(this._dirt.build(flat(0x4a3826)));
  }

  // ------------------------------------------------------------- public API
  setGateOpen(open) {
    this.gate.open = open;
  }

  isGateClosed() {
    return this._gateT < 0.7;
  }

  groundHeight(x, z) {
    return groundHeight(x, z);
  }

  zoneAt(pos) {
    const { x, z } = pos;
    if (x >= -22 && x <= 22 && z >= -14 && z <= 20) return 'town';
    return z > -240 ? 'vale' : 'emberwild';
  }

  // Texel-snapped follow shadow camera; also tracks the player zone for the
  // fog/sky blend and keeps the sky dome wrapped around the camera.
  setShadowTarget(pos) {
    this._targetZ = pos.z;
    const t = this._shadowTexel;
    const x = Math.round(pos.x / t) * t;
    const z = Math.round(pos.z / t) * t;
    this._sun.position.set(x + this._sunOffset.x, this._sunOffset.y, z + this._sunOffset.z);
    this._sun.target.position.set(x, 0, z);
    this._sun.target.updateMatrixWorld();
    this._sky.position.set(x, 0, z);
  }

  update(dt, t) {
    // Gate: rises into the gatehouse arch over ~2s.
    const target = this.gate.open ? 1 : 0;
    if (this._gateT !== target) {
      const dir = Math.sign(target - this._gateT);
      this._gateT = Math.min(1, Math.max(0, this._gateT + (dir * dt) / 2));
      const e = this._gateT * this._gateT * (3 - 2 * this._gateT);
      this._gateGroup.position.y = e * 4.7;
      this._gateObstacle.r = this._gateT > 0.7 ? 0 : 4;
    }

    // Creek ripple: scroll the painted streaks along the flow.
    this._waterTex.offset.y = -t * 0.22;

    // Torch / brazier flicker.
    if (this._flameMat) {
      this._flameMat.emissiveIntensity = 2.2 + Math.sin(t * 11.3) * 0.25 + Math.sin(t * 23.7) * 0.15;
    }
    for (const f of this._flames) {
      const s = f.base * (1 + Math.sin(t * 13 + f.phase) * 0.14 + Math.sin(t * 29 + f.phase * 2) * 0.06);
      f.mesh.scale.set(s, f.base * (1 + Math.sin(t * 17 + f.phase) * 0.2), s);
      f.mesh.rotation.y = t * 2 + f.phase;
    }
    for (const tl of this._torchLights) {
      tl.light.intensity = tl.base * (1 + Math.sin(t * 12.7 + tl.phase) * 0.12 + Math.sin(t * 31 + tl.phase) * 0.06);
    }

    // Banner sway.
    for (const s of this._swayers) {
      s.mesh.rotation.x = Math.sin(t * 1.4 + s.phase) * s.amp;
      s.mesh.rotation.z = Math.sin(t * 0.9 + s.phase * 1.7) * s.amp * 0.5;
    }

    // Ember cracks pulse.
    if (this._emberMat) {
      this._emberMat.emissiveIntensity = 1.5 + Math.sin(t * 2.1) * 0.5 + Math.sin(t * 5.7) * 0.2;
    }

    // Ash motes drift down and sideways; wrap to the top.
    if (this._ash) {
      const pos = this._ash.geometry.attributes.position;
      const base = this._ashBase;
      for (let i = 0; i < pos.count; i++) {
        const fall = (t * 1.6 + i * 0.7) % 24;
        pos.setXYZ(
          i,
          base[i * 3] + Math.sin(t * 0.4 + i) * 2.5,
          24 - fall + 0.5,
          base[i * 3 + 2] + Math.cos(t * 0.3 + i * 1.3) * 2,
        );
      }
      pos.needsUpdate = true;
    }

    // Zone atmosphere blend (vale <-> emberwild) from the shadow-target z.
    const zoneTarget = this._targetZ < GATE_Z - 2 ? 1 : 0;
    this._zoneBlend += (zoneTarget - this._zoneBlend) * Math.min(1, dt * 0.9);
    const b = this._zoneBlend;
    if (b > 0.001 || zoneTarget === 0) {
      const u = this._skyMat.uniforms;
      u.uTop.value.lerpColors(ATMO_VALE.top, ATMO_EMBER.top, b);
      u.uHorizon.value.lerpColors(ATMO_VALE.horizon, ATMO_EMBER.horizon, b);
      u.uBottom.value.lerpColors(ATMO_VALE.bottom, ATMO_EMBER.bottom, b);
      this.scene.fog.color.lerpColors(ATMO_VALE.horizon, ATMO_EMBER.horizon, b);
      this.scene.fog.density = ATMO_VALE.density + (ATMO_EMBER.density - ATMO_VALE.density) * b;
    }
  }
}
