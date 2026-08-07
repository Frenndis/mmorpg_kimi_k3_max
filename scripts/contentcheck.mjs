// Static content-contract validation. This catches broken data references before
// the slower browser campaign test boots the renderer and multiplayer realm.
import { NPCS, QUESTS, QUEST_ORDER } from '../src/game/data/quests.js';
import { MOBS, SPAWN_AREAS } from '../src/game/data/mobs.js';
import { ITEM_TEMPLATES } from '../src/game/data/items.js';

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const finitePoint = (value, length = 2) => Array.isArray(value) && value.length >= length && value.slice(0, length).every(Number.isFinite);

// Spawn ordering is part of the multiplayer contract: changing this snapshot
// changes `${areaIndex}_${i}` ids even when the mob templates are untouched.
const expectedSpawnLayout = [
  'youngWolf:7', 'youngWolf:4', 'valeWolf:7', 'valeWolf:6',
  'gnawratScavenger:7', 'gnawratScavenger:5', 'gnawratForager:4', 'whiskerfang:1',
  'mistwoodWolf:5', 'mistwoodWolf:5', 'mistStalker:6', 'mistStalker:5',
  'windtalonRaptor:6', 'windtalonRaptor:6', 'dawnwardGuardian:4', 'dawnwardGuardian:4', 'amberstepBrute:4',
  'sunscarScuttler:6', 'sunscarScuttler:5', 'sunscarMarauder:4', 'sunscarSentinel:1',
  'fenLumen:5', 'fenLumen:4', 'gloamBogmaw:5', 'gloamBogmaw:5',
  'stormHarrier:5', 'stormHarrier:6', 'stormboundWarden:1',
  'cragpawLookout:2', 'cragpawLookout:2', 'cragpawLookout:2',
  'emberBoar:6', 'emberBoar:6', 'charredGnoll:6', 'charredGnoll:6', 'ashSpider:6',
  'charredGnoll:5', 'karholdRevenant:1', 'mireLumen:5',
];

check(new Set(QUEST_ORDER).size === QUEST_ORDER.length, 'QUEST_ORDER contains duplicate ids');
check(QUEST_ORDER.length === Object.keys(QUESTS).length, 'QUEST_ORDER must list every quest exactly once');
for (const id of Object.keys(QUESTS)) check(QUEST_ORDER.includes(id), `quest ${id} is missing from QUEST_ORDER`);

const spawnedMobIds = new Set(SPAWN_AREAS.map((area) => area.mob));
check(
  SPAWN_AREAS.map((area) => `${area.mob}:${area.count}`).join('|') === expectedSpawnLayout.join('|'),
  'SPAWN_AREAS order/count contract changed; mob ids would no longer be stable',
);
const mainLevels = [];
let plateauQuestXp = 0;
let beforeDescent = true;

for (const qid of QUEST_ORDER) {
  const q = QUESTS[qid];
  check(q?.id === qid, `quest key/id mismatch for ${qid}`);
  check(Number.isFinite(q?.level) && q.level >= 1, `quest ${qid} has an invalid level`);
  check(!!NPCS[q?.giver], `quest ${qid} references missing giver ${q?.giver}`);
  check(!!NPCS[q?.turnIn || q?.giver], `quest ${qid} references missing turn-in ${q?.turnIn}`);
  check(Array.isArray(q?.objectives) && q.objectives.length > 0, `quest ${qid} has no objectives`);

  if (q.side) {
    check(!!QUESTS[q.after], `side quest ${qid} references missing prerequisite ${q.after}`);
  } else {
    mainLevels.push(q.level);
    if (beforeDescent) plateauQuestXp += q.rewards?.xp || 0;
    if (qid === 'longRoadDown') beforeDescent = false;
  }

  for (const [index, objective] of (q.objectives || []).entries()) {
    const prefix = `${qid} objective ${index + 1}`;
    check(Number.isFinite(objective.count) && objective.count > 0, `${prefix} has invalid count`);
    check(typeof objective.label === 'string' && objective.label.length > 0, `${prefix} has no label`);
    if (objective.type === 'kill') {
      check(!!MOBS[objective.mob], `${prefix} references missing mob ${objective.mob}`);
      check(spawnedMobIds.has(objective.mob), `${prefix} mob ${objective.mob} has no spawn area`);
      check((MOBS[objective.mob]?.level || Infinity) <= q.level + 1, `${prefix} requires level-${MOBS[objective.mob]?.level} mobs for a level-${q.level} quest`);
    } else if (objective.type === 'collect') {
      check(!!ITEM_TEMPLATES[objective.item], `${prefix} references missing item ${objective.item}`);
      const droppers = Object.values(MOBS).filter((mob) => mob.lootTable?.some((drop) => drop.item === objective.item));
      check(droppers.some((mob) => spawnedMobIds.has(mob.id)), `${prefix} item ${objective.item} has no spawned drop source`);
      check(droppers.some((mob) => spawnedMobIds.has(mob.id) && mob.level <= q.level + 1), `${prefix} item ${objective.item} has no level-appropriate drop source`);
    } else if (objective.type === 'talk') {
      check(!!NPCS[objective.npc], `${prefix} references missing NPC ${objective.npc}`);
    } else if (objective.type === 'explore') {
      check(finitePoint(objective.pos), `${prefix} has an invalid explore position`);
      check(Number.isFinite(objective.radius) && objective.radius > 0, `${prefix} has invalid radius`);
    } else {
      check(false, `${prefix} uses unknown type ${objective.type}`);
    }
  }

  for (const itemId of q.rewards?.items || []) check(!!ITEM_TEMPLATES[itemId], `quest ${qid} rewards missing item ${itemId}`);
  for (const itemId of q.rewards?.chooseOne || []) check(!!ITEM_TEMPLATES[itemId], `quest ${qid} offers missing item ${itemId}`);
  if (q.grantsItem) check(!!ITEM_TEMPLATES[q.grantsItem], `quest ${qid} grants missing item ${q.grantsItem}`);
}

