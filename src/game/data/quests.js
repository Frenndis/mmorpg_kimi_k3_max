// Quest definitions. Types: kill, collect, talk, explore.
// Chain order matters: each non-side quest requires the previous non-side
// quest completed. Side quests only need their `after` quest done and never
// block the chain. `turnIn` (optional) is the NPC who accepts completion.

export const NPCS = {
  marshalDain: { id: 'marshalDain', name: 'Marshal Dain', role: 'quest', pos: [4, 0, 8], model: 'guard' },
  sisterAnna: { id: 'sisterAnna', name: 'Sister Anna', role: 'quest', pos: [-19, 0, -21], model: 'priest' },
  vendorBram: { id: 'vendorBram', name: 'Bram Goodbarrel', role: 'vendor', pos: [12, 0, 2], model: 'vendor' },
  trainerCedric: { id: 'trainerCedric', name: 'Cedric the Trainer', role: 'trainer', pos: [-12, 0, 2], model: 'guard' },
  innkeeperMae: { id: 'innkeeperMae', name: 'Innkeeper Mae', role: 'innkeeper', pos: [15, 0, -6], model: 'innkeeper' },
  loggerMina: { id: 'loggerMina', name: 'Logger Mina', role: 'quest', pos: [165, 0, -220], model: 'vendor' },
  guideElowen: { id: 'guideElowen', name: 'Guide Elowen', role: 'quest', pos: [45, 0, -155], model: 'ranger' },
  rangerThalia: { id: 'rangerThalia', name: 'Ranger Thalia', role: 'quest', pos: [-115, 0, -255], model: 'ranger' },
  keeperAldren: { id: 'keeperAldren', name: 'Keeper Aldren', role: 'quest', pos: [105, 0, -345], model: 'priest' },
  archivistOrin: { id: 'archivistOrin', name: 'Archivist Orin', role: 'quest', pos: [90, 0, -440], model: 'priest' },
  fenwardenNara: { id: 'fenwardenNara', name: 'Fenwarden Nara', role: 'quest', pos: [-105, 0, -500], model: 'ranger' },
  crownCaptain: { id: 'crownCaptain', name: 'Captain Aster', role: 'quest', pos: [-20, 0, -650], model: 'guard' },
  watcherTorvald: { id: 'watcherTorvald', name: 'Watcher Torvald', role: 'quest', pos: [-18, 0, -680], model: 'guard' },
  captainRella: { id: 'captainRella', name: 'Captain Rella', role: 'quest', pos: [0, 0, -835], model: 'guard' },
  scoutVex: { id: 'scoutVex', name: 'Scout Vex', role: 'quest', pos: [60, 0, -920], model: 'scout' },

  // Exploration NPCs deliberately sit outside the primary road corridor.
  cartographerPell: { id: 'cartographerPell', name: 'Cartographer Pell', role: 'quest', pos: [-190, 0, -285], model: 'vendor' },
  herbalistCora: { id: 'herbalistCora', name: 'Herbalist Cora', role: 'quest', pos: [-95, 0, -395], model: 'priest' },
  scoutIlyra: { id: 'scoutIlyra', name: 'Scout Ilyra', role: 'quest', pos: [-155, 0, -520], model: 'scout' },
};

