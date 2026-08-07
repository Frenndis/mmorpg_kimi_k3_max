// Target/auto-attack contract check. Usage: node scripts/interactioncheck.mjs
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((r) => setTimeout(r, 500));

const procs = [];
const launch = (cmd, args) => procs.push(spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }));
const cleanup = () => procs.forEach((p) => { try { p.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);

launch('node', ['server/index.js']);
launch('npx', ['vite', '--port', '5199', '--strictPort']);
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok });
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};

await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Targeter');
await page.click('text=Mage');
await page.click('text=Enter World');
await page.waitForTimeout(5000);

const aimAt = async (index, distance = 6) => {
  await page.evaluate(({ index, distance }) => {
    const g = window.__game;
    const live = [...g.mobs.values()].filter((m) => !m.dead);
    const wolves = live.filter((m) => m.tpl.id === 'youngWolf');
    const mob = wolves[Math.min(index, wolves.length - 1)] || live[Math.min(index, live.length - 1)];
    if (!mob) throw new Error('No live mob available for interaction check');
    window.__checkMob = mob;
    g.player.pos.set(mob.pos.x + distance, g.world.groundHeight(mob.pos.x + distance, mob.pos.z), mob.pos.z);
    g.cameraRig.yaw = Math.atan2(g.player.pos.x - mob.pos.x, g.player.pos.z - mob.pos.z);
    g.cameraRig.pitch = 0.2;
  }, { index, distance });
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const g = window.__game;
    const v = window.__checkMob.pos.clone();
    v.y += 0.5;
    v.project(g.engine.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, z: v.z };
  });
};

const state = () => page.evaluate(() => ({
  target: window.__store.getState().target?.name || null,
  autoAttack: window.__game.autoAttack,
}));
const clickTarget = async (button, index, distance = 6) => {
  const pt = await aimAt(index, distance);
  check(`${button} target is on screen`, pt.z < 1 && pt.x > 0 && pt.x < 1440 && pt.y > 0 && pt.y < 810, JSON.stringify(pt));
  await page.mouse.click(pt.x, pt.y, { button });
  await page.waitForTimeout(250);
  return state();
};

// a) Fresh LMB selects but never attacks.
let after = await clickTarget('left', 0);
check('fresh LMB selects a target', !!after.target, JSON.stringify(after));
check('fresh LMB leaves auto-attack off', after.autoAttack === false, JSON.stringify(after));

// b) A dead target stops combat; selecting another target with LMB does not
// inherit the previous combat state.
await page.evaluate(() => {
  const g = window.__game;
  g.startAutoAttack();
  window.__checkMob.takeDamage(99999, g.player);
});
await page.waitForTimeout(250);
after = await clickTarget('left', 1);
check('LMB after killing the previous target keeps auto-attack off', after.autoAttack === false, JSON.stringify(after));

// c) Tab is selection-only even when combat was explicitly active.
await page.evaluate(() => window.__game.startAutoAttack());
await page.keyboard.press('Tab');
await page.waitForTimeout(250);
after = await state();
check('Tab selects without starting auto-attack', after.autoAttack === false, JSON.stringify(after));

// d) RMB on a live enemy is the explicit target + attack order.
after = await clickTarget('right', 2, 6);
check('RMB starts auto-attack on a live enemy', after.autoAttack === true, JSON.stringify(after));

// e) An accepted offensive cast starts auto-attack.
await page.evaluate(() => window.__game.stopAutoAttack());
await page.evaluate(() => window.__game.castSlot(0)); // Mage Firebolt, target is live and in range.
await page.waitForTimeout(150);
after = await state();
check('accepted offensive ability starts auto-attack', after.autoAttack === true, JSON.stringify(after));

// f) A rejected offensive cast does not start it.
await page.evaluate(() => {
  const g = window.__game;
  g.stopAutoAttack();
  g.setTarget(null);
  g.castSlot(0);
});
await page.waitForTimeout(150);
after = await state();
check('rejected offensive ability leaves auto-attack off', after.autoAttack === false, JSON.stringify(after));

console.log('\nconsole errors:', errors.length ? errors.join(' | ') : 'NONE');
const failed = results.filter((r) => !r.ok);
console.log(`== RESULT: ${results.length - failed.length}/${results.length} passed ==`);
await browser.close();
cleanup();
process.exit(failed.length || errors.length ? 1 : 0);
