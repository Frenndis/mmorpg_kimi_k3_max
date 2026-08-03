# Three.js Detail Techniques — Graphics Bible

A practical reference for making procedural / low-poly Three.js content look detailed and "AA-feeling" in the browser, targeted at a stylized WoW-like MMORPG built with React + Three.js (react-three-fiber compatible; all snippets are plain Three.js and drop into `useEffect` / `useMemo` / `useFrame` hooks).

Every technique below has: **what it does**, **why it works**, and a **copy-pasteable snippet**. Sources are cited inline.

---

## 0. Renderer Baseline (do this first)

Most of the "AA look" comes from a correctly configured renderer. Wrong color space or tone mapping makes everything else look washed out no matter how good the art is.

**What it does:** Enables soft shadows, filmic tone mapping, sRGB output, and caps pixel ratio.

**Why it works:** `ACESFilmicToneMapping` rolls off highlights the way film does, so bright lights bloom into warm tones instead of clipping to flat white. `SRGBColorSpace` output is the correct default since r152; without it colors look dark and muddy. Capping `pixelRatio` at 2 avoids rendering 3x–4x pixels on retina displays for imperceptible gain.

```js
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // cap for perf
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;      // soft shadow edges
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;                    // tune per scene, ~1.0–1.3
renderer.outputColorSpace = THREE.SRGBColorSpace;      // default in modern three, set explicitly
```

Sources: [three.js docs — WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [Three.js Journey — realistic render lesson](https://threejs-journey.com/).

---

## 1. Lighting

Lighting is 70% of perceived quality. A low-poly cube with a good light rig looks better than a high-poly model under a single white directional light.

### 1.1 The Hemisphere + Directional rig (the "outdoor MMO" rig)

**What it does:** One warm directional "sun" with shadows, one `HemisphereLight` tinted sky-blue above / ground-green-brown below, optionally a faint cool "bounce" directional from the opposite side with no shadows.

**Why it works:** Real outdoor light is never one light. The sky is a giant blue area light and the ground bounces colored light upward. `HemisphereLight` fakes both for free (no shadow cost), filling shadow areas with a sky-tinted gradient instead of dead black — this is the single biggest fix for "flat, dark" scenes. The faint counter-directional lifts the unlit side of characters so silhouettes read.

```js
// Key light: the sun
const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
sun.position.set(40, 60, 25);
sun.castShadow = true;
scene.add(sun);

// Sky/ground fill: no shadows, pure ambience with color
const hemi = new THREE.HemisphereLight(0x87b7e8, 0x5a4a35, 0.9);
scene.add(hemi);

// Optional cool rim/fill from behind, no shadow cost
const fill = new THREE.DirectionalLight(0x8fb6ff, 0.5);
fill.position.set(-30, 20, -40);
scene.add(fill);
```

Note: modern Three.js uses physically correct lighting units (`renderer.useLegacyLights = false` is the default since r155) — directional intensities around 2–3 and hemisphere around 0.5–1.5 are typical starting points.

### 1.2 Shadow mapping setup (PCFSoft + tight shadow camera)

**What it does:** Produces crisp, acne-free shadows that follow the player.

**Why it works:** The directional shadow camera is an orthographic box; its resolution is spread across whatever area the box covers. A box covering your whole 500 m world at 2048² gives ~25 cm/texel — blurry blobs. Shrinking the box to ~60 m around the camera gives ~3 cm/texel — sharp contact shadows. `shadow.normalBias` pushes the shadow sample along the surface normal, eliminating "shadow acne" (striped self-shadowing) far more reliably than `shadow.bias`. `PCFSoftShadowMap` blurs shadow edges for free.

```js
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);          // 4096 if you can afford it
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 150;
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.normalBias = 0.02;                 // kills shadow acne
sun.shadow.bias = -0.0002;

// Follow the player: snap the shadow box to texel grid to avoid shimmer
const texel = 60 / 2048; // boxWidth / mapSize
function updateShadowTarget(playerPos) {
  const x = Math.round(playerPos.x / texel) * texel;
  const z = Math.round(playerPos.z / texel) * texel;
  sun.position.set(x + 40, 60, z + 25);
  sun.target.position.set(x, 0, z);
  sun.target.updateMatrixWorld();
}
```

Meshes must opt in: `mesh.castShadow = true; mesh.receiveShadow = true;` (terrain/ground at least `receiveShadow`).

Sources: [Three.js lighting & shadows writeup](https://sangmin.fr/blog/threejs-light/), [three.js shadow config example (volcengine)](https://www.volcengine.com/article/135081).

### 1.3 Fake AO with a radial-gradient blob texture

**What it does:** A dark, soft radial-gradient plane placed under characters/props grounds them visually.

**Why it works:** Ambient occlusion (contact darkening) is the main cue that an object touches the ground. Real SSAO is expensive and noisy on low-poly art; a canvas-generated blob shadow costs one extra quad per object and reads perfectly at MMO camera distance. WoW itself used blob shadows for years.

```js
function makeBlobShadowTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

const blobTex = makeBlobShadowTexture();
const blobMat = new THREE.MeshBasicMaterial({
  map: blobTex, transparent: true, depthWrite: false,
});
const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), blobMat);
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.02;          // just above terrain to avoid z-fighting
blob.renderOrder = 1;
character.add(blob);
// Turn off the real shadow for the character if you use blob shadows everywhere:
// mesh.castShadow = false;
```

### 1.4 Rim lighting

**What it does:** Adds a bright edge on surfaces facing away from the camera, separating characters from the background.

**Why it works:** A rim term approximates backlight. It traces the silhouette with light, which is exactly how concept artists make characters pop. Because it's view-dependent (`1 - dot(N, V)`), it automatically highlights whatever edge is currently silhouetted.

Cheapest version — patch `MeshStandardMaterial` with `onBeforeCompile`:

```js
function addRimLight(material, rimColor = new THREE.Color(0.6, 0.75, 1.0), power = 3.0, strength = 0.6) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimPower = { value: power };
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uRimColor; uniform float uRimPower; uniform float uRimStrength;`)
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), uRimPower);
        outgoingLight += uRimColor * rim * uRimStrength;
        #include <opaque_fragment>`);
  };
  material.needsUpdate = true;
}

