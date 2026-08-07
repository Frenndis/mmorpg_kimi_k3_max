// World: Dawnreach Plateau rework — terrain, sky, lighting, town, descent,
// lake + shrine, camps, keep, vegetation. House style per
// docs/THREEJS_DETAIL_TECHNIQUES.md: gradient sky dome matched to FogExp2,
// hemisphere+sun rig with texel-snapped follow shadow camera, vertex-color
// painted flat-shaded terrain, InstancedMesh clutter, canvas textures, merged
// static geometry per material. Detail through layering.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  toon, flat, canvasTexture, woodTexture, stoneTexture, roofTexture,
} from '../engine/materials.js';
import { SPAWN_AREAS } from '../data/mobs.js';
import {
  groundHeight, smoothstep, plateauEdgeDist, descentDist, biomeAt, biomeWeightsAt,
  pathDist, emberRoadDist, creekPInfo, creekLInfo, creekPBedY,
  CREEK_P_POINTS, CREEK_L_POINTS, DESCENT_POINTS,
  WORLD_BOUNDS, PLATEAU_H, LAKE, ISLET, STEPPING_STONES, FALLS_LIP,
} from './heightfield.js';

const BURROW = { x: 200, z: -270 };
const KEEP = { x: 0, z: -985 };
const WATCH = { x: -20, z: -650 };
const RELLA = { x: 0, z: -835 };
const VEX = { x: 60, z: -920 };
const EASTVALE = { x: 165, z: -220 };
const CART = { x: DESCENT_POINTS[3][0], z: DESCENT_POINTS[3][1] };

