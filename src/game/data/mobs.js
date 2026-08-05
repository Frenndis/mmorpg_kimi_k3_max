// Mob definitions + spawn zones.
//
// `family` drives social aggro: pulling one member wakes idle same-family mobs
// within 8m, at most 2 assists per pulse (see Mob._socialPulse). Families are
// per-pack on purpose — Young and Vale wolves never cross-assist. `neutral:
// true` means the mob never starts a fight and never joins one — it only
// swings back at whoever struck it.

export const MOBS = {
  youngWolf: {
    id: 'youngWolf', name: 'Young Wolf', level: 1, hp: 32, dmg: [2, 4],
    aggressive: false, neutral: true, family: 'youngwolf', xp: true, model: 'wolf', tint: 0x9a8a76, scale: 0.85,
    lootTable: [
      { item: 'wolfFur', chance: 0.6 },
    ],
  },
  valeWolf: {
    id: 'valeWolf', name: 'Vale Wolf', level: 2, hp: 48, dmg: [3, 6],
    aggressive: true, aggroRange: 9, family: 'valewolf', model: 'wolf', tint: 0x6e6257, scale: 1.0,
    lootTable: [
      { item: 'wolfFur', chance: 0.7 },
      { item: 'wolfPelt', chance: 0.65 },
      { item: 'chippedFang', chance: 0.25 },
    ],
  },
  gnawratScavenger: {
    id: 'gnawratScavenger', name: 'Gnawrat Scavenger', level: 3, hp: 70, dmg: [5, 8],
    aggressive: true, aggroRange: 8, family: 'gnawrat', model: 'gnawrat', tint: 0x8a6f4d, scale: 1.0,
    lootTable: [
      { item: 'ratTail', chance: 0.65 },
      { item: 'chippedFang', chance: 0.3 },
      { item: 'clothShoes', chance: 0.03 },
    ],
  },
  gnawratForager: {
    id: 'gnawratForager', name: 'Gnawrat Forager', level: 4, hp: 92, dmg: [6, 10],
    aggressive: true, aggroRange: 9, family: 'gnawrat', model: 'gnawrat', tint: 0x7a5f42, scale: 1.1,
    lootTable: [
      { item: 'ratTail', chance: 0.7 },
      { item: 'chippedFang', chance: 0.4 },
      { item: 'paddedBoots', chance: 0.03 },
    ],
  },
  whiskerfang: {
    id: 'whiskerfang', name: 'Chief Whiskerfang', level: 5, hp: 220, dmg: [9, 14],
    aggressive: true, aggroRange: 10, family: 'gnawrat', model: 'gnawrat', tint: 0x5d4630, scale: 1.45,
    elite: true, respawn: 120,
    lootTable: [
      { item: 'whiskerfangBlade', chance: 0.5 },
      { item: 'whiskerfangCap', chance: 0.5 },
      { item: 'ratTail', chance: 1.0, count: 3 },
    ],
  },
  // The Descent (plateau switchbacks)
  cragpawLookout: {
    id: 'cragpawLookout', name: 'Cragpaw Lookout', level: 6, hp: 170, dmg: [10, 15],
    // Small 7m aggro + pair-sized family cells: pulls on the narrow descent
    // stay single or double by design (tutorial-encounter tuning).
    aggressive: true, aggroRange: 7, family: 'cragpaw', model: 'gnawrat', tint: 0x5a5f6a, scale: 1.15,
    lootTable: [
      { item: 'chippedFang', chance: 0.5 },
      { item: 'burntEmber', chance: 0.3 },
    ],
  },
  // Emberwild (outer zone)
  emberBoar: {
    id: 'emberBoar', name: 'Ember Boar', level: 6, hp: 150, dmg: [9, 14],
    aggressive: false, neutral: true, family: 'boar', model: 'boar', tint: 0x7c4a32, scale: 1.1,
    lootTable: [
      { item: 'burntEmber', chance: 0.6 },
      { item: 'chippedFang', chance: 0.35 },
    ],
  },
  charredGnoll: {
    id: 'charredGnoll', name: 'Charred Gnoll', level: 7, hp: 190, dmg: [11, 17],
    aggressive: true, aggroRange: 10, family: 'gnoll', model: 'gnawrat', tint: 0x4a3b2e, scale: 1.25,
    lootTable: [
      { item: 'gnollEar', chance: 0.7 },
      { item: 'burntEmber', chance: 0.4 },
      { item: 'valeguardChest', chance: 0.02 },
    ],
  },
  ashSpider: {
    id: 'ashSpider', name: 'Ash Spider', level: 8, hp: 230, dmg: [13, 19],
    aggressive: true, aggroRange: 11, family: 'spider', model: 'spider', tint: 0x3d3d46, scale: 1.1,
    lootTable: [
      { item: 'burntEmber', chance: 0.55 },
      { item: 'ashenCowl', chance: 0.02 },
    ],
  },
  karholdRevenant: {
    id: 'karholdRevenant', name: 'Karhold Revenant', level: 10, hp: 520, dmg: [18, 26],
    aggressive: true, aggroRange: 12, family: 'revenant', model: 'revenant', tint: 0x8a4a2a, scale: 1.6,
    elite: true, respawn: 300,
    lootTable: [
      { item: 'karholdSignet', chance: 0.6 },
      { item: 'emberwoldBow', chance: 0.4 },
      { item: 'heartOfEmber', chance: 0.05 },
    ],
  },
};