addRimLight(characterMaterial);
```

(`vViewPosition` and `normal` are available in the standard material's fragment shader at that chunk point. For the toon-shader version of rim light see §2.4 and the source tutorial.)

### 1.5 Vertex-color lighting tricks ("painted GI")

**What it does:** Bake darkness into crevices and warm tint into up-facing vertices of procedural geometry at build time.

**Why it works:** For static low-poly props (rocks, huts, trees) you can compute a cheap per-vertex ambient term once: darken vertices whose normals point down or inward, lighten upward ones. This bakes a convincing occlusion gradient into geometry that costs nothing at runtime — the classic pre-lightmap trick.

```js
function bakeVertexAO(geometry, downColor = new THREE.Color(0.45, 0.42, 0.5), upColor = new THREE.Color(1, 1, 1)) {
  const pos = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = normal.getY(i); // -1..1
    const t = THREE.MathUtils.clamp((ny + 1) / 2, 0, 1); // 0 = facing down
    c.lerpColors(downColor, upColor, t * t);             // quadratic = deeper crevice darkening
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// Material must enable vertex colors:
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
```

### 1.6 Light baking (when to bother)

For static interiors/dungeons, bake lighting into lightmaps in Blender and export glTF — Three.js supports `lightMap` on standard materials with a second UV channel (`uv1`). For an open-world stylized MMO, the hemisphere rig + shadow map + vertex AO (§1.1–1.5) usually beats the pipeline cost of baking. Mentioned for completeness; see [three.js lightmap example](https://threejs.org/examples/webgl_materials_lightmap.html).

---

## 2. Materials

### 2.1 Choosing the base material

| Material | Cost | Look | Use for |
|---|---|---|---|
| `MeshBasicMaterial` | cheapest | unlit, flat color/texture | skybox, blob shadows, UI quads, glow sprites |
| `MeshLambertMaterial` | cheap | matte diffuse, per-vertex-ish | terrain, distant props, huge instanced counts |
| `MeshPhongMaterial` | cheap | + shiny specular | rarely needed; Standard covers it |
| `MeshStandardMaterial` | medium | PBR (roughness/metalness) | the default workhorse — characters, props |
| `MeshToonMaterial` | cheap-medium | banded cel shading | stylized characters, WoW/anime looks |
| `MeshNormalMaterial` | cheap | debug | checking normals |

Rule of thumb: **`MeshStandardMaterial` with `roughness: 0.9–1.0` and `metalness: 0` is the stylized baseline.** PBR + ACES tone mapping + hemisphere light is what makes "well lit, high roughness" reads as painterly rather than plasticky. See the CG Cookie discussion: stylized looks like Clash of Clans are "just well lit, high roughness materials with some SSS and post-pro sharpening" — [CG Cookie thread](https://cgcookie.com/community/8403-toon-stylized-npbr-shading-advice-and-unity-advise).

```js
const mat = new THREE.MeshStandardMaterial({
  color: 0x8a5a3b,
  roughness: 0.95,
  metalness: 0.0,
});
```

### 2.2 Flat shading

**What it does:** One normal per face instead of smooth-interpolated normals — every triangle reads as a crisp facet.

**Why it works:** Facets catch the directional light at discrete angles, producing visible tonal variation across a mesh with zero textures. This is the defining "low-poly look" and it makes cheap geometry look *designed* rather than cheap.

```js
const mat = new THREE.MeshStandardMaterial({ color: 0x7a9a5a, flatShading: true, roughness: 1 });
```

Important: for indexed geometries (most primitives), `flatShading` is computed in-shader and works fine, but for the crispest facets on terrain you may want non-indexed geometry so each triangle owns its vertices (also enables per-face vertex colors — see §3.1):

```js
const faceted = geometry.toNonIndexed();
faceted.computeVertexNormals(); // per-face normals after de-indexing
```

Source: [Stack Overflow — getting the low-poly look](https://stackoverflow.com/questions/25428063/three-js-getting-the-low-poly-look).

### 2.3 Vertex colors

**What it does:** Multiplies a per-vertex RGB value into the material color — free per-vertex "texture."

**Why it works:** Vertex colors interpolate across faces for free on the GPU. A 10k-vertex terrain can carry full color variation (grass → dirt → rock → snow) with no texture fetch at all. Combined with flat shading (`toNonIndexed` + 3 same colors per face) you get crisp per-triangle color — the signature low-poly terrain look.

```js
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
// geometry.setAttribute('color', ...) — see §1.5 and §5.4 for generation code
```

### 2.4 Toon / gradient-ramp shading (the WoW/anime look)

**What it does:** Quantizes diffuse lighting into 2–4 discrete bands using a tiny gradient texture as a lookup.

**Why it works:** Instead of smooth `N·L`, the shader steps through a gradient map, producing hard light/shadow boundaries. This is cel shading; it reads as deliberate stylization and hides low polycounts. Three.js ships it as `MeshToonMaterial`.

```js
// 4-step gradient ramp; MUST use NearestFilter for hard band edges
const steps = new Uint8Array([80, 140, 200, 255]);
const gradientMap = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
gradientMap.minFilter = THREE.NearestFilter;
gradientMap.magFilter = THREE.NearestFilter;
gradientMap.needsUpdate = true;

const toonMat = new THREE.MeshToonMaterial({
  color: 0xd8a06a,          // skin/cloth base
  gradientMap,
});
```

Source: [MeshToonMaterial docs](https://threejs.org/docs/pages/MeshToonMaterial.html).

For a fully custom toon shader (core shadow + specular band + rim light + received shadows in one `ShaderMaterial`), the best walkthrough is [Custom Toon Shader in Three.js by Maya Nedeljković Batić](https://www.maya-ndljk.com/blog/threejs-basic-toon-shader) — its final fragment shader pattern:

```glsl
// inside a lights:true ShaderMaterial fragment shader
float NdotL = dot(vNormal, directionalLights[0].direction);
float lightIntensity = smoothstep(0.0, 0.01, NdotL * shadow);      // hard core shadow
vec3 directionalLight = directionalLights[0].color * lightIntensity;

vec3 halfVector = normalize(directionalLights[0].direction + vViewDir);
float specularIntensity = pow(dot(vNormal, halfVector) * lightIntensity, 1000.0 / uGlossiness);
vec3 specular = smoothstep(0.05, 0.1, specularIntensity) * directionalLights[0].color;

float rimDot = 1.0 - dot(vViewDir, vNormal);
float rimIntensity = smoothstep(0.59, 0.61, rimDot * pow(NdotL, 0.2));
vec3 rim = rimIntensity * directionalLights[0].color;

gl_FragColor = vec4(uColor * (ambientLightColor + directionalLight + specular + rim), 1.0);
```

### 2.5 Emissive maps & emissive windows (glow that blooms)

**What it does:** Parts of a mesh emit light color, independent of scene lighting; combined with bloom (§4.2) they physically glow.

**Why it works:** Lanterns, runes, weapon enchantments, and windows at night are the classic "detail density" trick — small bright spots draw the eye and read as crafted content. Emissive works even on unlit materials and survives full shadow.

```js
const swordMat = new THREE.MeshStandardMaterial({
  color: 0x888a90, roughness: 0.4, metalness: 0.8,
  emissive: 0x33aaff,
  emissiveIntensity: 2.0,        // >1 pushes into bloom range
  emissiveMap: runeTexture,      // canvas-generated rune strip, see §3.3
});
```

With separate emissive parts, use multi-material geometry groups (§6.1) so only the rune part is emissive, not the whole blade.

---

## 3. Detail Without Textures

### 3.1 Procedural per-face vertex colors (low-poly terrain detail)

**What it does:** Colors every triangle of a displaced plane by height + slope + noise jitter.

**Why it works:** Height-based gradient coloring (beach → grass → rock → snow) with per-face random jitter breaks up banding and simulates texture detail at zero texture cost. Per-face (non-indexed) assignment gives the crisp faceted look.

```js
function colorizeTerrain(geometry, noise2) {
  const g = geometry.toNonIndexed();
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sand = new THREE.Color(0xd8c08a), grass = new THREE.Color(0x6f9a4e),
        rock = new THREE.Color(0x7d7a72), snow = new THREE.Color(0xf2f4f6);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i += 3) { // per triangle
    const y = (pos.getY(i) + pos.getY(i+1) + pos.getY(i+2)) / 3;
    if (y < 0.4) c.copy(sand);
    else if (y < 3.0) c.copy(grass);
    else if (y < 6.0) c.lerpColors(grass, rock, (y - 3) / 3);
    else c.lerpColors(rock, snow, Math.min((y - 6) / 3, 1));
    // jitter to break banding — ±6% per face
    const j = 0.94 + 0.12 * noise2(pos.getX(i) * 0.8, pos.getZ(i) * 0.8);
    c.multiplyScalar(j);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}
```

### 3.2 Layered meshes & geometry bevels

**What it does:** Stack slightly offset duplicate meshes (shells), or add small extra geometry strips along hard edges.

**Why it works:** Real objects never have infinitely sharp edges — highlights live on bevels. Since you can't afford normal-mapped bevels on procedural content, fake them: a slightly larger, darker, `side: THREE.BackSide` shell creates an outline (classic cel outline); inset layered plates on chests/doors/armor create "panel line" detail that reads as modeled craftsmanship.

```js
// Inverted-hull outline — the cheapest character outline in real-time graphics
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1a1410, side: THREE.BackSide });
const outline = new THREE.Mesh(characterMesh.geometry, outlineMat);
outline.scale.setScalar(1.04);
characterMesh.add(outline); // inherits transform
```

```js
// "Bevel" via extra geometry: a slightly larger, brighter edge frame on a crate
const body = new THREE.BoxGeometry(1, 1, 1);
const frame = new THREE.BoxGeometry(1.04, 0.12, 1.04); // thin protruding band
frame.translate(0, 0.44, 0);
const crate = new THREE.Mesh(
  mergeGeometries([body, frame]),
  new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })
);
```

### 3.3 Canvas-generated textures (procedural painting via 2D canvas)

**What it does:** Draw textures at runtime with the Canvas2D API — wood grain, stone noise, faces, signs, runes — and upload via `CanvasTexture`.

**Why it works:** You get arbitrary 2D art (gradients, strokes, text, composite ops) with zero asset downloads, and you can re-render dynamically (damage states, name plates, player emblems). The 2D canvas API is far more expressive per line of code than writing fragment shaders, and the texture is generated once at load.

```js
function makeWoodTexture(size = 256, base = '#7a5230', dark = '#5a3a20') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // plank lines
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = dark;
    ctx.fillRect(0, y, size, 2);
  }
  // grain streaks
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < 400; i++) {
    ctx.strokeStyle = Math.random() > 0.5 ? dark : '#9a7248';
    const x = Math.random() * size, y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10 + Math.random() * 30, y + (Math.random() - 0.5) * 3);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const crateMat = new THREE.MeshStandardMaterial({ map: makeWoodTexture(), roughness: 0.9 });
