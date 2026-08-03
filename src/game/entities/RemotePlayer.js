// Remote player entity: another connected player, interpolated.

import * as THREE from 'three';
import { buildHumanoid } from './models.js';

export class RemotePlayer {
  constructor(game, info) {
    this.game = game;
    this.id = info.id;
    this.name = info.name;
    this.cls = info.cls;
    this.hostile = false;
    this.moving = false;
    this.speed = 0;

    this.model = buildHumanoid(info.cls);
    this.group = this.model.group;
    const p = info.pos || [0, 0, 10];
    this.group.position.set(p[0], p[1], p[2]);
    this.group.rotation.y = info.ry || 0;
    this.group.userData.playerId = this.id;
    game.engine.scene.add(this.group);

    this._targetPos = this.group.position.clone();
    this._targetRy = this.group.rotation.y;
    this._swingAnim = 0;
    this._casting = false;
    this._castT = 0;
  }

  get pos() { return this.group.position; }
  get height() { return this.model.height; }

  onMove(pos, ry, moving, speed) {
    this._targetPos.set(pos[0], pos[1], pos[2]);
    this._targetRy = ry;
    this.moving = moving;
    this.speed = speed || 6;
  }

  onSwing() { this._swingAnim = 0.4; }

  onCast() { this._casting = true; this._castT = 1.2; }

  update(dt, t) {
    const k = Math.min(1, 12 * dt);
    this.group.position.lerp(this._targetPos, k);
    let diff = this._targetRy - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * k;
    this._swingAnim = Math.max(0, this._swingAnim - dt);
    if (this._casting) {
      this._castT -= dt;
      if (this._castT <= 0) this._casting = false;
    }
    this.model.animate({
      moving: this.moving, speed: this.speed,
      attacking: this._swingAnim > 0, casting: this._casting,
      dead: false, stunned: false,
    }, dt, t);
  }

  dispose() {
    this.game.engine.scene.remove(this.group);
    this.model.dispose();
  }
}