export const QUESTS = {
  // The established Dawnshire opening remains intact through Whiskerfang.
  threatWithin: {
    id: 'threatWithin', name: 'A Threat Within', level: 1,
    giver: 'marshalDain',
    text: 'Wolves press in on the abbey from the plateau fields. Thin the young wolves to the north — four should do. Show me Dawnshire can still defend itself.',
    objectives: [{ type: 'kill', mob: 'youngWolf', count: 4, label: 'Young Wolf slain' }],
    rewards: { xp: 140, money: 3, items: [] },
    next: 'wolfPelts',
  },
  wolfPelts: {
    id: 'wolfPelts', name: 'Wolf Pelts for the Abbey', level: 2,
    giver: 'marshalDain',
    text: 'The sisters need pelts to line winter cloaks. Vale wolves to the northwest carry the thickest coats. Bring me six pelts.',
    objectives: [{ type: 'collect', item: 'wolfPelt', count: 6, label: 'Vale Wolf Pelt' }],
    rewards: { xp: 260, money: 6, items: ['paddedVest'] },
    next: 'loggersPlight',
  },
  loggersPlight: {
    id: 'loggersPlight', name: 'The Logger\'s Plight', level: 3,
    giver: 'marshalDain',
    turnIn: 'loggerMina',
    text: 'Logger Mina\'s crew at Eastvale camp hasn\'t been heard from in days. Follow the east road past the creek and check on her. The plateau is safe, they said. Ha.',
    objectives: [{ type: 'talk', npc: 'loggerMina', count: 1, label: 'Check on Logger Mina' }],
    rewards: { xp: 150, money: 0, items: [] },
    next: 'gnawratCamp',
  },
  gnawratCamp: {
    id: 'gnawratCamp', name: 'Gnawrats in the Log Piles', level: 3,
    giver: 'loggerMina',
    text: 'Gnawrats nest in my log piles and gnaw the good timber. Six fewer of them and Eastvale works again. They\'re all over the east field.',
    objectives: [{ type: 'kill', mob: 'gnawratScavenger', count: 6, label: 'Gnawrat Scavenger slain' }],
    rewards: { xp: 420, money: 10, items: [] },
    next: 'chiefWhiskerfang',
  },
  chiefWhiskerfang: {
    id: 'chiefWhiskerfang', name: 'Chief Whiskerfang', level: 4,
    giver: 'loggerMina',
    turnIn: 'sisterAnna',
    text: 'The burrow south of here has a heart, and its name is Chief Whiskerfang. End him and the packs scatter. Then take word to Sister Anna at the abbey — she\'ll want to bless that weapon arm of yours.',
    objectives: [{ type: 'kill', mob: 'whiskerfang', count: 1, label: 'Chief Whiskerfang slain' }],
    rewards: { xp: 620, money: 15, chooseOne: ['dawnshireBlade', 'emberStaff', 'abbeyMace', 'dawnreachBow'] },
    next: 'mirasWarning',
  },

  // The Broken Dawnward: reconnect the plateau one landmark at a time.
  mirasWarning: {
    id: 'mirasWarning', name: 'Mira\'s Warning', level: 5,
    giver: 'sisterAnna',
    turnIn: 'guideElowen',
    text: 'Lake Mira has gone still, and the Dawnward stones reflected in it are dark. Inspect the lake shrine, then find Guide Elowen where the abbey road meets Mistwood.',
    objectives: [
      { type: 'explore', pos: [80, -110], radius: 12, count: 1, label: 'Inspect Lake Mira' },
      { type: 'talk', npc: 'guideElowen', count: 1, label: 'Report to Guide Elowen' },
    ],
    rewards: { xp: 600, money: 10, items: [] },
    next: 'mistwoodTrail',
  },
  mistwoodTrail: {
    id: 'mistwoodTrail', name: 'The Mistwood Trail', level: 6,
    giver: 'guideElowen',
    turnIn: 'rangerThalia',
    text: 'The western creek still marks the safe path, but the pines swallow every lesser trail. Follow it to Ranger Thalia\'s grove and carry her my warning.',
    objectives: [{ type: 'talk', npc: 'rangerThalia', count: 1, label: 'Reach Ranger Thalia\'s grove' }],
    rewards: { xp: 1300, money: 12, items: [] },
    next: 'rootsInMist',
  },
  rootsInMist: {
    id: 'rootsInMist', name: 'Roots in the Mist', level: 7,
    giver: 'rangerThalia',
    text: 'Mist Stalkers have been driven down from the shelves and now den beside the creek. Clear six before they cut the grove off from Dawnshire.',
    objectives: [{ type: 'kill', mob: 'mistStalker', count: 6, label: 'Mist Stalker slain' }],
    rewards: { xp: 1600, money: 18, items: [] },
    next: 'amberstepSignal',
  },
  amberstepSignal: {
    id: 'amberstepSignal', name: 'The Amberstep Signal', level: 7,
    giver: 'rangerThalia',
    turnIn: 'keeperAldren',
    text: 'The eastern beacon should answer any signal from Mistwood. Climb the Amberstep terraces and find Keeper Aldren at the dark brazier.',
    objectives: [
      { type: 'explore', pos: [105, -345], radius: 12, count: 1, label: 'Climb to the Amberstep beacon' },
      { type: 'talk', npc: 'keeperAldren', count: 1, label: 'Speak with Keeper Aldren' },
    ],
    rewards: { xp: 1300, money: 20, items: [] },
    next: 'talonsOnRise',
  },
  talonsOnRise: {
    id: 'talonsOnRise', name: 'Talons on the Rise', level: 8,
    giver: 'keeperAldren',
    text: 'Windtalon prowlers stalk the terraces whenever the beacon begins to hum. Drive them from the high road so I can reach the outer focusing stones.',
    objectives: [{ type: 'kill', mob: 'windtalonRaptor', count: 6, label: 'Windtalon Prowler slain' }],
    rewards: { xp: 2200, money: 26, items: [] },
    next: 'shardsOfBeacon',
  },
  shardsOfBeacon: {
    id: 'shardsOfBeacon', name: 'Shards of the Beacon', level: 9,
    giver: 'keeperAldren',
    text: 'The old guardians carry the charged pieces of the Dawnward lens in their stone cores. Recover three shards and I can relight Amberstep.',
    objectives: [{ type: 'collect', item: 'chargedBeaconShard', count: 3, label: 'Charged Beacon Shard' }],
    rewards: {
      xp: 2800,
      money: 34,
      chooseOne: ['amberstepBlade', 'amberstepStaff', 'amberstepMace', 'amberstepBow'],
    },
    next: 'roadToSunscar',
  },
  roadToSunscar: {
    id: 'roadToSunscar', name: 'Road to Sunscar', level: 10,
    giver: 'keeperAldren',
    turnIn: 'archivistOrin',
    text: 'Amberstep burns again, but the next light is hidden among the Sunscar ruins. Take the southeast shelf road and find Archivist Orin\'s survey camp.',
    objectives: [{ type: 'talk', npc: 'archivistOrin', count: 1, label: 'Find Archivist Orin' }],
    rewards: { xp: 2200, money: 28, items: [] },
    next: 'echoesOfSunscar',
  },
  echoesOfSunscar: {
    id: 'echoesOfSunscar', name: 'Echoes of Sunscar', level: 10,
    giver: 'archivistOrin',
    text: 'Three Dawnward stations line the old ravines. Visit each ruin from the upper shelves; the broken gullies are paths, not shortcuts.',
    objectives: [
      { type: 'explore', pos: [65, -470], radius: 12, count: 1, label: 'Survey the western ruin' },
      { type: 'explore', pos: [175, -495], radius: 12, count: 1, label: 'Survey the eastern ruin' },
      { type: 'explore', pos: [105, -545], radius: 12, count: 1, label: 'Survey the lower ruin' },
    ],
    rewards: { xp: 3000, money: 36, items: [] },
    next: 'sentinelBelow',
  },
  sentinelBelow: {
    id: 'sentinelBelow', name: 'The Sentinel Below', level: 11,
    giver: 'archivistOrin',
    text: 'The survey woke something below the last monolith. Descend into its open arena and silence the Sunscar Sentinel before it tears the beacon roots apart.',
    objectives: [{ type: 'kill', mob: 'sunscarSentinel', count: 1, label: 'Sunscar Sentinel defeated' }],
    rewards: { xp: 3800, money: 48, items: ['sunscarWard'] },
    next: 'gloamward',
  },
  gloamward: {
    id: 'gloamward', name: 'Gloamward', level: 12,
    giver: 'archivistOrin',
    turnIn: 'fenwardenNara',
    text: 'Sunscar\'s stones point west beneath the ridge. Cross the raised banks of Gloamfen and bring this rubbing to Fenwarden Nara.',
    objectives: [{ type: 'talk', npc: 'fenwardenNara', count: 1, label: 'Reach Fenwarden Nara' }],
    rewards: { xp: 3200, money: 42, items: [] },
    next: 'lightsInFen',
  },
  lightsInFen: {
    id: 'lightsInFen', name: 'Lights in the Fen', level: 12,
    giver: 'fenwardenNara',
    text: 'Bogmaws choke the creek where it widens around the fen islands. Clear six from the waterway and the Dawnward current can reach Crownspire.',
    objectives: [{ type: 'kill', mob: 'gloamBogmaw', count: 6, label: 'Gloam Bogmaw slain' }],
    rewards: { xp: 5000, money: 58, items: ['gloamguardCoat'] },
    next: 'crownwardBound',
  },
  crownwardBound: {
    id: 'crownwardBound', name: 'Crownward Bound', level: 13,
    giver: 'fenwardenNara',
    turnIn: 'crownCaptain',
    text: 'The final road climbs beside the falls. Follow its switchbacks out of the basin and report to Captain Aster at Crownwatch.',
    objectives: [{ type: 'talk', npc: 'crownCaptain', count: 1, label: 'Reach Crownwatch' }],
    rewards: { xp: 4000, money: 54, items: [] },
    next: 'stormAtCrownwatch',
  },
  stormAtCrownwatch: {
    id: 'stormAtCrownwatch', name: 'Storm at Crownwatch', level: 14,
    giver: 'crownCaptain',
    text: 'Storm Harriers hunt in packs on both approaches. Break their hold around the tower before we challenge the thing nesting in the final signal.',
    objectives: [{ type: 'kill', mob: 'stormHarrier', count: 6, label: 'Storm Harrier slain' }],
    rewards: { xp: 7000, money: 72, items: [] },
    next: 'wardenOfPeak',
  },
  wardenOfPeak: {
    id: 'wardenOfPeak', name: 'Warden of the Peak', level: 15,
    giver: 'crownCaptain',
    text: 'The Stormbound Warden is caging the last Dawnward flame. Face it in the crown arena and free the signal. Then the scouts can finally use the descent.',
    objectives: [{ type: 'kill', mob: 'stormboundWarden', count: 1, label: 'Stormbound Warden defeated' }],
    rewards: {
      xp: 9000,
      money: 100,
      chooseOne: ['stormforgedBlade', 'stormforgedStaff', 'stormforgedMace', 'stormforgedBow'],
    },
    next: 'longRoadDown',
  },
  longRoadDown: {
    id: 'longRoadDown', name: 'The Long Road Down', level: 15,
    giver: 'crownCaptain',
    turnIn: 'watcherTorvald',
    text: 'Crownwatch shines again. Report to Watcher Torvald at the head of the switchbacks; he will open the road into the Emberwild below.',
    objectives: [{ type: 'talk', npc: 'watcherTorvald', count: 1, label: 'Report to Watcher Torvald' }],
    rewards: { xp: 3000, money: 70, items: ['scoutCloak'] },
    next: 'descentAmbush',
  },

  // Optional discoveries. Their `after` gates reveal them near the relevant route
  // without ever inserting them into the main-chain prerequisite calculation.
  lakeShrine: {
    id: 'lakeShrine', name: 'The Shrine in the Lake', level: 4, side: true, after: 'wolfPelts',
    giver: 'sisterAnna',
    turnIn: 'sisterAnna',
    text: 'There is a ring of old stones on the islet in Lake Mira, west past the fields. The Light remembers it, even if we forgot. Cross the stepping stones and stand within the ring. Tell me what you feel.',
    objectives: [{ type: 'explore', pos: [80, -110], radius: 8, count: 1, label: 'Stand within the shrine ring' }],
    rewards: { xp: 320, money: 4, items: ['miraCharm'] },
  },
  mapFromAbove: {
    id: 'mapFromAbove', name: 'A Map from Above', level: 6, side: true, after: 'mistwoodTrail',
    giver: 'cartographerPell',
    text: 'The mist makes every map lie from the forest floor. Reach the bare western ledge beyond my perch, take in the creek and both ridges, then bring the sightline back to me.',
    objectives: [{ type: 'explore', pos: [-220, -315], radius: 10, count: 1, label: 'Survey the western vista' }],
    rewards: { xp: 650, money: 12, items: [] },
  },
  mirebloomRemedy: {
    id: 'mirebloomRemedy', name: 'Mirebloom Remedy', level: 8, side: true, after: 'amberstepSignal',
    giver: 'herbalistCora',
    text: 'Lumen creatures along the bogward forest edge carry the glow that keeps mirebloom alive. Bring me four intact lumen sacs for the wounded rangers.',
    objectives: [{ type: 'collect', item: 'lumenSac', count: 4, label: 'Lumen Sac' }],
    rewards: { xp: 800, money: 18, items: ['healthPotion'] },
  },
  stonesThatRemember: {
    id: 'stonesThatRemember', name: 'Stones That Remember', level: 10, side: true, after: 'roadToSunscar',
    giver: 'archivistOrin',
    text: 'The main stations carried warning fire, but three older monoliths kept the plateau\'s memory. Find their faces beyond the survey route.',
    objectives: [
      { type: 'explore', pos: [205, -430], radius: 9, count: 1, label: 'Read the wind-cut monolith' },
      { type: 'explore', pos: [215, -520], radius: 9, count: 1, label: 'Read the ravine monolith' },
      { type: 'explore', pos: [55, -570], radius: 9, count: 1, label: 'Read the ridge monolith' },
    ],
    rewards: { xp: 1200, money: 24, items: [] },
  },
  lostPatrol: {
    id: 'lostPatrol', name: 'The Lost Patrol', level: 12, side: true, after: 'gloamward',
    giver: 'fenwardenNara',
    turnIn: 'fenwardenNara',
    text: 'Ilyra\'s patrol missed the last bell. Search the raised western islands; the deep channels are not a road, no matter how calm the water looks.',
    objectives: [{ type: 'talk', npc: 'scoutIlyra', count: 1, label: 'Find Scout Ilyra' }],
    rewards: { xp: 1400, money: 30, items: [] },
  },
  crownsView: {
    id: 'crownsView', name: 'The Crown\'s View', level: 14, side: true, after: 'crownwardBound',
    giver: 'crownCaptain',
    text: 'The eastern overlook shows every light we have restored—and the Emberwild waiting below. See it once before the storm closes in.',
    objectives: [{ type: 'explore', pos: [150, -630], radius: 10, count: 1, label: 'Discover the eastern Crownspire overlook' }],
    rewards: { xp: 1800, money: 38, items: [] },
  },

  // The existing descent and Emberwild campaign now follows the level-15
  // plateau finale and closes the prototype around level 20.
  descentAmbush: {
    id: 'descentAmbush', name: 'Ambush on the Switchbacks', level: 16,
    giver: 'watcherTorvald',
    turnIn: 'captainRella',
    text: 'Cragpaw raiders jumped a merchant cart on the middle switchback. Clear four of them out, then report to Captain Rella at the staging camp below. Watch the drop.',
    objectives: [{ type: 'kill', mob: 'cragpawLookout', count: 4, label: 'Cragpaw Lookout slain' }],
    rewards: { xp: 9000, money: 90, items: [] },
    next: 'intoEmberwild',
  },
  intoEmberwild: {
    id: 'intoEmberwild', name: 'Into the Emberwild', level: 17,
    giver: 'captainRella',
    text: 'Karhold Keep fell in a single night of fire. Scout Vex watches it from the ridge. Find her, then lay eyes on the keep itself—and come back breathing.',
    objectives: [
      { type: 'talk', npc: 'scoutVex', count: 1, label: 'Find Scout Vex' },
      { type: 'explore', pos: [0, -985], radius: 25, count: 1, label: 'Scout Karhold Keep' },
    ],
    rewards: { xp: 9000, money: 100, items: ['greaterHealthPotion', 'greaterManaPotion'] },
    next: 'embersOnTheRoad',
  },
  embersOnTheRoad: {
    id: 'embersOnTheRoad', name: 'Embers on the Road', level: 17,
    giver: 'captainRella',
    text: 'The boars look harmless until they root through a living fire. Cull six along the ash road. Choose the fight, control the pull, and leave the road safe for the next traveler.',
    objectives: [{ type: 'kill', mob: 'emberBoar', count: 6, label: 'Ember Boar slain' }],
    rewards: { xp: 9500, money: 115, items: [] },
    next: 'breakTheWarband',
  },
  breakTheWarband: {
    id: 'breakTheWarband', name: 'Break the Warband', level: 18,
    giver: 'captainRella',
    turnIn: 'scoutVex',
    text: 'The Charred Gnolls own the eastern rise and signal Karhold with smoke. Break six of them, then report to Scout Vex. She will know whether their silence bought us a road or a trap.',
    objectives: [{ type: 'kill', mob: 'charredGnoll', count: 6, label: 'Charred Gnoll slain' }],
    rewards: { xp: 10500, money: 130, items: [] },
    next: 'silkenAsh',
  },
  silkenAsh: {
    id: 'silkenAsh', name: 'Silken Ash', level: 19,
    giver: 'scoutVex',
    text: 'Ash Spiders web the western hollow. Their silk catches sparks until the whole ground burns at once. Clear six before we lose our retreat to a wall of flame.',
    objectives: [{ type: 'kill', mob: 'ashSpider', count: 6, label: 'Ash Spider slain' }],
    rewards: { xp: 12000, money: 150, items: ['valeguardChest'] },
    next: 'fallOfKarhold',
  },
  fallOfKarhold: {
    id: 'fallOfKarhold', name: 'The Fall of Karhold', level: 20,
    giver: 'scoutVex',
    turnIn: 'captainRella',
    text: 'The Revenant in Karhold is the will holding every ember awake. Enter the keep, end it, and carry its signet back to Captain Rella. Let the descent behind you become a road forward.',
    objectives: [{ type: 'kill', mob: 'karholdRevenant', count: 1, label: 'Karhold Revenant slain' }],
    rewards: { xp: 14500, money: 240, items: ['karholdSignet'] },
  },
};

