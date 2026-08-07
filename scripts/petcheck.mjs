// Headless regression checks for data-driven companions.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`); } catch {}
}
await new Promise((resolve) => setTimeout(resolve, 400));

const processes = [];
function launch(command, args, label) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (data) => process.env.VERBOSE && console.log(`[${label}] ${String(data).trim()}`));
  child.stderr.on('data', (data) => process.env.VERBOSE && console.error(`[${label}:err] ${String(data).trim()}`));
  processes.push(child);
  return child;
}
function cleanup() {
  for (const child of processes) {
    try { child.kill('SIGKILL'); } catch {}
  }
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(1); });

launch('node', ['server/index.js'], 'realm');
launch('npx', ['vite', '--port', '5199', '--strictPort'], 'vite');
await new Promise((resolve) => setTimeout(resolve, 4000));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const browserErrors = [];
page.on('pageerror', (error) => browserErrors.push(error.message));

try {
  await page.addInitScript(() => localStorage.clear());
  await page.goto('http://localhost:5199', { waitUntil: 'networkidle' });
  await page.fill('input', 'Petcheck');
  await page.click('text=Ranger');
  await page.click('text=Enter World');
  await page.waitForTimeout(5500);

  const report = await page.evaluate(async () => {
    const checks = [];
    const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
    const near = (a, b, epsilon = 1e-6) => Math.abs(a - b) <= epsilon;
    const game = window.__game;
    const player = game?.player;
    const pet = game?.pet;

    check('Ranger creates a pet', !!pet);
    check('Wolf Pup resolves from PET_TEMPLATES', pet?.templateId === 'wolfPup' && pet?.name === 'Wolf Pup');
    check('Pet starts at owner level', pet?.level === 1 && pet?.level === player?.level);
    check('Store exposes pet level and stats', (() => {
      game?.syncStore(true);
      const statePet = window.__store?.getState()?.pet;
      return statePet?.level === pet?.level
        && statePet?.stats?.attackDamage === pet?.attackDamage
        && statePet?.stats?.armor === pet?.armor
        && statePet?.stats?.crit === pet?.crit;
    })());

    if (!game || !player || !pet) return { checks };

    const initial = {
      maxHp: pet.maxHp,
      attackDamage: pet.attackDamage,
      armor: pet.armor,
      crit: pet.crit,
    };
    const template = pet.template;

    player.level = 10;
    player.recalcStats();
    const levelTen = {
      maxHp: pet.maxHp,
      attackDamage: pet.attackDamage,
      armor: pet.armor,
      crit: pet.crit,
    };
    check('Owner level 10 synchronizes pet level and stats', pet.level === 10
      && near(pet.maxHp, player.maxHp * template.healthScale)
      && near(pet.attackDamage, player.autoAttackDamageMean() * template.damageScale)
      && near(pet.armor, player.armor * template.armorScale)
      && near(pet.crit, player.crit * template.critScale));
    check('Level change recalculates stats', levelTen.attackDamage !== initial.attackDamage
      && levelTen.maxHp !== initial.maxHp);

    pet.hp = pet.maxHp * 0.42;
    const levelTenHpFraction = pet.hp / pet.maxHp;
    game.debugGive('longbow');
    const weaponIndex = player.bags.findIndex((item) => item?.id === 'longbow');
    player.equipItem(weaponIndex);
    const equippedWeaponDamage = pet.attackDamage;
    check('Equipping updates pet damage', !near(equippedWeaponDamage, levelTen.attackDamage));
    check('Equipment refresh preserves HP percentage', near(pet.hp / pet.maxHp, levelTenHpFraction));
    player.unequip('ranged');
    check('Unequipping refreshes pet damage', near(pet.attackDamage, player.autoAttackDamageMean() * template.damageScale)
      && !near(pet.attackDamage, equippedWeaponDamage));

    const armorBefore = pet.armor;
    const maxHpBefore = pet.maxHp;
    game.debugGive('paddedVest');
    const chestIndex = player.bags.findIndex((item) => item?.id === 'paddedVest');
    player.equipItem(chestIndex);
    check('Equipping armor updates pet armor and max HP', pet.armor > armorBefore && pet.maxHp > maxHpBefore);
    player.unequip('chest');

    // Ranger pet damage has an explicit ranged source; restore a bow before
    // measuring Pack Leader so the assertion is not a 0/0 no-weapon case.
    game.debugGive('longbow');
    const rangedIndex = player.bags.findIndex((item) => item?.id === 'longbow');
    player.equipItem(rangedIndex);

    const oldRandom = Math.random;
    const target = {
      dead: false,
      hostile: true,
      height: 1,
      pos: pet.pos.clone().add({ x: 1, y: 0, z: 0 }),
      tpl: { level: 1 },
      takeDamage(amount) { this.lastDamage = amount; return amount; },
    };
    Math.random = () => 0.5;
    player.ts.petDamageMult = 0;
    pet._bite(target);
    const baseBite = target.lastDamage;
    player.ts.petDamageMult = 0.2;
    pet._bite(target);
    const packLeaderBite = target.lastDamage;
    Math.random = oldRandom;
    check('Pack Leader increases pet damage exactly 20%', near(packLeaderBite / baseBite, 1.2));

    pet.damage(pet.hp + 1);
    const deadBeforeRefresh = pet.dead && pet.hp === 0;
    player.level = 11;
    player.recalcStats();
    pet.refreshStats();
    check('Dead pet stays at zero after refresh', deadBeforeRefresh && pet.dead && pet.hp === 0 && pet.level === 11);

    const { Pet } = await import('/src/game/entities/Pet.js');
    const futureOwner = Object.create(player);
    futureOwner.cls = 'futureClass';
    futureOwner.classDef = { ...player.classDef, id: 'futureClass', pet: 'wolfPup' };
    const secondClassPet = new Pet(game, futureOwner);
    const secondClassWorks = secondClassPet.templateId === 'wolfPup' && secondClassPet.level === player.level;
    secondClassPet.dispose();
    check('Another class can instantiate a PET_TEMPLATE', secondClassWorks);

    game.syncStore(true);
    const statePet = window.__store.getState().pet;
    check('PetFrame data includes level and health controls', statePet.level === pet.level
      && statePet.name === pet.name && statePet.hp === Math.round(pet.hp)
      && statePet.maxHp === pet.maxHp);
    return { checks };
  });

  const failures = report.checks.filter((result) => !result.ok);
  for (const result of report.checks) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name}${result.detail ? ` — ${result.detail}` : ''}`);
  }
  if (browserErrors.length) {
    console.error('Browser errors:\n' + browserErrors.join('\n'));
    failures.push({ name: 'browser errors' });
  }
  console.log(`\n== PETCHECK: ${failures.length ? 'FAILED' : 'PASSED'} ==`);
  process.exitCode = failures.length ? 1 : 0;
} finally {
  await browser.close();
  cleanup();
}
