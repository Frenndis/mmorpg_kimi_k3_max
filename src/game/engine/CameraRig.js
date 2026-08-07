// Third-person orbit camera. The yaw is absolute: voluntary player turns are
// welded to it, while combat auto-facing is deliberately visual-only. The
// focus is rigid in x/z. The only smoothing left is where a step would read as
// a punch — the vertical focus, the wheel, collision release, and explicit
// lock-on entry/exit.

import * as THREE from 'three';

export const MOUSE_YAW = 0.0032; // rad per pixel — RMB steers the character, LMB orbits the rig
const MOUSE_PITCH = 0.0026;
const HEAD_Y = 1.6;          // focus sits at the player's head
const FOCUS_Y_K = 10;        // vertical focus damping (x/z are rigid)
const RECENTER_K = 3.2;      // orbit-offset bleed-off while moving out of combat
const ZOOM_K = 12;           // wheel-target damping
const ZOOM_PER_NOTCH = 1.0;  // metres of orbit distance per wheel notch
const RELEASE_K = 6;         // collision distance release (the pull-in is instant)
const LOCK_BLEND_K = 5.5;     // lock-on entry/exit damping
const LOCK_YAW_K = 10;        // target tracking damping while locked
const LOCK_PITCH_K = 8;
const GROUND_STEPS = 8;      // analytic ground samples along the orbit ray
const GROUND_CLEAR = 0.35;   // keep the lens this far above the terrain
const GROUND_PAD = 0.3;      // pull-in margin off the offending sample
const PROP_PAD = 0.4;        // pull-in margin off a prop hit

function angleDelta(from, to) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function dampAngle(from, to, k, dt) {
  return from + angleDelta(from, to) * (1 - Math.exp(-k * dt));
}

