// Player entity: movement, stats, resources, casting, buffs, XP, death.

import * as THREE from 'three';
import { buildHumanoid } from './models.js';
import { buildWeaponMesh } from '../engine/materials.js';
import { CLASSES, SPELLS, xpToNext, spellsKnownAt, baseTalentState, TALENTS } from '../data/classes.js';
import { ITEM_TEMPLATES } from '../data/items.js';
import { rollAttack } from '../systems/hitTable.js';
import { WORLD_BOUNDS } from '../world/heightfield.js';

const BACKPEDAL_SPEED = 4.1;
const RUN_SPEED = 6.2;
const TURN_SPEED = 3.4; // rad/s — A/D character turning (classic WoW)
const GCD = 1.5;
const QUEUE_WINDOW = 400;   // press this close to the end of a lockout and it buffers
const QUEUE_LIFETIME = 1000; // a buffered press goes stale after this
const AIR_ACCEL = 15;        // partial air control: steer momentum, never redirect it outright
const JUMP_SPEED = 7.6;      // with GRAVITY 22: 1.31m apex, 0.69s hang — a jump you can aim
const GRAVITY = 22;
const GROUND_SNAP_TOLERANCE = 0.6; // ground drop a walking step may swallow before it becomes a fall
const MOVE_RADIUS = 0.45;    // player collision radius
const SWEEP_STEP = 0.4;      // gap-closer march increment (charge/blink)
const SWING_IMPACT = 350;    // ms into the swing animation where the weapon visually connects
const MELEE_RANGE = 3;       // auto-attack reach with a melee weapon
const RANGED_RANGE = 25;     // auto-attack reach with a ranged weapon (bow)
const ARROW_SPEED = 42;      // m/s — faster than a spell bolt, still readable in flight
const RANGE_GRACE = 2;       // slack before an in-progress cast breaks on distance
const LAND_SQUASH = 0.12;    // seconds of knee-bend after touching down
const BOUND_X_MIN = WORLD_BOUNDS.minX, BOUND_X_MAX = WORLD_BOUNDS.maxX;
const BOUND_Z_MIN = WORLD_BOUNDS.minZ, BOUND_Z_MAX = WORLD_BOUNDS.maxZ;

export class Player {
  constructor(game, name, cls) {
    this.game = game;
    this.name = name;
    this.cls = cls;
    this.classDef = CLASSES[cls];
    this.level = 1;
    this.xp = 0;
    this.money = 4;
    this.dead = false;
    this.inCombat = false;
    this._combatTimer = 0;

    this.equipment = {
      head: null, neck: null, shoulders: null, back: null, chest: null, wrists: null,
      hands: null, waist: null, legs: null, feet: null, ring1: null, ring2: null,
      trinket1: null, trinket2: null, mainHand: null, offHand: null, ranged: null,
    };
    this.bags = new Array(16).fill(null);
    this.spells = spellsKnownAt(cls, 1).map((s) => s.id);
    this.actionBar = new Array(10).fill(null);
    this.spells.forEach((id, i) => { this.actionBar[i] = id; });
    this.talentPoints = 0;
    this.talents = [];
    this.buffs = [];   // { id, name, icon, until, stat, mult, shield? }
    this.casting = null; // { spell, start, duration, target }
    this.gcdUntil = 0;
    this._queued = null; // { spellId, at } — press buffered during the tail of a lockout
    this.cooldowns = {}; // spellId -> readyAt
    this.attackTimer = 0;
    this.swingAnim = 0;
    this._pendingSwing = null; // { target, at } — auto-attack damage lands on the impact frame
    this._landSquash = 0;
    this.eating = false;
    this.drinking = false;
    this.stunUntil = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.airVel = new THREE.Vector3(); // horizontal velocity carried through a jump
    this.moving = false;
    this.speed = 0;
    this.turning = false;
    this.cameraTurnDelta = 0; // voluntary A/D turn only; auto-facing never contributes
    // Scratch — the movement block runs every frame and must not allocate.
    this._want = new THREE.Vector3();
    this._step = new THREE.Vector3();

    // Starter gear (the weapon is class data — see CLASSES[cls].starterWeapon).
    const starterWeapon = this.classDef.starterWeapon || 'wornSword';
    const starter = ITEM_TEMPLATES[starterWeapon];
    this.equipment[starter.ranged ? 'ranged' : 'mainHand'] = { ...starter, uid: 9001, count: 1 };
    this.equipment.chest = { ...ITEM_TEMPLATES.clothVest, uid: 9002, count: 1 };
    this.equipment.legs = { ...ITEM_TEMPLATES.clothPants, uid: 9003, count: 1 };
    this.equipment.feet = { ...ITEM_TEMPLATES.clothShoes, uid: 9004, count: 1 };

    this.recalcStats();
    this.hp = this.maxHp;
    this.resource = this.classDef.resource === 'rage' ? 0 : this.maxResource;

    this.model = buildHumanoid(cls);
    this.group = this.model.group;
    this.group.position.set(0, 0, 10);
    this.group.rotation.y = Math.PI; // face the abbey/camera
    game.engine.scene.add(this.group);
    this.weaponMesh = null;
    this._equipWeaponVisual();
  }

  get pos() { return this.group.position; }
  get height() { return this.model.height; }
  get resourceName() { return this.classDef.resource === 'rage' ? 'Rage' : (this.classDef.resourceLabel || 'Mana'); }
  // Resolve an action's one authoritative weapon source. Passive gear stats
  // are aggregated separately in recalcStats(), but damage/speed never mix
  // main-hand and ranged profiles for a single action.
  weaponFor(mode = 'melee') {
    if (mode === 'ranged') {
      const ranged = this.equipment.ranged;
      return ranged?.ranged ? ranged : null;
    }
    if (mode === 'auto' || mode === 'autoAttack') {
      return this.cls === 'ranger' ? this.weaponFor('ranged') : this.equipment.mainHand || this.fists;
    }
    return this.equipment.mainHand || this.fists;
  }

