// Third-person orbit camera. The FOCUS point is smoothed (so the follow has a
// little weight); yaw/pitch and the orbit itself are rigid, so mouse-look is
// instant and collision can be a hard clamp instead of a lagging suggestion.

import * as THREE from 'three';

const HEAD_Y = 1.6;          // focus sits at the player's head
const FOCUS_K = 16;          // focus follow stiffness (tau ≈ 62ms)
const GROUND_STEPS = 8;      // analytic ground samples along the orbit ray
const GROUND_CLEAR = 0.35;   // keep the lens this far above the terrain
const GROUND_PAD = 0.3;      // pull-in margin off the offending sample
const PROP_PAD = 0.4;        // pull-in margin off a prop hit

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI;      // facing -Z at spawn
    this.pitch = 0.32;
    this.distance = 7;
    this.minDist = 2.5;
    this.maxDist = 14;
    this.target = new THREE.Vector3();
    this._first = true;
    this._ray = new THREE.Raycaster();
    // Scratch — update() must never allocate.
    this._want = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._probe = new THREE.Vector3();
    this._hits = [];
  }

  applyLook(dx, dy, wheel) {
    this.yaw -= dx * 0.0032;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0026, -0.25, 1.1);
    if (wheel) this.distance = THREE.MathUtils.clamp(this.distance + wheel * 0.008, this.minDist, this.maxDist);
  }

  update(focusPos, dt, world) {
    // Smooth the focus only. Look angles apply 1:1 — zero mouse lag.
    this._want.set(focusPos.x, focusPos.y + HEAD_Y, focusPos.z);
    if (this._first) { this.target.copy(this._want); this._first = false; }
    else this.target.lerp(this._want, 1 - Math.exp(-FOCUS_K * dt));

    const dir = this._dir.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );

    // Collision is a hard clamp on the (already smoothed) orbit — the camera
    // can never sit inside geometry waiting for a lerp to catch up.
    const floor = this.minDist * 0.5;
    let dist = this.distance;
    if (world) {
      dist = Math.min(dist, this._groundClamp(world, dir, floor));
      dist = Math.min(dist, this._propClamp(world, dir, floor));
    }

    this.camera.position.copy(this.target).addScaledVector(dir, dist);
    this.camera.lookAt(this.target);
  }

  // Terrain: march the orbit ray against the analytic heightfield. The terrain
  // mesh is ~104k triangles with no BVH, so raycasting it every frame was by
  // far the most expensive thing in the loop; groundHeight() is a few sines.
  _groundClamp(world, dir, floor) {
    for (let i = 1; i <= GROUND_STEPS; i++) {
      const s = (this.distance * i) / GROUND_STEPS;
      const p = this._probe.copy(this.target).addScaledVector(dir, s);
      if (p.y < world.groundHeight(p.x, p.z) + GROUND_CLEAR) {
        return Math.max(floor, s - GROUND_PAD);
      }
    }
    return this.distance;
  }

  // Props (gate, merged stone/roof buckets, burrow mound) — a real raycast,
  // but against a handful of meshes that never includes the terrain.
  _propClamp(world, dir, floor) {
    const list = world.colliders;
    if (!list?.length) return this.distance;
    this._ray.set(this.target, dir);
    this._ray.far = this.distance;
    this._hits.length = 0;
    const hits = this._ray.intersectObjects(list, false, this._hits);
    return hits.length ? Math.max(floor, hits[0].distance - PROP_PAD) : this.distance;
  }
}
