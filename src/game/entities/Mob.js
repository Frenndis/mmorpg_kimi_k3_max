// Mob entity: model + AI (idle wander / aggro chase / attack / leash / dead).
// In multiplayer, HP and death are server-authoritative; AI runs locally.

import * as THREE from 'three';
import { buildMob } from './models.js';
import { killXp } from '../data/classes.js';
import { rollMobLoot } from '../data/items.js';
import { MOBS, SPAWN_AREAS } from '../data/mobs.js';
import { chooseWanderPoint, isWithinSpawnArea } from '../data/spawnPositions.js';
import { glowTexture } from '../systems/SpellFX.js';
import { rollAttack } from '../systems/hitTable.js';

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
// Social aggro: pulling one pack member wakes its family within this radius.
// 8m ≈ WoW's beast assist range; 15 was grabbing a third of a spawn area at
// starter-zone density. Capped so one bad pull is at most a 3-mob fight.
const SOCIAL_RADIUS = 8;
const SOCIAL_MAX_ASSISTS = 2;
// A melee swing lands at the impact frame of the animation, not on the frame the
// swing starts — models.js chops down at ~0.35s into the 0.45s swing.
const SWING_IMPACT = 0.35;
// Hit reaction: emissive white flash + recoil lean (see models.js state.flinch).
const HIT_FLASH_TIME = 0.12;
const HIT_FLASH_INTENSITY = 0.7;
const FLINCH_TIME = 0.15;
const FLINCH_TIME_CRIT = 0.25;

// Scratch vector for impact positions (SpellFX.impact copies, never retains).
const _hitPos = new THREE.Vector3();

// Which spawn areas a pack member can shout into: its own, plus any other area
// of the same family pitched close enough that a mob in one can stand within
// SOCIAL_RADIUS of a mob in the other (this is what puts Chief Whiskerfang in
// earshot of the foragers next door). SPAWN_AREAS is static, so it is walked
// once and cached — the pulse itself only ever touches those areas' members.
let _socialAreas = null;
function socialAreas(areaIndex) {
  if (!_socialAreas) {
    _socialAreas = SPAWN_AREAS.map((a, i) => {
      const family = MOBS[a.mob]?.family;
      const list = [i];
      if (!family) return list;
      SPAWN_AREAS.forEach((b, j) => {
        if (j === i || MOBS[b.mob]?.family !== family) return;
        if (Math.hypot(b.cx - a.cx, b.cz - a.cz) <= a.radius + b.radius + SOCIAL_RADIUS) list.push(j);
      });
      return list;
    });
  }
  return _socialAreas[areaIndex] || [areaIndex];
}

export class Mob {
  constructor(game, area, areaIndex, index, spawnPos) {
    this.game = game;
    this.area = area;
    this.areaIndex = areaIndex;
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
    this.flinch = 0;          // seconds of hit recoil left (fed to model.animate)
    this._hitFlash = 0;       // seconds of emissive flash left
    this._flashMats = null;   // lazily built per-instance emissive materials
    this._pendingHit = null;  // { at, dmg } — swing damage waiting for its impact frame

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
    this._hitReact(isCrit, school);
    if (source === this.game.player && !this.aggroed && !this.dead) this._aggro();
    this.game.audio.combatPulse();
    if (this.hp <= 0) {
      this.hp = 0;
      this._die(true, source);
    }
    this.game.onMobHp(this);
    return dealt;
  }

  // Hit juice: white emissive flash, school-coloured impact burst, recoil flinch.
  _hitReact(isCrit, school) {
    this._ensureFlashMats();
    this._hitFlash = HIT_FLASH_TIME;
    for (const f of this._flashMats) {
      f.mat.emissive.setHex(0xffffff);
      f.mat.emissiveIntensity = HIT_FLASH_INTENSITY;
    }
    _hitPos.set(this.pos.x, this.pos.y + this.height * 0.6, this.pos.z);
    this.game.spellFX.impact(_hitPos, school, isCrit ? 1.4 : 0.8);
    this.flinch = isCrit ? FLINCH_TIME_CRIT : FLINCH_TIME;
  }