  autoAttackWeapon() { return this.weaponFor('autoAttack'); }

  get fists() {
    return { id: 'fists', stats: { dmg: 2, speed: 2.0 }, name: 'Fists', slot: 'mainHand' };
  }

  // Kept as a narrow compatibility alias for non-ranged melee calculations.
  get weapon() { return this.weaponFor('melee'); }

  get isRanged() { return !!this.autoAttackWeapon()?.ranged; }

  talentState() {
    const s = baseTalentState();
    for (const tid of this.talents) {
      const t = TALENTS[this.cls].find((x) => x.id === tid);
      t?.apply(s);
    }
    return s;
  }

  recalcStats() {
    const ts = this.talentState();
    const base = this.classDef.baseStats;
    const lvl = this.level - 1;
    const stats = {
      str: base.str + lvl * 2,
      agi: (base.agi + lvl * 1.5) * (1 + ts.agiMult),
      int: Math.round((base.int + lvl * 2) * (1 + ts.intMult)),
      sta: Math.round((base.sta + lvl * 2) * (1 + ts.staMult)),
      spi: Math.round((base.spi + lvl * 1.5) * (1 + ts.spiMult)),
    };
    let armor = 0;
    for (const slot of Object.keys(this.equipment)) {
      const it = this.equipment[slot];
      if (!it) continue;
      armor += it.stats.armor || 0;
      for (const k of ['str', 'agi', 'int', 'sta', 'spi']) stats[k] += it.stats[k] || 0;
    }
    this.stats = stats;
    this.armor = armor;
    this.ts = ts;
    const oldMaxHp = this.maxHp;
    this.maxHp = this.classDef.baseHp + stats.sta * this.classDef.hpPerSta + lvl * 8;
    this.maxResource = this.classDef.resource === 'rage' ? 100 : 60 + stats.int * 12 + lvl * 6;
    if (oldMaxHp) this.hp = Math.min(this.hp + (this.maxHp - oldMaxHp), this.maxHp);
    this.crit = ts.crit + stats.agi * 0.001;
    this.dodge = ts.dodge;
    this.game.pet?.refreshStats();
  }

  // Weapon-damage multiplier of a weapon-scaling spell, talents folded in.
  // One place, so the tooltip and the swing can never disagree.
  weaponSpellMult(spell) {
    let mult = spell.damage?.mult || 0;
    if (spell.id === 'heroicSlash') mult += this.ts.heroicSlashMult;
    if (spell.id === 'arrowShot') mult += this.ts.arrowShotMult;
    return mult;
  }

  // Deterministic mean damage — used by tooltips so the number is stable.
  swingDamageMean(mode = 'melee') {
    const w = typeof mode === 'string' ? this.weaponFor(mode) : mode;
    if (!w) return 0;
    return w.stats.dmg * (1 + this.stats.str * 0.04);
  }

  autoAttackDamageMean() { return this.swingDamageMean(this.autoAttackWeapon()); }

  spellDamageMean(spell) {
    if (!spell.damage) return 0;
    if (spell.damage.mult) return this.swingDamageMean(spell.ranged ? 'ranged' : 'melee') * this.weaponSpellMult(spell);
    let dmg = spell.damage.base + (spell.damage.intScale || 0) * this.stats.int;
    if (spell.damage.school === 'fire') dmg *= 1 + this.ts.fireMult;
    return dmg;
  }

  // Deterministic [lo, hi] damage range from current stats — tooltip display.
  // MMO convention (WoW/SWTOR): the tooltip shows the computed hit range;
  // the random ±10% roll only happens in combat.
  spellDamageRange(spell) {
    const mean = this.spellDamageMean(spell);
    return [Math.max(1, Math.round(mean * 0.9)), Math.max(1, Math.round(mean * 1.1))];
  }

  swingDamage(mode = 'melee') {
    const w = typeof mode === 'string' ? this.weaponFor(mode) : mode;
    if (!w) return 0;
    const base = w.stats.dmg * (1 + this.stats.str * 0.04);
    return base * (0.9 + Math.random() * 0.2);
  }

  // Single-roll attack table for anything that swings a weapon: auto-attacks and
  // melee instants. Casted/ranged spells never come through here — they always land.
  meleeRoll(target) {
    return rollAttack(this.level, target?.tpl?.level ?? this.level, this.crit);
  }

  // A whiff: grey 'Miss' over the target, no damage, no rage. The pull still
  // happens — threat comes from the attempt, not from the damage.
  _meleeMiss(target) {
    this.game.floatingText.spawn(
      target.pos.clone().add(new THREE.Vector3(0, target.height + 0.3, 0)),
      'Miss', 'miss',
    );
    target.provoke?.(this);
  }

  spellDamage(spell) {
    if (!spell.damage) return 0;
    if (spell.damage.mult) return this.swingDamage(spell.ranged ? 'ranged' : 'melee') * this.weaponSpellMult(spell);
    let dmg = spell.damage.base + (spell.damage.intScale || 0) * this.stats.int;
    if (spell.damage.school === 'fire') dmg *= 1 + this.ts.fireMult;
    return dmg * (0.9 + Math.random() * 0.2);
  }

  spellHealAmount(spell) {
    const h = spell.heal || spell.hot || spell.shield;
    if (!h) return 0;
    let amt = h.base + (h.intScale || 0) * this.stats.int;
    if (spell.heal) amt *= 1 + this.ts.healMult;
    if (spell.shield) amt *= 1 + this.ts.shieldMult;
    return amt;
  }

  spellCost(spell) {
    let c = spell.cost || 0;
    if (spell.id === 'smite') c *= this.ts.smiteCostMult;
    return Math.round(c);
  }

