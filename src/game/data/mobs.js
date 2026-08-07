// Mob definitions + spawn zones.
//
// `family` drives social aggro: pulling one member wakes idle same-family mobs
// within 8m, at most 2 assists per pulse (see Mob._socialPulse). Families are
// per-pack on purpose. `neutral: true` means the mob never starts a fight and
// never joins one — it only swings back at whoever struck it.

export const MOBS = {
  // Dawnmeadow / Eastvale (levels 1-5)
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

  // Mistwood (levels 6-7)
  mistwoodWolf: {
    id: 'mistwoodWolf', name: 'Mistwood Wolf', level: 6, hp: 145, dmg: [9, 14],
    aggressive: true, aggroRange: 9, family: 'mistwolf', model: 'wolf', tint: 0x596b62, scale: 1.05,
    lootTable: [
      { item: 'wolfFur', chance: 0.65 },
      { item: 'mistResidue', chance: 0.35 },
    ],
  },
  mistStalker: {
    id: 'mistStalker', name: 'Mist Stalker', level: 7, hp: 175, dmg: [11, 16],
    aggressive: true, aggroRange: 9, family: 'miststalker', model: 'wolf', tint: 0x405b55, scale: 1.12,
    lootTable: [
      { item: 'mistResidue', chance: 0.65 },
      { item: 'lumenSac', chance: 0.8 },
    ],
  },
  mireLumen: {
    id: 'mireLumen', name: 'Young Mire Lumen', level: 8, hp: 205, dmg: [12, 18],
    aggressive: false, neutral: true, family: 'mirelumen', model: 'spider', tint: 0x62a887, scale: 0.82,
    lootTable: [
      { item: 'lumenSac', chance: 1.0 },
      { item: 'fenReed', chance: 0.2 },
    ],
  },

  // Amberstep Highlands (levels 8-10)
  windtalonRaptor: {
    id: 'windtalonRaptor', name: 'Windtalon Prowler', level: 8, hp: 215, dmg: [13, 19],
    aggressive: true, aggroRange: 10, family: 'windtalon', model: 'wolf', tint: 0xb17a3e, scale: 1.08,
    lootTable: [
      { item: 'chippedFang', chance: 0.5 },
      { item: 'sunscarRelic', chance: 0.2 },
    ],
  },
  dawnwardGuardian: {
    id: 'dawnwardGuardian', name: 'Dawnward Guardian', level: 9, hp: 260, dmg: [15, 22],
    aggressive: true, aggroRange: 9, family: 'dawnward', model: 'revenant', tint: 0xc78b43, scale: 1.0,
    lootTable: [
      // Main-chain collection is deterministic: three guardians always yield
      // the three charged shards Keeper Aldren needs.
      { item: 'chargedBeaconShard', chance: 1.0 },
      { item: 'sunscarRelic', chance: 0.45 },
    ],
  },
  amberstepBrute: {
    id: 'amberstepBrute', name: 'Amberstep Brute', level: 10, hp: 315, dmg: [18, 25],
    aggressive: true, aggroRange: 9, family: 'amberbrute', model: 'boar', tint: 0xa26832, scale: 1.18,
    lootTable: [
      { item: 'chippedFang', chance: 0.55 },
      { item: 'sunscarRelic', chance: 0.3 },
    ],
  },

  // Sunscar Expanse (levels 10-12)
  sunscarScuttler: {
    id: 'sunscarScuttler', name: 'Sunscar Scuttler', level: 10, hp: 285, dmg: [17, 24],
    aggressive: true, aggroRange: 9, family: 'sunscuttler', model: 'spider', tint: 0xa85f2c, scale: 1.05,
    lootTable: [
      { item: 'sunscarRelic', chance: 0.55 },
      { item: 'burntEmber', chance: 0.25 },
    ],
  },
  sunscarMarauder: {
    id: 'sunscarMarauder', name: 'Sunscar Marauder', level: 12, hp: 370, dmg: [21, 30],
    aggressive: true, aggroRange: 10, family: 'sunmarauder', model: 'gnawrat', tint: 0x8d5531, scale: 1.25,
    lootTable: [
      { item: 'sunscarRelic', chance: 0.7 },
      { item: 'chippedFang', chance: 0.35 },
    ],
  },
  sunscarSentinel: {
    id: 'sunscarSentinel', name: 'Sunscar Sentinel', level: 11, hp: 650, dmg: [24, 34],
    aggressive: true, aggroRange: 11, family: 'sunsentinel', model: 'revenant', tint: 0xd16f2c, scale: 1.5,
    elite: true, respawn: 180,
    lootTable: [
      { item: 'sunscarRelic', chance: 1.0, count: 3 },
      { item: 'sunscarWard', chance: 0.12 },
    ],
  },

  // Gloamfen (levels 12-13)
  fenLumen: {
    id: 'fenLumen', name: 'Fen Lumen', level: 12, hp: 340, dmg: [20, 29],
    aggressive: false, neutral: true, family: 'fenlumen', model: 'spider', tint: 0x4f8f74, scale: 0.95,
    lootTable: [
      { item: 'lumenSac', chance: 1.0 },
      { item: 'fenReed', chance: 0.45 },
    ],
  },
  gloamBogmaw: {
    id: 'gloamBogmaw', name: 'Gloam Bogmaw', level: 13, hp: 420, dmg: [24, 34],
    aggressive: true, aggroRange: 9, family: 'bogmaw', model: 'boar', tint: 0x425b3b, scale: 1.18,
    lootTable: [
      { item: 'fenReed', chance: 0.7 },
      { item: 'lumenSac', chance: 0.35 },
    ],
  },

  // Crownspire (levels 14-15)
  stormHarrier: {
    id: 'stormHarrier', name: 'Storm Harrier', level: 14, hp: 480, dmg: [27, 38],
    aggressive: true, aggroRange: 10, family: 'stormharrier', model: 'wolf', tint: 0x66738d, scale: 1.18,
    lootTable: [
      { item: 'stormglass', chance: 0.65 },
      { item: 'chippedFang', chance: 0.3 },
    ],
  },
  stormboundWarden: {
    id: 'stormboundWarden', name: 'Stormbound Warden', level: 15, hp: 950, dmg: [34, 48],
    aggressive: true, aggroRange: 12, family: 'stormwarden', model: 'revenant', tint: 0x7185b5, scale: 1.7,
    elite: true, respawn: 240,
    lootTable: [
      { item: 'stormglass', chance: 1.0, count: 3 },
      { item: 'crownwatchSeal', chance: 0.25 },
    ],
  },

  // The Descent (level 16). Small aggro radii and isolated spawn cells keep
  // the narrow switchbacks to readable singles and pairs.
  cragpawLookout: {
    id: 'cragpawLookout', name: 'Cragpaw Lookout', level: 16, hp: 520, dmg: [30, 42],
    aggressive: true, aggroRange: 7, family: 'cragpaw', model: 'gnawrat', tint: 0x5a5f6a, scale: 1.2,
    lootTable: [
      { item: 'chippedFang', chance: 0.5 },
      { item: 'burntEmber', chance: 0.35 },
    ],
  },

  // Emberwild / Karhold (levels 17-20)
  emberBoar: {
    id: 'emberBoar', name: 'Ember Boar', level: 17, hp: 590, dmg: [33, 46],
    aggressive: false, neutral: true, family: 'boar', model: 'boar', tint: 0x7c4a32, scale: 1.18,
    lootTable: [
      { item: 'burntEmber', chance: 0.65 },
      { item: 'chippedFang', chance: 0.35 },
    ],
  },
  charredGnoll: {
    id: 'charredGnoll', name: 'Charred Gnoll', level: 18, hp: 690, dmg: [38, 52],
    aggressive: true, aggroRange: 10, family: 'gnoll', model: 'gnawrat', tint: 0x4a3b2e, scale: 1.3,
    lootTable: [
      { item: 'gnollEar', chance: 0.7 },
      { item: 'burntEmber', chance: 0.45 },
      { item: 'valeguardChest', chance: 0.02 },
    ],
  },
  ashSpider: {
    id: 'ashSpider', name: 'Ash Spider', level: 19, hp: 790, dmg: [43, 59],
    aggressive: true, aggroRange: 11, family: 'spider', model: 'spider', tint: 0x3d3d46, scale: 1.18,
    lootTable: [
      { item: 'burntEmber', chance: 0.6 },
      { item: 'ashenCowl', chance: 0.02 },
    ],
  },
  karholdRevenant: {
    id: 'karholdRevenant', name: 'Karhold Revenant', level: 20, hp: 1450, dmg: [52, 70],
    aggressive: true, aggroRange: 12, family: 'revenant', model: 'revenant', tint: 0x8a4a2a, scale: 1.8,
    elite: true, respawn: 300,
    lootTable: [
      { item: 'karholdSignet', chance: 0.6 },
      { item: 'emberwoldBow', chance: 0.4 },
      { item: 'heartOfEmber', chance: 0.05 },
    ],
  },
};

