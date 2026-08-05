// Pet entity: the Ranger's wolf pup. A local-only companion — it follows its
// owner, bites what the owner is fighting, and is never a target for anything.
//
// Deliberately narrow so the rest of the sim stays untouched:
//   - UNTARGETABLE: no userData.mobId/npcId/playerId and no click proxy, so
//     Game#pickEntity and Game#tabTarget cannot see it at all.
//   - Its bites are credited to the OWNER (source = owner), so a mob the pet
//     kills still grants XP and loot, and mob AI keeps chasing the player it
//     already knows about. Mob.js needs no pet awareness whatsoever.
//   - NOT synced in multiplayer: remote players' pets do not exist for you.
//
// PERFORMANCE: update() allocates nothing. All vector work goes through the
// scratch fields below or through plain x/z scalars.

import * as THREE from 'three';
import { buildMob } from './models.js';
import { rollAttack } from '../systems/hitTable.js';

const FOLLOW_DIST = 2.5;      // pet settles this far from its owner
const CATCHUP_DIST = 4.0;     // ...and starts running again past this (hysteresis)
const TELEPORT_DIST = 30;     // lost the owner entirely — blink to their side
const ATTACK_RANGE = 2.0;
const ATTACK_CADENCE = 2.0;   // seconds between bites
const RUN_SPEED = 7.0;        // faster than the player's 6.2 so it can close a gap
const PET_RADIUS = 0.35;
const STUCK_TIME = 3;         // seconds of wanting to move but not moving
const REVIVE_TIME = 8;        // seconds from death to popping back up at full HP
const HP_FRACTION = 0.4;      // pet max HP as a share of the owner's
const DAMAGE_FRACTION = 0.6;  // pet bite as a share of the owner's weapon swing

export class Pet {
  constructor(game, owner) {
    this.game = game;
    this.owner = owner;
    const def = owner.classDef.pet || {};
    this.name = def.name || 'Pet';
    this.hostile = false;
    this.dead = false;
    this.maxHp = Math.max(1, Math.round(owner.maxHp * HP_FRACTION));
    this.hp = this.maxHp;
    this.attackTimer = 0;
    this.reviveTimer = 0;
    // Commands (WoW pet bar): Attack pins a target; Follow recalls and goes
    // passive — no auto-assist until the next Attack order.
    this.orderedTarget = null;
    this.passive = false;
    this.moving = false;
    this._chasing = false;
    this._stuckT = 0;
    this._detour = 0;   // side committed to while walking around an obstacle
    this._v = new THREE.Vector3(); // scratch — floating text / spawn positions only
    // Reused animation state: update() must not allocate.
    this._anim = { moving: false, speed: 0, attacking: false, casting: false, dead: false, stunned: false };

    this.model = buildMob(def.model || 'wolf', def.tint, def.scale || 0.6);
    this.scale = def.scale || 0.6;
    this.group = this.model.group;
    game.engine.scene.add(this.group);
    this.teleportToOwner();
  }

  get pos() { return this.group.position; }
  get height() { return this.model.height * this.scale; }

  // ---- health ----
  // Nothing damages a pet in this version (mobs never retarget it); the pool
  // exists so Mend Pet has something to mend and so a future damage source is
  // a one-line change rather than a redesign.
  damage(amount) {
    if (this.dead) return 0;
    const dealt = Math.min(this.hp, Math.max(1, Math.round(amount)));
    this.hp -= dealt;
    this._text(String(dealt), 'playerHit');
    if (this.hp <= 0) { this.hp = 0; this._die(); }
    return dealt;
  }

  heal(amount) {
    if (this.dead) return 0;
    const healed = Math.min(this.maxHp - this.hp, Math.round(amount));
    if (healed <= 0) return 0; // overheal is a no-op, not an error
    this.hp += healed;
    this._text(`+${healed}`, 'heal');
    this.game.spellFX?.healGlow(this.pos);
    return healed;
  }

  // ---- commands (UI intents arrive via Game.petAttack / Game.petFollow) ----
  commandAttack(target) {
    if (this.dead || !target || target.dead || !target.hostile) return;
    this.orderedTarget = target;
    this.passive = false;
  }

  commandFollow() {
    this.orderedTarget = null;
    this.passive = true;
  }