  spellCastTime(spell) {
    let t = spell.castTime || 0;
    if (spell.id === 'firebolt') t = Math.max(0.5, t - this.ts.fireboltHaste);
    if (spell.id === 'heal') t = Math.max(0.5, t - this.ts.healHaste);
    return t;
  }

  // ---- resources / regen ----
  spendResource(spell) {
    const cost = this.spellCost(spell);
    if (this.classDef.resource === 'rage') {
      if (this.resource < cost) return false;
      this.resource -= cost;
      return true;
    }
    // Clearcasting
    if (this.ts.clearcast && this._clearcastReady) {
      this._clearcastReady = false;
      return true;
    }
    if (this.resource < cost) return false;
    this.resource -= cost;
    if (this.ts.clearcast && Math.random() < this.ts.clearcast) {
      this._clearcastReady = true;
      this.game.toastOnce('Clearcasting! Next spell is free.', 'buff');
    }
    return true;
  }

  gainRage(amount) {
    if (this.classDef.resource !== 'rage') return;
    this.resource = Math.min(100, this.resource + amount);
  }

  takeDamage(amount, _source) {
    if (this.dead) return;
    if (Math.random() < this.dodge) {
      this.game.floatingText.spawn(this.pos.clone().add(new THREE.Vector3(0, this.height, 0)), 'Dodge', 'miss');
      return;
    }
    let dmg = amount;
    // Shield Wall style buffs
    for (const b of this.buffs) {
      if (b.stat === 'damageTaken') dmg *= b.mult;
    }
    // Absorb shields
    for (const b of this.buffs) {
      if (b.absorb && b.absorb > 0) {
        const absorbed = Math.min(b.absorb, dmg);
        b.absorb -= absorbed;
        dmg -= absorbed;
      }
    }
    // Armor reduction (physical only — mobs are physical)
    const reduction = this.armor / (this.armor + 40 + this.level * 20);
    dmg = Math.max(1, Math.round(dmg * (1 - reduction)));

    this.hp -= dmg;
    this._enterCombat();
    this.game.floatingText.spawn(this.pos.clone().add(new THREE.Vector3(0, this.height + 0.2, 0)), String(dmg), 'playerHit');
    this.game.audio.play('hit');
    this.game.audio.combatPulse();
    this.eating = false;
    this.drinking = false;
    if (this.classDef.resource === 'rage') this.gainRage(3);
    if (this.casting && Math.random() < 0.6) this.casting.start += 0.4 * 1000; // pushback delays the cast
    if (this.hp <= 0) {
      this.hp = 0;
      this._die();
    }
  }

  heal(amount, silent) {
    if (this.dead) return;
    const healed = Math.min(this.maxHp - this.hp, Math.round(amount));
    if (healed <= 0) return;
    this.hp += healed;
    if (!silent) {
      this.game.floatingText.spawn(this.pos.clone().add(new THREE.Vector3(0, this.height + 0.2, 0)), `+${healed}`, 'heal');
      this.game.audio.play('heal');
      this.game.spellFX?.healGlow(this.pos);
    }
  }

  restoreMana(amount) {
    this.resource = Math.min(this.maxResource, this.resource + Math.round(amount));
  }

  // A cast that never finishes: drop it, hand the GCD back, and say why.
  _interruptCast(reason) {
    this.casting = null;
    this.gcdUntil = Math.min(this.gcdUntil, performance.now());
    this.game.audio.play('interrupt');
    this.game.onCastInterrupted?.();
    if (reason) this.game.toastOnce(reason, 'error');
  }

  _die() {
    this.dead = true;
    if (this.casting) this._interruptCast('');
    this.casting = null;
    this._queued = null;
    this._pendingSwing = null;
    this._landSquash = 0;
    this.group.scale.y = 1;
    this.buffs = [];
    this.model.setDead(true);
    this.game.onPlayerDeath();
  }

  respawn() {
    this.dead = false;
    this.hp = Math.round(this.maxHp * 0.5);
    this.resource = this.classDef.resource === 'rage' ? 0 : Math.round(this.maxResource * 0.5);
    const [rx, rz] = this.game.respawnPoint || [0, 10];
    this.group.position.set(rx, this.game.world.groundHeight(rx, rz), rz);
    this.velocityY = 0;
    this.grounded = true;
    this.airVel.set(0, 0, 0);
    this._landSquash = 0;
    this.group.scale.y = 1;
    this.model.setDead(false);
  }

  _enterCombat() {
    this.inCombat = true;
    this._combatTimer = 5;
  }

  addBuff(buff) {
    this.buffs = this.buffs.filter((b) => b.id !== buff.id);
    this.buffs.push(buff);
  }

  gainXp(amount) {
    if (amount <= 0 || this.dead) return;
    this.xp += amount;
    this.game.floatingText.spawn(this.pos.clone().add(new THREE.Vector3(0, this.height + 0.6, 0)), `+${amount} XP`, 'xp');
    const need = xpToNext(this.level);
    if (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.recalcStats();
      this.hp = this.maxHp;
      if (this.classDef.resource !== 'rage') this.resource = this.maxResource;
      if (this.level >= 10) this.talentPoints = this.level - 9;
      this.game.onLevelUp(this.level);
    }
  }

  learnSpellsForLevel() {
    const known = spellsKnownAt(this.cls, this.level);
    const fresh = known.filter((s) => !this.spells.includes(s.id));
    for (const s of fresh) {
      this.spells.push(s.id);
      const empty = this.actionBar.indexOf(null);
      if (empty >= 0) this.actionBar[empty] = s.id;
      this.game.toastOnce(`New spell learned: ${s.icon} ${s.name}`, 'spell');
    }
    return fresh;
  }

