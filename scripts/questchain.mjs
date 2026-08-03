// End-to-end quest chain verification: plays the entire Dawnshire chain
// through the North Gate into the Emberwild, driving game systems directly.
// Usage: node scripts/questchain.mjs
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
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
await page.fill('input', 'Chainrunner');
await page.click('text=Warrior');
await page.click('text=Enter World');
await page.waitForTimeout(5000);

const step = async (label, fn, check) => {
  const res = await page.evaluate(fn);
  console.log(`[step] ${label}:`, JSON.stringify(res));
  if (check) {
    const ok = check(res);
    results.push({ label, ok, res: JSON.stringify(res).slice(0, 120) });
    if (!ok) console.error(`  ✗ ASSERT FAILED: ${label}`);
    else console.log(`  ✓`);
  }
  return res;
};
const results = [];
const poll = async (label, fn, check, tries = 20, interval = 400) => {
  for (let i = 0; i < tries; i++) {
    const res = await page.evaluate(fn);
    if (check(res)) { results.push({ label, ok: true, res: JSON.stringify(res) }); console.log(`[poll] ${label}: ✓`, JSON.stringify(res)); return res; }
    await page.waitForTimeout(interval);
  }
  results.push({ label, ok: false, res: 'timeout' });
  console.error(`[poll] ${label}: ✗ TIMEOUT`);
  return null;
};

// Helpers injected once.
await page.evaluate(() => {
  window.__h = {
    tp(x, z) {
      const g = window.__game;
      g.player.pos.set(x, g.world.groundHeight(x, z), z);
    },
    killAll(tplId, n) {
      const g = window.__game;
      let k = 0;
      for (const m of g.mobs.values()) {
        if (k >= n) break;
        if (!m.dead && m.tpl.id === tplId) { m.takeDamage(99999, g.player); k++; }
      }
      return k;
    },
    quests() { return window.__store.getState().quests; },
    player() {
      const p = window.__store.getState().player;
      return { level: p.level, xp: p.xp, money: p.money, hp: p.hp, dead: p.dead, bags: p.bags.filter(Boolean).map((b) => `${b.id}x${b.count}`) };
    },
  };
});

// 1. A Threat Within
await step('accept threatWithin', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('threatWithin'); return window.__h.quests(); }, (r) => r.threatWithin?.status === 'active');
await step('kill 4 young wolves', () => { window.__h.tp(0, -70); const k = window.__h.killAll('youngWolf', 4); return { killed: k, q: window.__h.quests() }; }, (r) => r.killed === 4 && r.q.threatWithin?.progress?.[0] === 4);
await step('turn in threatWithin', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.turnInQuest('threatWithin'); return window.__h.quests().threatWithin; }, (r) => r?.status === 'completed');

// 2. Wolf Pelts
await step('accept wolfPelts', () => { window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('wolfPelts'); return window.__h.quests().wolfPelts; }, (r) => r?.status === 'active');
await step('collect 6 pelts', () => { const g = window.__game; g.debugGive('wolfPelt', 6); g.progressCollect('wolfPelt'); return window.__h.quests().wolfPelts; }, (r) => r?.progress?.[0] === 6);
await step('turn in wolfPelts', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.turnInQuest('wolfPelts'); return window.__h.quests().wolfPelts; }, (r) => r?.status === 'completed');

// 3. Gnawrat Problem
await step('accept gnawratProblem', () => { window.__h.tp(-6, 4); window.__game.interactNpc('sisterAnna'); window.__game.acceptQuest('gnawratProblem'); return window.__h.quests().gnawratProblem; }, (r) => r?.status === 'active');
await step('kill 6 scavengers', () => { window.__h.tp(80, -120); const k = window.__h.killAll('gnawratScavenger', 6); return { killed: k, q: window.__h.quests().gnawratProblem }; }, (r) => r.killed === 6 && r.q?.progress?.[0] === 6);
await step('turn in gnawratProblem', () => { window.__h.tp(-6, 4); window.__game.interactNpc('sisterAnna'); window.__game.turnInQuest('gnawratProblem'); return window.__h.quests().gnawratProblem; }, (r) => r?.status === 'completed');

// 4. Chief Whiskerfang
await step('accept chiefWhiskerfang', () => { window.__game.interactNpc('sisterAnna'); window.__game.acceptQuest('chiefWhiskerfang'); return window.__h.quests().chiefWhiskerfang; }, (r) => r?.status === 'active');
await step('slay chief', () => { window.__h.tp(100, -190); const k = window.__h.killAll('whiskerfang', 1); return { killed: k, q: window.__h.quests().chiefWhiskerfang }; }, (r) => r.killed === 1 && r.q?.progress?.[0] === 1);
await step('turn in chief (choose reward)', () => { window.__h.tp(-6, 4); window.__game.interactNpc('sisterAnna'); window.__game.turnInQuest('chiefWhiskerfang', 'dawnshireBlade'); return { q: window.__h.quests().chiefWhiskerfang, p: window.__h.player() }; }, (r) => r.q?.status === 'completed' && r.p.bags.some((b) => b.startsWith('dawnshireBlade')));