```

The [threejs-game-studio local-assets reference](https://github.com/chrislaupama/threejs-game-studio/blob/main/references/local-assets.md) covers the discipline: set color space, wrapping, filtering explicitly, and choose between `CanvasTexture`, `DataTexture`, vertex color, or file textures per use case.

### 3.4 Noise displacement (geometry detail from math)

**What it does:** Displace vertices with layered (fractal) value/simplex noise; recompute normals.

**Why it works:** Natural shapes (terrain, rocks, clouds) are self-similar across scales. Summing 3–5 octaves of noise (each at 2× frequency, ½ amplitude) produces fractal Brownian motion — the universal "organic" signal. Displacing along the normal turns a sphere into an asteroid, a plane into terrain, a cylinder into a craggy cliff.

```js
// tiny dependency-free value-noise fBm (swap in 'simplex-noise' pkg if preferred)
function fbm(x, z, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2D(x * freq, z * freq); // any 2D noise in [-1, 1]
    norm += amp;
    amp *= gain; freq *= lacunarity;
  }
  return sum / norm;
}

function displaceTerrain(geometry, amplitude = 5, scale = 0.03) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, fbm(x * scale, z * scale) * amplitude);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals(); // critical: relight after displacement
}
```

Rock variant: displace an `IcosahedronGeometry(1, 2)` along each vertex normal by `fbm`, then `toNonIndexed()` + `flatShading` — instant low-poly boulder. A live example of this whole family of techniques (noise terrain, biome vertex colors, shader ground coloring) is the [vr-forest repo](https://github.com/reality2-roycdavies/vr-forest).

---

## 4. Post-Processing

Post-processing is the other 30% of "AA feel." The canonical stack: `RenderPass → SSAO (optional) → Bloom → Color grade/vignette → AA (FXAA/SMAA)`. When using EffectComposer, set `renderer.antialias = false` (the composer's render targets don't use canvas MSAA; use FXAA/SMAA pass or multisampled `WebGLRenderTarget` samples instead).

```js
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.35,   // strength — keep subtle: 0.25–0.5 for stylized
  0.6,    // radius
  0.85    // threshold — only bright/emissive things bloom
);
composer.addPass(bloom);