  _equipWeaponVisual() {
    if (this.weaponMesh) {
      this.model.socket?.remove(this.weaponMesh);
      this.weaponMesh = null;
    }
    // Show the active/preferred profile. A Ranger's bow wins when equipped;
    // otherwise a carried main-hand remains a useful visual without changing
    // the Ranger's no-melee-fallback combat rule.
    const visualWeapon = this.autoAttackWeapon() || this.equipment.mainHand || this.equipment.ranged;
    if (this.model.socket && visualWeapon) {
      this.weaponMesh = buildWeaponMesh(visualWeapon.id);
      this.weaponMesh.userData.itemId = visualWeapon.id;
      this.model.socket.add(this.weaponMesh);
    }
  }

  equipItem(bagIndex) {
    const item = this.bags[bagIndex];
    if (!item || !item.slot || item.slot === 'none') return false;
    const old = this.equipment[item.slot];
    this.equipment[item.slot] = item;
    this.bags[bagIndex] = old || null;
    this.recalcStats();
    this._equipWeaponVisual();
    this.game.audio.play('loot');
    return true;
  }

  unequip(slot) {
    const item = this.equipment[slot];
    if (!item) return;
    const free = this.bags.indexOf(null);
    if (free < 0) { this.game.toastOnce('Bags are full.', 'error'); return; }
    this.bags[free] = item;
    this.equipment[slot] = null;
    this.recalcStats();
    this._equipWeaponVisual();
  }

  addToBags(item, bags = this.bags) {
    const incoming = { ...item, count: Number(item?.count) || 1 };
    // Pre-flight capacity check: either the whole item fits or nothing is added
    // (avoids partial inserts that duplicate or give free partial purchases).
    const stackCap = incoming.stack || 1;
    let space = 0;
    if (incoming.stack) {
      for (const b of bags) if (b && b.id === incoming.id) space += b.stack - b.count;
    }
    const freeSlots = bags.filter((b) => !b).length;
    space += freeSlots * stackCap;
    if (space < incoming.count) return false;

    // Stack first.
    if (incoming.stack) {
      for (let i = 0; i < bags.length; i++) {
        const b = bags[i];
        if (b && b.id === incoming.id && b.count < b.stack) {
          const move = Math.min(incoming.count, b.stack - b.count);
          b.count += move;
          incoming.count -= move;
          if (incoming.count <= 0) return true;
        }
      }
    }
    while (incoming.count > 0) {
      const free = bags.indexOf(null);
      if (free < 0) return false;
      const stackSize = incoming.stack ? Math.min(incoming.count, incoming.stack) : 1;
      bags[free] = { ...incoming, count: stackSize };
      incoming.count -= stackSize;
      if (!incoming.stack) break;
    }
    return true;
  }

  previewBagTransaction(removals = [], additions = []) {
    const bags = this.bags.map((item) => (item ? { ...item } : null));

    for (const removal of removals) {
      let remaining = removal.count;
      for (let i = 0; i < bags.length && remaining > 0; i++) {
        const item = bags[i];
        if (!item || item.id !== removal.itemId) continue;
        const take = Math.min(item.count, remaining);
        item.count -= take;
        remaining -= take;
        if (item.count <= 0) bags[i] = null;
      }
      if (remaining > 0) return { ok: false, reason: 'missing_items' };
    }

    for (const item of additions) {
      if (!this.addToBags(item, bags)) return { ok: false, reason: 'bags_full' };
    }
    return { ok: true, bags };
  }

  countItem(itemId) {
    return this.bags.reduce((n, b) => n + (b && b.id === itemId ? b.count : 0), 0);
  }

  removeItems(itemId, count) {
    for (let i = 0; i < this.bags.length && count > 0; i++) {
      const b = this.bags[i];
      if (b && b.id === itemId) {
        const take = Math.min(b.count, count);
        b.count -= take;
        count -= take;
        if (b.count <= 0) this.bags[i] = null;
      }
    }
  }

  useItem(bagIndex) {
    const item = this.bags[bagIndex];
    if (!item) return;
    if (item.slot && item.slot !== 'none') { this.equipItem(bagIndex); return; }
    if (!item.consumable) return;
    const c = item.consumable;
    if (c.heal) { this.heal(c.heal); this.game.audio.play('heal'); }
    if (c.mana) { this.restoreMana(c.mana); this.game.audio.play('holy'); }
    if (c.eat) { this.eating = true; this.game.audio.play('eat'); this.game.toastOnce('Eating...', 'info'); }
    if (c.drink) { this.drinking = true; this.game.audio.play('eat'); this.game.toastOnce('Drinking...', 'info'); }
    item.count--;
    if (item.count <= 0) this.bags[bagIndex] = null;
  }

  // ---- casting ----
  canCast(spell, target) {
    const now = performance.now();
    if (this.dead) return { ok: false, reason: 'Busy' };
    if (this.casting) return { ok: false, reason: 'Busy', queueable: true };
    if (now < this.gcdUntil) return { ok: false, reason: '', queueable: true };
    if ((this.cooldowns[spell.id] || 0) > now) return { ok: false, reason: 'On cooldown' };
    if (this.classDef.resource === 'rage' ? this.resource < this.spellCost(spell) : this.resource < this.spellCost(spell) && !this._clearcastReady) {
      return { ok: false, reason: `Not enough ${this.resourceName.toLowerCase()}` };
    }
    if (spell.ranged && !this.weaponFor('ranged')) return { ok: false, reason: 'Requires a ranged weapon' };
    const needsHostile = !spell.selfTarget && !spell.aoe && (spell.damage || spell.dot || spell.charge || spell.root);
    if (needsHostile) {
      if (!target || target.dead || !target.hostile) return { ok: false, reason: 'No target' };
      const dist = this.pos.distanceTo(target.pos);
      if (spell.minRange && dist < spell.minRange) return { ok: false, reason: 'Too close' };
      if (dist > spell.range) return { ok: false, reason: 'Out of range' };
    }
    return { ok: true };
  }

