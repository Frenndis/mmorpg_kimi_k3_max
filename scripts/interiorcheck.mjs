// Dawnshire regression check: walk through both enterable buildings, test the
// collision shells/NPCs, validate the plateau creek profile, and take visual
// evidence. Headless SwiftShader runs slowly, so wall checks hold W until the
// position stabilizes instead of trusting a wall-clock duration.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import {
  CREEK_P_POINTS, LAKE, creekPBedY, creekPInfo, groundHeight, plateauPathDist,
} from '../src/game/world/heightfield.js';

mkdirSync('shots', { recursive: true });

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((r) => setTimeout(r, 500));
const procs = [];
const launch = (cmd, args) => procs.push(spawn(cmd, args, { stdio: 'ignore' }));
const cleanup = () => procs.forEach((p) => { try { p.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
launch('node', ['server/index.js']);
launch('npx', ['vite', '--port', '5199', '--strictPort']);
await new Promise((r) => setTimeout(r, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Doorway');
await page.click('text=Warrior');
await page.click('text=Enter World');
await page.waitForTimeout(5500);
await page.mouse.click(720, 400);

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok });
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
};
const N = Math.PI, S = 0, E = Math.PI / 2, Wst = -Math.PI / 2;
const put = (x, z, ry) => page.evaluate(([x1, z1, r1]) => {
  const g = window.__game;
  g.player.pos.set(x1, g.world.groundHeight(x1, z1), z1);
  g.player.group.rotation.y = r1;
}, [x, z, ry]);
const pos = () => page.evaluate(() => window.__game.player.pos.toArray().map((n) => +n.toFixed(2)));
const walk = async (maxMs = 25000) => {
  await page.keyboard.down('w');
  let last = await pos(), stable = 0, waited = 0;
  while (waited < maxMs) {
    await page.waitForTimeout(700); waited += 700;
    const p = await pos();
    if (Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.06) { if (++stable >= 3) break; } else stable = 0;
    last = p;
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(500);
  return pos();
};

const walkUntil = async (goal, maxMs = 14000) => {
  await page.keyboard.down('w');
  let p = await pos(), waited = 0;
  while (waited < maxMs && !goal(p)) {
    await page.waitForTimeout(600); waited += 600;
    p = await pos();
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(400);
  return pos();
};

// ========== ABBEY (nave x -24..-10, z -25.5..-16.5, east door at z=-21) ===
console.log('\n== abbey ==');
await put(-7, -21, Wst);
let p = await walk();
const inNave = p[0] > -20.3 && p[0] < -10.4 && p[2] < -16.9 && p[2] > -25.1;
check('walked IN through the doorway and into the nave', inNave, `pos ${JSON.stringify(p)}`);
check('altar blocks the center aisle', p[0] > -20.2 && p[0] < -19.4, `x=${p[0]}`);

await put(-17, -13, N);
p = await walk();
check('south wall blocks from OUTSIDE', p[2] > -16.5 && p[2] < -14.2, `pos ${JSON.stringify(p)}`);
await put(-17, -29, S);
p = await walk();
check('north wall blocks from OUTSIDE', p[2] < -25.5 && p[2] > -28, `pos ${JSON.stringify(p)}`);
await put(-7, -24, Wst);
p = await walk();
check('east wall segment blocks beside the doorway', p[0] < -8.3 && p[0] > -9.3, `pos ${JSON.stringify(p)}`);

await put(-18, -21, E);
p = await walkUntil((v) => v[0] > -8.5);
check('walked back OUT through the abbey doorway', p[0] > -8.5, `pos ${JSON.stringify(p)}`);

// ================= INN (room x 13.7..19.3, z -8.3..-3.7, door at z=-6) =======
console.log('\n== inn ==');
await put(11.5, -6, E);
p = await walk();
const inRoom = p[0] > 13.7 && p[0] < 19.3 && p[2] < -3.7 && p[2] > -8.3;
check('walked IN through the doorway', inRoom, `pos ${JSON.stringify(p)}`);
check('east wall blocks after entering', p[0] > 18.5 && p[0] < 19.2, `x=${p[0]}`);
await put(15.5, -4.8, E);
p = await walk();
check('table deflects the route instead of being crossed', p[0] > 18.5 && p[0] < 19.2 && Math.abs(p[2] + 4.8) > 0.8, `pos ${JSON.stringify(p)}`);

await put(15.5, -6, N);
p = await walk();
check('north wall blocks inside', p[2] > -7.7 && p[2] < -7.0, `z=${p[2]}`);
await put(15.5, -6, S);
p = await walk();
check('south wall blocks inside (ring/valley)', p[2] < -4.15 && p[2] > -5.0, `z=${p[2]}`);

await put(15.5, -6, Wst);
p = await walkUntil((v) => v[0] < 13);
check('walked back OUT of the inn', p[0] < 13, `pos ${JSON.stringify(p)}`);

await put(16.5, -12, S);
p = await walk();
check('north wall blocks from OUTSIDE (stops before z=-9)', p[2] < -9, `pos ${JSON.stringify(p)}`);

// ================= spawn -> wolves corridor =================
console.log('\n== spawn road ==');
await put(0, 10, N);
p = await walk(30000);
check('road north of spawn stays open past the fence gap', p[2] < -20, `pos ${JSON.stringify(p)}`);

// ================= NPCs =================
console.log('\n== NPCs still interactable ==');
for (const [id, x, z] of [['marshalDain', 4, 6.4], ['vendorBram', 12, 3.4], ['sisterAnna', -16, -21],
  ['innkeeperMae', 16.5, -6], ['trainerCedric', -12, 3.4]]) {
  await put(x, z, S);
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.__store.getState().chat.length);
  await page.keyboard.press('g');
  await page.waitForTimeout(700);
  const st = await page.evaluate((n) => {
    const s = window.__store.getState();
    return { dlg: s.dialog?.npcId || null, vendor: s.vendor?.npcId || null, chat: s.chat.length > n };
  }, before);
  check(`interact ${id}`, !!(st.dlg || st.vendor || st.chat), JSON.stringify(st));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

// ================= plateau creek continuity =================
console.log('\n== plateau creek ==');
const creek = (() => {
  const points = CREEK_P_POINTS;
  const lengths = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    lengths.push(len); total += len;
  }
  let walked = 0, minWildDepth = Infinity;
  let maxSurfaceStep = 0, previous = null;
  for (let i = 0; i < lengths.length; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const n = Math.ceil(lengths[i] / 2);
    for (let j = 0; j <= n; j++) {
      const local = j / n;
      const t = (walked + lengths[i] * local) / total;
      const x = ax + (bx - ax) * local, z = az + (bz - az) * local;
      const surface = creekPBedY(t) + 0.8;
      const depth = surface - groundHeight(x, z);
      if (plateauPathDist(x, z) > 8) minWildDepth = Math.min(minWildDepth, depth);
      if (previous !== null) maxSurfaceStep = Math.max(maxSurfaceStep, Math.abs(surface - previous));
      previous = surface;
    }
    walked += lengths[i];
  }
  const fordInfo = (() => {
    const x = 47.5, z = -119.8;
    const t = creekPInfo(x, z).t;
    return { x, z, depth: creekPBedY(t) + 0.8 - groundHeight(x, z) };
  })();
  return { start: creekPBedY(0) + 0.8, end: creekPBedY(1) + 0.8, minWildDepth, fordInfo, maxSurfaceStep };
})();
check('creek joins Lake Mira without a visible surface step', Math.abs(creek.start - LAKE.water) < 0.1, JSON.stringify(creek));
check('creek reaches the waterfall lip continuously', creek.end > 19 && creek.maxSurfaceStep < 0.03, JSON.stringify(creek));
check('wild creek stays above its carved bed', creek.minWildDepth > 0.6, `minimum depth=${creek.minWildDepth.toFixed(3)}`);
check('Lake Mira road crossing is an ankle-deep ford', creek.fordInfo.depth > 0.1 && creek.fordInfo.depth < 0.4, JSON.stringify(creek.fordInfo));

// ================= screenshots =================
console.log('\n== screenshots ==');
const shoot = async (file, x, z, ry, dist, pitch) => {
  await put(x, z, ry);
  await page.evaluate(([d, pi]) => {
    window.__game.cameraRig.targetDistance = d;
    window.__game.cameraRig.pitch = pi;
  }, [dist, pitch]);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `shots/${file}` });
};
await shoot('20-courtyard.png', 0, 6, N, 14, 0.62);
await shoot('21-abbey-front.png', -7.5, -21, Wst, 12, 0.34);
await shoot('22-abbey-interior.png', -12, -21, Wst, 6, 0.18);
await shoot('23-inn-interior.png', 14.6, -6, E, 5.5, 0.2);
await shoot('24-courtyard-details.png', 10, 8, N, 11, 0.45);
await shoot('25-creek-ford.png', 47.5, -119.8, -2.45, 14, 0.38);
await shoot('26-falls-lip.png', -5, -675, -2.16, 14, 0.4);

console.log('\nconsole errors:', errors.length ? errors.slice(0, 6).join(' | ') : 'NONE');
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
if (bad.length) console.log('FAILED:', bad.map((b) => b.label).join(' | '));
await browser.close();
cleanup();
process.exit(bad.length ? 1 : 0);