  // The flash mutates emissive, but toon()/flatShared() materials are cache-shared
  // between every mob of the same type — clone this mob's own copies the first time
  // it is hit (materials models.js already marked owned are per-instance, and its
  // pose functions animate them, so those are flashed in place). Originals are
  // cached before the first mutation so repeated hits restore exactly.
  _ensureFlashMats() {
    if (this._flashMats) return;
    const flash = [];
    const mats = [];
    const swapped = new Map();
    this.group.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const src = o.material;
      if (!src.emissive) { mats.push(src); return; } // click proxy / basic materials
      let inst = swapped.get(src);
      if (!inst) {
        inst = src.userData.owned ? src : src.clone();
        inst.userData.owned = true; // per-instance now: dispose() may free it
        swapped.set(src, inst);
        flash.push({ mat: inst, hex: inst.emissive.getHex(), intensity: inst.emissiveIntensity });
        mats.push(inst);
      }
      o.material = inst;
    });
    this._mats = mats;
    this._flashMats = flash;
  }

  _updateHitFlash(dt) {
    this._hitFlash -= dt;
    if (this._hitFlash > 0) {
      const k = this._hitFlash / HIT_FLASH_TIME;
      for (const f of this._flashMats) f.mat.emissiveIntensity = HIT_FLASH_INTENSITY * k;
      return;
    }
    this._hitFlash = 0;
    // Absolute restore (not a decrement) so rapid re-hits never drift the values.
    for (const f of this._flashMats) {
      f.mat.emissive.setHex(f.hex);
      f.mat.emissiveIntensity = f.intensity;
    }
  }

  heal(amount) {
    if (this.dead) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.game.onMobHp(this);
  }

  // A swing that whiffs still pulls — threat comes from the attempt, not from
  // the damage. Neutral mobs answer this too: they fight back, they just never
  // start it themselves.
  provoke(source) {
    if (this.dead || this.aggroed) return;
    if (source === this.game.player) this._aggro();
  }

  _aggro() {
    this.aggroed = true;
    if (this.state === 'idle') this.state = 'chase';
    this.game.audio.play('aggro');
    this._socialPulse();
  }

  // Social aggro: one pull wakes the pack. Same family, in earshot, idle and
  // alive → they come too. Mob ids are `${areaIndex}_${i}`, so the neighbours
  // are addressable by key instead of by scanning every mob in the world. The
  // pulled mobs are woken quietly: the 'aggro' bark belongs to the pull, and
  // they do not pulse in turn (a chain reaction would drag in the whole camp).
  _socialPulse() {
    const family = this.tpl.family;
    if (!family || this.tpl.neutral) return 0; // neutrals never call for help
    let pulled = 0;
    for (const ai of socialAreas(this.areaIndex)) {
      const count = SPAWN_AREAS[ai]?.count || 0;
      for (let i = 0; i < count; i++) {
        const other = this.game.mobs.get(`${ai}_${i}`);
        if (!other || other === this) continue;
        if (other.dead || other.aggroed || other.state !== 'idle') continue;
        if (other.tpl.neutral || other.tpl.family !== family) continue;
        if (other.pos.distanceTo(this.pos) > SOCIAL_RADIUS) continue;
        // Straight into chase — every mob chases the one player, and a pulled
        // mob leashes on the normal rules from wherever it was standing.
        other.aggroed = true;
        other.state = 'chase';
        other.wanderTarget = null;
        if (++pulled >= SOCIAL_MAX_ASSISTS) return pulled;
      }
    }
    return pulled;
  }

  _die(grantRewards, killer) {
    this.dead = true;
    this.state = 'dead';
    this._pendingHit = null; // a swing interrupted by death never lands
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
    this.flinch = 0;
    this._pendingHit = null;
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

    // Hit reactions decay even while dead, so a killing blow never freezes the
    // flash on (and the recoil lean is released before the death pose settles).
    if (this._hitFlash > 0) this._updateHitFlash(dt);
    if (this.flinch > 0) this.flinch = Math.max(0, this.flinch - dt);

    if (this.dead) {
      if (!g.net?.connected && this.respawnAt && now >= this.respawnAt) this._respawn();
      if (this._sparkle) {
        this._sparkle.visible = !!(this.lootItems && this.lootItems.length);
        if (this._sparkle.visible) {
          this._sparkle.position.y = this.height * 0.7 + Math.sin(t * 3) * 0.15;
          this._sparkle.material.rotation = t * 1.5;
        }
      }
      this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: true, stunned: false, flinch: this.flinch }, dt, t);
      return;
    }

    // A swing that already started lands at its impact frame even if the player
    // walks out of range; _die() drops it if the mob is killed mid-swing.
    if (this._pendingHit) {
      this._pendingHit.at -= dt;
      if (this._pendingHit.at <= 0) {
        const dmg = this._pendingHit.dmg;
        this._pendingHit = null;
        if (g.player && !g.player.dead) {
          // Mobs roll the same table (no mob crit yet, so the crit band is empty).
          // A swing that gets past it can still be dodged inside takeDamage.
          if (rollAttack(this.tpl.level, g.player.level) === 'miss') {
            g.floatingText.spawn(
              g.player.pos.clone().add(new THREE.Vector3(0, g.player.height, 0)),
              'Miss', 'miss',
            );
          } else {
            g.player.takeDamage(dmg, this);
          }
        }
      }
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
        // Aggro check. Neutral mobs skip it entirely — they only ever swing back.
        if (this.tpl.aggressive && !this.tpl.neutral && distToPlayer < (this.tpl.aggroRange || 8)) {
          this._aggro();
          this.state = 'chase';
          break;
        }
        // Wander.
        this.wanderPause -= dt;
        if (!this.wanderTarget && this.wanderPause <= 0) {
          const target = chooseWanderPoint(this.area, this.spawnPos, Math.random, (candidate) => (
            isWithinSpawnArea(this.area, candidate.x, candidate.z, 0.75)
            && this.game.world.zoneAt(candidate) === this.area.zone
            && this.game.world.isMobSpawnClear(candidate.x, candidate.z, 0.5, {
              avoidRoutes: this.area.avoidRoutes !== false,
              forbiddenPoints: this.game.spawnForbiddenPoints,
            })
            && !this.game.collides(candidate.x, candidate.z, 0.5, this.pos.x, this.pos.z)
          ));
          if (target) this.wanderTarget = new THREE.Vector3(target.x, 0, target.z);
        }
        let moving = false;
        if (this.wanderTarget) {
          moving = this._moveToward(this.wanderTarget, 1.2, dt, true);
          if (!moving) {
            this.wanderTarget = null;
            this.wanderPause = 2 + Math.random() * 5;
          }
        }
        this.model.animate({ moving, speed: 1.2, attacking: false, casting: false, dead: false, stunned, flinch: this.flinch }, dt, t);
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
        this.model.animate({ moving: !stunned && !rooted, speed: 4.2, attacking: false, casting: false, dead: false, stunned, flinch: this.flinch }, dt, t);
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
          this._pendingHit = { at: SWING_IMPACT, dmg };
        }
        this.model.animate({ moving: false, speed: 0, attacking, casting: false, dead: false, stunned, flinch: this.flinch }, dt, t);
        return;
      }
      case 'return': {
        const arrived = !this._moveToward(this.spawnPos, 4.5, dt, false);
        if (arrived) {
          this.state = 'idle';
          this.hp = this.maxHp; // classic leash heal
          g.onMobHp(this);
        }
        this.model.animate({ moving: !arrived, speed: 4.5, attacking: false, casting: false, dead: false, stunned: false, flinch: this.flinch }, dt, t);
        return;
      }
    }
    this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: false, stunned, flinch: this.flinch }, dt, t);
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
    if (relaxed && !isWithinSpawnArea(this.area, nx, nz, 0.5)) return false;
    let moved = false;
    if (!this.game.collides(nx, nz, 0.5, this.pos.x, this.pos.z)) {
      this.pos.x = nx;
      this.pos.z = nz;
      moved = true;
    } else if (!this.game.collides(nx, this.pos.z, 0.5, this.pos.x, this.pos.z)) {
      this.pos.x = nx;
      moved = true;
    } else if (!this.game.collides(this.pos.x, nz, 0.5, this.pos.x, this.pos.z)) {
      this.pos.z = nz;
      moved = true;
    }
    this.pos.y = this.game.world.groundHeight(this.pos.x, this.pos.z);
    // Idle wander clears a target that cannot advance; chase/return preserve
    // their existing blocked-slide semantics and keep trying next frame.
    return relaxed ? moved : true;
  }

  _faceToward(target, dt, rate) {
    const want = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    let diff = want - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, rate * dt);
  }
}
