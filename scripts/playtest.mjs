// Headless playtest: boots dev server + realm server, creates a character,
// walks, fights, and screenshots. Usage: node scripts/playtest.mjs [seconds]
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const SHOTS = 'shots';
mkdirSync(SHOTS, { recursive: true });

// Kill anything squatting on our ports from previous runs.
for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((r) => setTimeout(r, 500));

const runSecs = Number(process.argv[2] || 25);
const procs = [];
function launch(cmd, args, name) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => process.env.VERBOSE && console.log(`[${name}]`, String(d).trim()));
  p.stderr.on('data', (d) => console.error(`[${name}:err]`, String(d).trim()));
  procs.push(p);
  return p;
}

const cleanup = () => procs.forEach((p) => { try { p.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', '5199', '--strictPort'], 'vite');
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
const failures = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

console.log('== loading page ==');
await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${SHOTS}/01-character-select.png` });

console.log('== creating character ==');
await page.fill('input', 'Testworth');
await page.click('text=Mage');
await page.click('text=Enter World');
await page.waitForTimeout(6000);
await page.screenshot({ path: `${SHOTS}/02-spawn.png` });

const state = await page.evaluate(() => {
  const s = window.__store?.getState?.();
  return s ? { phase: s.phase, player: s.player && { hp: s.player.hp, level: s.player.level, cls: s.player.cls }, connected: s.connected } : null;
});
console.log('store state:', JSON.stringify(state));

console.log('== walking north along the departure road ==');
const posBefore = await page.evaluate(() => window.__game?.player.pos.toArray().map((n) => +n.toFixed(1)));
await page.mouse.click(720, 400); // focus canvas (clears any modal click)
// The character spawns facing north (-z): 'w' walks forward, toward the vale.
await page.keyboard.down('w');
const walkSamples = [];
for (let i = 0; i < 13; i++) {
  await page.waitForTimeout(1000);
  walkSamples.push(await page.evaluate(() => window.__game?.player.pos.toArray().map((n) => +n.toFixed(1))));
}
await page.keyboard.up('w');
const posAfter = await page.evaluate(() => window.__game?.player.pos.toArray().map((n) => +n.toFixed(1)));
console.log('pos before/after walk:', JSON.stringify(posBefore), '->', JSON.stringify(posAfter));
console.log('walk samples:', JSON.stringify(walkSamples));
// Chromium's software WebGL can render at only a few frames per second in CI;
// the engine intentionally caps large frame deltas, so wall-clock distance is
// not stable there. Eight metres still crosses enough of the open courtyard to
// catch a blocked input or accidental prop collision without depending on FPS.
const northProgress = posBefore && posAfter ? posBefore[2] - posAfter[2] : 0;
const lateralDrift = posBefore && posAfter ? Math.abs(posAfter[0] - posBefore[0]) : Infinity;
const reversed = walkSamples.some((p, i) => i > 0 && p && walkSamples[i - 1] && p[2] > walkSamples[i - 1][2] + 0.2);
if (northProgress < 8 || lateralDrift > 2 || reversed) failures.push('player did not follow the north departure road');
await page.screenshot({ path: `${SHOTS}/03-walk.png` });

console.log('== targeting + combat ==');
// Teleport next to a live Young Wolf for a deterministic combat test.
await page.evaluate(() => {
  const g = window.__game;
  const wolf = [...g.mobs.values()].find((m) => !m.dead && m.tpl.id === 'youngWolf');
  g.player.pos.set(wolf.pos.x + 6, g.world.groundHeight(wolf.pos.x + 6, wolf.pos.z), wolf.pos.z);
});
await page.waitForTimeout(300);
await page.keyboard.press('Tab');
await page.waitForTimeout(600);
const tgt = await page.evaluate(() => window.__store?.getState()?.target);
console.log('target after Tab:', JSON.stringify(tgt));
if (!tgt || tgt.name !== 'Young Wolf') failures.push('Tab did not target a Young Wolf');
for (let i = 0; i < 4; i++) {
  await page.keyboard.press('1'); // firebolt
  await page.waitForTimeout(2600);
}
await page.screenshot({ path: `${SHOTS}/04-combat.png` });

const combat = await page.evaluate(() => {
  const s = window.__store?.getState?.();
  return s ? { target: s.target, player: s.player && { hp: s.player.hp, resource: s.player.resource, xp: s.player.xp, level: s.player.level } } : null;
});
console.log('combat state:', JSON.stringify(combat));
if (!combat?.player || combat.player.xp <= 0) failures.push('combat did not kill the target or grant XP');

console.log('== looting ==');
// Teleport onto the corpse of whatever we actually killed.
const killed = await page.evaluate(() => {
  const g = window.__game;
  const corpse = [...g.mobs.values()].find((m) => m.dead && m.lootItems);
  if (!corpse) return null;
  g.player.pos.set(corpse.pos.x + 1, g.world.groundHeight(corpse.pos.x + 1, corpse.pos.z), corpse.pos.z);
  return corpse.tpl.id;
});
console.log('corpse found:', killed);
if (!killed) failures.push('no lootable corpse found after combat');
await page.waitForTimeout(300);
await page.keyboard.press('g');
await page.waitForTimeout(700);
const loot = await page.evaluate(() => window.__store?.getState()?.loot);
console.log('loot window:', JSON.stringify(loot));
if (loot) {
  await page.evaluate(() => window.__game.takeAllLoot());
  await page.waitForTimeout(400);
  const bags = await page.evaluate(() => window.__store?.getState()?.player.bags.filter(Boolean).map((b) => `${b.name}x${b.count}`));
  console.log('bags after loot:', JSON.stringify(bags));
}
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

console.log('== interacting with Marshal Dain (quest accept) ==');
await page.evaluate(() => {
  const g = window.__game;
  g.player.pos.set(4, g.world.groundHeight(4, 5), 5); // next to Marshal Dain (4,0,8)
});
await page.waitForTimeout(300);
await page.keyboard.press('g');
await page.waitForTimeout(800);
const dlg = await page.evaluate(() => window.__store?.getState()?.dialog);
console.log('dialog:', JSON.stringify(dlg));
if (!dlg?.offers?.some((o) => o.qid === 'threatWithin')) failures.push('Marshal Dain did not offer the starting quest');
await page.screenshot({ path: `${SHOTS}/07-dialog.png` });
if (dlg?.offers?.length) {
  await page.evaluate(() => window.__game.acceptQuest('threatWithin'));
  await page.waitForTimeout(500);
  const qs = await page.evaluate(() => window.__store?.getState()?.quests);
  console.log('quests after accept:', JSON.stringify(qs));
}
await page.keyboard.press('Escape');

console.log('== map + quest ping ==');
// Progress the accepted quest (kill ping) and simulate collect progress.
await page.evaluate(() => {
  const g = window.__game;
  g.acceptQuest('threatWithin'); // no-op if already accepted
  g.acceptQuest('wolfPelts');    // direct call for marker coverage
  const wolf = [...g.mobs.values()].find((m) => !m.dead && m.tpl.id === 'youngWolf');
  wolf.takeDamage(99999, g.player);
  g.debugGive('wolfPelt', 2);
  g.progressCollect('wolfPelt');
});
await page.waitForTimeout(600);
await page.screenshot({ path: `${SHOTS}/11-quest-ping.png` });
const ping = await page.evaluate(() => window.__store?.getState()?.questPings);
console.log('quest pings:', JSON.stringify(ping));
await page.keyboard.press('m');
await page.waitForTimeout(900);
const markers = await page.evaluate(() => window.__game.getQuestMarkers().map((m) => ({ l: m.label, n: m.n })));
console.log('map markers:', JSON.stringify(markers));
await page.screenshot({ path: `${SHOTS}/12-world-map.png` });
await page.keyboard.press('m');

console.log('== opening windows ==');
for (const [key, name] of [['b', 'bags'], ['c', 'character'], ['l', 'quests'], ['n', 'talents']]) {
  await page.keyboard.press(key);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/05-${name}.png` });
  await page.keyboard.press(key);
  await page.waitForTimeout(200);
}

await page.waitForTimeout(runSecs * 200);
await page.screenshot({ path: `${SHOTS}/06-final.png` });

console.log('\n== console errors ==');
console.log(errors.length ? errors.slice(0, 20).join('\n---\n') : 'NONE');
if (errors.length) failures.push(`${errors.length} browser console error(s)`);

console.log(`\n== RESULT: ${failures.length ? 'FAILED' : 'PASSED'} ==`);
if (failures.length) console.error('FAILURES:', failures.join(' | '));

await browser.close();
cleanup();
process.exit(failures.length ? 1 : 0);
