// Floating combat text: pooled canvas sprites that rise and fade.

import * as THREE from 'three';

const COLORS = {
  damage: '#ffd84d',
  crit: '#ff7b2a',
  playerHit: '#ff4d4d',
  heal: '#5dff6e',
  xp: '#b47bff',
  miss: '#cfcfcf',
  quest: '#ffe08a',
};

function makeSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 0.82, 1);
  sprite.visible = false;
  sprite.renderOrder = 999;
  return { sprite, canvas, tex };
}

export class FloatingText {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.pool = [];
    this.active = [];
  }

  spawn(pos, text, kind = 'damage') {
    let item = this.pool.pop();
    if (!item) {
      item = makeSprite();
      this.scene.add(item.sprite);
    }
    const { sprite, canvas, tex } = item;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `bold ${kind === 'crit' ? 52 : kind === 'heal' ? 48 : 42}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(text, 128, 48);
    ctx.fillStyle = COLORS[kind] || COLORS.damage;
    ctx.fillText(text, 128, 48);
    tex.needsUpdate = true;

    sprite.position.copy(pos);
    sprite.position.x += (Math.random() - 0.5) * 0.6;
    sprite.position.y += 0.2 + Math.random() * 0.3;
    sprite.visible = true;
    sprite.material.opacity = 1;
    this.active.push({ item, life: 0, maxLife: kind === 'crit' ? 1.3 : kind === 'heal' ? 1.3 : 1.0, vy: 1.6 });
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i];
      a.life += dt;
      a.item.sprite.position.y += a.vy * dt;
      a.vy *= 0.94;
      a.item.sprite.material.opacity = 1 - (a.life / a.maxLife) ** 2;
      if (a.life >= a.maxLife) {
        a.item.sprite.visible = false;
        this.pool.push(a.item);
        this.active.splice(i, 1);
      }
    }
  }
}
