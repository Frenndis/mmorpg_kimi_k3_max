// End-to-end Ranger range check: bow auto-attacks and bow abilities work from
// contact through 25y, while the generic spell minimum range still protects Charge.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { SPELLS } from '../src/game/data/classes.js';

const vitePort = process.env.RANGER_VITE_PORT || '5199';
const offline = process.env.RANGER_OFFLINE === '1';
for (const port of new Set([...(offline ? [] : ['8791']), vitePort])) {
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

if (!offline) launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', vitePort, '--strictPort'], 'vite');
await new Promise((resolve) => setTimeout(resolve, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const consoleErrors = [];
const failures = [];
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  if (offline && message.text().includes('WebSocket connection')) return;
  consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(`PAGEERROR: ${error.message}`));

const check = (condition, message, detail = '') => {
  if (condition) console.log(`✓ ${message}${detail ? ` — ${detail}` : ''}`);
  else { failures.push(message); console.error(`✗ ${message}${detail ? ` — ${detail}` : ''}`); }
};

await page.goto(`http://localhost:${vitePort}`, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Rangecheck');
await page.click('text=Ranger');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

const setup = await page.evaluate((spellIds) => {
  const g = window.__game;
  const p = g.player;
  // Range/source assertions should not randomly fail on the hit-table miss
  // band. Keep the production combat RNG intact and only stabilize this page.
  window.__rangerCheckOriginalRandom = Math.random;
  Math.random = () => 0.5;
  p.level = 4;
  p.spells = [...new Set([...p.spells, ...spellIds])];
  p.resource = p.maxResource;
  p.attackTimer = 0;
  p.gcdUntil = 0;
  p.casting = null;
  p.cooldowns = {};
  return { cls: p.cls, ranged: p.isRanged, maxRange: 25 };
}, ['arrowShot', 'serpentSting', 'concussiveShot']);
check(setup.cls === 'ranger' && setup.ranged, 'Ranger uses the ranged weapon path');

async function placeTarget(distance) {
  return page.evaluate((d) => {
    const g = window.__game;
    const target = [...g.mobs.values()].find((mob) => !mob.dead && mob.tpl.id === 'youngWolf');
    if (!target) return null;
    const x = g.player.pos.x + d;
    target.pos.set(x, g.world.groundHeight(x, g.player.pos.z), g.player.pos.z);
    target.state = 'idle';
    target.aggroed = false;
    target.wanderTarget = null;
    target.wanderPause = 999;
    target.dots = [];
    target.hp = target.maxHp;
    g.setTarget(target);
    g.autoAttack = false;
    return { id: target.id, hp: target.hp, distance: g.player.pos.distanceTo(target.pos) };
  }, distance);
}

const closeTarget = await placeTarget(1.5);
check(!!closeTarget, 'Found a close hostile target', JSON.stringify(closeTarget));
if (closeTarget) {
  const closeAuto = await page.evaluate(() => {
    const g = window.__game;
    const target = g.targetEntity;
    const before = target.hp;
    g.pickEntity = () => ({ kind: 'mob', entity: target });
    g.player.attackTimer = 0;
    g.rightClickTarget(0, 0);
    return { before, autoAttack: g.autoAttack, afterRmb: target.hp };
  });
  await page.waitForTimeout(700);
  const closeAutoResult = await page.evaluate((before) => ({
    hp: window.__game.targetEntity.hp,
    toasts: window.__store.getState().toasts.map((toast) => toast.text),
    before,
  }), closeAuto.before);
  check(closeAuto.autoAttack, 'RMB activates Ranger auto-attack at 1.5m');
  check(closeAutoResult.hp < closeAutoResult.before, 'Close-range auto-attack arrow damages the target', `${closeAutoResult.before} -> ${closeAutoResult.hp}`);
  check(!closeAutoResult.toasts.includes('Too close'), 'Close-range auto-attack does not show Too close');
}

for (const spellId of ['arrowShot', 'serpentSting', 'concussiveShot']) {
  const target = await placeTarget(1.5);
  if (!target) {
    check(false, `${SPELLS[spellId].name} has a close target`);
    continue;
  }
  await page.evaluate(() => {
    const g = window.__game;
    g.autoAttack = false;
    g.player.attackTimer = 999;
    g.player.gcdUntil = 0;
    g.player.casting = null;
    g.player.cooldowns = {};
    g.player.resource = g.player.maxResource;
  });
  const cast = await page.evaluate(({ id, spellDef }) => {
    const g = window.__game;
    const targetEntity = g.targetEntity;
    const before = targetEntity.hp;
    const checkResult = g.player.canCast(spellDef, targetEntity);
    g.player.startCast(id);
    return { before, canCast: checkResult, targetId: targetEntity.id };
  }, { id: spellId, spellDef: SPELLS[spellId] });
  await page.waitForTimeout(450);
  const result = await page.evaluate(({ id, before, targetId }) => {
    const g = window.__game;
    const target = g.mobs.get(targetId);
    return {
      hp: target.hp,
      dots: target.dots.length,
      stunned: target.stunUntil > performance.now(),
      toasts: window.__store.getState().toasts.map((toast) => toast.text),
      before,
      name: id,
    };
  }, { id: spellId, before: cast.before, targetId: cast.targetId });
  check(cast.canCast.ok, `${SPELLS[spellId].name} is castable at 1.5m`, JSON.stringify(cast.canCast));
  if (spellId === 'serpentSting') check(result.dots > 0, 'Serpent Sting applies its DoT at 1.5m', `dots=${result.dots}`);
  else check(result.hp < result.before, `${SPELLS[spellId].name} arrow damages at 1.5m`, `${result.before} -> ${result.hp}`);
  if (spellId === 'concussiveShot') check(result.stunned, 'Concussive Shot applies its stun at 1.5m');
  check(!result.toasts.includes('Too close'), `${SPELLS[spellId].name} does not show Too close at 1.5m`);
}

const farTarget = await placeTarget(26);
if (farTarget) {
  const farAuto = await page.evaluate(() => {
    const g = window.__game;
    const target = g.targetEntity;
    const before = target.hp;
    g.player.attackTimer = 0;
    g.player.gcdUntil = 0;
    g.player.cooldowns = {};
    g.player.resource = g.player.maxResource;
    g.autoAttack = true;
    return { before, distance: g.player.pos.distanceTo(target.pos) };
  });
  await page.waitForTimeout(800);
  const farResult = await page.evaluate(() => ({
    hp: window.__game.targetEntity.hp,
    toasts: window.__store.getState().toasts.map((toast) => toast.text),
  }));
  check(farAuto.distance > 25, 'Far-range target is beyond 25m', `${farAuto.distance.toFixed(1)}m`);
  check(farResult.hp === farAuto.before, 'Auto-attack does not damage beyond 25m', `${farAuto.before} -> ${farResult.hp}`);
  check(!farResult.toasts.includes('Too close'), 'Far-range auto-attack does not show Too close');

  const farSpells = await page.evaluate((spellDefs) => {
    const g = window.__game;
    return spellDefs.map(({ id, spell }) => ({ id, result: g.player.canCast(spell, g.targetEntity) }));
  }, ['arrowShot', 'serpentSting', 'concussiveShot'].map((id) => ({ id, spell: SPELLS[id] })));
  for (const { id, result } of farSpells) check(result.reason === 'Out of range', `${SPELLS[id].name} reports Out of range beyond 25m`, JSON.stringify(result));
}

const chargeTarget = await placeTarget(2);
const charge = await page.evaluate((spell) => {
  const g = window.__game;
  const target = g.targetEntity;
  g.player.gcdUntil = 0;
  g.player.cooldowns = {};
  g.player.resource = g.player.maxResource;
  return { dataMinRange: spell.minRange, result: g.player.canCast(spell, target) };
}, SPELLS.charge);
check(!!chargeTarget, 'Found a close target for Charge minimum-range check');
check(charge.dataMinRange === 6, 'Charge retains its 6m minimum range data');
check(charge.result.reason === 'Too close', 'Generic spell minimum-range check remains active for Charge', JSON.stringify(charge.result));

const rangerData = await page.evaluate(() => ({
  arrowShot: window.__game.player.spells.includes('arrowShot'),
}));
check(rangerData.arrowShot, 'Ranger spell data remains available after range checks');

if (consoleErrors.length) failures.push(`${consoleErrors.length} browser console error(s)`);
console.log(`\nconsole errors: ${consoleErrors.length ? consoleErrors.slice(0, 10).join(' | ') : 'NONE'}`);
console.log(`\n== RESULT: ${failures.length ? 'FAILED' : 'PASSED'} ==`);
if (failures.length) console.error('FAILURES:', failures.join(' | '));

await page.evaluate(() => {
  if (window.__rangerCheckOriginalRandom) Math.random = window.__rangerCheckOriginalRandom;
});
await browser.close();
cleanup();
process.exit(failures.length ? 1 : 0);