  startCast(spellId) {
    const spell = SPELLS[spellId];
    if (!spell || !this.spells.includes(spellId)) return;
    const target = this.game.targetEntity;
    const check = this.canCast(spell, target);
    if (!check.ok) {
      // Buffer the press if we are only a hair from the end of the GCD / current cast.
      if (check.queueable) {
        const now = performance.now();
        const free = Math.max(this.gcdUntil, this.casting ? this.casting.start + this.casting.duration : 0);
        if (free - now < QUEUE_WINDOW) { this._queued = { spellId, at: now }; return; }
      }
      if (check.reason) this.game.toastOnce(check.reason, 'error');
      return;
    }
    const castTime = this.spellCastTime(spell);
    // The GCD starts when the cast begins, not when it lands (classic).
    this.gcdUntil = performance.now() + GCD * 1000;
    // Face target.
    if (target?.hostile && !target.dead) {
      this.group.rotation.y = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    }
    if (castTime > 0) {
      this.casting = { spell, start: performance.now(), duration: castTime * 1000, target };
      this.game.audio.play(spell.damage?.school === 'fire' ? 'fire' : spell.damage?.school === 'shadow' ? 'shadow' : 'holy');
    } else {
      this._executeSpell(spell, target);
    }
  }

  _executeSpell(spell, target) {
    if (!this.spendResource(spell)) return;
    const now = performance.now();
    if (spell.cooldown) this.cooldowns[spell.id] = now + spell.cooldown * 1000;
    this._enterCombat();
    this.eating = false;
    this.drinking = false;
    if (this.game.net?.connected) this.game.net.sendCast(spell.id, target?.id);
    this.swingAnim = 0.4;

    const g = this.game;
    const isCrit = Math.random() < this.crit;

    if (spell.charge && target) {
      // Dash to target — swept, so a charge into a tree ends at the tree
      // instead of through it.
      const dir = new THREE.Vector3().subVectors(target.pos, this.pos);
      dir.y = 0;
      const dist = Math.max(0, dir.length() - 2);
      dir.normalize();
      this._sweepTo(dir, dist);
      target.stunUntil = now + (spell.stun * (this.ts.juggernaut ? 1.5 : 1)) * 1000;
      this.gainRage(spell.generatesRage + (this.ts.juggernaut ? 10 : 0));
      g.audio.play('charge');
      return;
    }
    if (spell.blink) {
      // Also swept: blink used to be all-or-nothing on the destination, so it
      // either failed outright or skipped over whatever stood between.
      const dir = new THREE.Vector3(Math.sin(this.group.rotation.y), 0, Math.cos(this.group.rotation.y));
      this._sweepTo(dir, spell.blink);
      if (this.ts.blinkShield) this.addBuff({ id: 'blinkShield', name: 'Ice Barrier', icon: '🔰', until: now + 20000, absorb: this.ts.blinkShield });
      g.audio.play('blink');
      return;
    }
    if (spell.aoe) {
      // Frost Nova style.
      let hits = 0;
      for (const mob of g.mobs.values()) {
        if (mob.dead) continue;
        if (mob.pos.distanceTo(this.pos) <= spell.aoe) {
          const dmg = this.spellDamage(spell);
          mob.takeDamage(dmg * (isCrit ? 2 : 1), this, { isCrit, school: spell.damage.school });
          if (spell.root) mob.rootUntil = now + (spell.root + this.ts.frostNovaBonus) * 1000;
          hits++;
        }
      }
      g.audio.play('frost');
      if (hits === 0) g.toastOnce('No enemies in range.', 'error');
      return;
    }
    if (spell.shield) {
      this.addBuff({ id: 'pwShield', name: spell.name, icon: spell.icon, until: now + spell.shield.duration * 1000, absorb: this.spellHealAmount(spell) });
      g.audio.play('holy');
      return;
    }
    if (spell.heal && spell.petTarget) {
      // Mend Pet: the companion is the only valid target; with no pet out it is
      // a wasted cast, exactly like healing a corpse.
      const pet = g.pet;
      if (!pet || pet.dead) { g.toastOnce('You have no pet.', 'error'); return; }
      pet.heal(this.spellHealAmount(spell));
      g.audio.play('heal');
      return;
    }
    if (spell.heal) {
      this.heal(this.spellHealAmount(spell));
      return;
    }
    if (spell.hot) {
      // perTick is baked at apply time so the ticks sum to exactly the stated total.
      this.addBuff({ id: 'renew', name: spell.name, icon: spell.icon, until: now + spell.hot.ticks * spell.hot.interval * 1000, hot: { perTick: this.spellHealAmount(spell) / spell.hot.ticks, ticks: spell.hot.ticks, interval: spell.hot.interval, next: now + spell.hot.interval * 1000 } });
      g.audio.play('heal');
      return;
    }
    if (spell.buff) {
      this.addBuff({ id: spell.buff.id, name: spell.name, icon: spell.icon, until: now + spell.buff.duration * 1000, stat: spell.buff.stat, mult: spell.buff.mult });
      g.audio.play('holy');
      return;
    }
    if (spell.dot && target) {
      let dotDmg;
      if (spell.dot.mult) dotDmg = this.swingDamage(spell.ranged ? 'ranged' : 'melee') * spell.dot.mult;
      else dotDmg = spell.dot.base + (spell.dot.intScale || 0) * this.stats.int;
      let ticks = spell.dot.ticks;
      if (spell.id === 'shadowWordPain') ticks += this.ts.swpTicks;
      if (spell.id === 'serpentSting') ticks += this.ts.serpentTicks;
      const school = spell.dot.school || 'physical';
      const applyDot = () => {
        if (target.dead) return;
        target.dots.push({
          dmg: Math.max(1, Math.round(dotDmg / ticks)), ticks,
          interval: spell.dot.interval, next: performance.now() + spell.dot.interval * 1000,
          source: this, school,
        });
      };
      // A ranged dot rides an arrow: it takes hold when the shot lands.
      if (spell.ranged) this._shootArrow(target, applyDot);
      else applyDot();
      g.audio.play(school === 'shadow' ? 'shadow' : 'hit');
      return;
    }
    if (spell.damage && target) {
      const school = spell.damage.school;
      if (spell.ranged && spell.damage.mult) {
        // Bow ability: one attack-table roll at release, outcome on arrival.
        this._fireArrow(target, this.weaponSpellMult(spell), spell.stun || 0);
      } else if (spell.damage.mult) {
        // Melee instant: rolls the same single-roll table as an auto-attack, so
        // the ability's own crit chance replaces the generic one here.
        const outcome = this.meleeRoll(target);
        if (outcome === 'miss') {
          this._meleeMiss(target);
          g.audio.play('swing');
        } else {
          const meleeCrit = outcome === 'crit';
          const dmg = this.swingDamage() * this.weaponSpellMult(spell) * (meleeCrit ? 2 : 1);
          target.takeDamage(dmg, this, { isCrit: meleeCrit, school });
          g.audio.play(meleeCrit ? 'crit' : school === 'physical' ? 'hit' : 'swing');
          if (meleeCrit && this.ts.deepWounds) {
            target.dots.push({ dmg: Math.max(1, Math.round(dmg * 0.2 / 3)), ticks: 3, interval: 2, next: now + 2000, source: this, school: 'physical' });
          }
        }
      } else {
        // Ranged magic: projectile, damage on arrival.
        const dmg = this.spellDamage(spell) * (isCrit ? 2 : 1);
        const from = this.pos.clone().add(new THREE.Vector3(0, this.height * 0.75, 0));
        const to = target.pos.clone().add(new THREE.Vector3(0, target.height * 0.6, 0));
        g.spellFX.fireProjectile({
          from, to, school,
          track: target,
          onHit: () => {
            if (!target.dead) target.takeDamage(dmg, this, { isCrit, school });
          },
        });
        g.audio.play(school === 'fire' ? 'fire' : school === 'frost' ? 'frost' : school === 'shadow' ? 'shadow' : school === 'holy' ? 'holy' : 'fire');
      }
      if (spell.generatesRage) this.gainRage(spell.generatesRage);
      return;
    }
    // Plain melee-instant (strike): also triggers a rage gain
    if (spell.generatesRage) this.gainRage(spell.generatesRage);
  }