// color grade + vignette (custom pass)
const gradePass = new ShaderPass(GradeShader); // see §4.4
composer.addPass(gradePass);

composer.addPass(new OutputPass()); // applies tone mapping + sRGB in modern three

const fxaa = new ShaderPass(FXAAShader);
fxaa.material.uniforms.resolution.value.set(
  1 / window.innerWidth, 1 / window.innerHeight
);
composer.addPass(fxaa);

// in the loop: composer.render() instead of renderer.render(scene, camera)
```

Sources: [Selective Unreal Bloom tutorial (waelyasmina)](https://waelyasmina.net/articles/unreal-bloom-selective-threejs-post-processing/), [three.js postprocessing examples](https://threejs.org/examples/webgl_postprocessing_unreal_bloom.html).

### 4.2 Bloom (UnrealBloomPass) — used with discipline

**What it does:** Bright pixels bleed light into their neighborhood via multi-scale Gaussian blur.

**Why it works:** Real camera lenses and eyes bloom around bright sources. A *subtle* bloom (strength 0.25–0.5, threshold ~0.85) makes emissive runes, spells, the sun, and specular glints feel luminous without the "everything glows" 2007 look. Key rule: only things that should glow (emissiveIntensity > 1, sky sun disk, spell particles) should exceed the threshold — tune exposure so regular albedo stays below it.

```js
const bloom = new UnrealBloomPass(resolution, 0.35, 0.6, 0.85);
// make only emissives pop:
swordMat.emissiveIntensity = 2.5;   // > threshold => blooms
// keep scene toneMappingExposure ~1.0–1.2 so lit surfaces stay under 0.85
```

### 4.3 SSAO / SAO — usually skip it

`SSAOPass`/`SAOPass` add screen-space contact shadowing. For a stylized WoW look it's generally **not worth it**: it's the most expensive pass, it's noisy on flat-shaded geometry, and §1.3 blob shadows + §1.5 vertex AO cover the same perceptual need. If you want it for hero shots, use `SAOPass` with small kernel radius and low intensity, and disable at runtime for gameplay. (GTAOPass in newer three versions is the quality option.)

### 4.4 Color grading + vignette (one cheap ShaderPass)

**What it does:** Saturation/contrast lift, slight warm tint in highlights / cool in shadows, and a vignette.

**Why it works:** Grading is how films get "a look." A gentle S-curve (contrast), +10% saturation, and vignette darkening at the corners focuses the eye on the center of the screen and unifies disparate procedural content into one art direction.

```js
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.06 },
    uVignette: { value: 0.35 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uSaturation, uContrast, uVignette;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(luma), c.rgb, uSaturation);        // saturation
      c.rgb = (c.rgb - 0.5) * uContrast + 0.5;            // contrast
      float d = distance(vUv, vec2(0.5));
      c.rgb *= smoothstep(0.9, 0.45, d * uVignette * 2.0); // vignette
      gl_FragColor = c;
    }`,
};
```

