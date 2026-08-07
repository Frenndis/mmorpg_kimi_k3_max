// Data-driven end-to-end campaign check for the expanded plateau. Unlike the
// older hand-authored questchain script, this follows QUEST_ORDER itself so a
// newly inserted quest cannot silently escape the regression suite.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { QUESTS, QUEST_ORDER } from '../src/game/data/quests.js';

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((resolve) => setTimeout(resolve, 500));

const procs = [];
const launch = (cmd, args, label) => {
  const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', (data) => process.env.VERBOSE && console.error(`[${label}]`, String(data).trim()));
  procs.push(proc);
};
const cleanup = () => procs.forEach((proc) => { try { proc.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', '5199', '--strictPort'], 'vite');
await new Promise((resolve) => setTimeout(resolve, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const consoleErrors = [];
const failures = [];
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
page.on('pageerror', (error) => consoleErrors.push(`PAGEERROR: ${error.message}`));

const check = (condition, message, detail = '') => {
  if (condition) console.log(`✓ ${message}${detail ? ` — ${detail}` : ''}`);
  else { failures.push(message); console.error(`✗ ${message}${detail ? ` — ${detail}` : ''}`); }
};

await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Dawnwalker');
await page.click('text=Ranger');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

await page.evaluate(() => {
  window.__campaign = {
    tp(x, z) {
      const game = window.__game;
      game.player.pos.set(x, game.world.groundHeight(x, z), z);
    },
    tpNpc(id) {
      const game = window.__game;
      const npc = game.npcs.get(id);
      if (!npc) return false;
      game.player.pos.set(npc.pos.x + 1.5, game.world.groundHeight(npc.pos.x + 1.5, npc.pos.z), npc.pos.z);
      return true;
    },
    snapshot() {
      const state = window.__store.getState();
      return { level: state.player.level, xp: state.player.xp, quests: state.quests };
    },
  };
});

async function objectiveProgress(qid) {
  return page.evaluate((id) => window.__store.getState().quests[id]?.progress, qid);
}

async function completeQuest(qid) {
  const quest = QUESTS[qid];
  const offered = await page.evaluate(({ id, giver }) => {
    const game = window.__game;
    if (!window.__campaign.tpNpc(giver)) return { missingNpc: giver };
    game.interactNpc(giver);
    return window.__store.getState().dialog?.offers?.find((offer) => offer.qid === id) || null;
  }, { id: qid, giver: quest.giver });
  check(offered?.phase === 'available', `${quest.side ? 'side' : 'main'} quest offered: ${quest.name}`, JSON.stringify(offered));
  if (offered?.phase !== 'available') return;

  await page.evaluate((id) => window.__game.acceptQuest(id), qid);

  for (const [index, objective] of quest.objectives.entries()) {
    if (objective.type === 'kill') {
      const result = await page.evaluate(({ qid: id, mob, count, index: objectiveIndex }) => {
        const game = window.__game;
        const candidates = [...game.mobs.values()].filter((candidate) => candidate.tpl.id === mob);
        for (const candidate of candidates) if (candidate.dead) candidate._respawn();
        let killed = 0;
        for (const candidate of candidates) {
          if (killed >= count) break;
          candidate.takeDamage(999999, game.player);
          killed++;
        }
        return { killed, progress: window.__store.getState().quests[id]?.progress?.[objectiveIndex] };
      }, { qid, mob: objective.mob, count: objective.count, index });
      check(result.killed >= objective.count && result.progress >= objective.count, `${quest.name}: ${objective.label}`, JSON.stringify(result));
    } else if (objective.type === 'collect') {
      const progress = await page.evaluate(({ qid: id, item, count, index: objectiveIndex }) => {
        const game = window.__game;
        game.debugGive(item, count);
        game.progressCollect(item);
        return window.__store.getState().quests[id]?.progress?.[objectiveIndex];
      }, { qid, item: objective.item, count: objective.count, index });
      check(progress >= objective.count, `${quest.name}: ${objective.label}`, `${progress}/${objective.count}`);
    } else if (objective.type === 'talk') {
      const progress = await page.evaluate(({ qid: id, npc, index: objectiveIndex }) => {
        const game = window.__game;
        window.__campaign.tpNpc(npc);
        game.interactNpc(npc);
        return window.__store.getState().quests[id]?.progress?.[objectiveIndex];
      }, { qid, npc: objective.npc, index });
      check(progress >= objective.count, `${quest.name}: ${objective.label}`, `${progress}/${objective.count}`);
    } else if (objective.type === 'explore') {
      await page.evaluate(({ x, z }) => window.__campaign.tp(x, z), { x: objective.pos[0], z: objective.pos[1] });
      for (let attempt = 0; attempt < 8; attempt++) {
        await page.waitForTimeout(250);
        const progress = await objectiveProgress(qid);
        if ((progress?.[index] || 0) >= objective.count) break;
      }
      const progress = await objectiveProgress(qid);
      check((progress?.[index] || 0) >= objective.count, `${quest.name}: ${objective.label}`, `${progress?.[index] || 0}/${objective.count}`);
    }
  }

  const chosen = quest.rewards?.chooseOne?.find((id) => id.toLowerCase().includes('bow')) || quest.rewards?.chooseOne?.[0];
  const completed = await page.evaluate(({ id, npc, chosenItem }) => {
    const game = window.__game;
    window.__campaign.tpNpc(npc);
    game.interactNpc(npc);
    game.turnInQuest(id, chosenItem);
    const state = window.__store.getState();
    return { status: state.quests[id]?.status, level: state.player.level, xp: state.player.xp };
  }, { id: qid, npc: quest.turnIn || quest.giver, chosenItem: chosen });
  check(completed.status === 'completed', `turn in ${quest.name}`, `level ${completed.level}, xp ${completed.xp}`);
}

const mainIds = QUEST_ORDER.filter((id) => !QUESTS[id].side);
const longRoadIndex = mainIds.indexOf('longRoadDown');
check(longRoadIndex >= 0, 'main chain contains The Long Road Down');

console.log('\n== plateau main campaign ==');
for (const qid of mainIds.slice(0, longRoadIndex + 1)) await completeQuest(qid);
const plateauState = await page.evaluate(() => window.__campaign.snapshot());
check(plateauState.level >= 15, 'main plateau campaign reaches level 15 before descending', `level ${plateauState.level}, xp ${plateauState.xp}`);
check(mainIds.slice(0, longRoadIndex + 1).every((id) => plateauState.quests[id]?.status === 'completed'), 'all plateau main quests completed');

console.log('\n== exploration side quests ==');
for (const qid of QUEST_ORDER.filter((id) => QUESTS[id].side && QUESTS[id].level <= 15)) await completeQuest(qid);

console.log('\n== descent and Emberwild continuation ==');
for (const qid of mainIds.slice(longRoadIndex + 1)) await completeQuest(qid);
const finalState = await page.evaluate(() => window.__campaign.snapshot());
check(mainIds.every((id) => finalState.quests[id]?.status === 'completed'), 'all main quests through Karhold completed');

await page.evaluate(() => window.__game.save());
const saved = await page.evaluate(() => !!localStorage.getItem('emberfall_save_v3'));
check(saved, 'version 3 save written');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const continueCount = await page.locator('text=Continue:').count();
check(continueCount > 0, 'continue button appears after reload');
if (continueCount) {
  await page.click('text=Continue:');
  await page.waitForTimeout(6000);
  const restored = await page.evaluate(() => window.__campaign?.snapshot?.() || {
    level: window.__store.getState().player.level,
    quests: window.__store.getState().quests,
  });
  check(restored.level >= 15 && mainIds.every((id) => restored.quests[id]?.status === 'completed'), 'campaign state restores after reload', `level ${restored.level}`);
}

// Simulate a character saved by the previous plateau build. CharacterSelect
// should migrate it into the current slot without losing campaign progress.
await page.evaluate(() => {
  const current = localStorage.getItem('emberfall_save_v3');
  localStorage.setItem('emberfall_save_v2', current);
  localStorage.removeItem('emberfall_save_v3');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const legacyMigration = await page.evaluate(() => ({
  migrated: !!localStorage.getItem('emberfall_save_v3'),
  continueVisible: document.body.textContent.includes('Continue:'),
}));
check(legacyMigration.migrated && legacyMigration.continueVisible, 'version 2 save migrates into the expanded plateau slot');

console.log(`\nconsole errors: ${consoleErrors.length ? consoleErrors.slice(0, 10).join(' | ') : 'NONE'}`);
if (consoleErrors.length) failures.push(`${consoleErrors.length} browser console error(s)`);
console.log(`\n== RESULT: ${failures.length ? 'FAILED' : 'PASSED'} ==`);
if (failures.length) console.error('FAILURES:', failures.join(' | '));

await browser.close();
cleanup();
process.exit(failures.length ? 1 : 0);
