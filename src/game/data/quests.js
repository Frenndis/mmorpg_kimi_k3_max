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
  loggerMina: { id: 'loggerMina', name: 'Logger Mina', role: 'quest', pos: [120, 0, -150], model: 'vendor' },
  watcherTorvald: { id: 'watcherTorvald', name: 'Watcher Torvald', role: 'quest', pos: [-18, 0, -242], model: 'guard' },
  captainRella: { id: 'captainRella', name: 'Captain Rella', role: 'quest', pos: [0, 0, -310], model: 'guard' },
  scoutVex: { id: 'scoutVex', name: 'Scout Vex', role: 'quest', pos: [-15, 0, -330], model: 'scout' },
};

export const QUESTS = {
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
  lakeShrine: {
    id: 'lakeShrine', name: 'The Shrine in the Lake', level: 3, side: true, after: 'wolfPelts',
    giver: 'sisterAnna',
    turnIn: 'sisterAnna',
    text: 'There is a ring of old stones on the islet in Lake Mira, west past the fields. The Light remembers it, even if we forgot. Cross the stepping stones and stand within the ring. Tell me what you feel.',
    objectives: [{ type: 'explore', pos: [52, -62], radius: 8, count: 1, label: 'Stand within the shrine ring' }],
    rewards: { xp: 320, money: 4, items: ['miraCharm'] },
  },
  chiefWhiskerfang: {
    id: 'chiefWhiskerfang', name: 'Chief Whiskerfang', level: 4,
    giver: 'loggerMina',
    turnIn: 'sisterAnna',
    text: 'The burrow south of here has a heart, and its name is Chief Whiskerfang. End him and the packs scatter. Then take word to Sister Anna at the abbey — she\'ll want to bless that weapon arm of yours.',
    objectives: [{ type: 'kill', mob: 'whiskerfang', count: 1, label: 'Chief Whiskerfang slain' }],
    rewards: { xp: 620, money: 15, chooseOne: ['dawnshireBlade', 'emberStaff', 'abbeyMace', 'dawnreachBow'] },
    next: 'longRoadDown',
  },
  longRoadDown: {
    id: 'longRoadDown', name: 'The Long Road Down', level: 5,
    giver: 'marshalDain',
    turnIn: 'watcherTorvald',
    text: 'You\'ve done more for this plateau than anyone dared hope. The Emberwild below is... changed. Take the north road to the watch post by the falls and report to Watcher Torvald. The descent starts there. Go with the Light.',
    objectives: [{ type: 'talk', npc: 'watcherTorvald', count: 1, label: 'Report to Watcher Torvald' }],
    rewards: { xp: 260, money: 5, items: ['scoutCloak'] },
    next: 'descentAmbush',
  },
  descentAmbush: {
    id: 'descentAmbush', name: 'Ambush on the Switchbacks', level: 6,
    giver: 'watcherTorvald',
    turnIn: 'captainRella',
    text: 'Cragpaw raiders jumped a merchant cart on the middle switchback — you\'ll pass it on the way down. Clear four of them out, then report to Captain Rella at the bottom camp. Watch the drop.',
    objectives: [{ type: 'kill', mob: 'cragpawLookout', count: 4, label: 'Cragpaw Lookout slain' }],
    rewards: { xp: 560, money: 12, items: [] },
    next: 'intoEmberwild',
  },
  intoEmberwild: {
    id: 'intoEmberwild', name: 'Into the Emberwild', level: 6,
    giver: 'captainRella',
    text: 'Karhold Keep fell in a single night of fire. Scout Vex watches it from the ridge. Find her, then lay eyes on the keep itself — and come back breathing.',
    objectives: [
      { type: 'talk', npc: 'scoutVex', count: 1, label: 'Find Scout Vex' },
      { type: 'explore', pos: [0, -470], radius: 25, count: 1, label: 'Scout Karhold Keep' },
    ],
    rewards: { xp: 900, money: 25, items: ['healthPotion', 'manaPotion'] },
    next: 'embersOnTheRoad',
  },
  embersOnTheRoad: {
    id: 'embersOnTheRoad', name: 'Embers on the Road', level: 7,
    giver: 'captainRella',
    text: 'The boars look harmless until they root through a living fire. Cull six along the ash road. Choose the fight, control the pull, and leave the road safe for the next traveler.',
    objectives: [{ type: 'kill', mob: 'emberBoar', count: 6, label: 'Ember Boar slain' }],
    rewards: { xp: 1200, money: 18, items: [] },
    next: 'breakTheWarband',
  },
  breakTheWarband: {
    id: 'breakTheWarband', name: 'Break the Warband', level: 7,
    giver: 'captainRella',
    turnIn: 'scoutVex',
    text: 'The Charred Gnolls own the eastern rise and signal Karhold with smoke. Break six of them, then report to Scout Vex. She will know whether their silence bought us a road or a trap.',
    objectives: [{ type: 'kill', mob: 'charredGnoll', count: 6, label: 'Charred Gnoll slain' }],
    rewards: { xp: 1800, money: 24, items: [] },
    next: 'silkenAsh',
  },
  silkenAsh: {
    id: 'silkenAsh', name: 'Silken Ash', level: 8,
    giver: 'scoutVex',
    text: 'Ash Spiders web the western hollow. Their silk catches sparks until the whole ground burns at once. Clear six before we lose our retreat to a wall of flame.',
    objectives: [{ type: 'kill', mob: 'ashSpider', count: 6, label: 'Ash Spider slain' }],
    rewards: { xp: 2700, money: 32, items: ['valeguardChest'] },
    next: 'fallOfKarhold',
  },
  fallOfKarhold: {
    id: 'fallOfKarhold', name: 'The Fall of Karhold', level: 9,
    giver: 'scoutVex',
    turnIn: 'captainRella',
    text: 'The Revenant in Karhold is the will holding every ember awake. Enter the keep, end it, and carry its signet back to Captain Rella. Let the descent behind you become a road forward.',
    objectives: [{ type: 'kill', mob: 'karholdRevenant', count: 1, label: 'Karhold Revenant slain' }],
    rewards: { xp: 4200, money: 60, items: ['karholdSignet'] },
  },
};

// Chain order — side quests are listed but never act as prerequisites.
export const QUEST_ORDER = [
  'threatWithin', 'wolfPelts', 'loggersPlight', 'gnawratCamp', 'lakeShrine',
  'chiefWhiskerfang', 'longRoadDown', 'descentAmbush', 'intoEmberwild',
  'embersOnTheRoad', 'breakTheWarband', 'silkenAsh', 'fallOfKarhold',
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
