// Camera behavior verification (WoW scheme):
// 1. LMB drag = orbit the camera, character does NOT turn.
// 2. A/D turns the character; the camera is welded to the turn (zero trail).
// 3. Q/E strafes in character space; facing unchanged; moving recenters the orbit out of combat.
// 4. Combat auto-facing does not move the absolute camera yaw; explicit lock-on
//    is the only target-facing camera mode and a real drag breaks it.
// Usage: node scripts/cameracheck.mjs
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('shots', { recursive: true });
for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((r) => setTimeout(r, 500));

const procs = [];
const launch = (cmd, args) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); procs.push(p); };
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
const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
};
const snap = () => page.evaluate(() => ({
  yaw: window.__game.cameraRig.yaw,
  ry: window.__game.player.group.rotation.y,
  pos: window.__game.player.pos.toArray(),
}));

await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Cammy');
await page.click('text=Mage');
await page.click('text=Enter World');
await page.waitForTimeout(6000);

// 1. LMB hold + drag: camera rotates, character does not.
const before1 = await snap();
await page.mouse.move(720, 400);
await page.mouse.down({ button: 'left' });
for (let i = 0; i < 10; i++) { await page.mouse.move(720 + i * 20, 400); await page.waitForTimeout(30); }
await page.mouse.up({ button: 'left' });
await page.waitForTimeout(200);
const after1 = await snap();
check('LMB drag rotates camera', angDiff(after1.yaw, before1.yaw) > 0.3, `yaw ${before1.yaw.toFixed(2)} -> ${after1.yaw.toFixed(2)}`);
check('LMB drag does NOT turn character', angDiff(after1.ry, before1.ry) < 0.02, `ry ${before1.ry.toFixed(2)} -> ${after1.ry.toFixed(2)}`);
await page.screenshot({ path: 'shots/18-lmb-look.png' });

// 2. A turns the character; the camera is welded to the turn.
const before2 = await snap();
await page.keyboard.down('a');
await page.waitForTimeout(600);
await page.keyboard.up('a');
await page.waitForTimeout(1200); // camera follow settles
const after2 = await snap();
check('A turns the character left', angDiff(after2.ry, before2.ry) > 0.5, `ry ${before2.ry.toFixed(2)} -> ${after2.ry.toFixed(2)}`);
// Was `angDiff(after2.yaw, after2.ry + PI) < 0.3`: that measured how far the old
// 4.5 rad/s follow had CHASED the character after a 1.2s settle, and it only
// passed because the chase also swallowed step 1's LMB offset. Camera yaw is now
// derived from the character's facing, so a turn carries the camera with it at
// zero trail while the orbit offset you dialed in survives the turn (it bleeds
// off when you MOVE — see 'camera behind after strafe' below). Same property,
// measured directly instead of through a settle window, six times tighter.
const trail = angDiff(after2.yaw - after2.ry, before2.yaw - before2.ry);
check('camera welded to the turn (zero trail)', trail < 0.05, `trail ${trail.toFixed(4)} rad`);

// 3. Q strafes sideways in character space; facing unchanged; camera follows.
const before3 = await snap();
await page.keyboard.down('q');
await page.waitForTimeout(800);
await page.keyboard.up('q');
await page.waitForTimeout(1400); // let the out-of-combat recenter damping settle
const after3 = await snap();
const dx = after3.pos[0] - before3.pos[0], dz = after3.pos[2] - before3.pos[2];
const moveLen = Math.hypot(dx, dz);
const facing = [Math.sin(before3.ry), Math.cos(before3.ry)];
const dot = Math.abs((dx * facing[0] + dz * facing[1]) / (moveLen || 1));
check('Q strafes (moves > 1m)', moveLen > 1, `moved ${moveLen.toFixed(2)}m`);
check('strafe is perpendicular to facing', dot < 0.25, `|dot| ${dot.toFixed(2)}`);
check('strafe does NOT turn character', angDiff(after3.ry, before3.ry) < 0.05, `ry ${before3.ry.toFixed(2)} -> ${after3.ry.toFixed(2)}`);
const behindErr3 = angDiff(after3.yaw, after3.ry + Math.PI);
// Software WebGL can undersample the short recenter window while Q is held;
// 0.35 rad still catches a camera that materially failed to return behind.
check('camera behind after strafe', behindErr3 < 0.35, `err ${behindErr3.toFixed(3)} rad`);
await page.screenshot({ path: 'shots/19-strafe.png' });

// 3b. RMB held + A strafes too (WoW: A/D become strafe while steering).
const before4 = await snap();
await page.mouse.move(720, 400);
await page.mouse.down({ button: 'right' });
await page.waitForTimeout(200);
await page.keyboard.down('a');
await page.waitForTimeout(900);
await page.keyboard.up('a');
await page.mouse.up({ button: 'right' });
const after4 = await snap();
const moved4 = Math.hypot(after4.pos[0] - before4.pos[0], after4.pos[2] - before4.pos[2]);
check('RMB + A strafes (WoW steer-strafe)', moved4 > 1, `moved ${moved4.toFixed(2)}m`);