  _die() {
    this.dead = true;
    this.orderedTarget = null;
    this.reviveTimer = REVIVE_TIME;
    this.group.visible = false;
    this.model.setDead(false);
    this.game.toastOnce(`Your ${this.name} has died.`, 'error');
  }

  revive() {
    this.dead = false;
    this.hp = this.maxHp;
    this.attackTimer = 0;
    this.group.visible = true;
    this.teleportToOwner();
  }

  // ---- placement ----
  // Beside and slightly behind the owner, on the ground, out of the scenery.
  teleportToOwner() {
    const o = this.owner;
    const ry = o.group.rotation.y;
    const p = this.pos;
    p.x = o.pos.x - Math.sin(ry) * 1.8 + Math.cos(ry) * 0.9;
    p.z = o.pos.z - Math.cos(ry) * 1.8 - Math.sin(ry) * 0.9;
    this.game.depenetrate(p, PET_RADIUS);
    p.y = this.game.world.groundHeight(p.x, p.z);
    this.group.rotation.y = ry;
    this._stuckT = 0;
    this._chasing = false;
  }

  onOwnerRespawn() {
    if (this.dead) this.revive();
    else { this.hp = this.maxHp; this.teleportToOwner(); }
    this.attackTimer = 0;
  }

  // ---- per-frame ----
  update(dt, t) {
    const g = this.game;
    const o = this.owner;

    if (this.dead) {
      this.reviveTimer -= dt;
      if (this.reviveTimer <= 0) this.revive();
      return;
    }

    // Owner levelled: the pool follows, keeping the current damage taken.
    const wantMax = Math.max(1, Math.round(o.maxHp * HP_FRACTION));
    if (wantMax !== this.maxHp) {
      const frac = this.maxHp > 0 ? this.hp / this.maxHp : 1;
      this.maxHp = wantMax;
      this.hp = Math.min(wantMax, Math.max(1, Math.round(frac * wantMax)));
    }

    // A pet never gets permanently lost: too far is a blink, not a long jog.
    const dxO = o.pos.x - this.pos.x, dzO = o.pos.z - this.pos.z;
    const distOwner = Math.hypot(dxO, dzO);
    if (distOwner > TELEPORT_DIST) {
      this.teleportToOwner();
      this.moving = false;
      this._animate(false, 0, false, dt, t);
      return;
    }

    // Target priority: an explicit Attack order first, then auto-assist on
    // whatever the owner is actively fighting (`autoAttack` is the signal —
    // the sim flips it on for pulls and landed offensive casts) unless the
    // pet was recalled to passive with Follow.
    if (this.orderedTarget && (this.orderedTarget.dead || !this.orderedTarget.hostile)) this.orderedTarget = null;
    let t0 = this.orderedTarget;
    if (!t0 && !this.passive && g.autoAttack) {
      const auto = g.targetEntity;
      if (auto && auto.hostile && !auto.dead) t0 = auto;
    }
    const tgt = !o.dead ? t0 : null;

    let moving = false;
    let attacking = false;
    let progress = 0;
    let speed = RUN_SPEED;

    if (tgt) {
      const dxT = tgt.pos.x - this.pos.x, dzT = tgt.pos.z - this.pos.z;
      const distTgt = Math.hypot(dxT, dzT);
      this._faceToward(tgt.pos.x, tgt.pos.z, dt, 9);
      if (distTgt > ATTACK_RANGE) {
        moving = true;
        // Stop at the edge of the bite, not on top of the mob.
        const k = (distTgt - ATTACK_RANGE * 0.8) / distTgt;
        progress = this._stepToward(this.pos.x + dxT * k, this.pos.z + dzT * k, RUN_SPEED, dt);
      } else {
        this.attackTimer -= dt;
        if (this.attackTimer <= 0) {
          this.attackTimer = ATTACK_CADENCE;
          attacking = true;
          this._bite(tgt);
        }
      }
      this._chasing = false;
    } else {
      // Follow with hysteresis so a strafing owner does not make the pup jitter.
      if (distOwner > CATCHUP_DIST) this._chasing = true;
      else if (distOwner <= FOLLOW_DIST) this._chasing = false;
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      if (this._chasing) {
        moving = true;
        speed = Math.max(RUN_SPEED, o.speed + 0.8); // never lose ground to a sprinting owner
        const k = (distOwner - FOLLOW_DIST * 0.8) / distOwner;
        progress = this._stepToward(this.pos.x + dxO * k, this.pos.z + dzO * k, speed, dt);
        this._faceToward(o.pos.x, o.pos.z, dt, 7);
      } else {
        this.pos.y = g.world.groundHeight(this.pos.x, this.pos.z);
      }
    }

    // Wedged against geometry: three seconds of trying and going nowhere is a
    // rescue teleport, so a pet can never be stuck permanently.
    if (moving && progress < speed * dt * 0.25) {
      this._stuckT += dt;
      if (this._stuckT >= STUCK_TIME) this.teleportToOwner();
    } else {
      this._stuckT = 0;
    }

    this.moving = moving;
    this._animate(moving, moving ? speed : 0, attacking, dt, t);
  }

