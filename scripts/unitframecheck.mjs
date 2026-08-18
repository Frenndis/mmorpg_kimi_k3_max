// Unit-frame and nameplate contract check. Usage: node scripts/unitframecheck.mjs
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const SHOTS = 'shots';
mkdirSync(SHOTS, { recursive: true });
for (const port of [5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((resolve) => setTimeout(resolve, 400));

const processes = [];
const launch = (command, args) => processes.push(spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }));
const cleanup = () => processes.forEach((child) => { try { child.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

launch('npx', ['vite', '--port', '5199', '--strictPort']);
await new Promise((resolve) => setTimeout(resolve, 3500));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const errors = [];
const results = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error' && !message.text().includes('WebSocket connection')) errors.push(message.text());
});
const check = (label, ok, detail = '') => {
  results.push({ label, ok: !!ok });
  console.log(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
};

try {
  await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.fill('input', 'Framecheck');
  await page.click('text=Ranger');
  await page.click('text=Enter World');
  await page.waitForTimeout(5000);

  const fixtures = await page.evaluate(() => {
    const g = window.__game;
    const store = window.__store;
    const find = (predicate) => [...g.mobs.values()].find(predicate);
    const hostile = find((mob) => !mob.dead && mob.tpl.id === 'valeWolf');
    const neutral = find((mob) => !mob.dead && mob.tpl.neutral);
    const elite = find((mob) => !mob.dead && mob.elite);
    if (!hostile || !neutral || !elite) return { missing: true };

    g.setTarget(hostile);
    const hostileState = store.getState().target;
    g.setTarget(neutral);
    const neutralState = store.getState().target;
    g.setTarget(elite);
    const eliteState = store.getState().target;
    const eliteHp = elite.hp;
    elite.dead = true;
    elite.hp = 0;
    g.syncTarget();
    const deadState = store.getState().target;
    elite.dead = false;
    elite.hp = eliteHp;

    const remote = {
      id: 'remote-frame-check', name: 'Remote Scout', cls: 'ranger', hostile: false, dead: false,
      pos: g.player.pos, height: 1,
    };
    g.setTarget(remote);
    const remoteState = store.getState().target;

    const pet = g.pet;
    g.syncStore(true);
    const following = store.getState().pet?.petState;
    g.petFollow();
    g.syncStore(true);
    const passive = store.getState().pet?.petState;
    g.setTarget(hostile);
    g.petAttack();
    g.syncStore(true);
    const attacking = store.getState().pet?.petState;
    pet.dead = true;
    g.syncStore(true);
    const reviving = store.getState().pet?.petState;
    pet.dead = false;
    pet.group.visible = true;
    pet.passive = false;
    pet.orderedTarget = null;
    g.syncStore(true);
    const restored = store.getState().pet?.petState;

    return {
      hostileState, neutralState, eliteState, deadState, remoteState,
      petStates: { following, passive, attacking, reviving, restored },
    };
  });

  check('target view model exposes a real kind/reaction', fixtures.hostileState?.kind === 'mob' && fixtures.hostileState?.reaction === 'hostile', JSON.stringify(fixtures.hostileState));
  check('neutral mob target preserves neutral reaction', fixtures.neutralState?.kind === 'mob' && fixtures.neutralState?.reaction === 'neutral', JSON.stringify(fixtures.neutralState));
  check('elite target exposes elite state and percentage', fixtures.eliteState?.elite === true && fixtures.eliteState?.hpPct === 1, JSON.stringify(fixtures.eliteState));
  check('dead target exposes dead state without losing identity', fixtures.deadState?.dead === true && fixtures.deadState?.kind === 'mob', JSON.stringify(fixtures.deadState));
  check('remote player degrades without fake health', fixtures.remoteState?.kind === 'player' && fixtures.remoteState?.hp === null && fixtures.remoteState?.maxHp === null && fixtures.remoteState?.hpPct === null && fixtures.remoteState?.lockable === false, JSON.stringify(fixtures.remoteState));
  check('pet exposes following/passive/attacking/reviving semantics', JSON.stringify(fixtures.petStates) === JSON.stringify({ following: 'following', passive: 'passive', attacking: 'attacking', reviving: 'reviving', restored: 'following' }), JSON.stringify(fixtures.petStates));

  const frameDom = await page.evaluate(() => ({
    playerText: document.querySelector('.player-frame')?.innerText || '',
    petText: document.querySelector('.pet-frame')?.innerText || '',
    playerAuraTray: !!document.querySelector('.player-frame .aura-tray'),
    attackButton: !!document.querySelector('.pet-command-attack[aria-label="Attack with pet"]'),
    followButton: !!document.querySelector('.pet-command-follow[aria-label="Follow with pet"]'),
    nameplates: document.querySelectorAll('.nameplate').length,
    npcMarker: [...document.querySelectorAll('.nameplate-npc .np-quest-marker')].some((node) => !node.classList.contains('is-hidden')),
    npcHpBars: document.querySelectorAll('.nameplate-npc .np-hp').length,
    npcOpaqueBoxes: [...document.querySelectorAll('.nameplate-npc')].filter((node) => getComputedStyle(node).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
    visibleReactions: document.querySelectorAll('.unit-reaction, .np-reaction').length,
    forbiddenLabels: [...document.querySelectorAll('.player-frame, .pet-frame, .nameplate')].some((node) => /Friendly|Hostile|\bPLAYER\b|\bPET\b|\+/.test(node.innerText)),
  }));
  check('player frame omits redundant class, HP/resource labels, and reaction chrome', !/Ranger|Friendly|PLAYER|\bHP\b|FOCUS|\+/.test(frameDom.playerText), JSON.stringify(frameDom));
  check('pet frame omits redundant kind/reaction chrome', !/Friendly|\bPET\b|\+/.test(frameDom.petText), JSON.stringify(frameDom));
  check('pet commands remain accessible compact controls', frameDom.attackButton && frameDom.followButton, JSON.stringify(frameDom));
  check('nameplates are mounted as a stable entity list', frameDom.nameplates > 0, JSON.stringify(frameDom));
  check('NPC nameplates show only clean identity/quest marker without HP or box', frameDom.npcMarker && frameDom.npcHpBars === 0 && frameDom.npcOpaqueBoxes === 0, JSON.stringify(frameDom));
  check('world/player/pet frames expose no visible reaction labels', frameDom.visibleReactions === 0 && !frameDom.forbiddenLabels, JSON.stringify(frameDom));

  await page.evaluate(() => {
    const g = window.__game;
    g.setTarget({ id: 'remote-dom-check', name: 'Remote Scout', cls: 'ranger', hostile: false, dead: false, pos: g.player.pos, height: 1 });
  });
  await page.waitForTimeout(100);
  const remoteDom = await page.evaluate(() => ({
    unavailable: document.querySelector('.target-health-unavailable')?.textContent || '',
    bars: document.querySelectorAll('.target-frame .target-health .bar').length,
  }));
  check('remote target frame shows health unavailable instead of a zero bar', remoteDom.unavailable === 'Health unavailable' && remoteDom.bars === 0, JSON.stringify(remoteDom));

  await page.evaluate(() => {
    const g = window.__game;
    const hostile = [...g.mobs.values()].find((mob) => !mob.dead && mob.tpl.id === 'valeWolf');
    g.setTarget(hostile);
  });
  await page.waitForTimeout(100);

  for (const [width, height, label] of [[1280, 720, '1280x720'], [1366, 768, '1366x768'], [1440, 810, '1440x810'], [1920, 1080, '1920x1080']]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/unit-frames-${label}.png` });
    const layout = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect();
      const intersects = (a, b) => !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const player = rect('.player-frame');
      const pet = rect('.pet-frame');
      const target = rect('.target-frame');
      const minimap = rect('.minimap-wrap');
      const action = rect('.action-bar');
      return {
        width: innerWidth,
        height: innerHeight,
        framesPresent: !!player && !!pet && !!target,
        frameMapOverlap: intersects(player, minimap) || intersects(pet, minimap) || intersects(target, minimap),
        frameActionOverlap: intersects(player, action) || intersects(pet, action) || intersects(target, action),
        targetRightOfPlayer: target.left >= player.right && target.top < player.bottom,
        compactPlayer: player.width <= 280 && player.height <= 72,
        compactTarget: target.width <= 240 && target.height <= 64,
        compactPet: pet.width <= 210 && pet.height <= 58 && pet.width < player.width && pet.height < player.height,
        petControlsCompact: [...document.querySelectorAll('.pet-cmd')].every((button) => {
          const r = button.getBoundingClientRect(); return r.width <= 28 && r.height <= 28;
        }),
        nameplateNodes: document.querySelectorAll('.nameplate').length,
      };
    });
    check(`${label} keeps unit frames out of minimap/action safe areas`, layout.framesPresent && !layout.frameMapOverlap && !layout.frameActionOverlap, JSON.stringify(layout));
    check(`${label} keeps target right of player`, layout.targetRightOfPlayer, JSON.stringify(layout));
    check(`${label} keeps player/target/pet at MMORPG HUD scale`, layout.compactPlayer && layout.compactTarget && layout.compactPet && layout.petControlsCompact, JSON.stringify(layout));
  }

  // With no entity changes, 30 seconds of rAF updates must not rebuild the
  // nameplate DOM. Position/HP/class changes are attribute/style mutations,
  // while the child list is the node-stability signal under test.
  const stability = await page.evaluate(() => new Promise((resolve) => {
    const game = window.__game;
    const stableList = game.getNameplates();
    game.getNameplates = () => stableList;
    const root = document.querySelector('.nameplates');
    const before = root?.children.length || 0;
    let childMutations = 0;
    const observer = new MutationObserver((records) => {
      childMutations += records.reduce((sum, record) => sum + record.addedNodes.length + record.removedNodes.length, 0);
    });
    if (root) observer.observe(root, { childList: true });
    setTimeout(() => {
      observer.disconnect();
      resolve({ before, after: root?.children.length || 0, childMutations });
    }, 30000);
  }));
  check('nameplate DOM child count stays stable for 30 seconds', stability.before === stability.after && stability.childMutations === 0, JSON.stringify(stability));
} finally {
  await browser.close();
  cleanup();
}

if (errors.length) {
  console.error(`Browser errors: ${errors.join(' | ')}`);
  results.push({ label: 'browser errors', ok: false });
}
const failed = results.filter((result) => !result.ok);
console.log(`\n== UNITFRAMECHECK: ${failed.length ? 'FAILED' : 'PASSED'} (${results.length - failed.length}/${results.length}) ==`);
process.exit(failed.length ? 1 : 0);
