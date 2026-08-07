// Quest UI contract check. Boots the local realm/client, exercises the dialog
// rail and journal through DOM input, and writes screenshots/metrics to shots/.
import { chromium } from 'playwright'
import { spawn, execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ITEM_TEMPLATES } from '../src/game/data/items.js'
import { statLines } from '../src/ui/util.js'

const URL = process.env.UI_URL || 'http://localhost:5199'
const SHOTS = 'shots/quest-ui'
const VIEWPORTS = (process.env.UI_VIEWPORTS || '1280x720,1440x810,1920x1080,3440x1440')
  .split(',')
  .map((value) => value.split('x').map(Number))
mkdirSync(SHOTS, { recursive: true })

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`) } catch {}
}

const processes = []
const launch = (command, args, name) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (data) => process.env.VERBOSE && console.log(`[${name}] ${String(data).trim()}`))
  child.stderr.on('data', (data) => process.env.VERBOSE && console.error(`[${name}:err] ${String(data).trim()}`))
  processes.push(child)
  return child
}
const cleanup = () => processes.forEach((child) => { try { child.kill('SIGKILL') } catch {} })
process.on('exit', cleanup)
process.on('SIGINT', () => { cleanup(); process.exit(1) })

launch('node', ['server/index.js'], 'realm')
launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5199', '--strictPort'], 'vite')
await new Promise((resolve) => setTimeout(resolve, 4000))

const failures = []
const metrics = []

function expect(locator) {
  return {
    async toBeVisible() {
      await locator.waitFor({ state: 'visible', timeout: 5000 })
    },
    async toHaveCount(expected) {
      let actual = await locator.count()
      for (let attempt = 0; actual !== expected && attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        actual = await locator.count()
      }
      if (actual !== expected) throw new Error(`expected ${expected} nodes, received ${actual}`)
    },
    async toHaveClass(pattern) {
      let className = await locator.getAttribute('class') || ''
      for (let attempt = 0; !pattern.test(className) && attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        className = await locator.getAttribute('class') || ''
      }
      if (!pattern.test(className)) throw new Error(`expected class ${pattern}, received ${className}`)
    },
    async toContainText(expected) {
      let text = await locator.textContent() || ''
      for (let attempt = 0; !text.includes(expected) && attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        text = await locator.textContent() || ''
      }
      if (!text.includes(expected)) throw new Error(`expected text ${expected}, received ${text}`)
    },
  }
}

async function createCharacter(page, name) {
  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await page.fill('input', name)
  await page.getByText('Mage', { exact: true }).click()
  await page.getByText('Enter World', { exact: true }).click()
  await page.waitForFunction(() => window.__store?.getState()?.phase === 'playing' && window.__game?.player, null, { timeout: 15000 })
  await page.waitForTimeout(900)
}

async function moveToNpc(page, npcId) {
  await page.evaluate((id) => {
    const game = window.__game
    const npc = game.npcs.get(id)
    game.player.pos.set(npc.pos.x + 1, game.world.groundHeight(npc.pos.x + 1, npc.pos.z), npc.pos.z)
    game.interactNpc(id)
  }, npcId)
  await expect(page.locator('.dialog-window')).toBeVisible()
}

async function setQuest(page, qid, status, progress, npcId) {
  await page.evaluate(({ id, nextStatus, nextProgress, npc }) => {
    const game = window.__game
    game.questState[id] = { status: nextStatus, progress: nextProgress }
    game.refreshQuestUI()
    game.refreshDialog(npc)
  }, { id: qid, nextStatus: status, nextProgress: progress, npc: npcId })
  await page.waitForTimeout(350)
  await expect(page.locator('.dialog-window')).toBeVisible()
}

async function checkGeometry(page, viewport, state) {
  const rail = await page.locator('.dialog-window').boundingBox()
  const viewportBox = { left: 0, top: 0, right: viewport[0], bottom: viewport[1] }
  if (!rail) throw new Error('dialog rail has no bounding box')
  const railRect = { left: rail.x, top: rail.y, right: rail.x + rail.width, bottom: rail.y + rail.height, width: rail.width, height: rail.height }
  const withinViewport = railRect.left >= 8 && railRect.top >= 8 && railRect.right <= viewportBox.right - 8 && railRect.bottom <= viewportBox.bottom - 8
  if (!withinViewport) failures.push(`${viewport.join('x')} ${state}: rail outside viewport ${JSON.stringify(railRect)}`)

  const character = await page.evaluate(() => {
    const game = window.__game
    const point = game.player.pos.clone()
    point.y += game.player.height * 0.5
    point.project(game.engine.camera)
    const x = (point.x * 0.5 + 0.5) * window.innerWidth
    const y = (-point.y * 0.5 + 0.5) * window.innerHeight
    return { left: x - 42, top: y - 112, right: x + 42, bottom: y + 18 }
  })
  const intersects = railRect.left < character.right && railRect.right > character.left && railRect.top < character.bottom && railRect.bottom > character.top
  if (intersects) failures.push(`${viewport.join('x')} ${state}: rail intersects projected player ${JSON.stringify({ rail: railRect, character })}`)
  metrics.push({ viewport: `${viewport[0]}x${viewport[1]}`, state, rail: railRect, character, withinViewport, intersects })
}

async function checkTooltip(page, item, label) {
  const tooltips = page.locator('.tooltip-layer.item-tooltip')
  await page.waitForTimeout(250)
  await expect(tooltips).toHaveCount(1)
  const tooltip = tooltips.first()
  await expect(tooltip).toBeVisible()
  const text = await tooltip.textContent()
  const tooltipItemId = await tooltip.getAttribute('data-item-id')
  if (tooltipItemId !== item.id || !text?.includes(item.name)) failures.push(`${label}: tooltip resolved ${tooltipItemId || 'unknown'} instead of ${item.id}`)
  for (const line of statLines(item)) {
    if (!text?.includes(line)) failures.push(`${label}: tooltip missing stat line ${line}`)
  }
  const containment = await tooltip.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      parentIsBody: element.parentElement === document.body,
      insideViewport: rect.left >= 8 && rect.top >= 8 && rect.right <= window.innerWidth - 8 && rect.bottom <= window.innerHeight - 8,
      outsideScrollableDialog: !element.closest('.dialog-window .panel-body'),
    }
  })
  if (!containment.parentIsBody || !containment.outsideScrollableDialog || !containment.insideViewport) {
    failures.push(`${label}: tooltip containment ${JSON.stringify(containment)}`)
  }
}

async function checkChooseOne(page, viewport) {
  await setQuest(page, 'chiefWhiskerfang', 'active', [1], 'sisterAnna')
  const offer = page.getByRole('button', { name: /Chief Whiskerfang/ }).first()
  await offer.click()
  const cards = page.locator('.choose-one .quest-reward-card')
  await expect(cards).toHaveCount(4)
  const complete = page.locator('.quest-detail-actions .primary-action')
  if (!await complete.isDisabled()) failures.push(`${viewport.join('x')} choose-one: Complete enabled before selection`)
  if (await page.locator('.choose-one .quest-reward-card.selected').count() !== 0) failures.push(`${viewport.join('x')} choose-one: stale selection on open`)

  const melee = ITEM_TEMPLATES.dawnshireBlade
  await cards.nth(0).hover()
  await checkTooltip(page, melee, `${viewport.join('x')} melee hover`)
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-reward-hover-melee.png` })

  await cards.nth(1).focus()
  await checkTooltip(page, ITEM_TEMPLATES.emberStaff, `${viewport.join('x')} keyboard focus`)
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-reward-keyboard-focus.png` })

  const info = cards.nth(2).getByRole('button', { name: 'Info', exact: true })
  await info.click()
  if (await page.locator('.choose-one .quest-reward-card.selected').count() !== 0) failures.push(`${viewport.join('x')} Info changed chosen reward`)
  await expect(cards.nth(2).locator('.reward-inline-inspection')).toBeVisible()
  await info.click()

  await cards.nth(1).getByRole('button', { name: 'Select', exact: true }).click()
  await expect(cards.nth(1)).toHaveClass(/selected/)
  await page.mouse.move(12, 12)
  if (await page.locator('.choose-one .quest-reward-card.selected').count() !== 1) failures.push(`${viewport.join('x')} selection disappeared after tooltip close`)

  await cards.nth(0).focus()
  await cards.nth(0).press('Enter')
  await expect(cards.nth(0)).toHaveClass(/selected/)
  await cards.nth(3).focus()
  await cards.nth(3).press('Space')
  await expect(cards.nth(3)).toHaveClass(/selected/)
  if (await complete.isDisabled()) failures.push(`${viewport.join('x')} choose-one: Complete stayed disabled after explicit selection`)
  await cards.nth(0).focus()
  await cards.nth(0).press('ArrowRight')
  const activeReward = await page.evaluate(() => document.activeElement?.getAttribute('data-reward-option'))
  if (!activeReward) failures.push(`${viewport.join('x')} choose-one: arrow navigation did not retain reward focus`)
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-choose-one-selected.png` })

  await page.keyboard.press('Escape')
  await expect(page.locator('.dialog-window')).toHaveCount(0)
  await moveToNpc(page, 'sisterAnna')
  await page.getByRole('button', { name: /Chief Whiskerfang/ }).first().click()
  if (await page.locator('.choose-one .quest-reward-card.selected').count() !== 0) failures.push(`${viewport.join('x')} choose-one: selection survived dialog close`)
}