### 4.5 Antialiasing: FXAA vs SMAA vs MSAA samples

- `antialias: true` on the renderer (MSAA) — best quality/cost, but **ignored when rendering through EffectComposer** unless you give the composer a multisampled target.
- `FXAAPass` — cheapest, slightly soft; fine for stylized art.
- `SMAAPass` — sharper than FXAA, ~2× cost; use on desktop quality tier.

Best of both worlds with the composer (WebGL2):

```js
const target = new THREE.WebGLRenderTarget(w, h, { samples: 4 }); // MSAA inside composer
const composer = new EffectComposer(renderer, target);
```

### 4.6 Fog (see §5.2) — it's post-processing's cheaper cousin; always pair the two.

---

## 5. Environment

### 5.1 Gradient sky (big shader dome, no assets)

**What it does:** A huge inverted sphere with a 3-stop vertical gradient (zenith → horizon → below-horizon).

**Why it works:** The sky occupies half the frame in an open world. A smooth gradient with the horizon color *matched to the fog color* (§5.2) makes terrain dissolve seamlessly into atmosphere — the depth cue that makes worlds feel huge. WoW's horizon-to-sky blending is exactly this.

```js
const skyGeo = new THREE.SphereGeometry(900, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop:     { value: new THREE.Color(0x2f6bb3) }, // zenith
    uHorizon: { value: new THREE.Color(0xbfd9e8) }, // == fog color!
    uBottom:  { value: new THREE.Color(0x6b7f6a) },
  },
  vertexShader: /* glsl */`
    varying vec3 vPos;
    void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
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
scene.add(new THREE.Mesh(skyGeo, skyMat));
```

### 5.2 Fog for depth

**What it does:** Fades distant geometry to the atmosphere color.

**Why it works:** Aerial perspective (distant things get lighter/bluer) is the strongest depth cue after parallax. `FogExp2` gives the most natural falloff. Matching fog color to the sky horizon color hides the terrain's far edge and lets you keep `camera.far` smaller (perf win).

```js
const fogColor = 0xbfd9e8; // == sky horizon
scene.fog = new THREE.FogExp2(fogColor, 0.0035);
// or linear: scene.fog = new THREE.Fog(fogColor, 60, 220);
camera.far = 400;
```

Caution: fog applies to `MeshBasicMaterial` too — set `fog: false` on the sky dome, glow sprites, and nameplates.

### 5.3 Instanced grass, trees, rocks (InstancedMesh)

**What it does:** Renders thousands of copies of one geometry in one draw call.

**Why it works:** Ground clutter is what separates "empty demo" from "living world." 5,000 grass tufts = 1 draw call with `InstancedMesh`. Per-instance color variation (`setColorAt`) keeps it from looking stamped.

```js
const grassGeo = new THREE.ConeGeometry(0.06, 0.5, 4);      // or a crossed-plane tuft
const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const COUNT = 5000;
const grass = new THREE.InstancedMesh(grassGeo, grassMat, COUNT);

