// Classes, spells, talents — classic four.

export const CLASSES = {
  warrior: {
    id: 'warrior',
    name: 'Warrior',
    resource: 'rage',
    color: '#c79c6e',
    desc: 'A master of arms. Builds rage in combat and spends it on devastating strikes.',
    baseStats: { str: 12, agi: 8, int: 4, sta: 11, spi: 5 },
    hpPerSta: 10,
    baseHp: 60,
    starterWeapon: 'wornSword',
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    resource: 'mana',
    color: '#69ccf0',
    desc: 'A wielder of the arcane. Fragile, but commands devastating elemental power.',
    baseStats: { str: 4, agi: 6, int: 13, sta: 7, spi: 10 },
    hpPerSta: 10,
    baseHp: 45,
    starterWeapon: 'wornStaff',
  },
  priest: {
    id: 'priest',
    name: 'Priest',
    resource: 'mana',
    color: '#ffffff',
    desc: 'A servant of the Light. Smites foes and mends allies.',
    baseStats: { str: 5, agi: 6, int: 11, sta: 8, spi: 12 },
    hpPerSta: 10,
    baseHp: 50,
    starterWeapon: 'wornMace',
  },
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    // Mechanically mana (same pool, same spirit regen) — only the label differs.
    resource: 'mana',
    resourceLabel: 'Focus',
    color: '#abd473',
    desc: 'A hunter of the wilds. Strikes from afar with a bow, and never walks alone.',
    baseStats: { str: 7, agi: 12, int: 6, sta: 9, spi: 7 },
    hpPerSta: 10,
    baseHp: 52,
    // A wolf pup follows this class (see src/game/entities/Pet.js).
    pet: { model: 'wolf', tint: 0x9aa88a, scale: 0.6, name: 'Wolf Pup' },
    starterWeapon: 'huntingBow',
  },
};