// Spawn ordering is the shared client/server authority for ids. Both sides
// derive every mob id as `${areaIndex}_${i}` from this exact array.
export const SPAWN_AREAS = [
  // Dawnmeadow / Eastvale (1-5)
  { mob: 'youngWolf', zone: 'dawnmeadow', cx: 0, cz: -65, radius: 22, count: 7, minSeparation: 12, wanderRadius: 3, respawn: 20 },
  { mob: 'youngWolf', zone: 'dawnmeadow', cx: 115, cz: -60, radius: 18, count: 4, minSeparation: 12, wanderRadius: 3, respawn: 20 },
  { mob: 'valeWolf', zone: 'dawnmeadow', cx: -65, cz: -115, radius: 27, count: 7, minSeparation: 10, wanderRadius: 3.5, respawn: 25 },
  { mob: 'valeWolf', zone: 'dawnmeadow', cx: 15, cz: -150, radius: 23, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 25 },
  { mob: 'gnawratScavenger', zone: 'dawnmeadow', cx: 145, cz: -205, radius: 22, count: 7, minSeparation: 10, wanderRadius: 3.5, respawn: 25 },
  { mob: 'gnawratScavenger', zone: 'dawnmeadow', cx: 188, cz: -232, radius: 18, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 25 },
  { mob: 'gnawratForager', zone: 'dawnmeadow', cx: 202, cz: -252, radius: 17, count: 4, minSeparation: 10, wanderRadius: 3, respawn: 30 },
  { mob: 'whiskerfang', zone: 'dawnmeadow', cx: 205, cz: -275, radius: 5, count: 1, minSeparation: 0, wanderRadius: 1.5, avoidRoutes: false, respawn: 120 },

  // Mistwood (6-7); clearings stay away from Thalia and Pell.
  { mob: 'mistwoodWolf', zone: 'mistwood', cx: -45, cz: -205, radius: 22, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 30 },
  { mob: 'mistwoodWolf', zone: 'mistwood', cx: -175, cz: -205, radius: 20, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 30 },
  { mob: 'mistStalker', zone: 'mistwood', cx: -55, cz: -305, radius: 24, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 30 },
  { mob: 'mistStalker', zone: 'mistwood', cx: -145, cz: -330, radius: 22, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 30 },

  // Amberstep (8-10)
  { mob: 'windtalonRaptor', zone: 'amberstep', cx: 70, cz: -245, radius: 23, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 32 },
  { mob: 'windtalonRaptor', zone: 'amberstep', cx: 175, cz: -310, radius: 24, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 32 },
  { mob: 'dawnwardGuardian', zone: 'amberstep', cx: 72, cz: -365, radius: 18, count: 4, minSeparation: 10, wanderRadius: 3, respawn: 38 },
  { mob: 'dawnwardGuardian', zone: 'amberstep', cx: 145, cz: -375, radius: 18, count: 4, minSeparation: 10, wanderRadius: 3, respawn: 38 },
  { mob: 'amberstepBrute', zone: 'amberstep', cx: 215, cz: -365, radius: 20, count: 4, minSeparation: 10, wanderRadius: 3.5, respawn: 36 },

  // Sunscar (10-12); the Sentinel has an isolated arena.
  { mob: 'sunscarScuttler', zone: 'sunscar', cx: 165, cz: -440, radius: 23, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 34 },
  { mob: 'sunscarScuttler', zone: 'sunscar', cx: 65, cz: -510, radius: 22, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 34 },
  { mob: 'sunscarMarauder', zone: 'sunscar', cx: 220, cz: -525, radius: 18, count: 4, minSeparation: 10, wanderRadius: 3.5, respawn: 38 },
  { mob: 'sunscarSentinel', zone: 'sunscar', cx: 145, cz: -550, radius: 4, count: 1, minSeparation: 0, wanderRadius: 1.5, avoidRoutes: false, respawn: 180 },

  // Gloamfen (12-13); neutral lumens occupy the entry bank while Bogmaws
  // guard the wider creek clearings in small, well-spaced groups.
  { mob: 'fenLumen', zone: 'gloamfen', cx: -50, cz: -430, radius: 20, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 34 },
  { mob: 'fenLumen', zone: 'gloamfen', cx: -175, cz: -410, radius: 18, count: 4, minSeparation: 10, wanderRadius: 3.5, respawn: 34 },
  { mob: 'gloamBogmaw', zone: 'gloamfen', cx: -170, cz: -465, radius: 24, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 38 },
  { mob: 'gloamBogmaw', zone: 'gloamfen', cx: -45, cz: -550, radius: 24, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 38 },

  // Crownspire (14-15); trash is held well outside the Warden arena.
  { mob: 'stormHarrier', zone: 'crownspire', cx: -105, cz: -605, radius: 23, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 40 },
  { mob: 'stormHarrier', zone: 'crownspire', cx: 100, cz: -610, radius: 25, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 40 },
  { mob: 'stormboundWarden', zone: 'crownspire', cx: 35, cz: -665, radius: 4, count: 1, minSeparation: 0, wanderRadius: 1.5, avoidRoutes: false, respawn: 240 },

  // The Descent — fixed pairs near separate switchback turnouts.
  { mob: 'cragpawLookout', zone: 'descent', cx: -68, cz: -720, radius: 4, count: 2, minSeparation: 3.5, wanderRadius: 1, avoidRoutes: false, respawn: 42 },
  { mob: 'cragpawLookout', zone: 'descent', cx: -20, cz: -745, radius: 4, count: 2, minSeparation: 3.5, wanderRadius: 1, avoidRoutes: false, respawn: 42 },
  { mob: 'cragpawLookout', zone: 'descent', cx: -64, cz: -772, radius: 4, count: 2, minSeparation: 3.5, wanderRadius: 1, avoidRoutes: false, respawn: 42 },

  // Emberwild / Karhold (17-20)
  { mob: 'emberBoar', zone: 'emberwild', cx: -65, cz: -870, radius: 27, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 38 },
  { mob: 'emberBoar', zone: 'emberwild', cx: 100, cz: -875, radius: 25, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 38 },
  { mob: 'charredGnoll', zone: 'emberwild', cx: 135, cz: -930, radius: 25, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 40 },
  { mob: 'charredGnoll', zone: 'emberwild', cx: -120, cz: -935, radius: 24, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 40 },
  { mob: 'ashSpider', zone: 'emberwild', cx: -105, cz: -995, radius: 24, count: 6, minSeparation: 10, wanderRadius: 3.5, respawn: 42 },
  { mob: 'charredGnoll', zone: 'emberwild', cx: 105, cz: -1000, radius: 23, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 40 },
  { mob: 'karholdRevenant', zone: 'emberwild', cx: 0, cz: -1005, radius: 8, count: 1, minSeparation: 0, wanderRadius: 1.5, avoidRoutes: false, respawn: 300 },

  // Appended so all established `${areaIndex}_${i}` ids remain stable. This
  // neutral pocket makes the level-8 Gloamfen-border side quest self-sufficient.
  { mob: 'mireLumen', zone: 'mistwood', cx: -105, cz: -382, radius: 16, count: 5, minSeparation: 10, wanderRadius: 3.5, respawn: 34 },
];