  _animate(moving, speed, attacking, dt, t) {
    const a = this._anim;
    a.moving = moving;
    a.speed = speed;
    a.attacking = attacking;
    this.model.animate(a, dt, t);
  }

  // One roll on the shared physical attack table, at the owner's level.
  _bite(tgt) {
    const o = this.owner;
    const outcome = rollAttack(o.level, tgt.tpl?.level ?? o.level, o.crit);
    if (outcome === 'miss') {
      this._textOver(tgt, 'Miss', 'miss');
      return;
    }
    const isCrit = outcome === 'crit';
    const dmg = o.swingDamage() * DAMAGE_FRACTION * (1 + o.ts.petDamageMult) * (isCrit ? 2 : 1);
    // Credited to the owner: the mob keeps its existing aggro/XP/loot rules and
    // never learns that a pet exists.
    const dealt = tgt.takeDamage(dmg, o, { isCrit, school: 'physical', silent: true });
    if (dealt > 0) this._textOver(tgt, String(dealt), isCrit ? 'crit' : 'damage');
    this.game.audio.play(isCrit ? 'crit' : 'hit');
  }

  // Move toward (tx, tz); returns the distance actually covered. Sliding comes
  // from depenetrate(), the same radial correction the player uses — but the
  // player has a driver to steer around a tree and a pet does not, so a step
  // that dies head-on retries at an angle before the stuck timer gets involved.
  _stepToward(tx, tz, speed, dt) {
    const p = this.pos;
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const step = Math.min(speed * dt, d);
    const ux = dx / d, uz = dz / d;
    let moved = this._trySlide(ux, uz, step);
    if (moved <= step * 0.25) {
      // Commit to one side for the whole episode — dithering in front of an
      // obstacle looks worse than taking the long way around it.
      if (!this._detour) this._detour = Math.random() < 0.5 ? 1 : -1;
      for (const s of [this._detour, -this._detour]) {
        const a = s * 1.0; // ~57°
        const cos = Math.cos(a), sin = Math.sin(a);
        const m2 = this._trySlide(ux * cos - uz * sin, ux * sin + uz * cos, step);
        if (m2 > step * 0.25) { this._detour = s; moved = m2; break; }
      }
    } else {
      this._detour = 0;
    }
    p.y = this.game.world.groundHeight(p.x, p.z);
    return moved;
  }

  // One attempt along (ux, uz). A step that gains nothing is reverted so the
  // next attempt starts from clean ground. No allocation.
  _trySlide(ux, uz, step) {
    const p = this.pos;
    const px = p.x, pz = p.z;
    p.x += ux * step;
    p.z += uz * step;
    this.game.depenetrate(p, PET_RADIUS);
    const moved = Math.hypot(p.x - px, p.z - pz);
    if (moved <= step * 0.25) { p.x = px; p.z = pz; return 0; }
    return moved;
  }

  _faceToward(tx, tz, dt, rate) {
    let diff = Math.atan2(tx - this.pos.x, tz - this.pos.z) - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, rate * dt);
  }

  _text(text, kind) {
    this._v.set(this.pos.x, this.pos.y + this.height + 0.3, this.pos.z);
    this.game.floatingText.spawn(this._v, text, kind);
  }

  _textOver(entity, text, kind) {
    this._v.set(entity.pos.x, entity.pos.y + entity.height + 0.3, entity.pos.z);
    this.game.floatingText.spawn(this._v, text, kind);
  }

  dispose() {
    this.game.engine.scene.remove(this.group);
    this.model.dispose();
  }
}
