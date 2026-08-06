// End-to-end quest chain verification (Dawnreach Plateau chain):
// 12 main quests + shrine side quest, real movement at the plateau rim and
// descent portal, class rewards, respawn bind and persistence.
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
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.fill('input', 'Chainrunner');
await page.click('text=Ranger');
await page.click('text=Enter World');
await page.waitForTimeout(5000);

const results = [];
const step = async (label, fn, check) => {
  const res = await page.evaluate(fn);
  console.log(`[step] ${label}:`, JSON.stringify(res));
  if (check) {
    const ok = check(res);
    results.push({ label, ok });
    console.log(ok ? '  ✓' : '  ✗ ASSERT FAILED');
  }
  return res;
};
const poll = async (label, fn, check, tries = 20, interval = 400) => {
  for (let i = 0; i < tries; i++) {
    const res = await page.evaluate(fn);
    if (check(res)) { results.push({ label, ok: true }); console.log(`[poll] ${label}: ✓`); return res; }
    await page.waitForTimeout(interval);
  }
  results.push({ label, ok: false });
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
    turnIn(qid, npc, chosen) {
      const g = window.__game;
      g.interactNpc(npc);
      g.turnInQuest(qid, chosen);
      return window.__h.quests()[qid];
    },
  };
});

// ---- Plateau sanity: player is ON the plateau (y ≈ 18).
await step('spawn on plateau (y≈18)', () => {
  const g = window.__game;
  return { y: +g.player.pos.y.toFixed(1), ground: +g.world.groundHeight(0, 10).toFixed(1) };
}, (r) => r.ground > 14 && r.ground < 22);

// 1. A Threat Within
await step('accept threatWithin', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('threatWithin'); return window.__h.quests().threatWithin; }, (r) => r?.status === 'active');
await step('kill 4 young wolves', () => { window.__h.tp(0, -70); const k = window.__h.killAll('youngWolf', 4); return { killed: k, q: window.__h.quests().threatWithin }; }, (r) => r.killed === 4 && r.q?.progress?.[0] === 4);
await step('turn in threatWithin', () => window.__h.tp(4, 5) || window.__h.turnIn('threatWithin', 'marshalDain'), (r) => r?.status === 'completed');

// 2. Wolf Pelts
await step('accept wolfPelts', () => { window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('wolfPelts'); return window.__h.quests().wolfPelts; }, (r) => r?.status === 'active');
await step('collect 6 pelts', () => { const g = window.__game; g.debugGive('wolfPelt', 6); g.progressCollect('wolfPelt'); return window.__h.quests().wolfPelts; }, (r) => r?.progress?.[0] === 6);
await step('turn in wolfPelts', () => window.__h.tp(4, 5) || window.__h.turnIn('wolfPelts', 'marshalDain'), (r) => r?.status === 'completed');

// 3. The Logger's Plight (breadcrumb to Eastvale)
await step('accept loggersPlight', () => { window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('loggersPlight'); return window.__h.quests().loggersPlight; }, (r) => r?.status === 'active');
await step('find Mina (turn-in at Eastvale)', () => window.__h.tp(120, -148) || window.__h.turnIn('loggersPlight', 'loggerMina'), (r) => r?.status === 'completed');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.screenshot({ path: 'shots/questchain-eastvale.png' });

// 4. Gnawrats in the Log Piles
await step('accept gnawratCamp', () => { window.__game.interactNpc('loggerMina'); window.__game.acceptQuest('gnawratCamp'); return window.__h.quests().gnawratCamp; }, (r) => r?.status === 'active');
await step('kill 6 scavengers', () => { const k = window.__h.killAll('gnawratScavenger', 6); return { killed: k, q: window.__h.quests().gnawratCamp }; }, (r) => r.killed === 6 && r.q?.progress?.[0] === 6);
await step('turn in gnawratCamp', () => window.__h.turnIn('gnawratCamp', 'loggerMina'), (r) => r?.status === 'completed');

// 5. Chief Whiskerfang (Mina sends, Anna rewards)
await step('accept chiefWhiskerfang', () => { window.__game.interactNpc('loggerMina'); window.__game.acceptQuest('chiefWhiskerfang'); return window.__h.quests().chiefWhiskerfang; }, (r) => r?.status === 'active');
await step('slay chief', () => { const k = window.__h.killAll('whiskerfang', 1); return { killed: k, q: window.__h.quests().chiefWhiskerfang }; }, (r) => r.killed === 1 && r.q?.progress?.[0] === 1);
await step('turn in chief at Anna (weapon choice)', () => window.__h.tp(-16, -21) || window.__h.turnIn('chiefWhiskerfang', 'sisterAnna', 'dawnreachBow'), (r) => r?.status === 'completed');
await step('Ranger-compatible weapon received', () => {
  const bow = window.__game.player.bags.find((b) => b?.id === 'dawnreachBow');
  return bow ? { id: bow.id, ranged: bow.ranged, rarity: bow.rarity } : null;
}, (r) => r?.ranged === true && r.rarity === 'uncommon');