// Spawn areas: circle of points around cx,cz in a zone.
// zone: 'vale' (starting) or 'emberwild'
export const SPAWN_AREAS = [
  { mob: 'youngWolf', zone: 'vale', cx: 0, cz: -70, radius: 25, count: 8, respawn: 20 },
  { mob: 'youngWolf', zone: 'vale', cx: 105, cz: -65, radius: 18, count: 5, respawn: 20 },
  { mob: 'valeWolf', zone: 'vale', cx: -55, cz: -90, radius: 28, count: 8, respawn: 25 },
  { mob: 'valeWolf', zone: 'vale', cx: 20, cz: -130, radius: 25, count: 6, respawn: 25 },
  { mob: 'gnawratScavenger', zone: 'vale', cx: 80, cz: -120, radius: 22, count: 6, respawn: 25 },
  { mob: 'gnawratScavenger', zone: 'vale', cx: 95, cz: -150, radius: 18, count: 5, respawn: 25 },
  { mob: 'gnawratForager', zone: 'vale', cx: 100, cz: -175, radius: 18, count: 5, respawn: 30 },
  { mob: 'whiskerfang', zone: 'vale', cx: 105, cz: -195, radius: 6, count: 1, respawn: 120 },
  // Emberwild
  { mob: 'emberBoar', zone: 'emberwild', cx: -40, cz: -340, radius: 30, count: 8, respawn: 30 },
  { mob: 'charredGnoll', zone: 'emberwild', cx: 60, cz: -360, radius: 30, count: 8, respawn: 30 },
  { mob: 'ashSpider', zone: 'emberwild', cx: -80, cz: -400, radius: 30, count: 7, respawn: 30 },
  { mob: 'charredGnoll', zone: 'emberwild', cx: 10, cz: -430, radius: 30, count: 7, respawn: 30 },
  { mob: 'karholdRevenant', zone: 'emberwild', cx: 0, cz: -480, radius: 10, count: 1, respawn: 300 },
  // The Descent — fixed pairs, 10-12m apart, near the switchback turnouts.
  { mob: 'cragpawLookout', zone: 'descent', cx: -14, cz: -286, radius: 4, count: 2, respawn: 40 },
  { mob: 'cragpawLookout', zone: 'descent', cx: -38, cz: -299, radius: 4, count: 2, respawn: 40 },
];