for (let i = 1; i < mainLevels.length; i++) {
  check(mainLevels[i] >= mainLevels[i - 1], `main quest levels regress from ${mainLevels[i - 1]} to ${mainLevels[i]}`);
}
check(QUESTS.longRoadDown?.level === 15, 'The Long Road Down must gate the descent at level 15');
check(plateauQuestXp >= 45_000, `plateau main-quest XP is too low (${plateauQuestXp}; expected at least 45000 before mandatory-kill XP)`);
check(Object.values(QUESTS).filter((q) => q.side).length >= 6, 'the expanded plateau needs at least six exploration side quests');

for (const [id, npc] of Object.entries(NPCS)) {
  check(npc.id === id, `NPC key/id mismatch for ${id}`);
  check(finitePoint(npc.pos, 3), `NPC ${id} has invalid position`);
}
for (const [id, mob] of Object.entries(MOBS)) {
  check(mob.id === id, `mob key/id mismatch for ${id}`);
  check(Number.isFinite(mob.level) && mob.level >= 1, `mob ${id} has invalid level`);
  for (const drop of mob.lootTable || []) check(!!ITEM_TEMPLATES[drop.item], `mob ${id} drops missing item ${drop.item}`);
}
for (const [index, area] of SPAWN_AREAS.entries()) {
  check(!!MOBS[area.mob], `spawn area ${index} references missing mob ${area.mob}`);
  check(Number.isInteger(area.count) && area.count > 0, `spawn area ${index} has invalid count`);
  check(Number.isFinite(area.radius) && area.radius > 0, `spawn area ${index} has invalid radius`);
  check(Number.isFinite(area.minSeparation) && area.minSeparation >= 0, `spawn area ${index} has invalid minSeparation`);
  check(Number.isFinite(area.wanderRadius) && area.wanderRadius > 0, `spawn area ${index} has invalid wanderRadius`);
  check(area.radius > area.wanderRadius + 0.75, `spawn area ${index} has no anchor margin after wanderRadius`);
  if (area.count > 1 && area.avoidRoutes !== false) {
    check(area.minSeparation >= 9 && area.minSeparation <= 12, `open fauna area ${index} should target 9–12m separation`);
  }
  if (area.mob === 'youngWolf') {
    check(area.minSeparation >= 10, `Young Wolf area ${index} needs at least 10m anchor separation`);
    check(area.wanderRadius >= 3 && area.wanderRadius <= 4, `Young Wolf area ${index} needs 3–4m local wander`);
    check(area.minSeparation - 2 * area.wanderRadius >= 4.5, `Young Wolf area ${index} theoretical wander separation is too low`);
  }
  check(Math.abs(area.cx) + area.radius <= 285, `spawn area ${index} exceeds world x bounds`);
  check(area.cz + area.radius <= 60 && area.cz - area.radius >= -1040, `spawn area ${index} exceeds world z bounds`);
}

console.log(`quests: ${QUEST_ORDER.length} (${Object.values(QUESTS).filter((q) => q.side).length} side)`);
console.log(`NPCs: ${Object.keys(NPCS).length}`);
console.log(`mobs: ${Object.keys(MOBS).length}; spawn areas: ${SPAWN_AREAS.length}; instances: ${SPAWN_AREAS.reduce((n, area) => n + area.count, 0)}`);
console.log(`plateau main-quest XP through longRoadDown: ${plateauQuestXp}`);

if (failures.length) {
  console.error(`\n${failures.length} content contract failure(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('\ncontent contracts passed');
