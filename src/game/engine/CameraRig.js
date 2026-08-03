// Third-person orbit camera with simple collision (pulls in when blocked).

import * as THREE from 'three';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI;      // facing -Z at spawn
    this.pitch = 0.32;
    this.distance = 7;
    this.minDist = 2.5;
    this.maxDist = 14;
    this.target = new THREE.Vector3();
    this._smoothed = new THREE.Vector3();
    this._first = true;
    this._ray = new THREE.Raycaster();
  }

  applyLook(dx, dy, wheel) {
    this.yaw -= dx * 0.0032;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0026, -0.25, 1.1);
    if (wheel) this.distance = THREE.MathUtils.clamp(this.distance + wheel * 0.008, this.minDist, this.maxDist);
  }

  update(focusPos, dt, terrainMeshes) {
    this.target.copy(focusPos).add(new THREE.Vector3(0, 1.6, 0));
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );

    let dist = this.distance;
    // Pull camera in when terrain/props block the view.
    if (terrainMeshes?.length) {
      this._ray.set(this.target, dir.clone());
      this._ray.far = this.distance;
      const hits = this._ray.intersectObjects(terrainMeshes, false);
      if (hits.length) dist = Math.max(this.minDist * 0.5, hits[0].distance - 0.4);
    }

    const desired = this.target.clone().add(dir.multiplyScalar(dist));
    if (this._first) { this._smoothed.copy(desired); this._first = false; }
    const k = 1 - Math.pow(0.0001, dt); // smooth follow
    this._smoothed.lerp(desired, k);
    this.camera.position.copy(this._smoothed);
    this.camera.lookAt(this.target);
  }
}