// Spells. type: 'instant' | 'cast' | 'melee' | 'dot' | 'heal' | 'buff'
export const SPELLS = {
  // Warrior
  strike: {
    id: 'strike', name: 'Strike', class: 'warrior', level: 1, icon: '⚔️',
    type: 'instant', cost: 0, cooldown: 0, range: 3,
    desc: 'A basic weapon strike dealing 100% weapon damage.',
    damage: { mult: 1.0, school: 'physical' }, generatesRage: 8,
  },
  heroicSlash: {
    id: 'heroicSlash', name: 'Heroic Slash', class: 'warrior', level: 2, icon: '🗡️',
    type: 'instant', cost: 15, cooldown: 6, range: 3,
    desc: 'A heroic strike dealing 160% weapon damage.',
    damage: { mult: 1.6, school: 'physical' },
  },
  charge: {
    id: 'charge', name: 'Charge', class: 'warrior', level: 4, icon: '💨',
    type: 'instant', cost: 0, cooldown: 15, range: 18, minRange: 6,
    desc: 'Charge an enemy, stunning it for 1.5s and generating 15 rage.',
    charge: true, stun: 1.5, generatesRage: 15,
  },
  rend: {
    id: 'rend', name: 'Rend', class: 'warrior', level: 6, icon: '🩸',
    type: 'dot', cost: 20, cooldown: 0, range: 3,
    desc: 'Wounds the target, bleeding for 100% weapon damage over 9s.',
    dot: { mult: 1.0, ticks: 3, interval: 3 },
  },
  shieldWall: {
    id: 'shieldWall', name: 'Shield Wall', class: 'warrior', level: 8, icon: '🛡️',
    type: 'buff', cost: 25, cooldown: 60, range: 0,
    desc: 'Reduces damage taken by 50% for 10s.',
    buff: { id: 'shieldWall', stat: 'damageTaken', mult: 0.5, duration: 10 },
  },
  // Mage
  firebolt: {
    id: 'firebolt', name: 'Firebolt', class: 'mage', level: 1, icon: '🔥',
    type: 'cast', cost: 20, castTime: 1.8, cooldown: 0, range: 25,
    desc: 'Hurls a fiery bolt dealing heavy fire damage.',
    damage: { base: 22, intScale: 1.2, school: 'fire' },
  },
  frostNova: {
    id: 'frostNova', name: 'Frost Nova', class: 'mage', level: 3, icon: '❄️',
    type: 'instant', cost: 30, cooldown: 18, range: 0, aoe: 8,
    desc: 'Freezes enemies within 8y in place for 4s and deals light damage.',
    damage: { base: 8, intScale: 0.3, school: 'frost' }, root: 4,
  },
  arcaneMissiles: {
    id: 'arcaneMissiles', name: 'Arcane Missiles', class: 'mage', level: 5, icon: '✨',
    type: 'cast', cost: 45, castTime: 2.5, cooldown: 8, range: 25, channel: true,
    desc: 'Launches a volley of arcane missiles over 2.5s.',
    damage: { base: 40, intScale: 1.8, school: 'arcane' },
  },
  pyroblast: {
    id: 'pyroblast', name: 'Pyroblast', class: 'mage', level: 7, icon: '☄️',
    type: 'cast', cost: 65, castTime: 3.0, cooldown: 12, range: 25,
    desc: 'Hurls an immense fiery boulder dealing massive fire damage.',
    damage: { base: 60, intScale: 2.4, school: 'fire' },
  },
  blink: {
    id: 'blink', name: 'Blink', class: 'mage', level: 9, icon: '🌀',
    type: 'instant', cost: 25, cooldown: 15, range: 0,
    desc: 'Teleports the caster 12y forward.',
    blink: 12,
  },
  // Priest
  smite: {
    id: 'smite', name: 'Smite', class: 'priest', level: 1, icon: '⚡',
    type: 'cast', cost: 15, castTime: 1.5, cooldown: 0, range: 25,
    desc: 'Smites an enemy with holy light.',
    damage: { base: 18, intScale: 1.0, school: 'holy' },
  },
  heal: {
    id: 'heal', name: 'Heal', class: 'priest', level: 2, icon: '💛',
    type: 'cast', cost: 35, castTime: 2.2, cooldown: 0, range: 0, selfTarget: true,
    desc: 'Heals the caster for a moderate amount.',
    heal: { base: 40, intScale: 1.6 },
  },
  shadowWordPain: {
    id: 'shadowWordPain', name: 'Shadow Word: Pain', class: 'priest', level: 4, icon: '💀',
    type: 'dot', cost: 25, cooldown: 0, range: 25,
    desc: 'A word of darkness that causes shadow damage over 12s.',
    dot: { base: 30, intScale: 1.0, ticks: 4, interval: 3, school: 'shadow' },
  },
  renew: {
    id: 'renew', name: 'Renew', class: 'priest', level: 6, icon: '🌿',
    type: 'instant', cost: 30, cooldown: 0, range: 0, selfTarget: true,
    desc: 'Heals the caster over 12s.',
    hot: { base: 36, intScale: 1.2, ticks: 4, interval: 3 },
  },
  powerWordShield: {
    id: 'powerWordShield', name: 'Power Word: Shield', class: 'priest', level: 8, icon: '🔰',
    type: 'instant', cost: 40, cooldown: 12, range: 0, selfTarget: true,
    desc: 'Shields the caster, absorbing damage for 20s.',
    shield: { base: 50, intScale: 1.5, duration: 20 },
  },
  // Ranger. `ranged: true` on a weapon-damage spell routes it through the arrow
  // path: one attack-table roll at cast, damage on projectile arrival.
  arrowShot: {
    id: 'arrowShot', name: 'Arrow Shot', class: 'ranger', level: 1, icon: '🏹',
    type: 'instant', cost: 12, cooldown: 0, range: 25, minRange: 6, ranged: true,
    desc: 'A snap shot dealing 120% weapon damage.',
    damage: { mult: 1.2, school: 'physical' },
  },
  serpentSting: {
    id: 'serpentSting', name: 'Serpent Sting', class: 'ranger', level: 2, icon: '🐍',
    type: 'dot', cost: 20, cooldown: 0, range: 25, minRange: 6, ranged: true,
    desc: 'Venom courses through the target for 110% weapon damage over 12s.',
    dot: { mult: 1.1, ticks: 4, interval: 3, school: 'shadow' },
  },
  concussiveShot: {
    id: 'concussiveShot', name: 'Concussive Shot', class: 'ranger', level: 4, icon: '💥',
    type: 'instant', cost: 18, cooldown: 12, range: 25, minRange: 6, ranged: true,
    desc: 'A dazing shot dealing 60% weapon damage and stunning the target for 1.5s.',
    damage: { mult: 0.6, school: 'physical' }, stun: 1.5,
  },
  mendPet: {
    id: 'mendPet', name: 'Mend Pet', class: 'ranger', level: 6, icon: '🐾',
    type: 'heal', cost: 30, cooldown: 10, range: 0, selfTarget: true, petTarget: true,
    desc: 'Tends your companion\'s wounds.',
    heal: { base: 45, intScale: 1.0 },
  },
};

export function spellsForClass(classId) {
  return Object.values(SPELLS)
    .filter((s) => s.class === classId)
    .sort((a, b) => a.level - b.level);
}

export function spellsKnownAt(classId, level) {
  return spellsForClass(classId).filter((s) => s.level <= level);
}