// Side quests are interleaved near their unlock point for predictable NPC
// marker ordering, but are filtered out of all main-chain prerequisite checks.
export const QUEST_ORDER = [
  'threatWithin', 'wolfPelts', 'lakeShrine', 'loggersPlight', 'gnawratCamp',
  'chiefWhiskerfang', 'mirasWarning', 'mistwoodTrail', 'mapFromAbove',
  'rootsInMist', 'amberstepSignal', 'mirebloomRemedy', 'talonsOnRise',
  'shardsOfBeacon', 'roadToSunscar', 'stonesThatRemember', 'echoesOfSunscar',
  'sentinelBelow', 'gloamward', 'lostPatrol', 'lightsInFen', 'crownwardBound',
  'crownsView', 'stormAtCrownwatch', 'wardenOfPeak', 'longRoadDown',
  'descentAmbush', 'intoEmberwild', 'embersOnTheRoad', 'breakTheWarband',
  'silkenAsh', 'fallOfKarhold',
];

function prevMainQuestDone(qid, questState) {
  const mains = QUEST_ORDER.filter((id) => !QUESTS[id].side);
  const idx = mains.indexOf(qid);
  if (idx === -1) return true;
  if (idx === 0) return true;
  return questState[mains[idx - 1]]?.status === 'completed';
}

// Which quests an NPC offers/accepts depends on chain progress.
// phase: 'available' | 'complete' | 'locked' (level too low)
export function questsForNpc(npcId, questState, playerLevel = 1) {
  const out = [];
  for (const qid of QUEST_ORDER) {
    const q = QUESTS[qid];
    const st = questState[qid];
    // Turn-in happens at the turn-in NPC (defaults to giver).
    const turnNpc = q.turnIn || q.giver;
    if (turnNpc === npcId && st?.status === 'active' && isQuestComplete(st, q)) {
      out.push({ quest: q, phase: 'complete' });
      continue;
    }
    // New quests come from the giver.
    if (q.giver !== npcId || (st && st.status !== 'available')) continue;
    const prereqDone = q.side
      ? questState[q.after]?.status === 'completed'
      : prevMainQuestDone(qid, questState);
    if (!prereqDone) continue;
    out.push({ quest: q, phase: playerLevel + 1 >= q.level ? 'available' : 'locked' });
  }
  return out;
}

export function isQuestComplete(state, quest) {
  return quest.objectives.every((o, i) => (state.progress[i] || 0) >= o.count);
}

export function freshQuestState(qid) {
  return { status: 'active', progress: QUESTS[qid].objectives.map(() => 0) };
}