// 5. Report to the Gate — turn-in NPC is Captain Rella herself.
await step('accept reportToGate', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('reportToGate'); return window.__h.quests().reportToGate; }, (r) => r?.status === 'active');
await step('gate blocked while closed?', () => {
  const g = window.__game;
  window.__h.tp(0, -230);
  const before = g.collides(0, -245, 0.45, 0, -230);
  return { blockedNorth: before, gateOpen: g.world.gate.open };
}, (r) => r.blockedNorth === true && r.gateOpen === false);
// Rella must offer the turn-in herself (phase 'complete') after talking.
await step('Rella offers turn-in', () => {
  const g = window.__game;
  window.__h.tp(0, -234);
  g.interactNpc('captainRella');
  return window.__store.getState().dialog;
}, (r) => r?.npcId === 'captainRella' && r.offers?.some((o) => o.qid === 'reportToGate' && o.phase === 'complete'));
await step('deliver to Captain Rella', () => {
  const g = window.__game;
  g.turnInQuest('reportToGate');
  return { q: window.__h.quests().reportToGate, gateOpen: g.world.gate.open };
}, (r) => r.q?.status === 'completed' && r.gateOpen === true);
// Poll: the gate animates open over ~2s (headless rAF may throttle — poll).
await poll('gate passable after open', () => {
  const g = window.__game;
  window.__h.tp(0, -230);
  return { blockedNorth: g.collides(0, -245, 0.45, 0, -230), closed: g.world.isGateClosed() };
}, (r) => r.blockedNorth === false && r.closed === false);
await page.screenshot({ path: 'shots/08-gate-open.png' });

// 6. Into the Emberwild
await step('accept intoEmberwild', () => { const g = window.__game; g.interactNpc('captainRella'); g.acceptQuest('intoEmberwild'); return window.__h.quests().intoEmberwild; }, (r) => r?.status === 'active');
await step('find Scout Vex', () => { const g = window.__game; window.__h.tp(-12, -298); g.interactNpc('scoutVex'); return window.__h.quests().intoEmberwild; }, (r) => r?.progress?.[0] === 1);
await step('scout the keep', () => { window.__h.tp(0, -470); return 'teleported'; });
await poll('explore objective completes', () => window.__h.quests().intoEmberwild, (r) => r?.progress?.[1] === 1, 10, 300);
await step('turn in chain finale', () => { const g = window.__game; window.__h.tp(0, -234); g.interactNpc('captainRella'); g.turnInQuest('intoEmberwild'); return window.__h.quests().intoEmberwild; }, (r) => r?.status === 'completed');
await page.screenshot({ path: 'shots/09-emberwild.png' });

await step('FINAL PLAYER', () => window.__h.player(), (r) => r.level >= 4 && !r.dead);
await step('ALL QUESTS COMPLETE', () => window.__h.quests(), (r) => Object.values(r).every((q) => q.status === 'completed'));

// Persistence: save, reload, continue, verify state restored.
await step('save persists', () => { window.__game.save(); return !!localStorage.getItem('emberfall_save_v1'); }, (r) => r === true);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: 'shots/10-continue.png' });
const hasContinue = await page.locator('text=Continue:').count();
results.push({ label: 'continue button shown', ok: hasContinue > 0 });
if (hasContinue) {
  await page.click('text=Continue:');
  await page.waitForTimeout(6000);
  await step('state restored after reload', () => {
    const s = window.__store.getState();
    return { level: s.player?.level, quests: s.quests, gate: window.__game.world.gate.open };
  }, (r) => r.level >= 4 && Object.values(r.quests || {}).every((q) => q.status === 'completed') && r.gate === true);
}

console.log('\n== console errors ==');
console.log(errors.length ? errors.slice(0, 10).join('\n---\n') : 'NONE');

const failed = results.filter((r) => !r.ok);
console.log(`\n== RESULT: ${results.length - failed.length}/${results.length} assertions passed ==`);
if (failed.length || errors.length) {
  console.error('FAILURES:', failed.map((f) => f.label).join(', ') || 'none', errors.length ? `+ ${errors.length} console errors` : '');
  await browser.close();
  cleanup();
  process.exit(1);
}
await browser.close();
cleanup();
process.exit(0);