// Talents: 3 tiers, 2 choices each. Unlocked at 10 (1 point per level from 10).
export const TALENTS = {
  warrior: [
    { tier: 1, id: 'w_toughness', name: 'Toughness', desc: '+10% Stamina.', apply: (s) => { s.staMult += 0.1; } },
    { tier: 1, id: 'w_cruelty', name: 'Cruelty', desc: '+5% critical chance.', apply: (s) => { s.crit += 0.05; } },
    { tier: 2, id: 'w_deepWounds', name: 'Deep Wounds', desc: 'Crits cause bleeding for 20% damage over 6s.', apply: (s) => { s.deepWounds = true; } },
    { tier: 2, id: 'w_deflection', name: 'Deflection', desc: '+5% chance to dodge.', apply: (s) => { s.dodge += 0.05; } },
    { tier: 3, id: 'w_mortal', name: 'Mortal Strike', desc: 'Heroic Slash deals +25% damage.', apply: (s) => { s.heroicSlashMult += 0.25; } },
    { tier: 3, id: 'w_juggernaut', name: 'Juggernaut', desc: 'Charge generates +10 rage and +50% stun duration.', apply: (s) => { s.juggernaut = true; } },
  ],
  mage: [
    { tier: 1, id: 'm_iceShards', name: 'Ice Shards', desc: 'Frost Nova lasts +2s.', apply: (s) => { s.frostNovaBonus += 2; } },
    { tier: 1, id: 'm_pyromaniac', name: 'Pyromaniac', desc: 'Fire spells deal +8% damage.', apply: (s) => { s.fireMult += 0.08; } },
    { tier: 2, id: 'm_clearcast', name: 'Clearcasting', desc: '10% chance your next spell costs no mana after casting.', apply: (s) => { s.clearcast = 0.1; } },
    { tier: 2, id: 'm_arcaneMind', name: 'Arcane Mind', desc: '+10% Intellect.', apply: (s) => { s.intMult += 0.1; } },
    { tier: 3, id: 'm_combustion', name: 'Combustion', desc: 'Firebolt casts 0.3s faster.', apply: (s) => { s.fireboltHaste += 0.3; } },
    { tier: 3, id: 'm_iceBarrier', name: 'Ice Barrier', desc: 'Blink grants a shield absorbing 30 damage.', apply: (s) => { s.blinkShield = 30; } },
  ],
  priest: [
    { tier: 1, id: 'p_martyrdom', name: 'Martyrdom', desc: 'Smite costs -20% mana.', apply: (s) => { s.smiteCostMult *= 0.8; } },
    { tier: 1, id: 'p_divineSpirit', name: 'Divine Spirit', desc: '+10% Spirit.', apply: (s) => { s.spiMult += 0.1; } },
    { tier: 2, id: 'p_holyNova', name: 'Improved Heal', desc: 'Heal heals +15%.', apply: (s) => { s.healMult += 0.15; } },
    { tier: 2, id: 'p_shadowFocus', name: 'Shadow Focus', desc: 'Shadow Word: Pain ticks +1 time.', apply: (s) => { s.swpTicks += 1; } },
    { tier: 3, id: 'p_serendipity', name: 'Serendipity', desc: 'Heal casts 0.4s faster.', apply: (s) => { s.healHaste += 0.4; } },
    { tier: 3, id: 'p_guardian', name: 'Guardian Spirit', desc: 'Power Word: Shield absorbs +40%.', apply: (s) => { s.shieldMult += 0.4; } },
  ],
  ranger: [
    { tier: 1, id: 'r_leadShot', name: 'Lead Shot', desc: 'Arrow Shot deals +15% damage.', apply: (s) => { s.arrowShotMult += 0.15; } },
    { tier: 1, id: 'r_reflexes', name: 'Lightning Reflexes', desc: '+10% Agility.', apply: (s) => { s.agiMult += 0.1; } },
    { tier: 2, id: 'r_deadlyAim', name: 'Deadly Aim', desc: '+5% critical chance.', apply: (s) => { s.crit += 0.05; } },
    { tier: 2, id: 'r_packLeader', name: 'Pack Leader', desc: 'Your pet deals +20% damage.', apply: (s) => { s.petDamageMult += 0.2; } },
    { tier: 3, id: 'r_quiver', name: 'Quiver', desc: 'Ranged attacks swing 0.3s faster.', apply: (s) => { s.rangedHaste += 0.3; } },
    { tier: 3, id: 'r_viper', name: 'Improved Serpent Sting', desc: 'Serpent Sting ticks +1 time.', apply: (s) => { s.serpentTicks += 1; } },
  ],
};

export function baseTalentState() {
  return {
    staMult: 0, intMult: 0, spiMult: 0, agiMult: 0, crit: 0.05, dodge: 0.03,
    deepWounds: false, juggernaut: false, heroicSlashMult: 0,
    frostNovaBonus: 0, fireMult: 0, clearcast: 0, fireboltHaste: 0, blinkShield: 0,
    smiteCostMult: 1, healMult: 0, swpTicks: 0, healHaste: 0, shieldMult: 0,
    arrowShotMult: 0, petDamageMult: 0, rangedHaste: 0, serpentTicks: 0,
  };
}

// XP
export function xpToNext(level) {
  return 40 * level * level + 120 * level;
}

export function killXp(mobLevel, playerLevel) {
  if (mobLevel <= playerLevel - 6) return 0; // grey
  const base = 20 + mobLevel * 14;
  const diff = mobLevel - playerLevel;
  return Math.max(1, Math.round(base * (1 + diff * 0.12)));
}