  // ---- bow ----
  // Launch a tracking arrow at `target`; `onHit` resolves when it lands. The
  // arrow reuses the spell-projectile pool with the neutral 'physical' school,
  // so an arrow reads as a pale gold streak rather than a coloured bolt.
  _shootArrow(target, onHit) {
    const g = this.game;
    const from = this.pos.clone().add(new THREE.Vector3(0, this.height * 0.72, 0));
    const to = target.pos.clone().add(new THREE.Vector3(0, target.height * 0.6, 0));
    g.spellFX.fireProjectile({ from, to, school: 'physical', speed: ARROW_SPEED, track: target, onHit });
    g.audio.play('swing');
  }

  // A bow attack. The attack table is rolled ONCE, at release — the arrow is
  // already fated when it leaves the string — and the outcome is applied on
  // arrival instead of on the melee impact frame.
  _fireArrow(target, mult = 1, stunSecs = 0) {
    const g = this.game;
    const outcome = this.meleeRoll(target);
    const isCrit = outcome === 'crit';
    const dmg = outcome === 'miss' ? 0 : this.swingDamage('ranged') * mult * (isCrit ? 2 : 1);
    this._shootArrow(target, () => {
      if (this.dead || target.dead) return;
      if (outcome === 'miss') { this._meleeMiss(target); return; }
      target.takeDamage(dmg, this, { isCrit, school: 'physical' });
      if (stunSecs > 0) target.stunUntil = performance.now() + stunSecs * 1000;
      g.audio.play(isCrit ? 'crit' : 'hit');
    });
  }

  // March a gap-closer along `dir` in fixed increments, stopping at the first
  // blocked one. Game.collides() reads the gate rule off the live player
  // position, which is exactly what we are advancing, so it covers both the
  // gate and the obstacles as the sweep walks.
  _sweepTo(dir, dist) {
    const g = this.game;
    for (let travelled = 0; travelled < dist;) {
      const s = Math.min(SWEEP_STEP, dist - travelled);
      const nx = this.pos.x + dir.x * s;
      const nz = this.pos.z + dir.z * s;
      if (g.collides(nx, nz, MOVE_RADIUS, this.pos.x, this.pos.z)) break;
      this.pos.x = THREE.MathUtils.clamp(nx, BOUND_X_MIN, BOUND_X_MAX);
      this.pos.z = THREE.MathUtils.clamp(nz, BOUND_Z_MIN, BOUND_Z_MAX);
      travelled += s;
    }
    this.pos.y = g.world.groundHeight(this.pos.x, this.pos.z);
  }

