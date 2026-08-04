// Mob entity: model + AI (idle wander / aggro chase / attack / leash / dead).
// In multiplayer, HP and death are server-authoritative; AI runs locally.

import * as THREE from 'three';
import { buildMob } from './models.js';
import { killXp } from '../data/classes.js';
import { rollMobLoot } from '../data/items.js';
import { glowTexture } from '../systems/SpellFX.js';

// Shared invisible material for click-proxy hitboxes (never rendered).
let _proxyMat = null;
export function proxyMaterial() {
  if (!_proxyMat) {
    _proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  }
  return _proxyMat;
}

const ATTACK_RANGE = 2.2;
const LEASH_RANGE = 45;

export class Mob {
  constructor(game, area, areaIndex, index, spawnPos) {
    this.game = game;
    this.area = area;
    this.id = `${areaIndex}_${index}`;
    this.tpl = game.mobTemplates[area.mob];
    this.spawnPos = spawnPos.clone();
    this.maxHp = this.tpl.hp;
    this.hp = this.maxHp;
    this.dead = false;
    this.respawnAt = 0;
    this.state = 'idle';
    this.attackTimer = 0;
    this.wanderTarget = null;
    this.wanderPause = Math.random() * 3;
    this.swingAnim = 0;
    this.stunUntil = 0;
    this.rootUntil = 0;
    this.dots = []; // { dmg, ticks, interval, next, source, school }
    this.aggroed = false;
    this.lootItems = null;

    this.model = buildMob(this.tpl.model, this.tpl.tint, this.tpl.scale);
    this.group = this.model.group;
    this.group.position.copy(spawnPos);
    this.group.position.y = game.world.groundHeight(spawnPos.x, spawnPos.z);
    this.group.rotation.y = Math.random() * Math.PI * 2;
    this.group.userData.mobId = this.id;
    // Invisible click proxy: generous hitbox so right/left clicks are forgiving.
    const proxy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9 * this.tpl.scale, 0.9 * this.tpl.scale, Math.max(1.2, this.model.height * this.tpl.scale), 6),
      proxyMaterial(),
    );
    proxy.position.y = Math.max(0.6, (this.model.height * this.tpl.scale) / 2);
    proxy.userData.mobId = this.id;
    this.group.add(proxy);
    game.engine.scene.add(this.group);

    // Store original materials for death fade.
    this._mats = [];
    this.group.traverse((m) => { if (m.isMesh) this._mats.push(m.material); });
  }

  get pos() { return this.group.position; }
  get elite() { return !!this.tpl.elite; }
  get hostile() { return true; }
  get height() { return this.model.height * this.tpl.scale; }

  applyServerState(hp, maxHp, dead, respawnIn) {
    this.maxHp = maxHp || this.maxHp;
    const wasAlive = !this.dead;
    this.hp = hp;
    if (dead && !this.dead) this._die(false);
    if (!dead && this.dead) this._respawn();
    if (dead && respawnIn) this.respawnAt = performance.now() + respawnIn * 1000;
    if (wasAlive && !this.dead) this.hp = hp;
  }

  takeDamage(amount, source, { isCrit = false, school = 'physical', silent = false } = {}) {
    if (this.dead) return 0;
    const dealt = Math.min(this.hp, Math.max(1, Math.round(amount)));
    if (this.game.net?.connected) {
      // Server is authoritative; optimistic local apply, server broadcast reconciles.
      this.game.net.sendHit(this.id, dealt);
    }
    this.hp -= dealt;
    if (!silent) {
      this.game.floatingText.spawn(
        this.pos.clone().add(new THREE.Vector3(0, this.height + 0.3, 0)),
        String(dealt),
        isCrit ? 'crit' : 'damage',
      );
    }
    if (source === this.game.player && !this.aggroed && !this.dead) this._aggro();
    this.game.audio.combatPulse();
    if (this.hp <= 0) {
      this.hp = 0;
      this._die(true, source);
    }
    this.game.onMobHp(this);
    return dealt;
  }

  heal(amount) {
    if (this.dead) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.game.onMobHp(this);
  }

  _aggro() {
    this.aggroed = true;
    if (this.state === 'idle') this.state = 'chase';
    this.game.audio.play('aggro');
  }

  _die(grantRewards, killer) {
    this.dead = true;
    this.state = 'dead';
    this.model.setDead(true);
    this.game.audio.play('death');
    if (grantRewards && killer === this.game.player) {
      const xp = killXp(this.tpl.level, this.game.player.level);
      this.lootItems = rollMobLoot(this.tpl);
      this._showLootSparkle();
      this.game.onMobKilled(this, xp);
    }
    if (!this.game.net?.connected) {
      const respawnSec = this.tpl.respawn || this.area.respawn || 30;
      this.respawnAt = performance.now() + respawnSec * 1000;
    }
  }

  _showLootSparkle() {
    if (!this.lootItems || this.lootItems.length === 0) return;
    if (!this._sparkle) {
      this._sparkle = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffd84d, transparent: true, opacity: 0.9, depthWrite: false,
      }));
      this._sparkle.scale.set(0.8, 0.8, 1);
      this.group.add(this._sparkle);
    }
    this._sparkle.visible = true;
  }

  _respawn() {
    this.dead = false;
    this.hp = this.maxHp;
    this.state = 'idle';
    this.aggroed = false;
    this.lootItems = null;
    if (this._sparkle) this._sparkle.visible = false;
    this.dots = [];
    this.group.position.copy(this.spawnPos);
    this.group.position.y = this.game.world.groundHeight(this.spawnPos.x, this.spawnPos.z);
    this.group.rotation.set(0, Math.random() * Math.PI * 2, 0);
    this.model.setDead(false);
    this._mats.forEach((m) => { m.transparent = false; m.opacity = 1; });
  }

  update(dt, t) {
    const g = this.game;
    const now = performance.now();

    if (this.dead) {
      if (!g.net?.connected && this.respawnAt && now >= this.respawnAt) this._respawn();
      if (this._sparkle) {
        this._sparkle.visible = !!(this.lootItems && this.lootItems.length);
        if (this._sparkle.visible) {
          this._sparkle.position.y = this.height * 0.7 + Math.sin(t * 3) * 0.15;
          this._sparkle.material.rotation = t * 1.5;
        }
      }
      this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: true, stunned: false }, dt, t);
      return;
    }

    // DoTs
    for (let i = this.dots.length - 1; i >= 0; i--) {
      const d = this.dots[i];
      if (now >= d.next) {
        d.next += d.interval * 1000;
        d.ticks--;
        this.takeDamage(d.dmg, d.source, { school: d.school });
        if (d.ticks <= 0) this.dots.splice(i, 1);
        if (this.dead) return;
      }
    }

    const player = g.player;
    const distToPlayer = player && !player.dead ? this.pos.distanceTo(player.pos) : Infinity;
    const stunned = now < this.stunUntil;
    const rooted = now < this.rootUntil;

    switch (this.state) {
      case 'idle': {
        // Aggro check.
        if (this.tpl.aggressive && distToPlayer < (this.tpl.aggroRange || 8)) {
          this._aggro();
          this.state = 'chase';
          break;
        }
        // Wander.
        this.wanderPause -= dt;
        if (!this.wanderTarget && this.wanderPause <= 0) {
          const a = Math.random() * Math.PI * 2;
          const r = 3 + Math.random() * (this.area.radius * 0.5);
          this.wanderTarget = new THREE.Vector3(
            this.area.cx + Math.cos(a) * r, 0, this.area.cz + Math.sin(a) * r,
          );
        }
        let moving = false;
        if (this.wanderTarget) {
          moving = this._moveToward(this.wanderTarget, 1.2, dt, true);
          if (!moving) { this.wanderTarget = null; this.wanderPause = 2 + Math.random() * 5; }
        }
        this.model.animate({ moving, speed: 1.2, attacking: false, casting: false, dead: false, stunned }, dt, t);
        return;
      }
      case 'chase': {
        if (!player || player.dead || distToPlayer > LEASH_RANGE || this.pos.distanceTo(this.spawnPos) > LEASH_RANGE) {
          this.state = 'return';
          this.aggroed = false;
          break;
        }
        if (distToPlayer <= ATTACK_RANGE) {
          this.state = 'attack';
          break;
        }
        if (!stunned && !rooted) this._moveToward(player.pos, 4.2, dt, false);
        this._faceToward(player.pos, dt, 8);
        this.model.animate({ moving: !stunned && !rooted, speed: 4.2, attacking: false, casting: false, dead: false, stunned }, dt, t);
        return;
      }
      case 'attack': {
        if (!player || player.dead) { this.state = 'return'; this.aggroed = false; break; }
        if (distToPlayer > ATTACK_RANGE + 1) { this.state = 'chase'; break; }
        this._faceToward(player.pos, dt, 8);
        this.attackTimer -= dt;
        let attacking = false;
        if (this.attackTimer <= 0 && !stunned) {
          this.attackTimer = 2.0;
          attacking = true;
          const [lo, hi] = this.tpl.dmg;
          const dmg = lo + Math.random() * (hi - lo);
          player.takeDamage(dmg, this);
        }
        this.model.animate({ moving: false, speed: 0, attacking, casting: false, dead: false, stunned }, dt, t);
        return;
      }
      case 'return': {
        const arrived = !this._moveToward(this.spawnPos, 4.5, dt, false);
        if (arrived) {
          this.state = 'idle';
          this.hp = this.maxHp; // classic leash heal
          g.onMobHp(this);
        }
        this.model.animate({ moving: !arrived, speed: 4.5, attacking: false, casting: false, dead: false, stunned: false }, dt, t);
        return;
      }
    }
    this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: false, stunned }, dt, t);
  }

  _moveToward(target, speed, dt, relaxed) {
    const dir = new THREE.Vector3(target.x - this.pos.x, 0, target.z - this.pos.z);
    const dist = dir.length();
    if (dist < 0.4) return false;
    dir.normalize();
    if (relaxed) this._faceToward(target, dt, 4);
    const step = Math.min(speed * dt, dist);
    const nx = this.pos.x + dir.x * step;
    const nz = this.pos.z + dir.z * step;
    if (!this.game.collides(nx, nz, 0.5, this.pos.x, this.pos.z)) {
      this.pos.x = nx;
      this.pos.z = nz;
    } else if (!this.game.collides(nx, this.pos.z, 0.5, this.pos.x, this.pos.z)) {
      this.pos.x = nx;
    } else if (!this.game.collides(this.pos.x, nz, 0.5, this.pos.x, this.pos.z)) {
      this.pos.z = nz;
    }
    this.pos.y = this.game.world.groundHeight(this.pos.x, this.pos.z);
    return true;
  }

  _faceToward(target, dt, rate) {
    const want = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    let diff = want - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, rate * dt);
  }
}
