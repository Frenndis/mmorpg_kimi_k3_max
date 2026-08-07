// Visual QA tour for the complete plateau. Captures every required biome,
// validates the live zone classifier, and records the expanded atlas.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('shots', { recursive: true });
for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((resolve) => setTimeout(resolve, 500));

const procs = [];
const launch = (cmd, args) => procs.push(spawn(cmd, args, { stdio: 'ignore' }));
const cleanup = () => procs.forEach((proc) => { try { proc.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });
launch('node', ['server/index.js']);
launch('npx', ['vite', '--port', '5199', '--strictPort']);
await new Promise((resolve) => setTimeout(resolve, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
const failures = [];
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
page.on('pageerror', (error) => errors.push(`PAGEERROR: ${error.message}`));

await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Wayfinder');
await page.click('text=Ranger');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

const stops = [
  { id: 'dawnmeadow', x: 0, z: -48, yaw: Math.PI, file: '30-biome-dawnmeadow.png' },
  { id: 'mistwood', x: -115, z: -235, yaw: Math.PI, file: '31-biome-mistwood.png' },
  { id: 'amberstep', x: 105, z: -330, yaw: Math.PI, file: '32-biome-amberstep.png' },
  { id: 'gloamfen', x: -105, z: -485, yaw: Math.PI, file: '33-biome-gloamfen.png' },
  { id: 'sunscar', x: 90, z: -430, yaw: Math.PI, file: '34-biome-sunscar.png' },
  { id: 'crownspire', x: -20, z: -630, yaw: Math.PI, file: '35-biome-crownspire.png' },
  { id: 'descent', x: -18, z: -680, yaw: Math.PI, file: '36-biome-descent.png' },
];

for (const stop of stops) {
  const state = await page.evaluate(({ x, z, yaw }) => {
    const game = window.__game;
    game.player.pos.set(x, game.world.groundHeight(x, z), z);
    game.player.group.rotation.y = yaw;
    game.cameraRig.targetDistance = 14;
    game.cameraRig.pitch = 0.4;
    game.cameraRig.yawOffset = 0;
    for (const mob of game.mobs.values()) mob._aggro = false;
    return {
      zone: game.world.zoneAt(game.player.pos),
      biome: game.world.biomeAt(x, z),
      height: Number(game.player.pos.y.toFixed(2)),
    };
  }, stop);
  const ok = state.zone === stop.id || (stop.id === 'descent' && state.zone === 'descent');
  console.log(`${ok ? '✓' : '✗'} ${stop.id}: ${JSON.stringify(state)}`);
  if (!ok) failures.push(`${stop.id} classified as ${state.zone}`);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `shots/${stop.file}` });
}

await page.keyboard.press('m');
await page.waitForTimeout(1200);
await page.screenshot({ path: 'shots/37-expanded-atlas.png' });
const atlasVisible = await page.locator('.world-map, [class*="world-map"]').count();
if (!atlasVisible) failures.push('expanded atlas did not open');

if (errors.length) failures.push(`${errors.length} browser console error(s)`);
console.log(`console errors: ${errors.length ? errors.slice(0, 8).join(' | ') : 'NONE'}`);
console.log(`${failures.length ? 'FAILED' : 'PASSED'}: ${stops.length} biome/descent captures + atlas`);
if (failures.length) console.error(failures.join(' | '));

await browser.close();
cleanup();
process.exit(failures.length ? 1 : 0);