async function checkFixedAndLog(page, viewport) {
  await page.keyboard.press('Escape')
  await setQuest(page, 'wolfPelts', 'active', [6], 'marshalDain')
  await page.getByRole('button', { name: /Wolf Pelts/ }).first().click()
  const fixed = page.locator('.quest-reward-card').first()
  await fixed.hover()
  await checkTooltip(page, ITEM_TEMPLATES.paddedVest, `${viewport.join('x')} fixed armor`)
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-fixed-armor.png` })
  await page.keyboard.press('Escape')

  await page.evaluate(() => {
    const game = window.__game
    game.questState.threatWithin = { status: 'active', progress: [1] }
    game.questState.wolfPelts = { status: 'active', progress: [6] }
    delete game.questState.chiefWhiskerfang
    game.questState.loggersPlight = { status: 'completed', progress: [1] }
    game.refreshQuestUI()
  })
  await page.keyboard.press('l')
  await expect(page.locator('.quest-log')).toBeVisible()
  await expect(page.locator('.quest-log-tabs')).toContainText('Active')
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-quest-log-active.png` })
  await page.getByRole('tab', { name: /Ready/ }).click()
  await expect(page.locator('.quest-log-entry.ready')).toHaveCount(1)
  await page.getByRole('tab', { name: /Completed/ }).click()
  await expect(page.locator('.quest-log-entry.completed')).toHaveCount(1)
  await page.screenshot({ path: `${SHOTS}/${viewport[0]}x${viewport[1]}-quest-log-completed.png` })
  await page.keyboard.press('l')
}

