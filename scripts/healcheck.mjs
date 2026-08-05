// Priest heal verification: heal numbers (floating text + HP delta) and
// spell tooltip on the action bar. Usage: node scripts/healcheck.mjs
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
await page.fill('input', 'Healy');
await page.click('text=Priest');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

// Learn Heal (level 2 spell) directly for the test, then hurt ourselves.
await page.evaluate(() => {
  const g = window.__game;
  if (!g.player.spells.includes('heal')) {
    g.player.spells.push('heal');
    g.player.actionBar[1] = 'heal';
  }
  g.player.hp = 30;
  g.syncStore(true);
});

// Cast Heal via action bar key.
await page.keyboard.press('2');
await page.waitForTimeout(500);
const casting = await page.evaluate(() => window.__store.getState().casting?.name);
check('Heal cast starts (cast bar)', casting === 'Heal', casting);
await page.waitForTimeout(2600); // 2.2s cast + flight
const after = await page.evaluate(() => {
  const g = window.__game;
  return {
    hp: Math.round(g.player.hp),
    healTexts: g.floatingText.active.length,
  };
});
check('HP increased after heal', after.hp > 30, `hp: 30 -> ${after.hp}`);
check('heal number spawned (floating text active)', after.healTexts > 0, `active texts: ${after.healTexts}`);
await page.screenshot({ path: 'shots/13-heal.png' });

// GCD sweep visible in DOM right after the cast completes (poll: headless
// frame rates vary wildly, so the cast+GCD window shifts run to run).
await page.keyboard.press('2');
let gcdOverlay = 0;
for (let i = 0; i < 20 && gcdOverlay === 0; i++) {
  await page.waitForTimeout(400);
  gcdOverlay = await page.locator('.gcd-overlay').count();
}
check('GCD sweep visible on action slots', gcdOverlay > 0, `overlays: ${gcdOverlay}`);
await page.screenshot({ path: 'shots/15-gcd.png' });

// Spell tooltip on hover over action slot 1 (Smite).
await page.locator('.action-slot').first().hover();
await page.waitForTimeout(300);
const tt = await page.locator('.spell-tooltip').count();
check('spell tooltip appears on hover', tt === 1);
const ttText = tt ? await page.locator('.spell-tooltip').innerText() : '';
check('tooltip has cost + cast time + effect', /Mana/.test(ttText) && /sec cast|Instant/.test(ttText) && /damage|Heals/.test(ttText), ttText.split('\n').slice(0, 4).join(' | '));
await page.screenshot({ path: 'shots/14-spell-tooltip.png' });

// Determinism: the damage number must NOT change between re-renders.
const tt1 = await page.locator('.spell-tooltip').innerText();
await page.waitForTimeout(500); // action bar ticks at 10Hz while GCD/cds run
const tt2 = await page.locator('.spell-tooltip').innerText();
check('tooltip damage is stable across renders', tt1 === tt2, `"${tt1.split('\n')[3]}" vs "${tt2.split('\n')[3]}"`);

console.log('\nconsole errors:', errors.length ? errors.join(' | ') : 'NONE');
const failed = results.filter((r) => !r.ok);
console.log(`== RESULT: ${results.length - failed.length}/${results.length} passed ==`);
await browser.close();
cleanup();
process.exit(failed.length ? 1 : 0);