  // ---- per-frame ----
  update(dt, t) {
    const g = this.game;
    const now = performance.now();
    this.cameraTurnDelta = 0;
    if (this.dead) {
      this.model.animate({ moving: false, speed: 0, attacking: false, casting: false, dead: true, stunned: false }, dt, t);
      return;
    }

    // Combat timer.
    if (this.inCombat) {
      this._combatTimer -= dt;
      if (this._combatTimer <= 0) this.inCombat = false;
    }

    // Buffs & HoTs.
    for (let i = this.buffs.length - 1; i >= 0; i--) {
      const b = this.buffs[i];
      if (b.hot && b.hot.ticks > 0 && now >= b.hot.next) {
        b.hot.next += b.hot.interval * 1000;
        b.hot.ticks--;
        this.heal(b.hot.perTick);
      }
      if (now >= b.until || (b.absorb !== undefined && b.absorb <= 0)) this.buffs.splice(i, 1);
    }

    // Regen.
    const inTown = g.world.zoneAt(this.pos) === 'town';
    const restedMult = inTown ? 4 : 1;
    if (this.classDef.resource === 'mana') {
      const spiritRegen = (2 + this.stats.spi * 0.25) * (this.casting ? 0.3 : 1);
      this.resource = Math.min(this.maxResource, this.resource + spiritRegen * restedMult * dt);
    } else if (!this.inCombat) {
      this.resource = Math.max(0, this.resource - 6 * dt); // rage decays
    }
    if (!this.inCombat) this.hp = Math.min(this.maxHp, this.hp + (1 + this.level * 0.4) * restedMult * dt);
    if (this.eating) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.08 * dt);
    if (this.drinking && this.classDef.resource === 'mana') this.resource = Math.min(this.maxResource, this.resource + this.maxResource * 0.08 * dt);

    // A cast aimed at an enemy only stays valid while that enemy is alive and in range.
    if (this.casting) {
      const c = this.casting;
      const s = c.spell;
      const needsHostile = !s.selfTarget && !s.aoe && (s.damage || s.dot || s.charge || s.root);
      if (needsHostile && c.target) {
        if (c.target.dead) this._interruptCast('Target died');
        else if (this.pos.distanceTo(c.target.pos) > s.range + RANGE_GRACE) this._interruptCast('Out of range');
      }
    }

    // Complete cast.
    if (this.casting) {
      const c = this.casting;
      if (now - c.start >= c.duration) {
        this.casting = null;
        if (c.target && c.target.dead && !c.spell.selfTarget) {
          g.toastOnce('Target is dead.', 'error');
        } else {
          this._executeSpell(c.spell, c.target);
        }
      }
    }

    // Fire a buffered press the moment the lockout ends (pop first — never retry twice).
    if (this._queued && !this.casting && now >= this.gcdUntil) {
      const q = this._queued;
      this._queued = null;
      if (now - q.at < QUEUE_LIFETIME) {
        // startCast() is silent about success; a new cast bar or a fresh GCD means it took.
        const wasCasting = this.casting, wasGcd = this.gcdUntil;
        this.startCast(q.spellId);
        if (this.casting !== wasCasting || this.gcdUntil !== wasGcd) g.onOffensiveCast?.(q.spellId);
      }
    }

    // ---- movement ----
    // Classic WoW scheme: A/D TURN the character (the camera is welded behind
    // it), Q/E strafe, W/S forward/backpedal. RMB held: the mouse takes over
    // turning and A/D become strafe keys.
    const input = g.input;
    const stunned = now < this.stunUntil;
    let moveX = 0, moveZ = 0;
    if (!stunned) {
      if (input.down('KeyW')) moveZ += 1;
      if (input.down('KeyS')) moveZ -= 1;
      if (input.down('KeyQ')) moveX += 1;
      if (input.down('KeyE')) moveX -= 1;
      if (input.rmb) {
        // WoW behavior: while steering with RMB held, A/D become strafe keys.
        if (input.down('KeyA')) moveX += 1;
        if (input.down('KeyD')) moveX -= 1;
      }
    }
    const turn = (stunned || input.rmb) ? 0
      : (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0);
    this.turning = turn !== 0;
    if (this.turning) {
      this.cameraTurnDelta = turn * TURN_SPEED * dt;
      this.group.rotation.y += this.cameraTurnDelta;
    }
    const isMoving = (moveX !== 0 || moveZ !== 0);
    // Any backward component is a backpedal — S+Q used to leak full run speed.
    const backpedal = moveZ < 0;
    let step = null;
    let moveSpeed = 0; // the speed actually in use this frame — drives the walk cycle and the net

    if (isMoving) {
      this.eating = false;
      this.drinking = false;
      moveSpeed = backpedal ? BACKPEDAL_SPEED : RUN_SPEED;
      // Always character-space: facing stays, W forward / S back / Q,E (and
      // A,D under RMB) sideways. RMB steers the character itself now, so there
      // is no separate camera-relative branch to pop the facing on the first
      // frame of movement.
      const ry = this.group.rotation.y;
      const want = this._want.set(
        Math.sin(ry) * moveZ + Math.cos(ry) * moveX, 0,
        Math.cos(ry) * moveZ - Math.sin(ry) * moveX,
      ).normalize().multiplyScalar(moveSpeed);
      if (this.grounded) {
        // Ground movement is instant, and its velocity is what carries into a jump.
        this.airVel.copy(want);
        step = this._step.copy(want).multiplyScalar(dt);
      } else {
        // Airborne: partial authority only — nudge the carried momentum toward the input.
        const rate = AIR_ACCEL * dt;
        this.airVel.x += THREE.MathUtils.clamp(want.x - this.airVel.x, -rate, rate);
        this.airVel.z += THREE.MathUtils.clamp(want.z - this.airVel.z, -rate, rate);
      }
      // Cancel cast on move (classic) — an unfinished cast refunds its GCD. Self-inflicted, so no toast.
      if (this.casting && !this.casting.spell.channel) this._interruptCast('');
    } else if (this.grounded) {
      this.airVel.set(0, 0, 0); // standing still means a standing jump (no air friction in flight)
    }
    if (!this.grounded) step = this._step.copy(this.airVel).multiplyScalar(dt);

    this.moving = this.grounded ? isMoving : this.airVel.length() > 0.5;
    this.speed = this.moving ? (this.grounded ? moveSpeed : this.airVel.length()) : 0;

