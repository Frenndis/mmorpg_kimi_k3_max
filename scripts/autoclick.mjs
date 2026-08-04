// Right-click auto-attack verification (Warrior): right-clicking an enemy
// targets it and starts auto-attack; swings land at weapon speed.
// Usage: node scripts/autoclick.mjs
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('shots', { recursive: true });
for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((r) => setTimeout(r, 500));

const procs = [];
const launch = (cmd, args, name) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  p.stderr.on('data', (d) => console.error(`[${name}:err]`, String(d).trim()));
  procs.push(p);
};
const cleanup = () => procs.forEach((p) => { try { p.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);

launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', '5199', '--strictPort'], 'vite');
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
await page.fill('input', 'Brute');
await page.click('text=Warrior');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

// Stand next to a wolf and aim the camera at it.
await page.evaluate(() => {
  const g = window.__game;
  const wolf = [...g.mobs.values()].find((m) => !m.dead && m.tpl.id === 'youngWolf');
  window.__wolf = wolf;
  g.player.pos.set(wolf.pos.x + 2, g.world.groundHeight(wolf.pos.x + 2, wolf.pos.z), wolf.pos.z);
  // Camera behind player, facing the wolf.
  g.cameraRig.yaw = Math.atan2(g.player.pos.x - wolf.pos.x, g.player.pos.z - wolf.pos.z);
  g.cameraRig.pitch = 0.2;
});
await page.waitForTimeout(1200); // let the camera settle before projecting

// Project the wolf to screen coords and right-click it.
const pt = await page.evaluate(() => {
  const g = window.__game;
  const THREE_V = window.__wolf.pos.clone();
  THREE_V.y += 0.5;
  THREE_V.project(g.engine.camera);
  return { x: (THREE_V.x * 0.5 + 0.5) * innerWidth, y: (-THREE_V.y * 0.5 + 0.5) * innerHeight, z: THREE_V.z };
});
check('wolf on screen', pt.z < 1 && pt.x > 0 && pt.x < 1440 && pt.y > 0 && pt.y < 810, JSON.stringify(pt));
await page.mouse.click(pt.x, pt.y, { button: 'right' });
await page.waitForTimeout(400);

const afterClick = await page.evaluate(() => ({
  target: window.__store.getState().target?.name,
  autoAttack: window.__game.autoAttack,
}));
check('right-click targeted the wolf', afterClick.target === 'Young Wolf', JSON.stringify(afterClick));
check('right-click enabled auto-attack', afterClick.autoAttack === true);

// Wait for swings; wolf should lose HP at weapon speed (~2.2s swings).
await page.waitForTimeout(5000);
const hp = await page.evaluate(() => ({ hp: window.__wolf.hp, max: window.__wolf.maxHp, dead: window.__wolf.dead }));
check('auto-attack swings damaged the wolf', hp.dead || hp.hp < hp.max, JSON.stringify(hp));
await page.screenshot({ path: 'shots/16-autoattack.png' });

// Keep attacking until dead to verify kill flow works via right-click only.
for (let i = 0; i < 10; i++) {
  const dead = await page.evaluate(() => window.__wolf.dead);
  if (dead) break;
  await page.waitForTimeout(2500);
}
const final = await page.evaluate(() => ({ dead: window.__wolf.dead, xp: window.__store.getState().player.xp }));
check('wolf killed by auto-attack, XP awarded', final.dead && final.xp > 0, JSON.stringify(final));
await page.screenshot({ path: 'shots/17-autoattack-kill.png' });

console.log('\nconsole errors:', errors.length ? errors.join(' | ') : 'NONE');
const failed = results.filter((r) => !r.ok);
console.log(`== RESULT: ${results.length - failed.length}/${results.length} passed ==`);
await browser.close();
cleanup();
process.exit(failed.length || errors.length ? 1 : 0);
