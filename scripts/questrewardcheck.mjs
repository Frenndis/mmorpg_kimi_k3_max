// End-to-end quest reward transaction checks: real Game/Player inventory,
// structured failures, capacity after quest-item consumption, and save reload.
import assert from 'node:assert/strict'
import {
  UI_URL,
  createContext,
  launchBrowser,
  startCharacter,
  startUiServices,
  waitForPlaying,
} from './lib/ui-test.mjs'

const services = await startUiServices()
const browser = await launchBrowser()
const { context, page, errors } = await createContext(browser, [1280, 720])
const checks = []

function check(name, condition, detail = '') {
  checks.push({ name, ok: !!condition, detail })
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

try {
  await startCharacter(page, { name: 'Rewardcheck', className: 'Mage' })

  const fixed = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    player.bags.fill(null)
    game.debugGive('wolfPelt', 6)
    game.questState.wolfPelts = { status: 'active', progress: [6] }
    const result = game.turnInQuest('wolfPelts')
    return {
      result,
      status: game.questState.wolfPelts.status,
      pelts: player.countItem('wolfPelt'),
      reward: player.countItem('paddedVest'),
    }
  })
  check('Fixed reward is delivered', fixed.result.ok && fixed.status === 'completed'
    && fixed.pelts === 0 && fixed.reward === 1, JSON.stringify(fixed))

  const chosen = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    player.bags.fill(null)
    game.questState.chiefWhiskerfang = { status: 'active', progress: [1] }
    const result = game.turnInQuest('chiefWhiskerfang', 'emberStaff')
    return {
      result,
      status: game.questState.chiefWhiskerfang.status,
      reward: player.countItem('emberStaff'),
    }
  })
  check('Selected choose-one reward is delivered', chosen.result.ok
    && chosen.status === 'completed' && chosen.reward === 1, JSON.stringify(chosen))

  const invalid = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    player.bags.fill(null)
    game.questState.chiefWhiskerfang = { status: 'active', progress: [1] }
    const before = JSON.stringify(player.bags)
    const result = game.turnInQuest('chiefWhiskerfang', 'paddedVest')
    return {
      result,
      status: game.questState.chiefWhiskerfang.status,
      unchanged: before === JSON.stringify(player.bags),
      reward: player.countItem('paddedVest'),
    }
  })
  check('Invalid choose-one reward is rejected', !invalid.result.ok
    && invalid.result.reason === 'invalid_reward' && invalid.status === 'active'
    && invalid.unchanged && invalid.reward === 0, JSON.stringify(invalid))

  const full = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    const filler = { ...player.equipment.chest, uid: 7000, count: 1 }
    player.bags = player.bags.map((_, index) => ({ ...filler, uid: 7000 + index }))
    game.questState.lakeShrine = { status: 'active', progress: [1] }
    const before = {
      bags: JSON.stringify(player.bags),
      money: player.money,
      xp: player.xp,
    }
    const result = game.turnInQuest('lakeShrine')
    return {
      result,
      status: game.questState.lakeShrine.status,
      unchangedBags: before.bags === JSON.stringify(player.bags),
      unchangedMoney: before.money === player.money,
      unchangedXp: before.xp === player.xp,
      reward: player.countItem('miraCharm'),
      toast: window.__store.getState().toasts.at(-1)?.text,
    }
  })
  check('Full bags leave the quest and all rewards untouched', !full.result.ok
    && full.result.reason === 'bags_full' && full.status === 'active'
    && full.unchangedBags && full.unchangedMoney && full.unchangedXp
    && full.reward === 0 && full.toast === 'Bags are full', JSON.stringify(full))

  const released = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    const filler = { ...player.equipment.chest, uid: 8000, count: 1 }
    player.bags = player.bags.map((_, index) => ({ ...filler, uid: 8000 + index }))
    player.bags[7] = {
      id: 'wolfPelt', name: 'Vale Wolf Pelt', slot: 'none', rarity: 'common',
      ilvl: 1, stats: {}, questItem: true, stack: 20, uid: 8999, count: 6,
    }
    game.questState.wolfPelts = { status: 'active', progress: [6] }
    const result = game.turnInQuest('wolfPelts')
    return {
      result,
      status: game.questState.wolfPelts.status,
      pelts: player.countItem('wolfPelt'),
      reward: player.countItem('paddedVest'),
      occupied: player.bags.filter(Boolean).length,
    }
  })
  check('Consumed quest items free a slot for the reward', released.result.ok
    && released.status === 'completed' && released.pelts === 0
    && released.reward >= 1 && released.occupied === 16, JSON.stringify(released))

  const saved = await page.evaluate(() => {
    const game = window.__game
    const player = game.player
    player.bags.fill(null)
    game.questState.chiefWhiskerfang = { status: 'active', progress: [1] }
    const result = game.turnInQuest('chiefWhiskerfang', 'dawnreachBow')
    game.save()
    return {
      result,
      status: game.questState.chiefWhiskerfang.status,
      reward: player.countItem('dawnreachBow'),
    }
  })
  assert.equal(saved.result.ok, true)
  await page.goto(UI_URL, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: /Continue: Rewardcheck/ }).click()
  await waitForPlaying(page)
  const reloaded = await page.evaluate(() => ({
    status: window.__game.questState.chiefWhiskerfang?.status,
    reward: window.__game.player.countItem('dawnreachBow'),
  }))
  check('Quest completion and selected reward persist after reload', reloaded.status === 'completed'
    && reloaded.reward === 1, JSON.stringify(reloaded))

  check('Quest reward flow has no browser errors', errors.length === 0, errors.join(' | '))
} finally {
  await context.close()
  await browser.close()
  services.cleanup()
}

const failed = checks.filter((entry) => !entry.ok)
if (failed.length) {
  console.error(`FAILED ${failed.length}/${checks.length} quest reward checks`)
  process.exit(1)
}
console.log(`PASS ${checks.length}/${checks.length} quest reward checks`)
