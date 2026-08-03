// Two-client multiplayer verification: join visibility, chat dedup,
// move relay, shared mob HP. Usage: node scripts/multiplayer.mjs
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';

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
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok });
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};

const mkPage = async (name, cls) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.on('pageerror', (e) => console.error(`[${name} pageerror]`, e.message));
  await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
  // Skip any stale save.
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.fill('input', name);
  await page.click(`text=${cls}`);
  await page.click('text=Enter World');
  await page.waitForTimeout(6000);
  return page;
};

const A = await mkPage('Alice', 'Warrior');
const B = await mkPage('Bob', 'Mage');

const stateA = await A.evaluate(() => ({
  connected: window.__store.getState().connected,
  count: window.__store.getState().playerCount,
  remotes: [...window.__game.remotePlayers.keys()].length,
}));
const stateB = await B.evaluate(() => ({
  connected: window.__store.getState().connected,
  count: window.__store.getState().playerCount,
  remotes: [...window.__game.remotePlayers.keys()].length,
}));
check('A connected', stateA.connected === true);
check('B connected', stateB.connected === true);
check('A sees 1 remote player', stateA.remotes === 1, JSON.stringify(stateA));
check('B sees 1 remote player', stateB.remotes === 1, JSON.stringify(stateB));
check('playerCount is 2 on both', stateA.count === 2 && stateB.count === 2);

// Move relay: move B, verify A sees Bob move.
await B.evaluate(() => { window.__game.player.pos.x += 5; });
await A.waitForTimeout(1200);
const seen = await A.evaluate(() => {
  const rp = [...window.__game.remotePlayers.values()][0];
  return rp ? { name: rp.name, x: rp.pos.x } : null;
});
check('A sees Bob at moved position', seen && seen.name === 'Bob' && seen.x > 3, JSON.stringify(seen));

// Chat dedup: A sends a message; A should render it exactly once, B once.
await A.evaluate(() => window.__game.sendChat('hello realm'));
await A.waitForTimeout(1000);
const chatA = await A.evaluate(() => window.__store.getState().chat.filter((m) => m.text === 'hello realm').length);
const chatB = await B.evaluate(() => window.__store.getState().chat.filter((m) => m.text === 'hello realm').length);
check('sender sees own chat exactly once', chatA === 1, `A:${chatA}`);
check('peer sees chat exactly once', chatB === 1, `B:${chatB}`);

// Shared mob HP: A damages a mob, B sees HP drop.
const mobId = await A.evaluate(() => {
  const m = [...window.__game.mobs.values()].find((x) => !x.dead && x.tpl.id === 'youngWolf');
  m.takeDamage(10, window.__game.player);
  return m.id;
});
await A.waitForTimeout(1000);
const hpB = await B.evaluate((id) => {
  const m = window.__game.mobs.get(id);
  return m ? m.hp : null;
}, mobId);
check('B sees server-authoritative mob HP', hpB === 22, `hp on B: ${hpB}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n== RESULT: ${results.length - failed.length}/${results.length} passed ==`);
await browser.close();
cleanup();
process.exit(failed.length ? 1 : 0);