const dummy = new THREE.Object3D();
const c = new THREE.Color();
for (let i = 0; i < COUNT; i++) {
  const x = (Math.random() - 0.5) * 120;
  const z = (Math.random() - 0.5) * 120;
  dummy.position.set(x, terrainHeight(x, z) + 0.22, z);
  dummy.rotation.y = Math.random() * Math.PI;
  const s = 0.7 + Math.random() * 0.8;
  dummy.scale.set(s, s * (0.8 + Math.random() * 0.6), s);
  dummy.updateMatrix();
  grass.setMatrixAt(i, dummy.matrix);
  c.setHSL(0.26 + Math.random() * 0.05, 0.55, 0.3 + Math.random() * 0.12); // hue/lum jitter
  grass.setColorAt(i, c);
}
grass.instanceMatrix.needsUpdate = true;
grass.instanceColor.needsUpdate = true;
scene.add(grass);
```

For wind-swaying fluffy grass at high quality, see the Codrops deep-dive [How to Make The Fluffiest Grass With Three.js](https://tympanus.net/codrops/2025/02/04/how-to-make-the-fluffiest-grass-with-three-js/) (instanced blades + vertex-shader bend). Instancing trade-offs and per-instance culling notes: [VR Me Up InstancedMesh devlog](https://vrmeup.com/devlog/devlog_10_threejs_instancedmesh_performance_optimizations.html).

### 5.4 Low-poly terrain with vertex-color painting

**What it does:** A displaced plane (§3.4) + per-face height/slope coloring (§3.1) + flat shading (§2.2).

**Why it works:** This is the complete "stylized open world ground" recipe used by countless low-poly demos. Slope-based coloring (steep = rock even at low altitude) sells cliffs. Combine: build the plane → displace → `toNonIndexed()` → colorize → flat-shaded `MeshStandardMaterial` with `vertexColors: true`, `roughness: 1`, `receiveShadow: true`.

```js
const terrainGeo = new THREE.PlaneGeometry(200, 200, 96, 96);
terrainGeo.rotateX(-Math.PI / 2);
displaceTerrain(terrainGeo, 6, 0.03);
const colored = colorizeTerrain(terrainGeo, valueNoise2D);   // §3.1
const terrain = new THREE.Mesh(colored, new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: true, roughness: 1, metalness: 0,
}));
terrain.receiveShadow = true;
scene.add(terrain);
```

### 5.5 Water planes

**What it does:** A transparent, animated plane at a fixed height where terrain dips below water level.

**Why it works:** Water is two sine waves and a fresnel-ish opacity away from looking great. Stylized water doesn't need reflections — animated normal wobble + shoreline fade + slight emissive tint reads beautifully with bloom.

```js
const waterMat = new THREE.MeshStandardMaterial({
  color: 0x2e6f8e, transparent: true, opacity: 0.75,
  roughness: 0.15, metalness: 0.1,   // low roughness picks up sun glints + bloom
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 64, 64), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = 0.35; // water level; terrain below this reads as lakebed

// gentle vertex wobble each frame
const wpos = water.geometry.attributes.position;
function animateWater(t) {
  for (let i = 0; i < wpos.count; i++) {
    const x = wpos.getX(i), y = wpos.getY(i);
    wpos.setZ(i, Math.sin(x * 0.25 + t * 1.3) * 0.12 + Math.cos(y * 0.3 + t * 0.9) * 0.1);
  }
  wpos.needsUpdate = true;
  water.geometry.computeVertexNormals();
}
```

(For hero water, `three/addons/objects/Water.js` — the ocean demo — gives real reflections at moderate cost.)

---

## 6. Character / NPC Detail

### 6.1 Characters from primitives with material groups

**What it does:** Build the character as a hierarchy of primitive meshes (capsule torso, sphere head, cylinder limbs), each part with its own material — or one merged geometry with material groups.

**Why it works:** Multi-material is what makes primitive characters look "equipped" rather than blobby: metal pauldrons, cloth torso, leather boots, glowing rune chest-plate — four materials on simple shapes reads as an armored character. WoW's actual character texture budget per slot was tiny; the *separation of materials* does the heavy lifting.

```js
function buildHumanoid() {
  const skin   = new THREE.MeshStandardMaterial({ color: 0xd8a06a, roughness: 0.8 });
  const cloth  = new THREE.MeshStandardMaterial({ color: 0x7a3b3b, roughness: 1.0 });
  const metal  = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.85 });
  const glow   = new THREE.MeshStandardMaterial({ color: 0x223, emissive: 0x33aaff, emissiveIntensity: 2 });

  const root = new THREE.Group();

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.5, 4, 8), cloth);
  torso.position.y = 1.05;

  const chestRune = new THREE.Mesh(new THREE.CircleGeometry(0.1, 6), glow);
  chestRune.position.set(0, 1.15, 0.36);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), skin);
  head.position.y = 1.72;

  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI), metal);
  pauldronL.position.set(0.42, 1.45, 0);
  // ... pauldronR, arms (capsules), legs (capsules) ...

  root.add(torso, chestRune, head, pauldronL /*, ... */);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return { root, head, torso /* refs for animation */ };
}
```

### 6.2 Attaching weapons / armor to bone-like nodes

**What it does:** Keep named `Group`s ("sockets") at hand/head/back positions and `add()` equipment meshes to them.

**Why it works:** This is how skeletal attachment actually works — a socket is a node in the hierarchy, so the weapon inherits hand animation automatically. No inverse kinematics, no manual transform sync.

```js
const handSocketR = new THREE.Group();
handSocketR.position.set(0.5, 1.0, 0);      // end of right arm
characterRoot.add(handSocketR);

const sword = buildSword();                  // grouped primitives, glowing runes §2.5
sword.rotation.x = Math.PI / 2;              // grip alignment
handSocketR.add(sword);

// Swap equipment at runtime:
function equip(socket, item) {
  socket.clear();
  socket.add(item);
}
```

### 6.3 Node-hierarchy animation (walk cycles without skeletons)

**What it does:** Animate limb pivots with sine functions in `useFrame` / the render loop.

**Why it works:** If limb geometry is offset so its origin is at the joint (translate the geometry, not the mesh), rotating the parent group rotates around the joint — the poor man's skeleton. Legs swinging out of phase + slight torso bob + arm counter-swing reads convincingly as walking at MMO camera distance.

```js
// Setup: put pivot at the hip/shoulder
const legL = new THREE.Group(); legL.position.set(0.15, 0.85, 0);
const legMeshL = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.6, 4, 8), cloth);
legMeshL.geometry.translate(0, -0.4, 0);   // geometry hangs below pivot
legL.add(legMeshL);

