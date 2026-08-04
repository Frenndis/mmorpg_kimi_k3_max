// Spell visual effects: glowing projectiles, impact bursts, level-up pillar.
// Pooled meshes; emissive materials so bloom picks them up.

import * as THREE from 'three';

const SCHOOL_COLORS = {
  fire: 0xff7a2a,
  frost: 0x7ac8ff,
  shadow: 0xa05aff,
  holy: 0xffe28a,
  arcane: 0xd88aff,
  physical: 0xffd84d,
  heal: 0x6eff8a,
};

export class SpellFX {
  constructor(scene) {
    this.scene = scene;
    this.projectiles = [];
    this.bursts = [];
    this._projPool = [];
    this._burstPool = [];
  }

  _getProjectile(color) {
    let p = this._projPool.pop();
    if (!p) {
      const group = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.14, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3 }),
      );
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false,
      }));
      glow.scale.set(1.2, 1.2, 1);
      group.add(core, glow);
      p = { group, core, glow };
    }
    p.core.material = p.core.material.clone();
    p.core.material.color.setHex(color);
    p.core.material.emissive.setHex(color);
    p.glow.material = p.glow.material.clone();
    p.glow.material.color.setHex(color);
    this.scene.add(p.group);
    return p;
  }

  fireProjectile({ from, to, school = 'fire', speed = 28, onHit, track }) {
    const color = SCHOOL_COLORS[school] || SCHOOL_COLORS.fire;
    const p = this._getProjectile(color);
    p.group.position.copy(from);
    p.group.visible = true;
    this.projectiles.push({
      ...p, from: from.clone(), to: to.clone(),
      dist: from.distanceTo(to), traveled: 0, speed, onHit, color, school, track,
    });
  }

  impact(pos, school = 'fire', scale = 1) {
    const color = SCHOOL_COLORS[school] || SCHOOL_COLORS.fire;
    let b = this._burstPool.pop();
    if (!b) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), transparent: true, depthWrite: false,
      }));
      b = { sprite };
    }
    b.sprite.material = b.sprite.material.clone();
    b.sprite.material.color.setHex(color);
    b.sprite.material.opacity = 0.95;
    b.sprite.position.copy(pos);
    b.sprite.scale.set(0.4, 0.4, 1);
    b.sprite.visible = true;
    this.scene.add(b.sprite);
    this.bursts.push({ ...b, life: 0, maxLife: 0.35, maxScale: 2.2 * scale });
  }

  levelUpPillar(pos) {
    // Golden pillar of light + ring burst.
    const geo = new THREE.CylinderGeometry(0.8, 1.1, 8, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd84d, transparent: true, opacity: 0.5,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const pillar = new THREE.Mesh(geo, mat);
    pillar.position.copy(pos);
    pillar.position.y += 4;
    this.scene.add(pillar);
    this.bursts.push({ mesh: pillar, life: 0, maxLife: 1.6, pillar: true });
    this.impact(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 'holy', 2.5);
  }

  healGlow(pos) {
    this.impact(pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 'heal', 1.4);
  }

  update(dt, targetPosGetter) {
    // Projectiles home slightly (targets may move).
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.track && targetPosGetter) {
        const tp = targetPosGetter(p.track);
        if (tp) p.to.copy(tp);
      }
      const dir = new THREE.Vector3().subVectors(p.to, p.group.position);
      const dist = dir.length();
      const step = p.speed * dt;
      if (dist <= Math.max(step, 0.4)) {
        p.group.position.copy(p.to);
        this.impact(p.to, p.school || 'fire', 1);
        p.onHit?.();
        p.group.visible = false;
        this.scene.remove(p.group);
        this._projPool.push({ group: p.group, core: p.core, glow: p.glow });
        this.projectiles.splice(i, 1);
        continue;
      }
      dir.normalize();
      p.group.position.add(dir.multiplyScalar(step));
      p.group.rotation.x += dt * 8;
      p.group.rotation.y += dt * 6;
    }
    // Bursts.
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      const k = b.life / b.maxLife;
      if (b.pillar) {
        b.mesh.material.opacity = 0.5 * (1 - k);
        b.mesh.scale.set(1 + k * 0.5, 1, 1 + k * 0.5);
      } else {
        const s = 0.4 + (b.maxScale - 0.4) * Math.min(1, k * 1.6);
        b.sprite.scale.set(s, s, 1);
        b.sprite.material.opacity = 0.95 * (1 - k);
      }
      if (b.life >= b.maxLife) {
        const obj = b.pillar ? b.mesh : b.sprite;
        this.scene.remove(obj);
        if (!b.pillar) this._burstPool.push({ sprite: b.sprite });
        else { obj.geometry.dispose(); obj.material.dispose(); }
        this.bursts.splice(i, 1);
      }
    }
  }
}

let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