// 5b. Shrine side quest (offered by Anna after wolfPelts)
await step('shrine offered (side quest)', () => {
  window.__game.interactNpc('sisterAnna');
  return window.__store.getState().dialog;
}, (r) => r?.offers?.some((o) => o.qid === 'lakeShrine'));
await step('accept + complete shrine explore', () => {
  const g = window.__game;
  g.acceptQuest('lakeShrine');
  window.__h.tp(52, -62);
  return window.__h.quests().lakeShrine;
}, (r) => r?.status === 'active');
await poll('shrine explore completes', () => window.__h.quests().lakeShrine, (r) => r?.progress?.[0] === 1, 10, 300);
await page.waitForTimeout(300);
await page.screenshot({ path: 'shots/questchain-lake-mira.png' });
await step('turn in shrine', () => window.__h.tp(-16, -21) || window.__h.turnIn('lakeShrine', 'sisterAnna'), (r) => r?.status === 'completed');
await step('mira charm received', () => window.__h.player().bags, (r) => r.some((b) => b.startsWith('miraCharm')));

// 6. The Long Road Down
await step('accept longRoadDown', () => { window.__h.tp(4, 5); window.__game.interactNpc('marshalDain'); window.__game.acceptQuest('longRoadDown'); return window.__h.quests().longRoadDown; }, (r) => r?.status === 'active');
await step('report to Torvald', () => window.__h.tp(-18, -244) || window.__h.turnIn('longRoadDown', 'watcherTorvald'), (r) => r?.status === 'completed');
await page.screenshot({ path: 'shots/22-watchpost.png' });

// Spawn safety: no Young Wolf may stand in Lake Mira's deep water.
await step('young wolves stay out of Lake Mira', () => {
  const g = window.__game;
  return [...g.mobs.values()]
    .filter((m) => m.tpl.id === 'youngWolf')
    .map((m) => ({ id: m.id, deep: g.world.isDeepWater(m.pos.x, m.pos.z, 0.5) }));
}, (r) => r.length === 13 && r.every((m) => !m.deep));

// Lake route: the center is deep, but the straight stepping-stone line from
// the west shore to the islet remains walkable at player radius.
await step('Lake Mira stepping-stone route is walkable', () => {
  const g = window.__game;
  let blocked = 0;
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const x = 38 + (52 - 38) * t;
    const z = -58 + (-62 + 58) * t;
    if (g.world.isDeepWater(x, z, 0.45)) blocked++;
  }
  return { centerDeep: g.world.isDeepWater(60, -60, 0.45), blocked };
}, (r) => r.centerDeep === true && r.blocked === 0);

// Real player movement, not a direct call to Game.collides: W must stop at a
// remote rim, then cross the same boundary through the descent portal.
await page.keyboard.press('Escape');
await page.evaluate(() => {
  const g = window.__game;
  g.player.pos.set(60, g.world.groundHeight(60, -253), -253);
  g.player.group.rotation.y = Math.PI;
});
await page.keyboard.down('w');
await page.waitForTimeout(1200);
await page.keyboard.up('w');
await step('real movement cannot walk off the rim', () => {
  const g = window.__game;
  return { x: g.player.pos.x, z: g.player.pos.z, zone: g.world.zoneAt(g.player.pos) };
}, (r) => r.zone === 'vale' && r.z > -255.1);

await page.evaluate(() => {
  const g = window.__game;
  g.player.pos.set(-20, g.world.groundHeight(-20, -252), -252);
  g.player.group.rotation.y = Math.atan2(-32, -16);
});
await page.keyboard.down('w');
await page.waitForTimeout(2600);
await page.keyboard.up('w');
await step('real movement crosses through the descent portal', () => {
  const g = window.__game;
  return { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z, zone: g.world.zoneAt(g.player.pos) };
}, (r) => r.zone === 'descent' && r.y < 17.8);
await page.waitForTimeout(300);
await page.screenshot({ path: 'shots/questchain-descent.png' });

// 7. Ambush on the Switchbacks
await step('accept descentAmbush', () => { window.__h.tp(-18, -244); window.__game.interactNpc('watcherTorvald'); window.__game.acceptQuest('descentAmbush'); return window.__h.quests().descentAmbush; }, (r) => r?.status === 'active');
await step('kill 4 cragpaw lookouts', () => { window.__h.tp(-14, -284); const k = window.__h.killAll('cragpawLookout', 4); return { killed: k, q: window.__h.quests().descentAmbush }; }, (r) => r.killed === 4 && r.q?.progress?.[0] === 4);
await step('turn in at Rella (bottom camp)', () => window.__h.tp(0, -308) || window.__h.turnIn('descentAmbush', 'captainRella'), (r) => r?.status === 'completed');

// Respawn bind at Rella's camp.
await poll('respawn bound at Rella camp', () => window.__game.respawnPoint, (r) => r && r[1] === -310, 8, 300);
await page.screenshot({ path: 'shots/23-rellas-camp.png' });