    if (step) {
      const prevX = this.pos.x, prevZ = this.pos.z;
      let sx = step.x, sz = step.z;
      // Macro terrain boundaries use a swept test. Try the full step first;
      // when blocked, resolve its axes in sequence so a diagonal run slides
      // along a curved cliff or shoreline instead of stopping dead.
      const nextX = prevX + sx, nextZ = prevZ + sz;
      if (!g.world.blocksTerrainStep(prevX, prevZ, nextX, nextZ, MOVE_RADIUS)) {
        this.pos.x = nextX;
        this.pos.z = nextZ;
      } else {
        if (!g.world.blocksTerrainStep(prevX, prevZ, nextX, prevZ, MOVE_RADIUS)) this.pos.x = nextX;
        if (!g.world.blocksTerrainStep(this.pos.x, prevZ, this.pos.x, nextZ, MOVE_RADIUS)) this.pos.z = nextZ;
      }
      // Push back out of local circular props. A glancing run at a tree scrapes
      // past it while the macro sweep above protects cliffs and deep water.
      g.depenetrate(this.pos, MOVE_RADIUS);
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, BOUND_X_MIN, BOUND_X_MAX);
      this.pos.z = THREE.MathUtils.clamp(this.pos.z, BOUND_Z_MIN, BOUND_Z_MAX);
      if (!this.grounded && dt > 0) {
        // Airborne momentum is derived from what actually happened, not from
        // what was asked for: clipping a wall mid-jump bleeds exactly the
        // component the wall took.
        this.airVel.x = (this.pos.x - prevX) / dt;
        this.airVel.z = (this.pos.z - prevZ) / dt;
      }
    }

    // Jump / gravity. Gravity integrates EVERY frame, so `grounded` is
    // something the ground has to keep giving you: lose more than
    // GROUND_SNAP_TOLERANCE of it under a single step and you fall — no jump
    // required — carrying your run velocity instead of floating down.
    const groundY = g.world.groundHeight(this.pos.x, this.pos.z);
    if (input.down('Space') && this.grounded && !stunned) {
      this.velocityY = JUMP_SPEED;
      this.grounded = false;
    }
    const wasAirborne = !this.grounded;
    this.velocityY -= GRAVITY * dt;
    this.pos.y += this.velocityY * dt;
    if (this.pos.y <= groundY) {
      const impact = this.velocityY;
      this.pos.y = groundY;
      this.velocityY = 0;
      this.grounded = true;
      // Only a real arrival squashes — this branch also fires every frame you
      // crest a hill, and that must stay silent.
      if (wasAirborne && impact < -2) {
        this._landSquash = LAND_SQUASH;
        g.audio.play('land');
      }
    } else if (this.grounded && this.velocityY <= 0 && this.pos.y - groundY <= GROUND_SNAP_TOLERANCE) {
      this.pos.y = groundY;   // walking downhill stays glued
      this.velocityY = 0;
    } else {
      this.grounded = false;  // the ground dropped out from under the step
    }
    // Landing squash: drop to 0.9 on impact, spring back to exactly 1.
    if (this._landSquash > 0) {
      this._landSquash = Math.max(0, this._landSquash - dt);
      this.group.scale.y = this._landSquash > 0 ? 1 - 0.1 * (this._landSquash / LAND_SQUASH) : 1;
    }

    // A swing that started ~350ms ago has just connected: that is when the blow lands.
    if (this._pendingSwing && now >= this._pendingSwing.at) {
      const ps = this._pendingSwing;
      this._pendingSwing = null;
      if (ps.target && !ps.target.dead && !this.dead) {
        const outcome = this.meleeRoll(ps.target);
        if (outcome === 'miss') {
          // The 'swing' whoosh already played when the swing started; a whiff
          // just never gets its impact sound.
          this._meleeMiss(ps.target);
        } else {
          const isCrit = outcome === 'crit';
          const dmg = this.swingDamage() * (isCrit ? 2 : 1);
          ps.target.takeDamage(dmg, this, { isCrit });
          this.gainRage(6);
          g.audio.play(isCrit ? 'crit' : 'hit');
        }
      }
    }

    // Auto-attack.
    this.attackTimer -= dt;
    this.swingAnim = Math.max(0, this.swingAnim - dt);
    const target = g.targetEntity;
    let attacking = this.swingAnim > 0;
    // Ranger auto-attacks require an equipped ranged profile. Other classes
    // use mainHand/fists even when a ranged item is carried in the bag/loadout.
    const attackWeapon = this.autoAttackWeapon();
    const ranged = !!attackWeapon?.ranged;
    const reach = ranged ? RANGED_RANGE : attackWeapon ? MELEE_RANGE : 0;
    if (g.autoAttack && attackWeapon && target?.hostile && !target.dead && this.pos.distanceTo(target.pos) <= reach && !this.casting) {
      // Face the target while auto-attacking (classic melee feel).
      const wantYaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      let ydiff = wantYaw - this.group.rotation.y;
      while (ydiff > Math.PI) ydiff -= Math.PI * 2;
      while (ydiff < -Math.PI) ydiff += Math.PI * 2;
      this.group.rotation.y += ydiff * Math.min(1, 14 * dt);
      if (this.attackTimer <= 0) {
        const speed = attackWeapon.stats.speed || 2.0;
        this.attackTimer = ranged ? Math.max(1, speed - this.ts.rangedHaste) : speed;
        this.swingAnim = 0.4;
        attacking = true;
        this._enterCombat();
        if (g.net?.connected) g.net.sendSwing();
        if (ranged) {
          // Loose now, damage where the arrow lands (no _pendingSwing timer).
          this._fireArrow(target, 1);
        } else {
          // Whoosh now, damage when the weapon actually arrives.
          this._pendingSwing = { target, at: now + SWING_IMPACT };
          g.audio.play('swing');
        }
      }
    }

    this.model.animate({
      moving: this.moving, speed: this.speed,
      attacking, casting: !!this.casting,
      dead: false, stunned, airborne: !this.grounded,
    }, dt, t);
  }
}