function normalizeOffset(value) {
  let v = value;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.characterYaw = Math.PI;
    this.cameraYaw = this.characterYaw + Math.PI; // directly behind at spawn
    this._renderYaw = this.cameraYaw;
    this.yawOffset = 0;          // LMB orbit, measured from directly-behind
    this.pitch = 0.32;
    this.distance = 7;
    this.targetDistance = 7;
    this.minDist = 2.5;
    this.maxDist = 14;
    this.target = new THREE.Vector3();
    this._dist = this.distance;  // collision-clamped distance actually in use
    this._first = true;
    this.lockOnActive = false;
    this.lockTarget = null;
    this.lockBlend = 0;
    this.lockYaw = this.cameraYaw;
    this.lockPitch = this.pitch;
    this._ray = new THREE.Raycaster();
    // Scratch — update() must never allocate.
    this._dir = new THREE.Vector3();
    this._probe = new THREE.Vector3();
    this._hits = [];
  }

  // Kept as a property so external readers (and the check scripts) still see
  // the rendered absolute camera yaw.
  get yaw() { return this._renderYaw; }
  set yaw(v) {
    this.cameraYaw = v;
    this._renderYaw = v;
    this.yawOffset = normalizeOffset(v - this.characterYaw - Math.PI);
  }

  // LMB drag: orbit the rig alone — the character does not turn.
  applyOrbit(dx, dy) {
    this.cameraYaw -= dx * MOUSE_YAW;
    this.yawOffset = normalizeOffset(this.cameraYaw - this.characterYaw - Math.PI);
    this.applyPitch(dy);
  }

  // Pitch is 1:1 and unsmoothed, under either mouse button.
  applyPitch(dy) {
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * MOUSE_PITCH, -0.25, 1.1);
  }

  // Wheel notches (already normalized across deltaMode by Input).
  zoom(notches) {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + notches * ZOOM_PER_NOTCH, this.minDist, this.maxDist);
  }

  // Moving bleeds the orbit offset back to directly-behind outside combat.
  // Game.update skips this while auto-attacking so a target-facing animation
  // cannot drag the camera around.
  recenter(dt) {
    this.yawOffset *= Math.exp(-RECENTER_K * dt);
    if (Math.abs(this.yawOffset) < 1e-3) this.yawOffset = 0;
    this.cameraYaw = this.characterYaw + Math.PI + this.yawOffset;
  }

  enableLockOn(target) {
    if (!target?.pos) return false;
    this.lockTarget = target;
    this.lockOnActive = true;
    this.lockBlend = 0;
    this.lockYaw = this.cameraYaw;
    this.lockPitch = this.pitch;
    return true;
  }

  clearLockOn() {
    this.lockOnActive = false;
    this.lockTarget = null;
  }

  update(focusPos, characterYaw, dt, world, weldDelta = 0) {
    // Only explicit player turns reach this delta. Auto-facing in Player.update
    // changes the model, but never the absolute camera yaw.
    if (weldDelta) this.cameraYaw += weldDelta;
    this.characterYaw = characterYaw;
    this.yawOffset = normalizeOffset(this.cameraYaw - this.characterYaw - Math.PI);
    const first = this._first;
    this._first = false;

    // Zoom is the one look input with weight — the wheel is notchy by nature.
    if (first) this.distance = this.targetDistance;
    else this.distance += (this.targetDistance - this.distance) * (1 - Math.exp(-ZOOM_K * dt));

    // Rigid in x/z: horizontal smoothing here reads as the camera sliding off
    // the character while strafing. Only y is damped, and only to soften
    // terrain steps — the player's own y is exact on the ground.
    const wantY = focusPos.y + HEAD_Y;
    this.target.x = focusPos.x;
    this.target.z = focusPos.z;
    if (first) this.target.y = wantY;
    else this.target.y += (wantY - this.target.y) * (1 - Math.exp(-FOCUS_Y_K * dt));

    let yaw = this.cameraYaw;
    let pitch = this.pitch;
    const lockTarget = this.lockTarget;
    if (this.lockOnActive && (!lockTarget || lockTarget.dead || !lockTarget.pos)) {
      this.clearLockOn();
    }
    if (this.lockOnActive) {
      const dx = lockTarget.pos.x - focusPos.x;
      const dz = lockTarget.pos.z - focusPos.z;
      const horizontal = Math.hypot(dx, dz);
      if (horizontal > 0.001) {
        const desiredYaw = Math.atan2(-dx, -dz);
        this.lockYaw = dampAngle(this.lockYaw, desiredYaw, LOCK_YAW_K, dt);
        const focusY = focusPos.y + HEAD_Y;
        const targetY = lockTarget.pos.y + (lockTarget.height || 1) * 0.6;
        const desiredPitch = THREE.MathUtils.clamp(Math.atan2(focusY - targetY, horizontal), -0.25, 1.1);
        this.lockPitch += (desiredPitch - this.lockPitch) * (1 - Math.exp(-LOCK_PITCH_K * dt));
      }
      this.lockBlend += (1 - this.lockBlend) * (1 - Math.exp(-LOCK_BLEND_K * dt));
    } else {
      this.lockBlend *= Math.exp(-LOCK_BLEND_K * dt);
    }
    if (this.lockBlend > 0.0001) {
      yaw = this.cameraYaw + angleDelta(this.cameraYaw, this.lockYaw) * this.lockBlend;
      pitch = this.pitch + (this.lockPitch - this.pitch) * this.lockBlend;
    } else {
      this.lockBlend = 0;
    }
    this._renderYaw = yaw;
    const dir = this._dir.set(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );

    // Collision clamps hard on the way in — the camera can never sit inside
    // geometry waiting for a lerp — but eases on the way out: the 8-sample
    // ground march quantizes to ~0.9m steps, and against a rigid focus each of
    // those steps would land as a dolly punch.
    const floor = this.minDist * 0.5;
    let clamped = this.distance;
    if (world) {
      clamped = Math.min(clamped, this._groundClamp(world, dir, floor));
      clamped = Math.min(clamped, this._propClamp(world, dir, floor));
    }
    if (first || clamped < this._dist) this._dist = clamped;
    else this._dist += (clamped - this._dist) * (1 - Math.exp(-RELEASE_K * dt));

    this.camera.position.copy(this.target).addScaledVector(dir, this._dist);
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