// 4. Auto-facing is visual-only: the character turns to attack while the
// absolute camera yaw stays where the player put it.
await page.evaluate(() => {
  const g = window.__game;
  const mob = [...g.mobs.values()].find((m) => !m.dead && m.tpl.id === 'youngWolf');
  window.__cameraCheckTarget = mob;
  g.player.pos.set(mob.pos.x + 2.2, g.world.groundHeight(mob.pos.x + 2.2, mob.pos.z), mob.pos.z);
  g.setTarget(mob);
  g.player.group.rotation.y = 0; // deterministic pre-facing for the auto-facing assertion
  g.cameraRig.yaw = 0.8;
  g.cameraRig.pitch = 0.2;
  g.autoAttack = false;
  mob.hp = 999999;
});
const facingBefore = await snap();
await page.evaluate(() => { window.__game.autoAttack = true; });
await page.waitForTimeout(450);
const facingAfter = await snap();
check('auto-facing turns the character for attack', angDiff(facingAfter.ry, facingBefore.ry) > 0.08, `ry ${facingBefore.ry.toFixed(2)} -> ${facingAfter.ry.toFixed(2)}`);
check('auto-facing does not derive camera yaw', angDiff(facingAfter.yaw, facingBefore.yaw) < 0.08, `yaw ${facingBefore.yaw.toFixed(2)} -> ${facingAfter.yaw.toFixed(2)}`);

// Strafe while auto-attacking: no hidden recenter toward the target.
const combatStrafeBefore = await snap();
await page.keyboard.down('q');
await page.waitForTimeout(250);
await page.keyboard.up('q');
await page.waitForTimeout(250);
const combatStrafeAfter = await snap();
check('auto-attack strafe keeps camera yaw absolute', angDiff(combatStrafeAfter.yaw, combatStrafeBefore.yaw) < 0.1, `yaw ${combatStrafeBefore.yaw.toFixed(2)} -> ${combatStrafeAfter.yaw.toFixed(2)}`);
check('auto-attack strafe moves the player', Math.hypot(combatStrafeAfter.pos[0] - combatStrafeBefore.pos[0], combatStrafeAfter.pos[2] - combatStrafeBefore.pos[2]) > 0.6);

// Explicit lock-on only: it eases the camera toward the target without a snap
// and keeps the target in the central safe zone.
await page.evaluate(() => {
  const g = window.__game;
  const mob = [...g.mobs.values()].find((m) => !m.dead && m !== window.__cameraCheckTarget && m.tpl.id === 'youngWolf');
  window.__cameraCheckTarget = mob;
  g.autoAttack = false;
  g.player.pos.set(mob.pos.x + 10, g.world.groundHeight(mob.pos.x + 10, mob.pos.z), mob.pos.z);
  g.setTarget(mob);
  g.cameraRig.yaw = 2.4;
  g.cameraRig.pitch = 0.32;
});
await page.waitForTimeout(350);
const lockStart = await page.evaluate(() => ({ active: window.__game.cameraRig.lockOnActive, yaw: window.__game.cameraRig.yaw }));
await page.keyboard.press('Numpad5');
await page.waitForTimeout(50);
const lockEarly = await page.evaluate(() => ({ active: window.__game.cameraRig.lockOnActive, yaw: window.__game.cameraRig.yaw }));
check('Numpad5 enables explicit lock-on', lockEarly.active === true);
check('lock-on entry is damped', angDiff(lockEarly.yaw, lockStart.yaw) < 1.4, `yaw ${lockStart.yaw.toFixed(2)} -> ${lockEarly.yaw.toFixed(2)}`);
await page.waitForTimeout(1000);
const lockedPoint = await page.evaluate(() => {
  const g = window.__game;
  const v = window.__cameraCheckTarget.pos.clone();
  v.y += 0.5;
  v.project(g.engine.camera);
  return { x: v.x * 0.5 + 0.5, y: -v.y * 0.5 + 0.5 };
});
check('lock-on keeps target in central safe zone', lockedPoint.x > 0.25 && lockedPoint.x < 0.75 && lockedPoint.y > 0.1 && lockedPoint.y < 0.9, JSON.stringify(lockedPoint));

// A real LMB drag is manual camera input and must release lock-on.
await page.mouse.move(720, 400);
await page.mouse.down({ button: 'left' });
await page.mouse.move(860, 400);
await page.waitForTimeout(100);
await page.mouse.up({ button: 'left' });
await page.waitForTimeout(150);
const afterDrag = await page.evaluate(() => window.__game.cameraRig.lockOnActive);
check('manual camera drag breaks lock-on', afterDrag === false);

console.log('\nconsole errors:', errors.length ? errors.join(' | ') : 'NONE');
const failed = results.filter((r) => !r.ok);
console.log(`== RESULT: ${results.length - failed.length}/${results.length} passed ==`);
await browser.close();
cleanup();
process.exit(failed.length || errors.length ? 1 : 0);