const browser = await chromium.launch()
for (const [width, height] of VIEWPORTS) {
  const viewport = [width, height]
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(message.text()) })
  try {
    await createCharacter(page, `QuestUI${width}`)
    await page.screenshot({ path: `${SHOTS}/${width}x${height}-spawn.png` })
    await moveToNpc(page, 'marshalDain')
    await page.screenshot({ path: `${SHOTS}/${width}x${height}-offers.png` })
    await checkGeometry(page, viewport, 'offers')
    await page.locator('.dialog-offer').first().click()
    await page.screenshot({ path: `${SHOTS}/${width}x${height}-detail.png` })
    await checkGeometry(page, viewport, 'detail')
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('.quest-tracker')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/${width}x${height}-tracker.png` })
    await checkChooseOne(page, viewport)
    await checkFixedAndLog(page, viewport)
    if (pageErrors.length) failures.push(`${width}x${height}: browser errors ${pageErrors.slice(0, 3).join(' | ')}`)
  } catch (error) {
    failures.push(`${width}x${height}: ${error.message}`)
  } finally {
    await context.close()
  }
}

await browser.close()

writeFileSync('shots/quest-ui-metrics.json', `${JSON.stringify(metrics, null, 2)}\n`)
console.log(`UI metrics: ${metrics.length}`)
console.log(failures.length ? `FAILURES: ${failures.join(' | ')}` : 'QUEST UI CHECK PASSED')
cleanup()
process.exit(failures.length ? 1 : 0)
