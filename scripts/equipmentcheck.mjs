// Equipment contract regression checks: save migration, action weapon source,
// Ranger no-fallback behavior, pet scaling, visual/store sync, and Character UI.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { ITEM_TEMPLATES } from '../src/game/data/items.js';
import { SPELLS } from '../src/game/data/classes.js';
import { migrateSave } from '../src/game/save/migrateSave.js';

const vitePort = process.env.EQUIPMENT_VITE_PORT || '5199';
for (const port of ['8791', vitePort]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((resolve) => setTimeout(resolve, 400));

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const closeEnough = (a, b) => Math.abs(a - b) < 1e-6;

// Pure migration checks run before the browser so a UI boot failure cannot
// hide a malformed or mutating save transform.
const rangedLegacy = {
  v: 1, name: 'Range', cls: 'ranger', level: 7, xp: 13, money: 42,
  talents: ['r_reflexes'], talentPoints: 2, actionBar: ['arrowShot'],
  equipment: { weapon: 'huntingBow', offhand: 'whiskerfangCap', trinket: 'miraCharm' },
  bags: [{ i: 3, id: 'breadLoaf', count: 4 }], quests: { old: true },
  questState: { wolfPelts: { status: 'active', progress: [2] } },
  position: [12, -8], respawnPoint: [0, 10],
};
const rangedMigrated = migrateSave(rangedLegacy);
check('Migrates ranged legacy weapon to ranged', rangedMigrated.equipment.ranged === 'huntingBow');
check('Migrates offhand and trinket aliases', rangedMigrated.equipment.offHand === 'whiskerfangCap'
  && rangedMigrated.equipment.trinket1 === 'miraCharm');
check('Migration emits schema v3', rangedMigrated.v === 3);
check('Migration preserves progression payload', JSON.stringify(rangedMigrated.bags) === JSON.stringify(rangedLegacy.bags)
  && JSON.stringify(rangedMigrated.questState) === JSON.stringify(rangedLegacy.questState)
  && JSON.stringify(rangedMigrated.position) === JSON.stringify(rangedLegacy.position)
  && rangedMigrated.money === rangedLegacy.money
  && rangedMigrated.xp === rangedLegacy.xp
  && JSON.stringify(rangedMigrated.actionBar) === JSON.stringify(rangedLegacy.actionBar));

const meleeLegacy = { v: 2, equipment: { weapon: 'wornSword' } };
const meleeMigrated = migrateSave(meleeLegacy);
check('Migrates melee legacy weapon to mainHand', meleeMigrated.equipment.mainHand === 'wornSword'
  && !meleeMigrated.equipment.ranged);
const migratedAgain = migrateSave(rangedMigrated);
assert.deepEqual(migratedAgain, rangedMigrated);
check('Migration is idempotent', true);

const processes = [];
const launch = (cmd, args, label) => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', (data) => process.env.VERBOSE && console.error(`[${label}] ${String(data).trim()}`));
  processes.push(child);
  return child;
};
const cleanup = () => processes.forEach((child) => { try { child.kill('SIGKILL'); } catch {} });
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', vitePort, '--strictPort'], 'vite');
await new Promise((resolve) => setTimeout(resolve, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const browserErrors = [];
page.on('pageerror', (error) => browserErrors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()); });

