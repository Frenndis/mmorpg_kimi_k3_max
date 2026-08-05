// THROWAWAY: walk the player into each enterable building, test the walls, shoot.
// Headless SwiftShader runs at ~2 fps, so every walk holds W until the position
// stops changing instead of trusting a wall-clock duration.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';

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

// ================= ABBEY (nave x -19.8..-8.2, z -24.3..-17.7, door at x=-14) ==
console.log('\n== abbey ==');
await put(-14, -13.2, N);
let p = await walk();
const inNave = p[0] > -19.8 && p[0] < -8.2 && p[2] < -17.7 && p[2] > -24.3;
check('walked IN through the doorway and into the nave', inNave, `pos ${JSON.stringify(p)}`);
// Ring stop is -23.25 over a circle; the inter-circle valley (sqrt(1.65^2-1.3^2)
// = 1.02 off the centreline at -24.9) legally reaches -23.88. Both block.
check('stopped at the north wall (ring/valley)', p[2] > -24.0 && p[2] < -23.0, `z=${p[2]}`);
check('did not tunnel past the inner face (z>-24.3)', p[2] > -24.3, `z=${p[2]}`);

await put(-14, -21, Wst);
p = await walk();
check('west wall blocks inside (ring/valley)', p[0] > -19.5 && p[0] < -18.5, `x=${p[0]}`);
await put(-14, -21, E);
p = await walk();
check('east wall blocks inside (ring/valley)', p[0] < -8.5 && p[0] > -9.5, `x=${p[0]}`);

await put(-14, -19, S);
p = await walk();
check('walked back OUT through the doorway', p[2] > -16.5, `pos ${JSON.stringify(p)}`);

await put(-18, -13.2, N);
p = await walk();
check('south wall blocks from OUTSIDE (stops before z=-16.5)', p[2] > -16.5, `pos ${JSON.stringify(p)}`);
await put(-14, -28, S);
p = await walk();
check('north wall blocks from OUTSIDE (stops before z=-25.5)', p[2] < -25.5, `pos ${JSON.stringify(p)}`);

// ================= INN (room x 13.7..19.3, z -8.3..-3.7, door at z=-6) =======
console.log('\n== inn ==');
await put(11.5, -6, E);
p = await walk();
const inRoom = p[0] > 13.7 && p[0] < 19.3 && p[2] < -3.7 && p[2] > -8.3;
check('walked IN through the doorway', inRoom, `pos ${JSON.stringify(p)}`);
// Sliding collision skims the table ring (0.8 off this walk line) and carries
// on to the east wall valley (~18.78) — that IS the block. The table's own
// stop is tested head-on below.
check('east wall blocks after sliding past the table', p[0] > 18.2 && p[0] < 18.9, `x=${p[0]}`);
await put(14.5, -6.8, E);
p = await walk();
check('table blocks head-on (x≈16.65)', p[0] > 16.3 && p[0] < 17.1, `x=${p[0]}`);

await put(15.5, -6, N);
p = await walk();
check('north wall blocks inside (z≈-7.4)', p[2] > -7.7 && p[2] < -7.2, `z=${p[2]}`);
await put(15.5, -6, S);
p = await walk();
check('south wall blocks inside (ring/valley)', p[2] < -4.15 && p[2] > -5.0, `z=${p[2]}`);

await put(15.5, -6, Wst);
p = await walk();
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
for (const [id, x, z] of [['marshalDain', 4, 6.4], ['vendorBram', 12, 3.4], ['sisterAnna', -6, 4.6],
  ['innkeeperMae', 0, -2.6], ['trainerCedric', -12, 3.4]]) {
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
await shoot('21-abbey-front.png', -14, -13.5, N, 12, 0.34);
await shoot('22-abbey-interior.png', -14, -19.2, N, 6, 0.18);
await shoot('23-inn-interior.png', 14.6, -6, E, 5.5, 0.2);
await shoot('24-courtyard-details.png', 10, 8, N, 11, 0.45);

console.log('\nconsole errors:', errors.length ? errors.slice(0, 6).join(' | ') : 'NONE');
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
if (bad.length) console.log('FAILED:', bad.map((b) => b.label).join(' | '));
await browser.close();
cleanup();
process.exit(bad.length ? 1 : 0);