// Animate:
function animateWalk(t, speed) {
  const swing = Math.sin(t * 8 * speed) * 0.6;
  legL.rotation.x = swing;
  legR.rotation.x = -swing;
  armL.rotation.x = -swing * 0.7;
  armR.rotation.x = swing * 0.7;
  torso.position.y = 1.05 + Math.abs(Math.sin(t * 8 * speed)) * 0.04; // bob
  head.rotation.y = Math.sin(t * 1.7) * 0.1; // idle life
}
```

### 6.4 Faces and detail via canvas textures

**What it does:** Draw the face (eyes, brows, mouth) on a small canvas, map it onto the head's front.

**Why it works:** Faces carry enormous perceived detail per pixel. A 128×128 canvas face on a sphere head instantly makes an NPC feel authored. Same trick for shield emblems, tabards, signs, and book covers — see §3.3.

```js
function makeFaceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8a06a'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#1a1410';
  ctx.beginPath(); ctx.arc(44, 52, 7, 0, 7); ctx.fill();   // eyes
  ctx.beginPath(); ctx.arc(84, 52, 7, 0, 7); ctx.fill();
  ctx.strokeStyle = '#1a1410'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(34, 38); ctx.lineTo(54, 42); ctx.stroke(); // brows
  ctx.beginPath(); ctx.moveTo(74, 42); ctx.lineTo(94, 38); ctx.stroke();
  ctx.beginPath(); ctx.arc(64, 78, 14, 0.2, Math.PI - 0.2); ctx.stroke(); // smile
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const head = new THREE.Mesh(
  new THREE.SphereGeometry(0.24, 12, 10),
  new THREE.MeshStandardMaterial({ map: makeFaceTexture(), roughness: 0.8 })
);
// rotate UVs or use a plane decal if the seam lands on the face
```

---

## 7. Performance

Draw calls, not triangles, are the usual bottleneck: "A scene with 500+ draw calls per frame will struggle on most hardware, regardless of how few triangles each object has." Aim for **< 100–150 draw calls per frame**. Monitor with `renderer.info.render.calls`. Source: [Three.js Roadmap — Draw Calls: The Silent Killer](https://threejsroadmap.com/blog/draw-calls-the-silent-killer).

### 7.1 Instancing (see §5.3)

Anything repeated more than ~10 times (grass, trees, rocks, fence posts, torches, NPCs of the same type) should be `InstancedMesh`. Per-instance matrices + per-instance colors; update matrices only when instances actually move.

### 7.2 Merging static geometry (BufferGeometryUtils)

**What it does:** Combines many static geometries into one mesh = one draw call.

**Why it works:** A village of 40 huts × 6 parts = 240 draw calls; merged by material → ~4. Trade-off: merged parts can't move independently.

```js
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const woodParts = [], stoneParts = [];
for (const hut of village) {
  for (const part of hut.parts) {
    const g = part.geometry.clone();
    g.applyMatrix4(part.matrixWorld);       // bake world transform
    (part.material.name === 'wood' ? woodParts : stoneParts).push(g);
  }
}
// attributes must match across all parts (position/normal/uv/color, same array types)
const woodMesh = new THREE.Mesh(mergeGeometries(woodParts), woodMaterial);
const stoneMesh = new THREE.Mesh(mergeGeometries(stoneParts), stoneMaterial);
scene.add(woodMesh, stoneMesh);
```

Gotchas: every geometry needs identical attribute sets and array types (e.g. don't mix indexed with non-indexed, `Float32` uv with `Uint16` uv — delete unused attributes with `geometry.deleteAttribute('uv')`); `mergeGeometries([])` throws on empty input. Sources: [codeburst — BufferGeometryUtils](https://codeburst.io/improve-your-threejs-performances-with-buffergeometryutils-8f97c072c14b), [three.js merge attribute-type error](https://segmentfault.com/a/1190000044742412).

For per-material-group merging, note `mergeGeometries` creates one group per source geometry (or none) — merge within material buckets as above rather than relying on pre-existing groups ([three.js forum discussion](https://discourse.threejs.org/t/buffergeometryutils-mergegeometries-for-already-existing-material-groups/79743)).

Also consider `BatchedMesh` (r160+) when merged objects still need individual visibility/transforms.

### 7.3 Frustum culling

Three.js culls per-mesh automatically — but `InstancedMesh` is culled as one unit using its bounding sphere, which for scattered instances spans the world (never culled). Options: split instanced sets per terrain chunk so whole chunks cull, or set a manual `instancedMesh.frustumCulled = true` with a correct `boundingSphere`. Don't set `frustumCulled = false` globally "to fix pop-in" — fix the bounds instead.

```js
grass.computeBoundingSphere();
// or per-chunk: one InstancedMesh per 64x64m cell → natural culling + streaming
```

### 7.4 LOD

**What it does:** Swap high/medium/low detail versions by camera distance.

**Why it works:** A tree 200 m away is 20 pixels tall — rendering its full 2,000-triangle canopy is waste. `THREE.LOD` handles the swap; pair with fog (§5.2) so the low-LOD pop is hidden in haze.

```js
const lod = new THREE.LOD();
lod.addLevel(new THREE.Mesh(treeHighGeo, treeMat), 0);
lod.addLevel(new THREE.Mesh(treeMedGeo, treeMat), 40);
lod.addLevel(new THREE.Mesh(treeBillboardGeo, treeMat), 120); // crossed quads or impostor
scene.add(lod);
```

For instanced sets, implement LOD by distance-banding: rebuild instance matrices every N frames, including only instances in range, or maintain near/far InstancedMeshes with different geometries.

### 7.5 Draw-call budget checklist (stylized MMO target)

| Bucket | Budget |
|---|---|
| Terrain chunks (merged) | 4–12 |
| Instanced sets (grass, trees, rocks, props) | 6–15 |
| Buildings (merged by material per zone) | 5–10 |
| Characters (40 visible × 2–4 mats) | 80–150 ← the real budget eater; merge NPC materials |
| Water, sky, blob shadows, particles | 5–10 |
| **Total** | **~100–180** |

Additional wins:
- Share materials (`const shared = new MeshStandardMaterial(...)`) — identical material instances prevent batching and re-upload.
- `setPixelRatio(Math.min(devicePixelRatio, 2))` and a quality tier system (low: no bloom, 1024 shadows, half-res SSAO off).
- `powerPreference: 'high-performance'` on the renderer.
- Cap `camera.far` + fog to cut rendered chunk count.
- Keep shadow-casting light count at 1 (the sun). Point lights: no shadows, or fake with emissive + light-cone sprite.
- Profile: `renderer.info.render` (calls, triangles) and SpectorJS browser extension for frame capture.

---

## 8. Recommended "house style" stack for this project

Putting it all together — the exact stack that produces the WoW-like stylized look procedurally:

1. Renderer: ACESFilmic, sRGB out, PCFSoft shadows, pixelRatio ≤ 2 (§0)
2. Lighting: warm sun (2048 shadow map, 60 m texel-snapped box) + sky/ground hemisphere + cool rim fill (§1.1–1.2)
3. Characters/props: `MeshStandardMaterial` roughness ~0.95 flat-shaded, or `MeshToonMaterial` with 4-step ramp for NPCs (§2.2–2.4); rim via `onBeforeCompile` (§1.4)
4. Terrain: fBm-displaced, per-face height/slope vertex colors, flat shading (§3.1, §3.4, §5.4)
5. Props: canvas textures for wood/stone/signs/faces (§3.3, §6.4), layered-geometry trim (§3.2)
6. Environment: gradient sky dome + matching FogExp2 + instanced grass/trees with color jitter + animated water plane (§5)
7. Post: RenderPass → subtle UnrealBloom (0.35 / 0.85) → grade+vignette ShaderPass → FXAA (§4)
8. Perf: merge statics by material, instance repeats, chunk the world, LOD trees, budget ≤ ~150 draw calls (§7)

## Sources

- [Three.js docs — MeshToonMaterial](https://threejs.org/docs/pages/MeshToonMaterial.html)
- [Three.js docs — WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html)
- [Three.js Journey](https://threejs-journey.com/) (lighting, realistic render, post-processing lessons)
- [Custom Toon Shader in Three.js — Maya Nedeljković Batić](https://www.maya-ndljk.com/blog/threejs-basic-toon-shader)
- [Three.js Roadmap — Draw Calls: The Silent Killer](https://threejsroadmap.com/blog/draw-calls-the-silent-killer)
- [Codrops — How to Make The Fluffiest Grass With Three.js](https://tympanus.net/codrops/2025/02/04/how-to-make-the-fluffiest-grass-with-three-js/)
- [Selective Unreal Bloom — waelyasmina](https://waelyasmina.net/articles/unreal-bloom-selective-threejs-post-processing/)
- [Lighting & shadows overview — sangmin.fr](https://sangmin.fr/blog/threejs-light/)
- [Shadow config example — volcengine](https://www.volcengine.com/article/135081)
- [Stack Overflow — Three.js getting the low-poly look](https://stackoverflow.com/questions/25428063/three-js-getting-the-low-poly-look)
- [codeburst — Improve Three.js performance with BufferGeometryUtils](https://codeburst.io/improve-your-threejs-performances-with-buffergeometryutils-8f97c072c14b)
- [three.js forum — mergeGeometries with material groups](https://discourse.threejs.org/t/buffergeometryutils-mergegeometries-for-already-existing-material-groups/79743)
- [SegmentFault — mergeGeometries attribute type error](https://segmentfault.com/a/1190000044742412)
- [VR Me Up — InstancedMesh performance devlog](https://vrmeup.com/devlog/devlog_10_threejs_instancedmesh_performance_optimizations.html)
- [CG Cookie — stylized NPBR shading discussion](https://cgcookie.com/community/8403-toon-stylized-npbr-shading-advice-and-unity-advise)
- [threejs-game-studio — local assets / CanvasTexture guidance](https://github.com/chrislaupama/threejs-game-studio/blob/main/references/local-assets.md)
- [vr-forest — procedural terrain/biome coloring example](https://github.com/reality2-roycdavies/vr-forest)
- [three.js example — lightmap](https://threejs.org/examples/webgl_materials_lightmap.html)
- [three.js example — UnrealBloom](https://threejs.org/examples/webgl_postprocessing_unreal_bloom.html)
