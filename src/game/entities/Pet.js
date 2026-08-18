// Pet entity: a local-only companion — it follows its owner, bites what the
// owner is fighting, and is never a target for anything.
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
import { resolvePetTemplate } from '../data/pets.js';

export class Pet {
  constructor(game, owner) {
    this.game = game;
    this.owner = owner;
    this.template = resolvePetTemplate(owner.classDef.pet);
    this.templateId = this.template.templateId;
    this.name = this.template.name;
    this.hostile = false;
    this.dead = false;
    this.level = owner.level;
    this.maxHp = 1;
    this.hp = this.maxHp;
    this.attackDamage = 0;
    this.armor = 0;
    this.crit = 0;
    this.stats = { attackDamage: 0, armor: 0, crit: 0 };
    this.cadence = this.template.cadence;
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

    this.model = buildMob(this.template.model, this.template.tint, this.template.scale);
    this.scale = this.template.scale;
    this.group = this.model.group;
    game.engine.scene.add(this.group);
    this.refreshStats();
    this.teleportToOwner();
  }

  get pos() { return this.group.position; }
  get height() { return this.model.height * this.scale; }

  // Presentation-only state derived from the existing command/assist flags.
  // It does not add a new pet behavior or alter command resolution.
  get petState() {
    if (this.dead) return 'reviving';
    if (this.passive) return 'passive';
    const target = this.orderedTarget || (this.game.autoAttack ? this.game.targetEntity : null);
    return target && target.hostile && !target.dead ? 'attacking' : 'following';
  }

  // Owner level, equipment, and talents are the source of truth. Rebuilding
  // these values never heals a living pet and never resurrects a dead one.
  refreshStats() {
    const o = this.owner;
    const nextMaxHp = Math.max(1, o.maxHp * this.template.healthScale);
    const oldMaxHp = this.maxHp;
    const oldHp = this.hp;
    this.level = o.level;
    this.maxHp = nextMaxHp;
    if (this.dead) {
      this.hp = 0;
    } else if (oldMaxHp !== nextMaxHp) {
      const healthFraction = oldMaxHp > 0 ? oldHp / oldMaxHp : 1;
      this.hp = Math.min(nextMaxHp, Math.max(0, healthFraction * nextMaxHp));
    } else {
      this.hp = Math.min(nextMaxHp, Math.max(0, oldHp));
    }
    // Pet damage follows the owner's active auto-attack weapon profile. A
    // Ranger without a bow therefore has no silent main-hand damage source.
    this.attackDamage = o.autoAttackDamageMean() * this.template.damageScale;
    this.armor = o.armor * this.template.armorScale;
    this.crit = o.crit * this.template.critScale;
    this.stats.attackDamage = this.attackDamage;
    this.stats.armor = this.armor;
    this.stats.crit = this.crit;
    this.cadence = this.template.cadence;
  }

  recalculateStats() {
    this.refreshStats();
  }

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
    this.reviveTimer = this.template.reviveTime;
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
    const offset = this.template.movement.ownerOffset;
    p.x = o.pos.x - Math.sin(ry) * offset.behind + Math.cos(ry) * offset.side;
    p.z = o.pos.z - Math.cos(ry) * offset.behind - Math.sin(ry) * offset.side;
    this.game.depenetrate(p, this.template.movement.radius);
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
    const movement = this.template.movement;

    this.refreshStats();

    if (this.dead) {
      this.reviveTimer -= dt;
      if (this.reviveTimer <= 0) this.revive();
      return;
    }

    // A pet never gets permanently lost: too far is a blink, not a long jog.
    const dxO = o.pos.x - this.pos.x, dzO = o.pos.z - this.pos.z;
    const distOwner = Math.hypot(dxO, dzO);
    if (distOwner > movement.teleportDistance) {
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
    let speed = movement.runSpeed;

    if (tgt) {
      const dxT = tgt.pos.x - this.pos.x, dzT = tgt.pos.z - this.pos.z;
      const distTgt = Math.hypot(dxT, dzT);
      this._faceToward(tgt.pos.x, tgt.pos.z, dt, movement.targetTurnRate);
      if (distTgt > movement.attackRange) {
        moving = true;
        // Stop at the edge of the bite, not on top of the mob.
        const k = (distTgt - movement.attackRange * movement.attackStopFactor) / distTgt;
        progress = this._stepToward(this.pos.x + dxT * k, this.pos.z + dzT * k, movement.runSpeed, dt);
      } else {
        this.attackTimer -= dt;
        if (this.attackTimer <= 0) {
          this.attackTimer = this.cadence;
          attacking = true;
          this._bite(tgt);
        }
      }
      this._chasing = false;
    } else {
      // Follow with hysteresis so a strafing owner does not make the pup jitter.
      if (distOwner > movement.catchupDistance) this._chasing = true;
      else if (distOwner <= movement.followDistance) this._chasing = false;
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      if (this._chasing) {
        moving = true;
        speed = Math.max(movement.runSpeed, o.speed + movement.ownerSpeedBonus); // never lose ground to a sprinting owner
        const k = (distOwner - movement.followDistance * movement.attackStopFactor) / distOwner;
        progress = this._stepToward(this.pos.x + dxO * k, this.pos.z + dzO * k, speed, dt);
        this._faceToward(o.pos.x, o.pos.z, dt, movement.ownerTurnRate);
      } else {
        this.pos.y = g.world.groundHeight(this.pos.x, this.pos.z);
      }
    }

    // Wedged against geometry: the configured stuck interval triggers a rescue
    // teleport, so a pet can never be stuck permanently.
    if (moving && progress < speed * dt * movement.stuckProgressFactor) {
      this._stuckT += dt;
      if (this._stuckT >= movement.stuckTime) this.teleportToOwner();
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

  // One roll on the shared physical attack table, using the pet's own stats.
  _bite(tgt) {
    const o = this.owner;
    const outcome = rollAttack(this.level, tgt.tpl?.level ?? this.level, this.crit);
    if (outcome === 'miss') {
      this._textOver(tgt, 'Miss', 'miss');
      return;
    }
    const isCrit = outcome === 'crit';
    const dmg = this.attackDamage * (0.9 + Math.random() * 0.2)
      * (1 + o.ts.petDamageMult) * (isCrit ? 2 : 1);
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
    if (moved <= step * this.template.movement.stuckProgressFactor) {
      // Commit to one side for the whole episode — dithering in front of an
      // obstacle looks worse than taking the long way around it.
      if (!this._detour) this._detour = Math.random() < 0.5 ? 1 : -1;
      for (const s of [this._detour, -this._detour]) {
        const a = s * this.template.movement.detourAngle;
        const cos = Math.cos(a), sin = Math.sin(a);
        const m2 = this._trySlide(ux * cos - uz * sin, ux * sin + uz * cos, step);
        if (m2 > step * this.template.movement.stuckProgressFactor) { this._detour = s; moved = m2; break; }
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
    this.game.depenetrate(p, this.template.movement.radius);
    const moved = Math.hypot(p.x - px, p.z - pz);
    if (moved <= step * this.template.movement.stuckProgressFactor) { p.x = px; p.z = pz; return 0; }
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