async function enter(cls, name) {
  await page.goto(`http://localhost:${vitePort}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.fill('input', name);
  await page.click(`text=${cls === 'ranger' ? 'Ranger' : 'Warrior'}`);
  await page.click('text=Enter World');
  await page.waitForTimeout(5000);
}

await enter('ranger', 'EquipmentRanger');
const rangerSetup = await page.evaluate((bowSlot) => {
  const g = window.__game;
  const p = g.player;
  g.debugGive('wornSword');
  const mainIndex = p.bags.findIndex((item) => item?.id === 'wornSword');
  p.equipItem(mainIndex);
  const target = [...g.mobs.values()].find((mob) => !mob.dead);
  target.pos.set(p.pos.x + 1.5, g.world.groundHeight(p.pos.x + 1.5, p.pos.z), p.pos.z);
  g.setTarget(target);
  g.syncStore(true);
  return {
    slots: Object.keys(p.equipment),
    mainHand: p.equipment.mainHand?.id,
    ranged: p.equipment.ranged?.id,
    auto: p.autoAttackWeapon()?.id,
    visual: p.weaponMesh?.userData?.itemId,
    rangedTemplateSlot: bowSlot,
    storeMainHand: window.__store.getState().player.equipment.mainHand?.id,
    storeRanged: window.__store.getState().player.equipment.ranged?.id,
  };
}, ITEM_TEMPLATES.huntingBow.slot);
check('Main Hand and Ranged can be equipped simultaneously', rangerSetup.mainHand === 'wornSword'
  && rangerSetup.ranged === 'huntingBow');
check('Canonical equipment exposes all 17 slots', rangerSetup.slots.length === 17
  && rangerSetup.slots.includes('offHand') && rangerSetup.slots.includes('trinket2'));
check('Bow template uses ranged slot', rangerSetup.rangedTemplateSlot === 'ranged');
check('Ranger auto-attack resolves ranged', rangerSetup.auto === 'huntingBow');
check('Ranger visual uses active ranged profile', rangerSetup.visual === 'huntingBow');
check('Equip syncs both store weapon slots', rangerSetup.storeMainHand === 'wornSword'
  && rangerSetup.storeRanged === 'huntingBow');

const rangerAction = await page.evaluate((arrowSpell) => {
  const g = window.__game;
  const p = g.player;
  const target = g.targetEntity;
  const expected = p.swingDamageMean('ranged') * p.weaponSpellMult(arrowSpell);
  const rangerDamage = p.spellDamageMean(arrowSpell);
  const rangedBefore = p.equipment.ranged;
  p.equipment.ranged = null;
  p.recalcStats();
  const noBow = {
    source: p.autoAttackWeapon(),
    autoStarted: g.startAutoAttack(),
    cast: p.canCast(arrowSpell, target),
  };
  p.equipment.ranged = rangedBefore;
  p.recalcStats();
  g.stopAutoAttack();
  return { expected, rangerDamage, noBow };
}, SPELLS.arrowShot);
check('Ranged weapon-multiplier spell uses ranged source', closeEnough(rangerAction.rangerDamage, rangerAction.expected));
check('Ranger without ranged weapon has no auto fallback', rangerAction.noBow.source === null
  && rangerAction.noBow.autoStarted === false
  && rangerAction.noBow.cast.reason === 'Requires a ranged weapon');

const rangerUnequip = await page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  p.unequip('ranged');
  g.syncStore(true);
  const afterUnequip = {
    equipment: p.equipment.ranged,
    store: window.__store.getState().player.equipment.ranged,
    bagIndex: p.bags.findIndex((item) => item?.id === 'huntingBow'),
    visual: p.weaponMesh?.userData?.itemId,
  };
  p.equipItem(afterUnequip.bagIndex);
  g.syncStore(true);
  return {
    afterUnequip,
    afterEquip: {
      equipment: p.equipment.ranged?.id,
      store: window.__store.getState().player.equipment.ranged?.id,
      visual: p.weaponMesh?.userData?.itemId,
    },
  };
});
check('Unequip preserves store and switches visual profile', rangerUnequip.afterUnequip.equipment === null
  && rangerUnequip.afterUnequip.store === null
  && rangerUnequip.afterUnequip.visual === 'wornSword');
check('Re-equip restores store and ranged visual', rangerUnequip.afterEquip.equipment === 'huntingBow'
  && rangerUnequip.afterEquip.store === 'huntingBow'
  && rangerUnequip.afterEquip.visual === 'huntingBow');

const rangerPet = await page.evaluate(() => {
  const g = window.__game;
  const p = g.player;
  return {
    pet: g.pet?.attackDamage,
    expected: p.autoAttackDamageMean() * g.pet.template.damageScale,
  };
});
check('Pet damage follows the explicit auto-attack source', closeEnough(rangerPet.pet, rangerPet.expected));

await enter('warrior', 'EquipmentWarrior');
const warrior = await page.evaluate((strikeSpell) => {
  const g = window.__game;
  const p = g.player;
  g.debugGive('longbow');
  const index = p.bags.findIndex((item) => item?.id === 'longbow');
  p.equipItem(index);
  const save = g.serialize();
  g.applySave(save);
  g.syncStore(true);
  window.__store.getState().toggleWindow('character');
  return {
    mainHand: p.equipment.mainHand?.id,
    ranged: p.equipment.ranged?.id,
    auto: p.autoAttackWeapon()?.id,
    isRanged: p.isRanged,
    meleeDamage: p.spellDamageMean(strikeSpell),
    expectedMeleeDamage: p.swingDamageMean('melee') * p.weaponSpellMult(strikeSpell),
    save,
    canvasCount: document.querySelectorAll('#game-canvas').length,
  };
}, SPELLS.strike);
check('Warrior auto-attack resolves mainHand', warrior.auto === warrior.mainHand && !warrior.isRanged);
check('Warrior melee multiplier uses mainHand', closeEnough(warrior.meleeDamage, warrior.expectedMeleeDamage));
check('Save round-trip preserves both weapon slots and position', warrior.save.v === 3
  && warrior.save.equipment.mainHand === warrior.mainHand
  && warrior.save.equipment.ranged === warrior.ranged
  && Array.isArray(warrior.save.position));
await page.waitForTimeout(300);
check('Character paper-doll exposes all three canonical weapon slots', await page.locator('.weapon-slots .doll-slot').count() === 3
  && await page.locator('.character-window .doll-slot').count() === 17);
check('Character window keeps one 3D canvas', warrior.canvasCount === 1);

if (browserErrors.length) {
  console.error(`Browser errors:\n${browserErrors.join('\n')}`);
  checks.push({ name: 'browser errors', ok: false });
}
await browser.close();
cleanup();
const failures = checks.filter((result) => !result.ok);
console.log(`\n== EQUIPMENTCHECK: ${failures.length ? 'FAILED' : 'PASSED'} ==`);
process.exit(failures.length ? 1 : 0);
