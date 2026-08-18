// Captures the required UI-recovery state matrix against an already running app.
// VISUAL_URL=http://localhost:5199 VISUAL_ROOT=shots/ui-recovery/recovered node scripts/ui-recovery-visual.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const url = process.env.VISUAL_URL || 'http://localhost:5199'
const root = process.env.VISUAL_ROOT || 'shots/ui-recovery/recovered'
const verifyRecovery = process.env.VISUAL_BASELINE !== '1'
const viewports = [[1280, 720], [1366, 768], [1440, 810], [1920, 1080]]
const metrics = { url, root, verifyRecovery, generatedAt: new Date().toISOString(), viewports: {} }
const failures = []
mkdirSync(root, { recursive: true })

function record(viewport, state, values) {
  metrics.viewports[viewport] ||= {}
  metrics.viewports[viewport][state] = values
}

function check(viewport, state, label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${viewport} ${state}: ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures.push({ viewport, state, label, detail })
}

const browser = await chromium.launch()
try {
  for (const [width, height] of viewports) {
    const viewport = `${width}x${height}`
    const dir = `${root}/${viewport}`
    mkdirSync(dir, { recursive: true })
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('#cs-name').fill(`Visual${width}`)
    await page.locator('.cs-class-card').filter({ hasText: 'Ranger' }).click()
    await page.getByRole('button', { name: 'Enter World', exact: true }).click()
    await page.locator('.hud').waitFor({ state: 'visible' })
    await page.waitForTimeout(500)

    const shot = async (state) => {
      const path = `${dir}/${state}.png`
      await page.screenshot({ path, animations: 'disabled' })
      return path
    }
    const boxes = () => page.evaluate(() => {
      const rect = (selector) => {
        const element = document.querySelector(selector)
        if (!element) return null
        const value = element.getBoundingClientRect()
        return { left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height }
      }
      return { player: rect('.player-frame'), pet: rect('.pet-frame'), target: rect('.target-frame') }
    })

    await shot('01-spawn-npcs-pet')
    const spawn = await page.evaluate(() => ({
      playerText: document.querySelector('.player-frame')?.innerText || '',
      petText: document.querySelector('.pet-frame')?.innerText || '',
      npcText: [...document.querySelectorAll('.nameplate-npc')].map((node) => node.innerText),
      npcOpaque: [...document.querySelectorAll('.nameplate-npc')].filter((node) => getComputedStyle(node).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
      menuSvgs: document.querySelectorAll('.menu-button svg').length,
    }))
    record(viewport, 'spawn', { ...spawn, frames: await boxes() })
    if (verifyRecovery) {
      check(viewport, 'spawn', 'no redundant frame/nameplate labels', !/Friendly|Hostile|\bPLAYER\b|\bPET\b|\+/.test(`${spawn.playerText}\n${spawn.petText}\n${spawn.npcText.join('\n')}`))
      check(viewport, 'spawn', 'NPC labels are transparent and menu has no generic SVGs', spawn.npcOpaque === 0 && spawn.menuSvgs === 0, JSON.stringify(spawn))
    }

    await page.evaluate(() => {
      const game = window.__game
      const player = game.player
      const mob = [...game.mobs.values()].find((entry) => !entry.dead && !entry.tpl.neutral)
      mob.pos.set(player.pos.x, game.world.groundHeight(player.pos.x, player.pos.z - 8), player.pos.z - 8)
      game.setTarget(mob)
      game.syncStore(true)
      window.__visualMobId = mob.id
    })
    await page.waitForTimeout(250)
    await shot('02-enemy-target')
    const target = await boxes()
    record(viewport, 'target', target)
    if (verifyRecovery) {
      check(viewport, 'target', 'target remains right of player', target.target?.left >= target.player?.right && target.target?.top < target.player?.bottom, JSON.stringify(target))
      check(viewport, 'target', 'unit frames retain compact scale', target.player?.width <= 280 && target.player?.height <= 72 && target.target?.width <= 240 && target.target?.height <= 64 && target.pet?.width <= 210 && target.pet?.height <= 58, JSON.stringify(target))
    }

    await page.evaluate(() => {
      const game = window.__game
      const mob = game.mobs.get(window.__visualMobId)
      mob.hp = Math.max(1, Math.round(mob.maxHp * .42))
      mob.aggroed = true
      mob.target = game.player
      game.player.inCombat = true
      game.syncStore(true)
    })
    await page.waitForTimeout(250)
    await shot('03-combat')
    const combat = await page.evaluate(() => ({
      enemyOpaque: [...document.querySelectorAll('.nameplate-mob')].filter((node) => getComputedStyle(node).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
      enemyReactionText: [...document.querySelectorAll('.nameplate-mob')].some((node) => /Hostile|Friendly/.test(node.innerText)),
      thinBars: [...document.querySelectorAll('.nameplate-mob .np-hp')].every((node) => node.getBoundingClientRect().height <= 6),
    }))
    record(viewport, 'combat', combat)
    if (verifyRecovery) check(viewport, 'combat', 'enemy nameplates stay transparent, label-free, and thin', combat.enemyOpaque === 0 && !combat.enemyReactionText && combat.thinBars, JSON.stringify(combat))

    await page.evaluate(() => {
      const game = window.__game
      game.questState = { wolfPelts: { status: 'active', progress: [6] } }
      game.refreshQuestUI()
      game.refreshDialog('marshalDain')
    })
    await page.locator('.dialog-offer').filter({ hasText: 'Wolf Pelts' }).click()
    await page.locator('.quest-detail').waitFor({ state: 'visible' })
    await shot('04-quest-fixed-reward')
    const fixed = await page.evaluate(() => {
      const dialog = document.querySelector('.dialog-window')?.getBoundingClientRect()
      const cards = [...document.querySelectorAll('.quest-reward-card')].map((node) => {
        const rect = node.getBoundingClientRect()
        return { width: rect.width, height: rect.height, visibleCopy: !!node.querySelector('.quest-reward-copy') && getComputedStyle(node.querySelector('.quest-reward-copy')).display !== 'none' }
      })
      return { dialog: dialog ? { width: dialog.width, height: dialog.height } : null, cards }
    })
    record(viewport, 'fixedReward', fixed)
    if (verifyRecovery) check(viewport, 'fixedReward', 'dialog stays compact and fixed reward is icon-only', fixed.dialog?.width <= 400 && fixed.dialog?.height <= height * .55 + 1 && fixed.cards.every((card) => card.width <= 46 && card.height <= 46 && !card.visibleCopy), JSON.stringify(fixed))

    await page.evaluate(() => {
      const game = window.__game
      game.questState = { chiefWhiskerfang: { status: 'active', progress: [1] } }
      game.refreshQuestUI()
      game.refreshDialog('sisterAnna')
    })
    await page.locator('.dialog-offer').filter({ hasText: 'Chief Whiskerfang' }).click()
    await page.locator('.choose-one').waitFor({ state: 'visible' })
    await shot('05-quest-choose-one')
    const choose = await page.evaluate(() => ({
      tiles: [...document.querySelectorAll('.choose-one .quest-reward-card')].map((node) => {
        const rect = node.getBoundingClientRect()
        return { width: rect.width, height: rect.height, visibleCopy: !!node.querySelector('.quest-reward-copy') && getComputedStyle(node.querySelector('.quest-reward-copy')).display !== 'none' }
      }),
      desktopActionsVisible: [...document.querySelectorAll('.quest-reward-actions')].some((node) => getComputedStyle(node).display !== 'none'),
    }))
    record(viewport, 'chooseOne', choose)
    if (verifyRecovery) check(viewport, 'chooseOne', 'choose-one rewards render as icon-only tiles', choose.tiles.length === 4 && choose.tiles.every((tile) => tile.width <= 46 && tile.height <= 46 && !tile.visibleCopy) && !choose.desktopActionsVisible, JSON.stringify(choose))

    await page.evaluate(() => {
      window.__store.setState({ dialog: null, windows: { bags: false, character: true, quests: false, talents: false, help: false, map: false } })
    })
    await page.locator('.character-window').waitFor({ state: 'visible' })
    await shot('06-character')
    const character = await page.evaluate(() => {
      const windowRect = document.querySelector('.character-window')?.getBoundingClientRect()
      const slots = [...document.querySelectorAll('.character-window .doll-slot')]
      const overlap = slots.some((left, index) => slots.slice(index + 1).some((right) => {
        const a = left.getBoundingClientRect(), b = right.getBoundingClientRect()
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      }))
      return { width: windowRect?.width, height: windowRect?.height, slots: slots.length, overlap }
    })
    record(viewport, 'character', character)
    if (verifyRecovery) check(viewport, 'character', 'paper-doll has 17 non-overlapping slots at compact width', character.width <= 580 && character.slots === 17 && !character.overlap, JSON.stringify(character))

    await page.evaluate(() => {
      const game = window.__game
      if (!game.player.countItem('paddedVest')) game.debugGive('paddedVest')
      window.__store.setState({ windows: { bags: true, character: false, quests: false, talents: false, help: false, map: false } })
    })
    await page.locator('.bags-window').waitFor({ state: 'visible' })
    const filledBag = page.locator('.bags-window .bag-slot').filter({ has: page.locator('.item-slot-icon, .bag-icon') }).first()
    await filledBag.hover()
    await page.locator('.item-tooltip').waitFor({ state: 'visible' })
    await shot('07-bags-item-tooltip')
    const tooltip = await page.evaluate(() => {
      const value = document.querySelector('.item-tooltip')?.getBoundingClientRect()
      return value ? { width: value.width, height: value.height, left: value.left, top: value.top, right: value.right, bottom: value.bottom } : null
    })
    record(viewport, 'bagsTooltip', tooltip)
    if (verifyRecovery) check(viewport, 'bagsTooltip', 'item tooltip is compact and inside viewport', tooltip?.width <= 280 && tooltip?.height <= 320 && tooltip.left >= 0 && tooltip.top >= 0 && tooltip.right <= width && tooltip.bottom <= height, JSON.stringify(tooltip))

    await context.close()
  }
} finally {
  await browser.close()
}

writeFileSync(`${root}/metrics.json`, `${JSON.stringify(metrics, null, 2)}\n`)
writeFileSync(`${root}/summary.json`, `${JSON.stringify({ failures, passed: failures.length === 0 }, null, 2)}\n`)
if (failures.length) process.exitCode = 1