// 8. Into the Emberwild
await step('accept intoEmberwild', () => { window.__game.interactNpc('captainRella'); window.__game.acceptQuest('intoEmberwild'); return window.__h.quests().intoEmberwild; }, (r) => r?.status === 'active');
await step('find Scout Vex', () => { const g = window.__game; window.__h.tp(-15, -328); g.interactNpc('scoutVex'); return window.__h.quests().intoEmberwild; }, (r) => r?.progress?.[0] === 1);
await step('scout the keep', () => { window.__h.tp(0, -470); return 'ok'; });
await poll('explore objective completes', () => window.__h.quests().intoEmberwild, (r) => r?.progress?.[1] === 1, 10, 300);
await step('turn in chain finale', () => window.__h.tp(0, -308) || window.__h.turnIn('intoEmberwild', 'captainRella'), (r) => r?.status === 'completed');
await page.screenshot({ path: 'shots/09-emberwild.png' });

// 9–12. Emberwild campaign: neutral pull choice, warband, spider flank, boss.
await step('accept embersOnTheRoad', () => { window.__game.interactNpc('captainRella'); window.__game.acceptQuest('embersOnTheRoad'); return window.__h.quests().embersOnTheRoad; }, (r) => r?.status === 'active');
await step('kill 6 ember boars', () => { const k = window.__h.killAll('emberBoar', 6); return { killed: k, q: window.__h.quests().embersOnTheRoad }; }, (r) => r.killed === 6 && r.q?.progress?.[0] === 6);
await step('turn in embersOnTheRoad', () => window.__h.tp(0, -308) || window.__h.turnIn('embersOnTheRoad', 'captainRella'), (r) => r?.status === 'completed');

await step('accept breakTheWarband', () => { window.__game.interactNpc('captainRella'); window.__game.acceptQuest('breakTheWarband'); return window.__h.quests().breakTheWarband; }, (r) => r?.status === 'active');
await step('kill 6 charred gnolls', () => { const k = window.__h.killAll('charredGnoll', 6); return { killed: k, q: window.__h.quests().breakTheWarband }; }, (r) => r.killed === 6 && r.q?.progress?.[0] === 6);
await step('turn in warband at Vex', () => window.__h.tp(-15, -328) || window.__h.turnIn('breakTheWarband', 'scoutVex'), (r) => r?.status === 'completed');

await step('accept silkenAsh', () => { window.__game.interactNpc('scoutVex'); window.__game.acceptQuest('silkenAsh'); return window.__h.quests().silkenAsh; }, (r) => r?.status === 'active');
await step('kill 6 ash spiders', () => { const k = window.__h.killAll('ashSpider', 6); return { killed: k, q: window.__h.quests().silkenAsh }; }, (r) => r.killed === 6 && r.q?.progress?.[0] === 6);
await step('turn in silkenAsh', () => window.__h.tp(-15, -328) || window.__h.turnIn('silkenAsh', 'scoutVex'), (r) => r?.status === 'completed');

await step('accept fallOfKarhold', () => { window.__game.interactNpc('scoutVex'); window.__game.acceptQuest('fallOfKarhold'); return window.__h.quests().fallOfKarhold; }, (r) => r?.status === 'active');
await step('slay Karhold Revenant', () => { const k = window.__h.killAll('karholdRevenant', 1); return { killed: k, q: window.__h.quests().fallOfKarhold }; }, (r) => r.killed === 1 && r.q?.progress?.[0] === 1);
await step('turn in Karhold finale', () => window.__h.tp(0, -308) || window.__h.turnIn('fallOfKarhold', 'captainRella'), (r) => r?.status === 'completed');

await step('FINAL PLAYER (level 10 reached)', () => window.__h.player(), (r) => r.level >= 10 && !r.dead);
await step('ALL MAIN QUESTS COMPLETE', () => window.__h.quests(), (r) => [
  'threatWithin', 'wolfPelts', 'loggersPlight', 'gnawratCamp',
  'chiefWhiskerfang', 'longRoadDown', 'descentAmbush', 'intoEmberwild',
  'embersOnTheRoad', 'breakTheWarband', 'silkenAsh', 'fallOfKarhold',
].every((id) => r[id]?.status === 'completed'));

// Persistence: save, reload, continue, verify state restored.
await step('save persists', () => { window.__game.save(); return !!localStorage.getItem('emberfall_save_v2'); }, (r) => r === true);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const hasContinue = await page.locator('text=Continue:').count();
results.push({ label: 'continue button shown', ok: hasContinue > 0 });
if (hasContinue) {
  await page.click('text=Continue:');
  await page.waitForTimeout(6000);
  await step('state restored after reload', () => {
    const s = window.__store.getState();
    return { level: s.player?.level, quests: s.quests, respawn: window.__game.respawnPoint };
  }, (r) => r.level >= 10 && ['threatWithin', 'fallOfKarhold'].every((id) => r.quests?.[id]?.status === 'completed') && r.respawn?.[1] === -310);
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