// Zone atmosphere palettes (fog color == sky horizon color, per the bible).
const ATMO_VALE = {
  top: new THREE.Color(0x2f6bb3), horizon: new THREE.Color(0xbfd9e8),
  bottom: new THREE.Color(0x6b7f6a), density: 0.0018,
};
const ATMO_EMBER = {
  top: new THREE.Color(0x3d3350), horizon: new THREE.Color(0xc98a5e),
  bottom: new THREE.Color(0x4a3428), density: 0.0028,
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

const nonIndexed = (geo) => (geo.index ? geo.toNonIndexed() : geo);

// Gabled roof / tent prism: ridge along x, base w(x) × d(z), height h.
function gableRoofGeo(w, h, d) {
  const hw = w / 2, hd = d / 2;
  const A = [-hw, 0, -hd], B = [hw, 0, -hd], C = [hw, 0, hd], D = [-hw, 0, hd];
  const R1 = [-hw, h, 0], R2 = [hw, h, 0];
  const tris = [
    D, C, R2, D, R2, R1,   // south slope
    B, A, R1, B, R1, R2,   // north slope
    A, D, R1, C, B, R2,    // gable ends
  ];
  const pos = new Float32Array(tris.flat());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    uv[i * 2] = ((pos[i * 3] + hw) / w) * 3;
    uv[i * 2 + 1] = ((pos[i * 3 + 2] + hd) / d) * 2 + pos[i * 3 + 1] / h;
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

function smokeTexture() {
  return canvasTexture(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(200,195,190,0.55)');
    g.addColorStop(0.6, 'rgba(180,175,170,0.22)');
    g.addColorStop(1, 'rgba(170,165,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'world';
    scene.add(this.group);

    this.colliders = [];
    this.obstacles = [];
    this._flames = [];       // { mesh, phase, base } — scale flicker
    this._swayers = [];      // { mesh, phase, amp } — banner sway
    this._torchLights = [];  // { light, base, phase } — intensity flicker
    this._smoke = [];        // { sprite, x, y, z, phase } — rising smoke
    this._zoneBlend = 0;
    this._targetX = 0;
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
    this._buildWatchPost();
    this._buildCamps();
    this._buildBiomeLandmarks();
    this._buildShrine();
    this._buildBurrow();
    this._buildKeep();
    this._buildParapet();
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
    sun.shadow.camera.far = 220;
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

    const fill = new THREE.DirectionalLight(0x8fb6ff, 0.5);
    fill.position.set(-30, 20, -40);
    this.group.add(fill);
  }

  // Point-light budget: abbey + inn interiors, watch brazier, 2 campfires,
  // burrow, 2 keep braziers = 8 total (≤ 10).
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
    this._sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 16), this._skyMat);
    this._sky.renderOrder = -10;
    this.group.add(this._sky);
  }

  // --------------------------------------------------------------- terrain
  _buildTerrain() {
    // Three-metre sampling holds the expanded 590x1120m region near the old
    // triangle budget while preserving road shoulders and creek channels.
    const width = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX + 20;
    const depth = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ + 20;
    const geo = new THREE.PlaneGeometry(width, depth, 196, 373);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, (WORLD_BOUNDS.maxZ + WORLD_BOUNDS.minZ) / 2);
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
    this.colliders.push(mesh);

    // Stone-paved courtyard patch on top of the (flattened) plateau top.
    const paveTex = stoneTexture('#9a917f', '#7c7466');
    paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping;
    paveTex.repeat.set(7, 6);
    const pave = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 30),
      flat(0xffffff, { map: paveTex }),
    );
    pave.rotation.x = -Math.PI / 2;
    pave.position.set(0, PLATEAU_H + 0.045, 3);
    pave.receiveShadow = true;
    this.group.add(pave);
  }

  _paintTerrain(g) {
    const pos = g.attributes.position;
    const nrm = g.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grassA = new THREE.Color(0x62a34b), grassB = new THREE.Color(0x86bd61);
    const mistA = new THREE.Color(0x315b3d), mistB = new THREE.Color(0x4f7650);
    const amberA = new THREE.Color(0xa89143), amberB = new THREE.Color(0xc2a650);
    const fenA = new THREE.Color(0x3e5139), fenB = new THREE.Color(0x596247);
    const sunA = new THREE.Color(0x9b6636), sunB = new THREE.Color(0xbc8449);
    const crownA = new THREE.Color(0x6d776e), crownB = new THREE.Color(0x879080);
    const dryGrass = new THREE.Color(0x8a9a4a), mud = new THREE.Color(0x514c3b);
    const dirtVale = new THREE.Color(0xa8895e), dirtEmber = new THREE.Color(0x7a6a58);
    const rockVale = new THREE.Color(0x7d7a72), rockEmber = new THREE.Color(0x4a4340);
    const emberA = new THREE.Color(0x74502f), emberB = new THREE.Color(0x8a5c33);
    const ash = new THREE.Color(0x5e564d), cobble = new THREE.Color(0x98928a);
    const sand = new THREE.Color(0xa89060);
    const tmp = new THREE.Color();
    const addWeighted = (a, b, weight, mix) => {
      tmp.lerpColors(a, b, mix);
      c.r += tmp.r * weight;
      c.g += tmp.g * weight;
      c.b += tmp.b * weight;
    };

    for (let i = 0; i < pos.count; i += 3) {
      const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const ny = (nrm.getY(i) + nrm.getY(i + 1) + nrm.getY(i + 2)) / 3;

      const n1 = 0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07) * Math.sin(x * 0.05 - z * 0.09 + 1.3);
      const n2 = 0.5 + 0.5 * Math.sin(x * 0.23 - 2.1) * Math.cos(z * 0.19 + 0.7);
      const edge = plateauEdgeDist(x, z);
      const ew = smoothstep(2, 14, edge); // 0 plateau top -> 1 lowland

      // Biome palettes blend through the same geographic weights as height;
      // there are no rectangular color seams at content boundaries.
      const w = biomeWeightsAt(x, z);
      if (w.emberwild > 0) {
        c.lerpColors(crownA, crownB, n1);
      } else {
        c.setRGB(0, 0, 0);
        addWeighted(grassA, grassB, w.dawnmeadow, n1);
        addWeighted(mistA, mistB, w.mistwood, n1);
        addWeighted(amberA, amberB, w.amberstep, n1);
        addWeighted(fenA, fenB, w.gloamfen, n1);
        addWeighted(sunA, sunB, w.sunscar, n1);
        addWeighted(crownA, crownB, w.crownspire, n1);
      }
      if (n2 > 0.78 && w.dawnmeadow > 0.5) c.lerp(dryGrass, (n2 - 0.78) * 1.5);
      tmp.lerpColors(emberA, emberB, n1);
      if (n2 > 0.6) tmp.lerp(ash, Math.min(1, (n2 - 0.6) * 2.5));
      c.lerp(tmp, ew);

      // Steep slopes -> rock; the cliff band reads as rock grey-brown.
      const steep = smoothstep(0.78, 0.62, ny);
      const band = edge > 0 ? smoothstep(0.5, 3, edge) * (1 - smoothstep(10, 13, edge)) : 0;
      const rockW = Math.max(steep, band * 0.85);
      if (rockW > 0) c.lerp(tmp.lerpColors(rockVale, rockEmber, ew), rockW);

      // Creek banks / lake bed -> mud & sand
      const cpd = creekPInfo(x, z).d;
      if (cpd < 5) c.lerp(mud, (1 - smoothstep(2.5, 5, cpd)) * 0.7);
      const cld = creekLInfo(x, z).d;
      if (cld < 5) c.lerp(mud, (1 - smoothstep(2.5, 5, cld)) * 0.7);
      const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
      if (lakeD < LAKE.r + 1 && y < LAKE.water + 0.5) {
        c.lerp(sand, (1 - smoothstep(LAKE.surfaceR - 3, LAKE.r + 1, lakeD)) * 0.85);
      }

      // Dirt roads (plateau tan -> lowland ash) + descent carriageway
      const pm = 1 - smoothstep(2.2, 4.4, pathDist(x, z));
      if (pm > 0) c.lerp(tmp.lerpColors(dirtVale, dirtEmber, ew), pm);
      const dd = descentDist(x, z);
      const dm = 1 - smoothstep(3, 4.5, dd);
      if (dm > 0) c.lerp(dirtVale, dm * 0.9);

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

  // ------------------------------------------------------------------ water
  _waterMaterial() {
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
    return new THREE.MeshStandardMaterial({
      color: 0x9fd4e8, map: waterTex, transparent: true, opacity: 0.78,
      roughness: 0.2, metalness: 0.1, depthWrite: false,
    });
  }

  _ribbon(points, width, yOfT, mat) {
    // Ribbon along a polyline; yOfT(t) gives the surface height per sample.
    const lens = [0];
    for (let i = 1; i < points.length; i++) {
      lens.push(lens[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    const total = lens[lens.length - 1];
    const positions = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i];
      const [nx, nz] = points[Math.min(i + 1, points.length - 1)];
      const [ox, oz] = points[Math.max(i - 1, 0)];
      let dx = nx - ox, dz = nz - oz;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const t = lens[i] / total;
      const y = yOfT(t);
      const w = typeof width === 'function' ? width(t) : width;
      positions.push(px - dz * w / 2, y, pz + dx * w / 2, px + dz * w / 2, y, pz - dx * w / 2);
      uvs.push(0, lens[i] * 0.12, 1, lens[i] * 0.12);
      if (i < points.length - 1) {
        const a = i * 2;
        // Counter-clockwise from above: the water material is front-sided, so
        // a downward winding makes an otherwise-correct ribbon disappear.
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    return mesh;
  }

  // Walk a polyline at ~step arc spacing -> dense sample points for ribbons.
  _arcSamples(points, step = 2) {
    const out = [points[0].slice()];
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / step));
      for (let j = 1; j <= n; j++) out.push([ax + (bx - ax) * (j / n), az + (bz - az) * (j / n)]);
    }
    return out;
  }

  _buildWater() {
    const mat = this._waterMaterial();
    this._waterTex = mat.map;

    // Lake Mira's lower blue basin.
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.surfaceR, 48), mat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(LAKE.x, LAKE.water, LAKE.z);
    lake.renderOrder = 2;
    this.group.add(lake);

    // Plateau creek: ribbon follows the SAMPLED bed profile from the
    // heightfield (bed + 0.8), sampled every ~2m, inside the carved channel.
    // It widens visibly through Gloamfen before narrowing at the falls.
    const creekPts = this._arcSamples(CREEK_P_POINTS, 2);
    this.group.add(this._ribbon(
      creekPts,
      (t) => 2.5 + 2.8 * smoothstep(0.48, 0.67, t) * (1 - smoothstep(0.84, 0.96, t)),
      (t) => creekPBedY(t) + 0.8,
      mat,
    ));

    // Waterfall: vertical streaked plane from Crownspire's ravine to the pool.
    const fallsTex = canvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#4a8aaa';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#cfe8f2';
      for (let i = 0; i < 16; i++) {
        ctx.globalAlpha = 0.25 + Math.random() * 0.4;
        ctx.lineWidth = 1 + Math.random() * 3;
        const x = Math.random() * s;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + rand(-6, 6), s);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    fallsTex.wrapS = fallsTex.wrapT = THREE.RepeatWrapping;
    fallsTex.repeat.set(1.5, 3);
    this._fallsTex = fallsTex;
    const fallsMat = new THREE.MeshStandardMaterial({
      color: 0xbfe0ee, map: fallsTex, transparent: true, opacity: 0.85,
      roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false,
    });
    const fallsTop = creekPBedY(1) + 0.8;
    const poolY = 0.35;
    const falls = new THREE.Mesh(new THREE.PlaneGeometry(5.5, fallsTop - poolY), fallsMat);
    falls.position.set(FALLS_LIP.x, (fallsTop + poolY) / 2, FALLS_LIP.z - 2.5);
    falls.renderOrder = 2;
    this.group.add(falls);
    // Small lip sheet connecting the creek end to the falls top.
    const lip = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 3), mat);
    lip.rotation.x = -Math.PI / 2;
    lip.position.set(FALLS_LIP.x, fallsTop - 0.12, FALLS_LIP.z - 1.4);
    lip.renderOrder = 2;
    this.group.add(lip);

    // Lowland pool at the falls base + creek ribbon through Emberwild.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(6, 24), mat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(CREEK_L_POINTS[0][0], poolY, CREEK_L_POINTS[0][1]);
    pool.renderOrder = 2;
    this.group.add(pool);
    // Lowland creek: sampled every ~2m, bed carved below the surface.
    const lowPts = this._arcSamples(CREEK_L_POINTS, 2);
    this.group.add(this._ribbon(lowPts, 2.8, () => poolY, mat));
  }

  // ------------------------------------------------------------------- town
  _buildTown() {
    const S = this._stone, W = this._wood, R = this._roof, I = this._iron;
    const G = this._glow, C = this._cloth;
    const Y = PLATEAU_H; // courtyard is flattened to exactly PLATEAU_H

    // === Dawnshire Abbey (-17,-21) — moved WEST off the main road, ENTERABLE.
    // Interior x -24..-10, z -25.5..-16.5. Door opening faces EAST (+x).
    const AX = -17, AZ = -21;
    // Walls (0.4 thick, 4.5 high) — boxes, so interior faces render.
    S.add(BOX, AX - 7, Y + 2.25, AZ, { sx: 0.4, sy: 4.5, sz: 9.4 });              // west wall
    S.add(BOX, AX, Y + 2.25, AZ - 4.5, { sx: 14.4, sy: 4.5, sz: 0.4 });           // north wall
    S.add(BOX, AX, Y + 2.25, AZ + 4.5, { sx: 14.4, sy: 4.5, sz: 0.4 });           // south wall
    S.add(BOX, AX + 7, Y + 2.25, AZ - 3.9, { sx: 0.4, sy: 4.5, sz: 3.2 });        // east wall, north segment
    S.add(BOX, AX + 7, Y + 2.25, AZ + 3.9, { sx: 0.4, sy: 4.5, sz: 3.2 });        // east wall, south segment
    S.add(BOX, AX + 7, Y + 3.75, AZ, { sx: 0.4, sy: 1.5, sz: 2.6 });              // lintel over the 2.6x3 opening
    // Floor, ceiling, exterior roof.
    S.add(BOX, AX, Y + 0.05, AZ, { sx: 14, sy: 0.1, sz: 9 });                     // stone floor slab
    W.add(BOX, AX, Y + 4.45, AZ, { sx: 14, sy: 0.15, sz: 9 });                    // ceiling
    R.add(gableRoofGeo(15.5, 4.6, 10.5), AX, Y + 4.55, AZ);                       // steep blue roof
    // Bell tower attached on the WEST side.
    S.add(BOX, -24.5, Y + 5.5, -22, { sx: 3.4, sy: 11, sz: 3.4 });
    R.add(CONE8, -24.5, Y + 12.6, -22, { sx: 2.6, sy: 3.2, sz: 2.6, ry: Math.PI / 4 });
    W.add(BOX, -24.5, Y + 15.1, -22, { sx: 0.16, sy: 1.6, sz: 0.16 });            // cross post
    W.add(BOX, -24.5, Y + 15.35, -22, { sx: 0.9, sy: 0.16, sz: 0.16 });           // cross bar
    for (const [dx, dz] of [[0, 1.75], [0, -1.75], [1.75, 0], [-1.75, 0]]) {
      I.add(BOX, -24.5 + dx, Y + 9.6, -22 + dz, { sx: dx ? 0.1 : 1.5, sy: 2, sz: dz ? 0.1 : 1.5 });
    }
    G.add(CYL8, -24.5, Y + 9.4, -22, { sx: 0.45, sy: 0.7, sz: 0.45 });            // bell glows warm
    // Steps up to the door opening (east side).
    S.add(BOX, -9.3, Y + 0.12, AZ, { sx: 1.8, sy: 0.24, sz: 3.2 });
    S.add(BOX, -9.8, Y + 0.32, AZ, { sx: 1, sy: 0.2, sz: 2.8 });
    // Interior: two rows of benches, altar + glow crystal, candle stands.
    for (const bx of [-13, -15.5, -18]) {
      for (const bz of [AZ - 2.2, AZ + 2.2]) {
        W.add(BOX, bx, Y + 0.45, bz, { sx: 1.8, sy: 0.12, sz: 0.5 });
        W.add(BOX, bx - 0.7, Y + 0.2, bz, { sx: 0.12, sy: 0.4, sz: 0.45 });
        W.add(BOX, bx + 0.7, Y + 0.2, bz, { sx: 0.12, sy: 0.4, sz: 0.45 });
        this.obstacles.push({ x: bx, z: bz, r: 0.75 });
      }
    }
    S.add(BOX, -21.5, Y + 0.6, AZ, { sx: 2, sy: 1.2, sz: 1.2 });                  // stone altar
    G.add(SPHERE, -21.5, Y + 1.55, AZ, { sx: 0.32, sy: 0.42, sz: 0.32 });         // altar glow crystal
    this.obstacles.push({ x: -21.5, z: AZ, r: 1.2 });
    for (const cz of [AZ - 2.5, AZ + 2.5]) {
      I.add(CYL6, -20.3, Y + 0.7, cz, { sx: 0.05, sy: 1.4, sz: 0.05 });           // candle stands
      this._flameAt(-20.3, Y + 1.55, cz, 0.35);
      this.obstacles.push({ x: -20.3, z: cz, r: 0.3 });
    }
    this._addPointLight(-18, Y + 3, AZ, 0xffb060, 18, 13);                        // interior light
    // Rose window (west wall, both faces) + windows on north/south walls.
    G.add(CYL8, -23.78, Y + 3.4, AZ, { sx: 0.7, sy: 0.1, sz: 0.7, rz: Math.PI / 2 });
    G.add(CYL8, -24.22, Y + 3.4, AZ, { sx: 0.7, sy: 0.1, sz: 0.7, rz: Math.PI / 2 });
    for (const wx of [-20, -14]) {
      G.add(BOX, wx, Y + 2.8, AZ - 4.5, { sx: 1, sy: 1.4, sz: 0.5 });
      G.add(BOX, wx, Y + 2.8, AZ + 4.5, { sx: 1, sy: 1.4, sz: 0.5 });
    }
    // Wall-hugging obstacles; the door corridor (x -10.5..-9, z -21) keeps
    // 1.5m+ clearance and Sister Anna's altar spot (-19,-21) stays passable.
    this.obstacles.push(
      { x: -24, z: -23.5, r: 1.0 }, { x: -24, z: -18.5, r: 1.0 },                 // west wall
      { x: -24.5, z: -22, r: 2.5 },                                               // bell tower
      ...[-23, -21, -19, -17, -15, -13, -11].map((x) => ({ x, z: -25.5, r: 1.0 })),
      ...[-23, -21, -19, -17, -15, -13, -11].map((x) => ({ x, z: -16.5, r: 1.0 })),
      { x: -10, z: -25, r: 0.75 }, { x: -10, z: -23.6, r: 0.85 },                 // east wall, north segment
      { x: -10, z: -18.1, r: 0.9 }, { x: -10, z: -16.8, r: 0.6 },                 // east wall, south segment
    );

    // === Inn hut (17,-6) — ENTERABLE. Door opening in the WEST wall (x=14).
    // Interior x 14..20, z -8.5..-3.5.
    const NX = 17, NZ = -6;
    S.add(BOX, 14, Y + 1.8, NZ - 2.2, { sx: 0.35, sy: 3.6, sz: 1.4 });            // west wall, north segment
    S.add(BOX, 14, Y + 1.8, NZ + 2.2, { sx: 0.35, sy: 3.6, sz: 1.4 });            // west wall, south segment
    S.add(BOX, 14, Y + 3.1, NZ, { sx: 0.35, sy: 1.0, sz: 2.2 });                  // lintel over 2.2m opening
    S.add(BOX, 20, Y + 1.8, NZ, { sx: 0.35, sy: 3.6, sz: 5.4 });                  // east wall
    S.add(BOX, NX, Y + 1.8, NZ + 2.5, { sx: 6.4, sy: 3.6, sz: 0.35 });            // north wall
    S.add(BOX, NX, Y + 1.8, NZ - 2.5, { sx: 6.4, sy: 3.6, sz: 0.35 });            // south wall
    S.add(BOX, NX, Y + 0.05, NZ, { sx: 6, sy: 0.1, sz: 5 });                      // floor
    W.add(BOX, NX, Y + 3.55, NZ, { sx: 6, sy: 0.15, sz: 5 });                     // ceiling
    R.add(gableRoofGeo(7, 2.4, 6), NX, Y + 3.65, NZ);
    S.add(BOX, 19.2, Y + 5.2, -7.8, { sx: 0.9, sy: 2.4, sz: 0.9 });               // chimney
    // Fireplace on the south wall (emissive fire + point light).
    S.add(BOX, NX, Y + 0.5, NZ - 2.2, { sx: 1.6, sy: 1.0, sz: 0.5 });             // hearth
    this._flameAt(NX, Y + 0.95, NZ - 2.1, 0.7);
    this._addPointLight(NX, Y + 1.6, NZ - 1.6, 0xff9a3a, 16, 11);
    this.obstacles.push({ x: NX, z: NZ - 2.2, r: 0.9 });
    // Table + 2 stools, bed roll.
    W.add(BOX, 18.3, Y + 0.72, -4.8, { sx: 1.1, sy: 0.08, sz: 1.1 });
    W.add(CYL8, 18.3, Y + 0.36, -4.8, { sx: 0.09, sy: 0.72, sz: 0.09 });
    this.obstacles.push({ x: 18.3, z: -4.8, r: 0.75 });
    for (const [sx2, sz2] of [[17.4, -4.1], [19.1, -5.5]]) {
      W.add(CYL8, sx2, Y + 0.25, sz2, { sx: 0.28, sy: 0.5, sz: 0.28 });
      this.obstacles.push({ x: sx2, z: sz2, r: 0.35 });
    }
    C.add(BOX, 18.8, Y + 0.14, -7.2, { sx: 0.9, sy: 0.28, sz: 2.1, ry: 0.15 });   // bed roll (walk-over)
    G.add(BOX, NX, Y + 2, NZ + 2.68, { sx: 1, sy: 0.9, sz: 0.12 });               // north window
    G.add(BOX, 20.2, Y + 2, NZ, { sx: 0.12, sy: 0.9, sz: 1 });                    // east window
    // Wall-hugging obstacles; doorway corridor (x 13.9->17, z=-6) passable.
    this.obstacles.push(
      { x: 14, z: -7.8, r: 0.9 }, { x: 14, z: -4.0, r: 0.85 },                    // west segments
      { x: 20, z: -7.5, r: 0.9 }, { x: 20, z: -6, r: 0.65 }, { x: 20, z: -4.5, r: 0.9 }, // east wall
      { x: 15.5, z: -3.5, r: 0.9 }, { x: 17, z: -3.5, r: 0.65 }, { x: 18.5, z: -3.5, r: 0.9 }, // north wall
      { x: 15.5, z: -8.5, r: 0.9 }, { x: 17, z: -8.5, r: 0.65 }, { x: 18.5, z: -8.5, r: 0.9 }, // south wall
      { x: 19.2, z: -7.8, r: 0.8 },                                               // chimney
    );

    // === Vendor stall (15,3) behind Bram Goodbarrel (12,2) ===
    for (const [px, pz] of [[13.8, 1.6], [16.2, 1.6], [13.8, 4.4], [16.2, 4.4]]) {
      W.add(CYL6, px, Y + 1.1, pz, { sx: 0.09, sy: 2.2, sz: 0.09 });
    }
    W.add(BOX, 15, Y + 0.95, 3, { sx: 2.8, sy: 0.35, sz: 2 });
    W.add(BOX, 16.6, Y + 0.5, 1, { s: 0.8 });
    W.add(BOX, 16.9, Y + 1.2, 1.3, { s: 0.55 });
    W.add(CYL8, 13.2, Y + 0.5, 4.8, { sx: 0.45, sy: 1, sz: 0.45 });
    C.add(BOX, 15, Y + 2.5, 3, { sx: 3.2, sy: 0.08, sz: 3.4, rx: -0.18 });  // striped awning
    this.obstacles.push({ x: 15, z: 3, r: 2.2 }, { x: 16.6, z: 1, r: 0.9 }, { x: 13.2, z: 4.8, r: 0.7 });

    // === Training dummies (west side, near trainer at (-12,2)) ===
    for (const [dx, dz, ry] of [[-16, 4, 0.3], [-18, 7, -0.4], [-16, 10, 0.9]]) {
      W.add(CYL6, dx, Y + 0.7, dz, { sx: 0.14, sy: 1.4, sz: 0.14 });
      W.add(CYL6, dx, Y + 1.35, dz, { sx: 0.09, sy: 1.5, sz: 0.09, rz: Math.PI / 2, ry });
      W.add(SPHERE, dx, Y + 1.75, dz, { sx: 0.28, sy: 0.34, sz: 0.28 });
      this.obstacles.push({ x: dx, z: dz, r: 0.6 });
    }

    // === Well (-6,-8) — west of the road, outside its 4m clearance ===
    S.add(CYL8, -6, Y + 0.5, -8, { sx: 1.15, sy: 1, sz: 1.15 });
    W.add(CYL6, -6.9, Y + 1.4, -8, { sx: 0.08, sy: 1.8, sz: 0.08 });
    W.add(CYL6, -5.1, Y + 1.4, -8, { sx: 0.08, sy: 1.8, sz: 0.08 });
    R.add(gableRoofGeo(2.6, 0.9, 1.6), -6, Y + 2.3, -8, { ry: Math.PI / 2 });
    W.add(CYL6, -6, Y + 1.9, -8, { sx: 0.06, sy: 1.8, sz: 0.06, rz: Math.PI / 2 });
    W.add(BOX, -6, Y + 1.1, -8, { s: 0.3 });
    this.obstacles.push({ x: -6, z: -8, r: 1.4 });

    // === Lamp posts (emissive heads; no extra point lights) ===
    for (const [lx, lz] of [[-8, 14], [8, 14], [-8, -10], [8, -10]]) {
      I.add(CYL6, lx, Y + 1.4, lz, { sx: 0.09, sy: 2.8, sz: 0.09 });
      I.add(BOX, lx, Y + 2.85, lz, { sx: 0.5, sy: 0.1, sz: 0.5 });
      G.add(BOX, lx, Y + 2.6, lz, { sx: 0.32, sy: 0.42, sz: 0.32 });
      this.obstacles.push({ x: lx, z: lz, r: 0.3 });
    }

    // === Flower beds ===
    this._flowerBeds = [];
    for (const [bx, bz] of [[8, 12], [-9, 13]]) {
      this._dirt.add(BOX, bx, Y + 0.14, bz, { sx: 4, sy: 0.28, sz: 1.6 });
      W.add(BOX, bx, Y + 0.28, bz - 0.85, { sx: 4.2, sy: 0.18, sz: 0.12 });
      W.add(BOX, bx, Y + 0.28, bz + 0.85, { sx: 4.2, sy: 0.18, sz: 0.12 });
      this.obstacles.push({ x: bx, z: bz, r: 1.9 });
      this._flowerBeds.push({ x: bx, z: bz, y: Y + 0.28 });
    }

    // === Courtyard perimeter fence (gap at the north road exit) ===
    const fenceLine = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 2.2));
      const ry = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const fx = x0 + (x1 - x0) * t, fz = z0 + (z1 - z0) * t;
        W.add(BOX, fx, Y + 0.55, fz, { sx: 0.14, sy: 1.1, sz: 0.14 });
        this.obstacles.push({ x: fx, z: fz, r: 0.35 });
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      W.add(BOX, cx, Y + 0.85, cz, { sx: 0.08, sy: 0.1, sz: len, ry });
      W.add(BOX, cx, Y + 0.45, cz, { sx: 0.08, sy: 0.1, sz: len, ry });
    };
    fenceLine(-21, -13, -5.5, -13);   // north, west of the road gap (4m clear)
    fenceLine(5.5, -13, 21, -13);     // north, east of the road gap
    fenceLine(-21, -13, -21, 19);     // west
    fenceLine(21, -13, 21, 19);       // east
    fenceLine(-21, 19, -5.5, 19);     // south, west of the road gap
    fenceLine(5.5, 19, 21, 19);       // south, east of the road gap

    // === Signpost at plaza center (2,-2): Abbey <- / Eastvale -> / Watch Post ^
    // (No obstacle circle: it stands right beside the main road, which must
    // stay clear — the post is thin enough to read as dodgeable street furniture.)
    const py = Y; // plaza is flat
    W.add(CYL6, 2, py + 1.3, -2, { sx: 0.1, sy: 2.6, sz: 0.1 });
    W.add(BOX, 1.35, py + 2.3, -2, { sx: 1.3, sy: 0.22, sz: 0.06, ry: Math.PI / 2 });   // Abbey (west)
    W.add(BOX, 2.65, py + 2.0, -2, { sx: 1.3, sy: 0.22, sz: 0.06, ry: Math.PI / 2 });   // Eastvale (east)
    W.add(BOX, 2, py + 1.7, -2.65, { sx: 1.3, sy: 0.22, sz: 0.06 });                    // Watch Post (north)

    // Lake Mira fork: Eastvale/highland east, Mistwood loop west.
    const sy = groundHeight(42, -133);
    W.add(CYL6, 42, sy + 1.3, -133, { sx: 0.1, sy: 2.6, sz: 0.1 });
    W.add(BOX, 42.55, sy + 2.3, -133, { sx: 1.3, sy: 0.22, sz: 0.06, ry: Math.PI / 2 + 0.45 });
    W.add(BOX, 41.4, sy + 2.0, -133, { sx: 1.3, sy: 0.22, sz: 0.06, ry: Math.PI / 2 - 0.75 });
    W.add(BOX, 42.4, sy + 1.7, -133.5, { sx: 1.3, sy: 0.22, sz: 0.06, ry: -Math.PI / 2 + 0.1 });
    this.obstacles.push({ x: 42, z: -133, r: 0.3 });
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

  // Smoke column: stacked fading sprite billboards, rising in update().
  _addSmoke(x, y, z) {
    if (!this._smokeTex) this._smokeTex = smokeTexture();
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this._smokeTex, transparent: true, opacity: 0.3, depthWrite: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(x, y, z);
      this.group.add(spr);
      this._smoke.push({ sprite: spr, x, y, z, phase: i / 5 });
    }
  }

  // Campfire: stone ring + logs + flame (+ optional light) + smoke column.
  _campfire(x, z, withLight, withSmoke) {
    const y = groundHeight(x, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this._stone.add(SPHERE, x + Math.sin(a) * 0.55, y + 0.1, z + Math.cos(a) * 0.55, { s: 0.16 });
    }
    this._wood.add(CYL6, x, y + 0.16, z, { sx: 0.07, sy: 0.8, sz: 0.07, rz: Math.PI / 2, ry: 0.5 });
    this._wood.add(CYL6, x, y + 0.22, z, { sx: 0.07, sy: 0.8, sz: 0.07, rz: Math.PI / 2, ry: 2.1 });
    this._flameAt(x, y + 0.55, z, 0.95, withLight ? { color: 0xff9a3a, intensity: 22, distance: 17 } : null);
    if (withSmoke) this._addSmoke(x, y + 1.2, z);
    this.obstacles.push({ x, z, r: 0.9 });
  }

  _tent(x, z, ry) {
    const y = groundHeight(x, z);
    this._cloth.add(gableRoofGeo(3, 2.2, 3.6), x, y + 0.02, z, { ry });
    this._wood.add(CYL6, x, y + 1.05, z, { sx: 0.05, sy: 4, sz: 0.05, rz: Math.PI / 2, ry });
    this.obstacles.push({ x, z, r: 2 });
  }

  // ------------------------------------------------------------ watch post
  _buildWatchPost() {
    const W = this._wood, I = this._iron;
    const tx = -31, tz = -651; // tower beside Crownwatch's NPC/arena clearing
    const y = groundHeight(tx, tz);
    // 4 splayed legs
    for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
      W.add(CYL6, tx + dx * 0.8, y + 2.5, tz + dz * 0.8, { sx: 0.14, sy: 5.4, sz: 0.14, rx: dz * 0.09, rz: -dx * 0.09 });
    }
    W.add(BOX, tx, y + 5.1, tz, { sx: 3.4, sy: 0.25, sz: 3.4 });            // platform
    for (const [dx, dz, sx, sz] of [[0, -1.65, 3.4, 0.1], [0, 1.65, 3.4, 0.1], [-1.65, 0, 0.1, 3.4], [1.65, 0, 0.1, 3.4]]) {
      W.add(BOX, tx + dx, y + 5.9, tz + dz, { sx, sy: 0.09, sz });          // rails
      W.add(BOX, tx + dx, y + 5.5, tz + dz, { sx, sy: 0.09, sz });
    }
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      W.add(BOX, tx + dx, y + 5.7, tz + dz, { sx: 0.1, sy: 1.2, sz: 0.1 });  // rail posts
    }
    this._roof.add(CONE8, tx, y + 8, tz, { sx: 2.6, sy: 1.8, sz: 2.6, ry: Math.PI / 4 }); // roof
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      W.add(BOX, tx + dx, y + 6.9, tz + dz, { sx: 0.09, sy: 1.6, sz: 0.09 }); // roof posts
    }
    // Ladder rails up the south side
    W.add(BOX, tx - 0.4, y + 2.6, tz + 1.85, { sx: 0.07, sy: 5.4, sz: 0.07, rx: 0.12 });
    W.add(BOX, tx + 0.4, y + 2.6, tz + 1.85, { sx: 0.07, sy: 5.4, sz: 0.07, rx: 0.12 });
    for (let i = 0; i < 6; i++) {
      W.add(BOX, tx, y + 0.6 + i * 0.85, tz + 1.75 + i * 0.05, { sx: 0.8, sy: 0.06, sz: 0.06 });
    }
    I.add(BOX, tx, y + 6.6, tz, { sx: 0.5, sy: 0.35, sz: 0.5 });            // beacon basket
    this._flameAt(tx, y + 7.05, tz, 0.7);
    this.obstacles.push({ x: tx, z: tz, r: 1.9 });

    this._addBrazier(-11, -663, true);
    const tex = bannerTexture('#2a4a8a', '#d8c060');
    W.add(CYL6, -27, groundHeight(-27, -641) + 1.8, -641, { sx: 0.07, sy: 3.6, sz: 0.07 });
    this._addBanner(-26.9, groundHeight(-27, -641) + 3.5, -641, 0.4, tex);
    this.obstacles.push({ x: -27, z: -641, r: 0.3 });
  }

  // ------------------------------------------------------------------ camps
  _buildCamps() {
    // --- Rella's camp (0,-835), at the foot of the descent ---
    this._tent(8, -842, 0.5);
    this._campfire(1, -830, true, true);
    const tex = bannerTexture('#2a4a8a', '#d8c060');
    this._wood.add(CYL6, 6, groundHeight(6, -832) + 1.8, -832, { sx: 0.07, sy: 3.6, sz: 0.07 });
    this._addBanner(6.1, groundHeight(6, -832) + 3.5, -832, -0.3, tex);
    this.obstacles.push({ x: 6, z: -832, r: 0.3 });
    const cy1 = groundHeight(-7, -837);
    this._wood.add(BOX, -7, cy1 + 0.4, -837, { s: 0.8 });
    this._wood.add(BOX, -7.7, cy1 + 0.35, -836.4, { s: 0.6, ry: 0.5 });
    this.obstacles.push({ x: -7, z: -837, r: 0.9 });

    // --- Eastvale logging hamlet (165,-220) ---
    this._tent(157, -215, 0.9);
    this._tent(170, -212, -0.7);
    this._campfire(165, -228, true, true);
    // Log piles
    for (const [lx, lz, ry] of [[155, -229, 0.2], [176, -230, 1.1]]) {
      const ly = groundHeight(lx, lz);
      for (let i = 0; i < 3; i++) {
        this._wood.add(CYL8, lx, ly + 0.25 + (i === 2 ? 0.42 : 0), lz + (i - 1) * 0.42, {
          sx: 0.21, sy: 4, sz: 0.21, rz: Math.PI / 2, ry,
        });
      }
      this.obstacles.push({ x: lx, z: lz, r: 1.3 });
    }
    // Stumps
    for (const [sx, sz] of [[160, -211], [169, -209], [165, -212]]) {
      const gy = groundHeight(sx, sz);
      this._wood.add(CYL8, sx, gy + 0.3, sz, { sx: 0.45, sy: 0.6, sz: 0.45 });
      this.obstacles.push({ x: sx, z: sz, r: 0.7 });
    }

    // A permanent timber lodge turns Eastvale from a temporary work camp into
    // a small hamlet. Its door faces west into the tents and fire circle.
    const lodgeX = 182, lodgeZ = -220;
    const lodgeY = groundHeight(lodgeX, lodgeZ);
    this._wood.add(BOX, lodgeX, lodgeY + 1.7, lodgeZ, { sx: 7, sy: 3.4, sz: 5.5 });
    this._roof.add(gableRoofGeo(8, 2.6, 6.5), lodgeX, lodgeY + 3.4, lodgeZ);
    this._wood.add(BOX, lodgeX - 3.55, lodgeY + 1.1, lodgeZ, { sx: 0.18, sy: 2.2, sz: 1.3 });
    this._glow.add(BOX, lodgeX - 3.58, lodgeY + 2.1, lodgeZ - 1.7, { sx: 0.08, sy: 0.9, sz: 0.9 });
    this._glow.add(BOX, lodgeX - 3.58, lodgeY + 2.1, lodgeZ + 1.7, { sx: 0.08, sy: 0.9, sz: 0.9 });
    this._stone.add(BOX, lodgeX + 2.2, lodgeY + 4.7, lodgeZ - 1.5, { sx: 0.9, sy: 2.6, sz: 0.9 });
    this._addSmoke(lodgeX + 2.2, lodgeY + 6.1, lodgeZ - 1.5);
    this.obstacles.push({ x: lodgeX, z: lodgeZ, r: 3.8 });

    // --- Broken cart at the (-14,-284) turnout (visual only — the descent
    // must stay obstacle-free within 4m of the centerline) ---
    const kx = CART.x - 2.2, kz = CART.z - 1.5;
    const ky = groundHeight(kx, kz);
    this._wood.add(BOX, kx, ky + 0.7, kz, { sx: 2.6, sy: 0.5, sz: 1.5, rz: 0.28, ry: 0.4 }); // tilted body
    this._wood.add(CYL8, kx + 1.6, ky + 0.65, kz + 0.9, { sx: 0.65, sy: 0.12, sz: 0.65, rx: Math.PI / 2, ry: 0.4 }); // wheel
    this._wood.add(CYL8, kx - 1.8, ky + 0.2, kz - 1.2, { sx: 0.65, sy: 0.12, sz: 0.65, rz: 0.4 }); // detached wheel
    this._wood.add(CYL6, kx + 1.9, ky + 0.35, kz - 0.6, { sx: 0.06, sy: 1.6, sz: 0.06, rz: 1.2 }); // shaft
    this._wood.add(BOX, kx - 0.6, ky + 0.25, kz + 1.6, { s: 0.55, ry: 0.7, rz: 0.3 }); // spilled crates
    this._wood.add(BOX, kx + 0.5, ky + 0.2, kz + 2.1, { s: 0.45, ry: 1.9 });
  }

  // ------------------------------------------------------ biome landmarks
  // Large primitive silhouettes keep the long routes readable without asset
  // files: map perch, Dawnward beacon, Sunscar stones and the final crown fire.
  _buildBiomeLandmarks() {
    const S = this._stone, W = this._wood, I = this._iron;

    // Pell's cartographer perch, deliberately just off the Mistwood road.
    const px = -190, pz = -285, py = groundHeight(px, pz);
    S.add(CYL8, px, py + 0.35, pz, { sx: 3.4, sy: 0.7, sz: 3.4 });
    W.add(BOX, px, py + 1.05, pz, { sx: 2.3, sy: 0.12, sz: 1.5, ry: 0.25 });
    for (const [dx, dz] of [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]]) {
      W.add(CYL6, px + dx, py + 0.55, pz + dz, { sx: 0.07, sy: 1.1, sz: 0.07 });
    }
    const pellTex = bannerTexture('#365b59', '#d8cf9a');
    W.add(CYL6, px - 2.4, py + 2.5, pz, { sx: 0.08, sy: 5, sz: 0.08 });
    this._addBanner(px - 2.3, py + 4.8, pz, 0.2, pellTex, 1, 1.5);
    this.obstacles.push({ x: px, z: pz, r: 1.5 }, { x: px - 2.4, z: pz, r: 0.3 });

    // Amberstep Dawnward beacon. The quest point (105,-345) and road remain
    // clear; the tower stands on its eastern shoulder and reads across Mira.
    const bx = 112, bz = -351, by = groundHeight(bx, bz);
    for (let i = 0; i < 3; i++) {
      S.add(CYL8, bx, by + i * 0.5 + 0.25, bz, { sx: 3.3 - i * 0.55, sy: 0.5, sz: 3.3 - i * 0.55 });
    }
    for (const [dx, dz] of [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]]) {
      S.add(CYL8, bx + dx, by + 4.4, bz + dz, { sx: 0.32, sy: 7.2, sz: 0.32 });
    }
    I.add(CYL8, bx, by + 8.1, bz, { sx: 1.15, sy: 0.7, sz: 1.15 });
    this._flameAt(bx, by + 9.05, bz, 1.6);
    this.obstacles.push({ x: bx, z: bz, r: 2.7 });

    // Sunscar ruin groups form a visible chain between Orin and the Sentinel.
    const monoliths = [[77, -447, 6.8], [104, -456, 9], [132, -543, 7.5], [159, -553, 10]];
    for (const [mx, mz, h] of monoliths) {
      const my = groundHeight(mx, mz);
      S.add(BOX, mx, my + h / 2 - 0.25, mz, {
        sx: 1.5, sy: h, sz: 2.2, ry: (mx + mz) * 0.013, rz: Math.sin(mx) * 0.045,
      });
      S.add(BOX, mx + 1.6, my + 0.35, mz + 1.1, { sx: 1.4, sy: 0.7, sz: 1.1, ry: mx * 0.03 });
      this.obstacles.push({ x: mx, z: mz, r: 1.35 });
    }

    // Crownspire's final Dawnward fire, offset behind the Warden arena.
    const cx = 35, cz = -674, cy = groundHeight(cx, cz);
    S.add(CYL8, cx, cy + 0.45, cz, { sx: 3.2, sy: 0.9, sz: 3.2 });
    S.add(CYL8, cx, cy + 2.5, cz, { sx: 1.05, sy: 4.1, sz: 1.05 });
    I.add(CYL8, cx, cy + 4.8, cz, { sx: 1.35, sy: 0.7, sz: 1.35 });
    this._flameAt(cx, cy + 5.75, cz, 1.75);
    this.obstacles.push({ x: cx, z: cz, r: 1.8 });

    // A small cairn makes the eastern Crown's optional overlook legible.
    for (let i = 0; i < 4; i++) {
      const ox = 150, oz = -630, oy = groundHeight(ox, oz);
      S.add(CYL8, ox, oy + 0.25 + i * 0.45, oz, { sx: 1.5 - i * 0.25, sy: 0.45, sz: 1.5 - i * 0.25 });
    }
    this.obstacles.push({ x: 150, z: -630, r: 1.2 });
  }

  // ----------------------------------------------------------------- shrine
  _buildShrine() {
    const { x: ix, z: iz, top } = ISLET;
    // Raised, readable stone slabs. The heightfield provides their walkable
    // tops; these meshes make the intended route visible above the water.
    STEPPING_STONES.forEach(([sx, sz], i) => {
      const sy = groundHeight(sx, sz);
      this._stone.add(CYL8, sx, sy - 0.12, sz, {
        sx: 1.15, sy: 0.38, sz: 1.05,
        ry: i * 0.37, rz: (i % 2 ? 1 : -1) * 0.035,
      });
    });
    // 5 weathered stone pillars in a ring (no obstacles — the stepping-stone
    // path must stay clear; pillars are visual).
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const px = ix + Math.sin(a) * 2.5, pz = iz + Math.cos(a) * 2.5;
      const h = rand(2.2, 3.4);
      this._stone.add(CYL8, px, groundHeight(px, pz) + h / 2 - 0.2, pz, {
        sx: rand(0.28, 0.4), sy: h, sz: rand(0.28, 0.4), rx: rand(-0.06, 0.06), rz: rand(-0.08, 0.08),
      });
    }
    // Rubble.
    for (let i = 0; i < 4; i++) {
      const a = rand(0, Math.PI * 2);
      this._stone.add(BOX, ix + Math.sin(a) * 3.2, top + 0.15, iz + Math.cos(a) * 3.2, {
        s: rand(0.3, 0.6), ry: rand(0, 3),
      });
    }
    // Floating glow crystal (bob + spin in update()).
    const mat = new THREE.MeshStandardMaterial({
      color: 0x332a10, emissive: 0xffd080, emissiveIntensity: 2.2, roughness: 0.4,
    });
    this._crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat);
    this._crystalBaseY = top + 1.9;
    this._crystal.position.set(ix, this._crystalBaseY, iz);
    this.group.add(this._crystal);
  }

  // ----------------------------------------------------------------- burrow
  _buildBurrow() {
    const { x: bx, z: bz } = BURROW;
    const y = groundHeight(bx, bz);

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

    const ang = Math.atan2(-9, -11); // entrance faces the camp (105,-195)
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

    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2), d = rand(5.5, 9);
      const px = bx + Math.sin(a) * d, pz = bz + Math.cos(a) * d;
      this._bone.add(CYL6, px, groundHeight(px, pz) + 0.08, pz, {
        sx: 0.06, sy: rand(0.5, 1.1), sz: 0.06, rz: Math.PI / 2, ry: rand(0, 3),
      });
    }
    this._bone.add(SPHERE, bx - 5, groundHeight(bx - 5, bz + 6) + 0.25, bz + 6, { sx: 0.35, sy: 0.3, sz: 0.4 });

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

    const tx = kx + 9, tz = kz - 9;
    S.add(CYL8, tx, groundHeight(tx, tz) + 3, tz, { sx: 3.6, sy: 8, sz: 3.6, rz: 0.42 });
    S.add(CYL8, tx + 5, groundHeight(tx + 5, tz + 3) + 0.8, tz + 3, { sx: 2.8, sy: 4, sz: 2.8, rz: Math.PI / 2 - 0.2, ry: 0.7 });
    this.obstacles.push({ x: tx, z: tz, r: 4.4 }, { x: tx + 5, z: tz + 3, r: 3.2 });

    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2), d = rand(11, 16);
      const px = kx + Math.sin(a) * d, pz = kz + Math.cos(a) * d;
      S.add(BOX, px, groundHeight(px, pz) + 0.3, pz, { s: rand(0.6, 1.4), ry: rand(0, 3), rx: rand(0, 0.6) });
    }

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

  // ---------------------------------------------------- cliff parapet
  // Low stone blocks along the OUTER (drop) edge of the descent carriageway.
  // Visual only — no obstacles, so the descent stays walk-clear.
  _buildParapet() {
    const pts = [];
    // Walk the raw descent polyline at ~3m arc steps.
    const raw = DESCENT_POINTS;
    for (let i = 0; i < raw.length - 1; i++) {
      const [ax, az] = raw[i], [bx, bz] = raw[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 3));
      for (let j = 0; j < n; j++) {
        const t = j / n;
        pts.push([ax + (bx - ax) * t, az + (bz - az) * t, Math.atan2(bx - ax, bz - az)]);
      }
    }
    for (const [px, pz, ry] of pts) {
      // Skip turnouts.
      let dTurn = Infinity;
      for (const tp of [DESCENT_POINTS[2], DESCENT_POINTS[3], DESCENT_POINTS[4]]) {
        dTurn = Math.min(dTurn, Math.hypot(px - tp[0], pz - tp[1]));
      }
      if (dTurn < 8) continue;
      // Outer side = direction of increasing plateauEdgeDist.
      const nx = Math.cos(ry), nz = -Math.sin(ry);
      const eOut = plateauEdgeDist(px + nx * 5, pz + nz * 5);
      const eIn = plateauEdgeDist(px - nx * 5, pz - nz * 5);
      const side = eOut > eIn ? 1 : -1;
      const bx = px + nx * 4.6 * side, bz = pz + nz * 4.6 * side;
      this._stone.add(BOX, bx, groundHeight(bx, bz) + 0.1, bz, {
        sx: 1.1, sy: 0.8, sz: 0.55, ry: ry + rand(-0.15, 0.15),
      });
    }
  }

  // ------------------------------------------------------------- vegetation
  _clearForProp(x, z, { path = 6, creek = 5, spawnPad = 2, descent = 7 } = {}) {
    if (x < WORLD_BOUNDS.minX + 8 || x > WORLD_BOUNDS.maxX - 8) return false;
    if (x > -30 && x < 27 && z > -31 && z < 25) return false;               // courtyard + abbey
    if (Math.hypot(x - BURROW.x, z - BURROW.z) < 10.5) return false;        // burrow mound
    if (Math.hypot(x - KEEP.x, z - KEEP.z) < 17.5) return false;            // keep walls
    if (Math.hypot(x - EASTVALE.x, z - EASTVALE.z) < 22) return false;      // Eastvale hamlet
    if (Math.hypot(x - RELLA.x, z - RELLA.z) < 12) return false;            // Rella's camp
    if (Math.hypot(x - WATCH.x, z - WATCH.z) < 9) return false;             // watch post
    if (Math.hypot(x - VEX.x, z - VEX.z) < 8) return false;                 // Scout Vex
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2) return false;      // lake + stones
    if (Math.hypot(x - 105, z + 345) < 12) return false;                    // beacon clearing
    if (Math.hypot(x - 35, z + 665) < 18) return false;                     // Warden arena
    if (Math.hypot(x + 190, z + 285) < 8) return false;                     // cartographer perch
    if (pathDist(x, z) < path) return false;
    if (creekPInfo(x, z).d < creek) return false;
    if (creekLInfo(x, z).d < creek) return false;
    if (descentDist(x, z) < descent) return false;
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

  _broadleafGeo() {
    return mergeGeometries([
      withColor(nonIndexed(new THREE.CylinderGeometry(0.18, 0.32, 2.7, 7).translate(0, 1.35, 0)), 0x6a4930),
      withColor(nonIndexed(new THREE.IcosahedronGeometry(1.45, 1).translate(0, 3.25, 0)), 0x568846),
      withColor(nonIndexed(new THREE.IcosahedronGeometry(1.05, 1).translate(0.75, 3.55, 0.2)), 0x6a984d),
      withColor(nonIndexed(new THREE.IcosahedronGeometry(0.95, 1).translate(-0.65, 3.65, -0.15)), 0x78a552),
    ], false);
  }

  _scrubGeo() {
    return mergeGeometries([
      withColor(new THREE.ConeGeometry(0.75, 1.25, 7).translate(0, 0.62, 0), 0x7f7d3e),
      withColor(new THREE.ConeGeometry(0.52, 1.0, 7).translate(0.55, 0.5, 0.1), 0x929044),
      withColor(new THREE.ConeGeometry(0.45, 0.85, 7).translate(-0.45, 0.42, -0.2), 0x6e7239),
    ], false);
  }

  _scatterInstanced(geo, mat, count, opts) {
    const im = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 40) {
      tries++;
      const x = rand(opts.xMin ?? -252, opts.xMax ?? 252);
      const z = rand(opts.zMin, opts.zMax);
      if (!opts.place(x, z)) continue;
      const s = rand(opts.scale[0], opts.scale[1]);
      dummy.position.set(x, groundHeight(x, z) - (opts.ySink || 0), z);
      dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
      dummy.scale.set(s, s * rand(0.9, 1.15), s);
      dummy.updateMatrix();
      im.setMatrixAt(placed, dummy.matrix);
      im.setColorAt(placed, opts.color(c, x, z));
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

    const treeMat = flat(0xffffff, { vertexColors: true });
    // Dawnmeadow uses broad crowns and generous farm clearings.
    this._scatterInstanced(this._broadleafGeo(), treeMat, 95, {
      zMin: -165, zMax: 45, castShadow: true, scale: [0.75, 1.45], obstacle: 0.6,
      place: (x, z) => biomeAt(x, z) === 'dawnmeadow' && plateauEdgeDist(x, z) < -9 && this._clearForProp(x, z, { path: 10 }),
      color: (col) => col.setScalar(rand(0.88, 1.08)),
    });

    // Mistwood becomes dense away from its road and grove clearing.
    this._scatterInstanced(this._pineGeo(), treeMat, 330, {
      zMin: -420, zMax: -135, castShadow: true, scale: [0.72, 1.65], obstacle: 0.55,
      place: (x, z) => biomeAt(x, z) === 'mistwood' && plateauEdgeDist(x, z) < -8 && this._clearForProp(x, z, { path: 8 }),
      color: (col) => col.setScalar(rand(0.7, 0.98)).lerp(c.set(0x759363), Math.random() * 0.12),
    });

    // Wind-shaped Crownspire conifers thin out above the tree line.
    this._scatterInstanced(this._pineGeo(), treeMat, 58, {
      zMin: -675, zMax: -545, castShadow: true, scale: [0.55, 1.05], obstacle: 0.5,
      place: (x, z) => biomeAt(x, z) === 'crownspire' && plateauEdgeDist(x, z) < -10 && this._clearForProp(x, z, { path: 9 }),
      color: (col) => col.setScalar(rand(0.68, 0.88)),
    });

    // Sparse drowned deadwood identifies Gloamfen; charred trunks continue below.
    this._scatterInstanced(this._deadTreeGeo(), treeMat, 90, {
      zMin: -585, zMax: -375, castShadow: true, scale: [0.65, 1.4], obstacle: 0.45,
      place: (x, z) => biomeAt(x, z) === 'gloamfen' && this._clearForProp(x, z, { path: 8, creek: 7 }),
      color: (col) => col.setScalar(rand(0.72, 0.94)),
    });
    this._scatterInstanced(this._deadTreeGeo(), treeMat, 105, {
      zMin: -1030, zMax: -715, castShadow: true, scale: [0.75, 1.6], obstacle: 0.5,
      place: (x, z) => plateauEdgeDist(x, z) > 16 && this._clearForProp(x, z, { creek: 6 }),
      color: (col) => col.setScalar(rand(0.7, 1.0)),
    });

    // Low scrub separates Amberstep's gold shelves from Sunscar's rust brush.
    const scrubMat = flat(0xffffff, { vertexColors: true });
    this._scatterInstanced(this._scrubGeo(), scrubMat, 115, {
      zMin: -425, zMax: -155, castShadow: true, scale: [0.65, 1.35], obstacle: 0.3,
      place: (x, z) => biomeAt(x, z) === 'amberstep' && this._clearForProp(x, z, { path: 7, creek: 6 }),
      color: (col) => col.setHSL(rand(0.13, 0.18), 0.4, rand(0.44, 0.58)),
    });
    this._scatterInstanced(this._scrubGeo(), scrubMat, 125, {
      zMin: -590, zMax: -405, castShadow: true, scale: [0.55, 1.2], obstacle: 0.28,
      place: (x, z) => biomeAt(x, z) === 'sunscar' && this._clearForProp(x, z, { path: 7, creek: 6 }),
      color: (col) => col.setHSL(rand(0.07, 0.11), 0.42, rand(0.35, 0.49)),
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
    this._scatterInstanced(rockGeo, rockMat, 185, {
      zMin: -680, zMax: -160, castShadow: true, scale: [0.35, 1.8], ySink: 0.15,
      place: (x, z) => ['mistwood', 'amberstep', 'sunscar', 'crownspire'].includes(biomeAt(x, z))
        && plateauEdgeDist(x, z) < -8 && this._clearForProp(x, z, { path: 6, creek: 5 }),
      color: (col, x, z) => {
        const b = biomeAt(x, z);
        return col.setHSL(b === 'sunscar' ? 0.06 : 0.1, rand(0.02, 0.11), b === 'crownspire' ? rand(0.42, 0.58) : rand(0.34, 0.52));
      },
      obstacle: 0.85,
    });
    this._scatterInstanced(rockGeo, rockMat, 65, {
      zMin: -1035, zMax: -715, castShadow: true, scale: [0.35, 1.9], ySink: 0.15,
      place: (x, z) => plateauEdgeDist(x, z) > 14 && this._clearForProp(x, z, { path: 5, creek: 4.5 }),
      color: (col) => col.setHSL(0.05, rand(0.02, 0.1), rand(0.25, 0.42)),
      obstacle: 0.85,
    });
    // Rim rocks along the outer cliff band (edgeDist 2..10) — readability.
    this._scatterInstanced(rockGeo, rockMat, 65, {
      zMin: -720, zMax: 45, castShadow: true, scale: [0.9, 2.2], ySink: 0.3,
      place: (x, z) => {
        const e = plateauEdgeDist(x, z);
        return e > 2 && e < 10 && this._clearForProp(x, z, { path: 4, creek: 4, descent: 8 });
      },
      color: (col) => col.setHSL(0.07, rand(0.03, 0.09), rand(0.3, 0.48)),
      obstacle: 0.7,
    });

    // Grass tufts: crossed planes, one draw call per zone.
    const tuft = mergeGeometries([
      new THREE.PlaneGeometry(0.7, 0.55).translate(0, 0.26, 0),
      new THREE.PlaneGeometry(0.7, 0.55).translate(0, 0.26, 0).rotateY(Math.PI / 2),
    ], false);
    const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this._scatterInstanced(tuft, grassMat, 5200, {
      zMin: -685, zMax: 40, scale: [0.65, 1.5],
      place: (x, z) =>
        plateauEdgeDist(x, z) < -5 &&
        !(x > -30 && x < 27 && z > -31 && z < 23) &&
        pathDist(x, z) > 3.5 && creekPInfo(x, z).d > 4 &&
        Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r &&
        Math.hypot(x - BURROW.x, z - BURROW.z) > 8,
      color: (col, x, z) => {
        const hues = { dawnmeadow: 0.28, mistwood: 0.32, amberstep: 0.15, gloamfen: 0.22, sunscar: 0.09, crownspire: 0.25 };
        return col.setHSL((hues[biomeAt(x, z)] ?? 0.25) + rand(-0.018, 0.018), 0.42, rand(0.24, 0.4));
      },
    });
    this._scatterInstanced(tuft, grassMat, 950, {
      zMin: -1035, zMax: -715, scale: [0.6, 1.2],
      place: (x, z) =>
        plateauEdgeDist(x, z) > 14 &&
        emberRoadDist(x, z) > 3.5 && descentDist(x, z) > 8 &&
        creekLInfo(x, z).d > 4 &&
        Math.hypot(x - KEEP.x, z - KEEP.z) > 15,
      color: (col) => col.setHSL(0.07 + Math.random() * 0.04, 0.25, 0.2 + Math.random() * 0.1),
    });

    // Tall reed bands make the widening Gloamfen waterway readable at range.
    const reed = mergeGeometries([
      new THREE.PlaneGeometry(0.45, 1.5).translate(0, 0.75, 0),
      new THREE.PlaneGeometry(0.45, 1.5).translate(0, 0.75, 0).rotateY(Math.PI / 2),
    ], false);
    this._scatterInstanced(reed, grassMat, 480, {
      zMin: -585, zMax: -365, scale: [0.65, 1.25],
      place: (x, z) => biomeAt(x, z) === 'gloamfen' && creekPInfo(x, z).d > 2.5
        && creekPInfo(x, z).d < 11 && pathDist(x, z) > 6,
      color: (col) => col.setHSL(rand(0.13, 0.2), 0.5, rand(0.3, 0.48)),
    });

    // Flowers (plateau + the two courtyard beds).
    const flowerGeo = mergeGeometries([
      new THREE.PlaneGeometry(0.3, 0.34).translate(0, 0.3, 0),
      new THREE.PlaneGeometry(0.3, 0.34).translate(0, 0.3, 0).rotateY(Math.PI / 2),
    ], false);
    const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const flowerHues = [0.0, 0.12, 0.65, 0.8, 0.55];
    this._scatterInstanced(flowerGeo, flowerMat, 360, {
      zMin: -340, zMax: 30, scale: [0.7, 1.3],
      place: (x, z) =>
        ['dawnmeadow', 'mistwood'].includes(biomeAt(x, z)) && plateauEdgeDist(x, z) < -6 &&
        !(x > -30 && x < 27 && z > -31 && z < 23) &&
        pathDist(x, z) > 4 && creekPInfo(x, z).d > 4.5 &&
        Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r,
      color: (col) => col.setHSL(flowerHues[(Math.random() * flowerHues.length) | 0], 0.75, 0.6),
    });
    const bedIm = this._scatterInstanced(flowerGeo, flowerMat, 60, {
      zMin: 0, zMax: 0, scale: [0.6, 1.1],
      place: () => true,
      color: (col) => col.setHSL(flowerHues[(Math.random() * flowerHues.length) | 0], 0.8, 0.62),
    });
    const beds = this._flowerBeds || [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bedIm.count; i++) {
      const bed = beds[i % beds.length];
      dummy.position.set(bed.x + rand(-1.8, 1.8), bed.y, bed.z + rand(-0.6, 0.6));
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
    const skirt = new THREE.Mesh(new THREE.CircleGeometry(1200, 48), flat(0x6f7a5a));
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.set(0, -1.6, -490);
    this.group.add(skirt);

    const parts = [];
    const center = { x: 0, z: -490 };
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rand(-0.05, 0.05);
      const d = rand(660, 760);
      const x = center.x + Math.sin(a) * d;
      const z = center.z + Math.cos(a) * d;
      const h = rand(55, 115), r = rand(35, 70);
      const ember = plateauEdgeDist(x, z) > 0;
      const g = withColor(
        new THREE.ConeGeometry(r, h, 7).translate(0, h / 2 - 14, 0),
        ember ? 0x554a44 : 0x6a7a88,
      );
      g.rotateY(rand(0, 3));
      g.translate(x, 0, z);
      parts.push(g);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), flat(0xffffff, { vertexColors: true }));
    this.group.add(mesh);
  }

  // -------------------------------------------------------------- ember fx
  _buildEmberFx() {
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
      const x = rand(-255, 255), z = rand(-1035, -715);
      if (plateauEdgeDist(x, z) < 8) continue;
      if (emberRoadDist(x, z) < 4 || descentDist(x, z) < 9) continue;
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

    // Drifting ash motes over the lowland.
    const N = 280;
    this._ashBase = new Float32Array(N * 3);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this._ashBase.set([rand(-270, 270), rand(0.5, 24), rand(-1038, -710)], i * 3);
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

  // -------------------------------------- merged buckets -> one mesh each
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
  groundHeight(x, z) {
    return groundHeight(x, z);
  }

  // Shared walkability contract for players, mobs and pets. Callers should
  // use this instead of inspecting terrain meshes or obstacle geometry.
  isWalkable(x, z, radius = 0, fromX, fromZ) {
    if (x < WORLD_BOUNDS.minX + radius || x > WORLD_BOUNDS.maxX - radius
      || z < WORLD_BOUNDS.minZ + radius || z > WORLD_BOUNDS.maxZ - radius) return false;
    if (fromX !== undefined && this.blocksTerrainStep(fromX, fromZ, x, z, radius)) return false;
    if (this.isDeepWater(x, z, radius)) return false;
    for (const o of this.obstacles) {
      const dx = x - o.x, dz = z - o.z;
      const rr = o.r + radius;
      if (dx * dx + dz * dz >= rr * rr) continue;
      // If an entity is already inside an obstacle, allow movement that gets
      // it farther out. This preserves the existing slide/depenetration rule.
      if (fromX !== undefined) {
        const fx = fromX - o.x, fz = fromZ - o.z;
        if (fx * fx + fz * fz < rr * rr && dx * dx + dz * dz >= fx * fx + fz * fz) continue;
      }
      return false;
    }
    return true;
  }

  // Mob placement/wander adds the authored open-space rules to walkability:
  // no town, roads, creek channels, switchbacks, NPC pads or landmarks.
  // Intentional pairs and boss arenas opt out of route clearance in their data,
  // while still using this World-owned terrain/obstacle/water contract.
  isMobSpawnClear(x, z, radius = 0.75, { avoidRoutes = true, forbiddenPoints = [] } = {}) {
    if (!this.isWalkable(x, z, radius) || this.zoneAt({ x, z }) === 'town') return false;
    if (avoidRoutes && (
      pathDist(x, z) < 7 + radius
      || creekPInfo(x, z).d < 4 + radius
      || creekLInfo(x, z).d < 4 + radius
      || descentDist(x, z) < 7 + radius
    )) return false;
    return forbiddenPoints.every((point) => Math.hypot(x - point.x, z - point.z) >= (point.r ?? 2) + radius);
  }

  biomeAt(x, z) {
    return biomeAt(x, z);
  }

  zoneAt(pos) {
    const { x, z } = pos;
    if (x >= -22 && x <= 22 && z >= -14 && z <= 20) return 'town';
    if (descentDist(x, z) < 8 && z <= -676) return 'descent';
    if (plateauEdgeDist(x, z) < 0) return biomeAt(x, z);
    return 'emberwild';
  }

  // TRUE if the swept segment crosses the plateau boundary in EITHER
  // direction AND the crossing point is outside the descent portal
  // (descentDist >= 5). Signed-distance intersections deliberately have no
  // hysteresis gap: ordinary sub-metre movement must not leak through the rim.
  crossesCliff(fx, fz, tx, tz) {
    const N = 12;
    let px = fx, pz = fz, pd = plateauEdgeDist(fx, fz);
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const x = fx + (tx - fx) * t, z = fz + (tz - fz) * t;
      const d = plateauEdgeDist(x, z);
      const crosses = (pd <= 0 && d > 0) || (pd >= 0 && d < 0);
      if (crosses) {
        const denom = pd - d;
        const f = Math.abs(denom) > 1e-8 ? pd / denom : 0;
        const cx = px + (x - px) * f, cz = pz + (z - pz) * f;
        if (descentDist(cx, cz) >= 5) return true;
      }
      px = x; pz = z; pd = d;
    }
    return false;
  }

  // Swimming is not implemented yet. The shallow outer shelf is wadeable,
  // while deep lake/creek water is blocked except for stones and road fords.
  isDeepWater(x, z, radius = 0) {
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.deepR + radius) {
      if (Math.hypot(x - ISLET.x, z - ISLET.z) <= ISLET.r + 1.2 + radius) return false;
      for (const [sx, sz] of STEPPING_STONES) {
        if (Math.hypot(x - sx, z - sz) <= 1.35 + radius) return false;
      }
      return true;
    }

    const cp = creekPInfo(x, z);
    const creekHalfWidth = biomeAt(x, z) === 'gloamfen' ? 2.55 : 1.25;
    if (cp.d < creekHalfWidth + radius && pathDist(x, z) > 7 + radius) return true;

    const cl = creekLInfo(x, z);
    if (cl.d < 1.4 + radius && emberRoadDist(x, z) > 7 + radius) return true;
    return false;
  }

  blocksTerrainStep(fx, fz, tx, tz, radius = 0) {
    return this.crossesCliff(fx, fz, tx, tz) || this.isDeepWater(tx, tz, radius);
  }

  // Texel-snapped follow shadow camera; tracks the player position for the
  // fog/sky zone blend and keeps the sky dome wrapped around the camera.
  setShadowTarget(pos) {
    this._targetX = pos.x;
    this._targetZ = pos.z;
    const t = this._shadowTexel;
    const x = Math.round(pos.x / t) * t;
    const z = Math.round(pos.z / t) * t;
    const y = groundHeight(x, z);
    this._sun.position.set(x + this._sunOffset.x, y + this._sunOffset.y, z + this._sunOffset.z);
    this._sun.target.position.set(x, y, z);
    this._sun.target.updateMatrixWorld();
    this._sky.position.set(x, 0, z);
  }

  update(dt, t) {
    // Creek/lake ripple + waterfall flow.
    this._waterTex.offset.y = -t * 0.22;
    this._fallsTex.offset.y = -t * 0.9;

    // Torch / campfire flicker.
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

    // Shrine crystal: gentle bob + spin.
    if (this._crystal) {
      this._crystal.position.y = this._crystalBaseY + Math.sin(t * 1.2) * 0.25;
      this._crystal.rotation.y = t * 0.8;
    }

    // Campfire smoke columns: rise, spread, fade, wrap.
    for (const sm of this._smoke) {
      const frac = (t * 0.18 + sm.phase) % 1;
      sm.sprite.position.set(
        sm.x + Math.sin(t * 0.7 + sm.phase * 9) * (0.3 + frac),
        sm.y + frac * 6,
        sm.z + Math.cos(t * 0.5 + sm.phase * 7) * (0.2 + frac * 0.6),
      );
      const sc = 0.9 + frac * 2.4;
      sm.sprite.scale.set(sc, sc, 1);
      sm.sprite.material.opacity = 0.32 * (1 - frac);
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

    // Zone atmosphere blend (plateau <-> lowland) from the shadow target.
    const zoneTarget = plateauEdgeDist(this._targetX, this._targetZ) > 4 ? 1 : 0;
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
