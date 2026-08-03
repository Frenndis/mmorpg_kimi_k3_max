// Quest definitions. Types: kill, collect, talk, explore.
// Objectives reference mob ids / item ids / npc ids / world positions.

export const NPCS = {
  marshalDain: { id: 'marshalDain', name: 'Marshal Dain', role: 'quest', pos: [4, 0, 8], model: 'guard' },
  sisterAnna: { id: 'sisterAnna', name: 'Sister Anna', role: 'quest', pos: [-6, 0, 6], model: 'priest' },
  vendorBram: { id: 'vendorBram', name: 'Bram Goodbarrel', role: 'vendor', pos: [12, 0, 2], model: 'vendor' },
  trainerCedric: { id: 'trainerCedric', name: 'Cedric the Trainer', role: 'trainer', pos: [-12, 0, 2], model: 'guard' },
  innkeeperMae: { id: 'innkeeperMae', name: 'Innkeeper Mae', role: 'innkeeper', pos: [0, 0, -4], model: 'innkeeper' },
  captainRella: { id: 'captainRella', name: 'Captain Rella', role: 'quest', pos: [0, 0, -238], model: 'guard' },
  scoutVex: { id: 'scoutVex', name: 'Scout Vex', role: 'quest', pos: [-12, 0, -300], model: 'scout' },
};

export const QUESTS = {
  threatWithin: {
    id: 'threatWithin', name: 'A Threat Within', level: 1,
    giver: 'marshalDain',
    text: 'Wolves press in on the abbey from the hills. Thin the young wolves to the north — four should do. Show me Dawnshire can still defend itself.',
    objectives: [{ type: 'kill', mob: 'youngWolf', count: 4, label: 'Young Wolf slain' }],
    rewards: { xp: 120, money: 3, items: [] },
    next: 'wolfPelts',
  },
  wolfPelts: {
    id: 'wolfPelts', name: 'Wolf Pelts for the Abbey', level: 2,
    giver: 'marshalDain',
    text: 'The sisters need pelts to line winter cloaks. Vale wolves to the northwest carry the thickest coats. Bring me six pelts.',
    objectives: [{ type: 'collect', item: 'wolfPelt', count: 6, label: 'Vale Wolf Pelt' }],
    rewards: { xp: 200, money: 6, items: ['paddedVest'] },
    next: 'gnawratProblem',
  },
  gnawratProblem: {
    id: 'gnawratProblem', name: 'The Gnawrat Problem', level: 3,
    giver: 'sisterAnna',
    text: 'Gnawrats nest in the eastern burrows and steal our grain. Sister Anna begs you: drive them back. Slay six scavengers.',
    objectives: [{ type: 'kill', mob: 'gnawratScavenger', count: 6, label: 'Gnawrat Scavenger slain' }],
    rewards: { xp: 320, money: 10, items: [] },
    next: 'chiefWhiskerfang',
  },
  chiefWhiskerfang: {
    id: 'chiefWhiskerfang', name: 'Chief Whiskerfang', level: 4,
    giver: 'sisterAnna',
    text: 'The burrow\'s heart beats with a name: Chief Whiskerfang. End him, and the vale breathes again. He waits at the bottom of the eastern burrow.',
    objectives: [{ type: 'kill', mob: 'whiskerfang', count: 1, label: 'Chief Whiskerfang slain' }],
    rewards: { xp: 500, money: 15, chooseOne: ['dawnshireBlade', 'emberStaff', 'abbeyMace'] },
    next: 'reportToGate',
  },
  reportToGate: {
    id: 'reportToGate', name: 'Report to the Gate', level: 5,
    giver: 'marshalDain',
    turnIn: 'captainRella',
    text: 'You have done more than anyone dared hope. Take these sealed orders to Captain Rella at the North Gate. The Emberwild beyond is... changed. Go with the Light.',
    objectives: [{ type: 'talk', npc: 'captainRella', count: 1, label: 'Deliver orders to Captain Rella' }],
    rewards: { xp: 250, money: 5, items: ['scoutCloak'] },
    grantsItem: 'gateOrders',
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
    rewards: { xp: 800, money: 25, items: ['healthPotion', 'manaPotion'] },
  },
};

export const QUEST_ORDER = ['threatWithin', 'wolfPelts', 'gnawratProblem', 'chiefWhiskerfang', 'reportToGate', 'intoEmberwild'];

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
    const idx = QUEST_ORDER.indexOf(qid);
    const prevDone = idx === 0 || questState[QUEST_ORDER[idx - 1]]?.status === 'completed';
    if (!prevDone) continue;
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
