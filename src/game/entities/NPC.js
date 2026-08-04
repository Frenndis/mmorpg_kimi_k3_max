// NPC entity: static friendly character with quest/vendor/inn interactions.
// Shows a floating ! / ? marker driven by quest state.

import * as THREE from 'three';
import { buildHumanoid } from './models.js';
import { canvasTexture } from '../engine/materials.js';
import { proxyMaterial } from './Mob.js';

const MODEL_KIND = {
  guard: 'guard',
  priest: 'priestess',
  vendor: 'vendor',
  innkeeper: 'innkeeper',
  scout: 'scout',
};

function markerSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(0.7, 0.7, 1);
  sprite.renderOrder = 50;
  return { sprite, canvas, tex };
}

export class NPC {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.hostile = false;
    this.markerState = null; // 'available' | 'complete' | null

    const kind = MODEL_KIND[def.model] || 'guard';
    this.model = buildHumanoid(kind);
    this.group = this.model.group;
    this.group.position.set(def.pos[0], game.world.groundHeight(def.pos[0], def.pos[2]), def.pos[2]);
    this.group.rotation.y = Math.PI; // face south toward spawn
    this.group.userData.npcId = this.id;
    // Invisible click proxy so NPC interaction clicks are forgiving.
    const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2, 6), proxyMaterial());
    proxy.position.y = 1;
    proxy.userData.npcId = this.id;
    this.group.add(proxy);
    game.engine.scene.add(this.group);

    const m = markerSprite();
    this.marker = m;
    m.sprite.position.y = this.model.height + 0.6;
    this.group.add(m.sprite);
    this._idleT = Math.random() * 10;
  }

  get pos() { return this.group.position; }

  setMarker(state) {
    if (state === this.markerState) return;
    this.markerState = state;
    const { canvas, tex, sprite } = this.marker;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 64, 64);
    if (state) {
      ctx.font = 'bold 52px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      const ch = state === 'available' ? '!' : '?';
      ctx.strokeText(ch, 32, 34);
      ctx.fillStyle = state === 'available' ? '#ffd94d' : '#ffd94d';
      if (state === 'complete') ctx.fillStyle = '#ffe9a8';
      ctx.fillText(ch, 32, 34);
      if (state === 'complete') ctx.globalAlpha = 1;
    }
    tex.needsUpdate = true;
    sprite.visible = !!state;
  }

  update(dt, t) {
    this._idleT += dt;
    this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: false, stunned: false }, dt, t);
    if (this.markerState) {
      this.marker.sprite.position.y = this.model.height + 0.6 + Math.sin(this._idleT * 2.2) * 0.08;
    }
  }
}
