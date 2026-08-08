// Emberline UI regression suite. The suite intentionally records geometry and
// interaction evidence instead of relying on a visual “looks fine” judgment.
// Usage: node scripts/uicheck.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { ITEM_TEMPLATES, RARITY } from '../src/game/data/items.js'
import { QUESTS } from '../src/game/data/quests.js'
import { statLines, slotName } from '../src/ui/util.js'
import {
  UI_URL,
  createContext,
  inside,
  intersects,
  launchBrowser,
  rectFromBox,
  screenshot,
  startUiServices,
  waitForPlaying,
} from './lib/ui-test.mjs'

const DEFAULT_VIEWPORTS = [
  [1280, 720],
  [1366, 768],
  [1440, 810],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
  [5120, 1440],
]
const VIEWPORTS = (process.env.UI_VIEWPORTS
  ? process.env.UI_VIEWPORTS.split(',').map((value) => value.split('x').map(Number))
  : DEFAULT_VIEWPORTS)
const SHOTS = 'shots/ui-regression'
mkdirSync(SHOTS, { recursive: true })

const metrics = {
  generatedAt: new Date().toISOString(),
  viewports: VIEWPORTS.map(([width, height]) => `${width}x${height}`),
  checks: [],
  scenarios: [],
  knownRisks: [
    'WebGL and font rasterization can vary by host; geometry and DOM assertions are the pass/fail gate.',
    'The realm is intentionally client-trusted for movement/AI; this suite does not certify multiplayer authority.',
  ],
}
const failures = []

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function viewportLabel(viewport) {
  return `${viewport[0]}x${viewport[1]}`
}

function makeContext(page, viewport, inputMode = 'mouse') {
  const label = viewportLabel(viewport)
  const context = {
    page,
    viewport,
    label,
    inputMode,
    async shot(name) {
      if (process.env.UI_SKIP_SHOTS === '1') return null
      const path = `${SHOTS}/${label}-${slug(name)}.png`
      await screenshot(page, path)
      return path
    },
    check(scenario, name, ok, detail = '', kind = 'major', evidence = null) {
      const row = { viewport: label, inputMode, scenario, name, status: ok ? 'PASS' : 'FAIL', detail, evidence }
      metrics.checks.push(row)
      if (!ok) failures.push({ ...row, kind })
      return ok
    },
  }
  return context
}

async function assertMinimapStationary(ctx, scenario) {
  const current = rectFromBox(await ctx.page.locator('.minimap-wrap').boundingBox())
  if (!ctx.minimapBaseline) ctx.minimapBaseline = current
  const baseline = ctx.minimapBaseline
  const stationary = !!current && !!baseline
    && Math.abs(current.left - baseline.left) <= 1
    && Math.abs(current.top - baseline.top) <= 1
  ctx.check(scenario, 'opening the surface does not move the minimap', stationary, JSON.stringify({ baseline, current }), 'major', { baseline, current })
}

async function runScenario(ctx, name, fn) {
  const before = failures.length
  let thrown = null
  console.log(`[uicheck] ${ctx.label} ${ctx.inputMode} ${name} start`)
  try {
    await fn()
  } catch (error) {
    thrown = error
    ctx.check(name, 'scenario completed without an exception', false, error.message, 'blocker')
    try { await ctx.shot(`${name}-exception`) } catch { /* preserve the original failure */ }
  }
  const passed = failures.length === before && !thrown
  metrics.scenarios.push({ viewport: ctx.label, inputMode: ctx.inputMode, name, status: passed ? 'PASS' : 'FAIL' })
  console.log(`[uicheck] ${ctx.label} ${ctx.inputMode} ${name} ${passed ? 'PASS' : 'FAIL'}`)
  return passed
}

async function waitVisible(page, selector, timeout = Number(process.env.UI_TIMEOUT || 12000)) {
  const locator = page.locator(selector).first()
  await locator.waitFor({ state: 'visible', timeout })
  return locator
}

async function resetUi(page) {
  await page.evaluate(() => {
    const store = window.__store
    store.setState({
      loot: null,
      vendor: null,
      dialog: null,
      windows: { bags: false, character: false, quests: false, talents: false, help: false, map: false },
    })
  })
  await page.waitForTimeout(80)
}

async function openWindow(page, key, selector) {
  await resetUi(page)
  await page.evaluate((windowKey) => window.__store.getState().toggleWindow(windowKey), key)
  await waitVisible(page, selector)
  return page.locator(selector).first()
}

async function panelGeometry(page, viewport, selector = '.panel') {
  return page.evaluate((targetSelector) => {
    const visible = (element) => {
      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0
    }
    const toRect = (element) => {
      const r = element.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
    const panel = document.querySelector(targetSelector)
    const rects = [...document.querySelectorAll('.panel')].filter(visible).map(toRect)
    const interactive = [...document.querySelectorAll('button, input, [role="button"], [tabindex]')]
      .filter(visible)
      .map((element) => ({
        tag: element.tagName,
        label: element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 70) || '',
        rect: toRect(element),
        disabled: element.disabled === true,
      }))
    const safeRects = ['.minimap-wrap', '.action-bar', '.chat-box'].map((selectorName) => {
      const element = document.querySelector(selectorName)
      return element && visible(element) ? { selector: selectorName, rect: toRect(element) } : null
    }).filter(Boolean)
    const playerPoint = window.__game?.player?.pos?.clone?.()
    let character = null
    if (playerPoint && window.__game.engine?.camera) {
      playerPoint.y += window.__game.player.height * 0.5
      playerPoint.project(window.__game.engine.camera)
      const x = (playerPoint.x * 0.5 + 0.5) * innerWidth
      const y = (-playerPoint.y * 0.5 + 0.5) * innerHeight
      character = { left: x - 42, top: y - 112, right: x + 42, bottom: y + 18, width: 84, height: 130 }
    }
    return {
      target: panel ? toRect(panel) : null,
      panels: rects,
      safeRects,
      character,
      interactive,
      documentOverflow: document.documentElement.scrollWidth > innerWidth || document.body.scrollWidth > innerWidth,
      safeShell: (() => {
        const element = document.querySelector('.hud-safe-shell')
        return element && visible(element) ? toRect(element) : null
      })(),
    }
  }, selector)
}

async function assertGeometry(ctx, scenario, selector = '.panel', options = {}) {
  const geometry = await panelGeometry(ctx.page, ctx.viewport, selector)
  const allInside = geometry.panels.every((rect) => inside(rect, ctx.viewport))
  ctx.check(scenario, 'visible panels stay inside the viewport with 8px clearance', allInside, JSON.stringify(geometry.panels), 'major', geometry)
  ctx.check(scenario, 'document has no horizontal overflow', !geometry.documentOverflow, String(geometry.documentOverflow), 'major', geometry)
  const targets = geometry.interactive.filter(({ disabled }) => !disabled)
  const smallTarget = targets.find(({ rect }) => rect.width < 24 || rect.height < 24)
  ctx.check(scenario, 'interactive targets are at least 24x24 CSS px', !smallTarget, smallTarget ? JSON.stringify(smallTarget) : '', 'major', geometry)
  if (options.selector && geometry.target) {
    ctx.check(scenario, `${options.selector} is inside the viewport`, inside(geometry.target, ctx.viewport), JSON.stringify(geometry.target), 'major', geometry)
  }
  if (geometry.safeShell) {
    ctx.check(scenario, 'HUD safe shell stays inside the viewport', inside(geometry.safeShell, ctx.viewport, 0), JSON.stringify(geometry.safeShell), 'major', geometry)
  }
  return geometry
}

async function focusVisibility(ctx, scenario, selector) {
  const result = await ctx.page.evaluate((targetSelector) => {
    const elements = [...document.querySelectorAll(`${targetSelector} button:not(:disabled), ${targetSelector} input, ${targetSelector} [tabindex="0"]`)]
    let hidden = null
    for (let i = 0; i < Math.min(elements.length, 18); i++) {
      elements[i].focus()
      const rect = elements[i].getBoundingClientRect()
      const style = getComputedStyle(elements[i])
      const visible = style.visibility !== 'hidden' && style.display !== 'none' && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
      if (!visible) { hidden = i; break }
    }
    return { count: elements.length, hidden }
  }, selector)
  ctx.check(scenario, 'keyboard focus is not hidden or clipped', result.hidden == null, result.hidden == null ? `${result.count} controls sampled` : `control index ${result.hidden}`, 'major')
}

async function setQuestFixture(page, { qid, status = 'active', progress = [], npcId, clear = true, longText = false }) {
  await resetUi(page)
  await page.evaluate(async ({ id, nextStatus, nextProgress, npc, shouldClear, makeLong }) => {
    const game = window.__game
    if (shouldClear) for (const questId of Object.keys(game.questState)) delete game.questState[questId]
    if (id && nextStatus) game.questState[id] = { status: nextStatus, progress: nextProgress }
    if (makeLong) {
      const module = await import('/src/game/data/quests.js')
      const quest = module.QUESTS[id]
      quest.text = `${quest.text} ${quest.text} ${quest.text} ${quest.text}`
    }
    game.refreshQuestUI()
    game.refreshDialog(npc)
  }, { id: qid, nextStatus: status, nextProgress: progress, npc: npcId, shouldClear: clear, makeLong: longText })
  await waitVisible(page, '.dialog-window')
}

async function assertDialogRail(ctx, scenario) {
  const geometry = await panelGeometry(ctx.page, ctx.viewport, '.dialog-window')
  const rail = geometry.target
  const characterCollision = intersects(rail, geometry.character)
  const safeCollision = geometry.safeRects.filter(({ rect }) => intersects(rail, rect))
  ctx.check(scenario, 'interaction rail has 8px viewport clearance', inside(rail, ctx.viewport), JSON.stringify(rail), 'major', geometry)
  ctx.check(scenario, 'interaction rail does not cover projected player', !characterCollision, JSON.stringify({ rail, character: geometry.character }), 'major', geometry)
  ctx.check(scenario, 'interaction rail does not collide with minimap/actionbar/chat', safeCollision.length === 0, JSON.stringify(safeCollision), 'major', geometry)
  await assertMinimapStationary(ctx, scenario)
  return geometry
}

async function assertTooltip(ctx, scenario, item, { fixed = false, equippedText = null, noOverlap = false } = {}) {
  const tooltip = ctx.page.locator('.tooltip-layer.item-tooltip:visible').last()
  await tooltip.waitFor({ state: 'visible', timeout: Number(process.env.UI_TIMEOUT || 12000) })
  const text = await tooltip.innerText()
  const expectedStats = statLines(item)
  const tooltipBox = rectFromBox(await tooltip.boundingBox())
  const rail = rectFromBox(await ctx.page.locator('.dialog-window').boundingBox())
  const card = rectFromBox(await ctx.page.locator(`.quest-reward-card[data-reward-option]:has-text("${item.name}")`).first().boundingBox().catch(() => null))
  const complete = rectFromBox(await ctx.page.locator('.quest-detail-actions .primary-action').boundingBox().catch(() => null))
  ctx.check(scenario, 'tooltip contains the exact reward name', text.includes(item.name), text, 'major', { tooltip: tooltipBox, text })
  ctx.check(scenario, 'tooltip contains rarity, slot, and a real stat line', text.includes(RARITY[item.rarity]?.name || item.rarity)
    && text.includes(slotName(item.slot)) && expectedStats.some((line) => text.includes(line)), text, 'major', { tooltip: tooltipBox, text })
  ctx.check(scenario, 'tooltip is mounted outside the scrollable dialog body', await tooltip.evaluate((element) => element.parentElement === document.body && !element.closest('.dialog-window .panel-body')), '', 'major', { tooltip: tooltipBox })
  const insideRail = !rail || (tooltipBox.left >= rail.left - 1 && tooltipBox.right <= rail.right + 1 && tooltipBox.top >= rail.top - 1 && tooltipBox.bottom <= rail.bottom + 1)
  const compact = tooltipBox.width <= 281 && tooltipBox.height <= 321
  const placementOk = ctx.inputMode === 'touch'
    ? inside(tooltipBox, ctx.viewport) && compact
    : inside(tooltipBox, ctx.viewport) && insideRail && compact
  ctx.check(scenario, ctx.inputMode === 'touch'
    ? 'touch tooltip is an independent viewport-safe limited sheet'
    : 'tooltip stays inside rail and viewport with 8px inset', placementOk, JSON.stringify({ tooltip: tooltipBox, rail }), 'major', { tooltip: tooltipBox, rail })
  if (fixed) ctx.check(scenario, 'fixed reward tooltip identifies the fixed receipt', text.includes('Fixed reward'), text, 'major', { tooltip: tooltipBox, text })
  if (equippedText) ctx.check(scenario, 'reward tooltip compares against the expected equipment state', text.includes(equippedText), text, 'major', { tooltip: tooltipBox, text })
  if (noOverlap) ctx.check(scenario, 'valid tooltip placement does not cover active card and Complete', !(intersects(tooltipBox, card) && intersects(tooltipBox, complete)), JSON.stringify({ tooltip: tooltipBox, card, complete }), 'major', { tooltip: tooltipBox, card, complete })
  return { text, tooltipBox }
}

async function bringIntoScrollView(locator) {
  await locator.evaluate((element) => element.scrollIntoView({ block: 'start', inline: 'nearest' }))
  await new Promise((resolve) => setTimeout(resolve, 60))
}

async function hoverAt(page, locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('hover target has no bounding box')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(80)
}

async function clickAt(page, locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('click target has no bounding box')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(80)
}

async function openRewardDetail(page, npcId, qid, progress = [1]) {
  await setQuestFixture(page, { qid, status: 'active', progress, npcId })
  const offer = page.getByRole('button', { name: new RegExp(QUESTS[qid].name) }).first()
  await clickAt(page, offer)
  await waitVisible(page, `.quest-detail[data-quest-id="${qid}"]`)
}

async function runCharacterSelectAndHud(ctx) {
  const { page } = ctx
  await page.goto(UI_URL, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.reload({ waitUntil: 'domcontentloaded' })
  ctx.check('character select', 'character select renders', await page.locator('.char-select').isVisible(), '', 'blocker')
  ctx.check('character select', 'name field has an accessible label', await page.getByLabel('Character Name').isVisible(), '', 'major')
  ctx.check('character select', 'Enter World starts disabled without class', await page.getByRole('button', { name: 'Enter World', exact: true }).isDisabled(), '', 'major')
  await page.locator('#cs-name').fill(`Mage${Date.now().toString().slice(-8)}`)
  await page.locator('.cs-class-card').filter({ hasText: 'Mage' }).click()
  ctx.check('character select', 'class selection enables Enter World', !(await page.getByRole('button', { name: 'Enter World', exact: true }).isDisabled()), '', 'major')
  await ctx.shot('character-select')
  await page.getByRole('button', { name: 'Enter World', exact: true }).click()
  await waitForPlaying(page)
  await page.waitForTimeout(250)
  const hud = await panelGeometry(page, ctx.viewport, '.player-frame')
  ctx.minimapBaseline = rectFromBox(await page.locator('.minimap-wrap').boundingBox())
  ctx.check('mage spawn HUD', 'player frame and action bar mount', await page.locator('.player-frame').count() === 1 && await page.locator('.action-bar').count() === 1, '', 'blocker')
  const playerFrameText = await page.locator('.player-frame').innerText()
  const redundantPlayerChrome = await page.locator('.player-frame .unit-class, .player-frame .unit-reaction, .player-frame .unit-kind, .player-frame .resource-label').count()
  ctx.check('mage spawn HUD', 'player frame keeps values inside bars without redundant labels', !/Mana|\bHP\b|Friendly|PLAYER/.test(playerFrameText) && redundantPlayerChrome === 0 && /\d+\/\d+/.test(playerFrameText), playerFrameText, 'major')
  ctx.check('mage spawn HUD', 'spawn HUD has no horizontal overflow', !hud.documentOverflow, JSON.stringify(hud), 'major', hud)
  await ctx.shot('mage-spawn-hud')
  // Chromium's software WebGL path can monopolize the main thread at the
  // 5120px fixture size. Freeze the already-verified scene after the HUD
  // capture so subsequent DOM interaction measures UI, not GPU scheduling.
  if (ctx.viewport[0] >= 2560) await page.evaluate(() => window.__game.engine.stop())
}

async function runTargetStates(ctx) {
  const { page } = ctx
  await page.evaluate(() => {
    const game = window.__game
    const find = (test) => [...game.mobs.values()].find(test)
    const hostile = find((mob) => !mob.dead && !mob.tpl.neutral)
    const neutral = find((mob) => !mob.dead && mob.tpl.neutral)
    const elite = find((mob) => !mob.dead && mob.elite)
    if (!hostile || !neutral || !elite) throw new Error('target fixtures missing')
    window.__uiTargetFixtures = { hostile: hostile.id, neutral: neutral.id, elite: elite.id, eliteHp: elite.hp }
    game.setTarget(hostile)
  })
  await waitVisible(page, '.target-frame')
  await page.waitForTimeout(100)
  ctx.check('target states', 'hostile target uses color without a visible reaction label', await page.locator('.target-reaction-hostile').count() === 1 && await page.locator('.target-frame [aria-label="Hostile"]').count() === 0 && !/Hostile/.test(await page.locator('.target-frame').innerText()), await page.locator('.target-frame').getAttribute('class'), 'major')
  await page.evaluate(() => window.__game.setTarget(window.__game.mobs.get(window.__uiTargetFixtures.neutral)))
  await page.waitForTimeout(100)
  ctx.check('target states', 'neutral target uses color without a visible reaction label', await page.locator('.target-reaction-neutral').count() === 1 && await page.locator('.target-frame [aria-label="Neutral"]').count() === 0 && !/Neutral/.test(await page.locator('.target-frame').innerText()), await page.locator('.target-frame').getAttribute('class'), 'major')
  await page.evaluate(() => {
    const game = window.__game
    const elite = game.mobs.get(window.__uiTargetFixtures.elite)
    game.setTarget(elite)
  })
  await page.waitForTimeout(60)
  ctx.check('target states', 'elite target exposes a compact elite marker', await page.locator('.target-frame .elite-mark').count() === 1, '', 'major')
  await page.evaluate(() => {
    const game = window.__game
    const elite = game.mobs.get(window.__uiTargetFixtures.elite)
    elite.dead = true
    elite.hp = 0
    game.syncTarget()
  })
  await page.waitForTimeout(60)
  ctx.check('target states', 'dead target keeps identity and says Dead', await page.locator('.target-frame .target-dead').innerText() === 'Dead' && await page.locator('.target-frame .unit-name').count() === 1, '', 'major')
  await page.evaluate(() => {
    const game = window.__game
    const elite = game.mobs.get(window.__uiTargetFixtures.elite)
    elite.dead = false
    elite.hp = window.__uiTargetFixtures.eliteHp
    game.setTarget(null)
  })
  await ctx.shot('target-state-fixtures')
}

async function runQuestRail(ctx) {
  const { page } = ctx
  await setQuestFixture(page, { qid: 'threatWithin', status: null, progress: [], npcId: 'marshalDain', clear: true })
  await waitVisible(page, '.dialog-window')
  ctx.check('quest offer', 'character select to offer opens a single interaction rail', await page.locator('.dialog-offer').count() >= 1, '', 'major')
  await assertDialogRail(ctx, 'quest offer')
  await ctx.shot('quest-offer')
  await page.locator('.dialog-offer').first().click({ force: true, noWaitAfter: true })
  await waitVisible(page, '.quest-detail[data-quest-id="threatWithin"]')
  await assertDialogRail(ctx, 'quest detail')
  const detailGeometry = await assertGeometry(ctx, 'quest detail', '.dialog-window', { selector: 'dialog rail' })
  const sticky = rectFromBox(await page.locator('.quest-detail-actions').boundingBox())
  ctx.check('quest detail', 'sticky primary actions remain visible', !!sticky && inside(sticky, ctx.viewport, 8) && sticky.bottom <= detailGeometry.target.bottom + 1, JSON.stringify(sticky), 'major', { sticky, rail: detailGeometry.target })
  await page.getByRole('button', { name: 'Accept', exact: true }).click({ force: true, noWaitAfter: true })
  await page.waitForTimeout(150)
  const questStatus = await page.evaluate(() => window.__game.questState.threatWithin?.status)
  ctx.check('quest detail', 'Accept sends the Game intent and activates the quest', questStatus === 'active', questStatus || 'missing', 'major')
  await ctx.shot('quest-detail')
  await page.keyboard.press('Escape')
  ctx.check('Escape order', 'Escape closes dialog before target/windows', await page.locator('.dialog-window').count() === 0, '', 'major')
}

async function runLongQuest(ctx) {
  const { page } = ctx
  await setQuestFixture(page, { qid: 'threatWithin', status: null, progress: [], npcId: 'marshalDain', clear: true, longText: true })
  await page.locator('.dialog-offer').first().click({ force: true, noWaitAfter: true })
  await waitVisible(page, '.quest-detail')
  const text = await page.locator('.quest-text').innerText()
  const body = page.locator('.dialog-window .panel-body')
  const overflow = await body.evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }))
  const sticky = rectFromBox(await page.locator('.quest-detail-actions').boundingBox())
  ctx.check('long quest text', 'long text remains readable and scrollable', text.length > QUESTS.threatWithin.text.length, `text length ${text.length}`, 'major', { textLength: text.length, overflow })
  ctx.check('long quest text', 'long text has no horizontal overflow', overflow.scrollWidth === overflow.clientWidth, JSON.stringify(overflow), 'major', overflow)
  ctx.check('long quest text', 'sticky actions remain visible with long content', !!sticky && sticky.bottom <= ctx.viewport[1] - 8, JSON.stringify(sticky), 'major', { sticky })
  await body.evaluate((element) => { element.scrollTop = element.scrollHeight })
  await page.waitForTimeout(80)
  ctx.check('long quest text', 'Complete/Accept remains reachable after scrolling', await page.locator('.quest-detail-actions .game-button').count() > 0 && await page.locator('.quest-detail-actions .game-button').first().isVisible(), '', 'major')
  await ctx.shot('quest-long-text')
  await page.keyboard.press('Escape')
}

async function runChooseOneRewards(ctx) {
  const { page } = ctx
  await openRewardDetail(page, 'sisterAnna', 'chiefWhiskerfang')
  const cards = page.locator('.choose-one .quest-reward-card')
  const complete = page.locator('.quest-detail-actions .primary-action')
  const items = ['dawnshireBlade', 'emberStaff', 'abbeyMace', 'dawnreachBow'].map((id) => ITEM_TEMPLATES[id])
  ctx.check('choose-one reward', 'all choose-one options render as inspectable cards', await cards.count() === items.length, String(await cards.count()), 'major')
  ctx.check('choose-one reward', 'Complete is disabled before explicit selection', await complete.isDisabled(), '', 'major')
  ctx.check('choose-one reward', 'no reward is preselected', await cards.filter({ has: page.locator('.reward-selected-label') }).count() === 0 && await page.locator('.quest-reward-card.selected').count() === 0, '', 'major')

  await bringIntoScrollView(cards.nth(0))
  await hoverAt(page, cards.nth(0))
  const hoverTip = await assertTooltip(ctx, 'choose-one hover reward', items[0], { noOverlap: true })
  await ctx.shot('reward-hover-right-rail')
  await bringIntoScrollView(cards.nth(1))
  await cards.nth(1).focus()
  const focusTip = await assertTooltip(ctx, 'choose-one keyboard focus', items[1], { noOverlap: true })
  ctx.check('choose-one reward', 'hover and focus reveal the same reward facts', focusTip.text.includes(items[1].name) && hoverTip.text.includes(items[0].name), '', 'major')
  ctx.check('choose-one reward', 'desktop reward cards do not expose touch-only actions', await page.evaluate(() => [...document.querySelectorAll('.quest-reward-actions')].every((element) => getComputedStyle(element).display === 'none')), '', 'major')
  await bringIntoScrollView(cards.nth(1))
  await cards.nth(1).click({ force: true })
  ctx.check('choose-one reward', 'click chooses exactly one option', await page.locator('.quest-reward-card.selected').count() === 1 && await cards.nth(1).evaluate((element) => element.classList.contains('selected')), '', 'major')
  ctx.check('choose-one reward', 'Complete enables only after explicit selection', !(await complete.isDisabled()), '', 'major')
  await bringIntoScrollView(cards.nth(0))
  await cards.nth(0).focus()
  await cards.nth(0).press('Enter')
  ctx.check('choose-one reward', 'Enter changes selection to the focused option', await cards.nth(0).evaluate((element) => element.classList.contains('selected')) && await page.locator('.quest-reward-card.selected').count() === 1, '', 'major')
  await cards.nth(0).press('ArrowRight')
  ctx.check('choose-one reward', 'arrow keys move reward focus without completing', await page.evaluate(() => document.activeElement?.classList.contains('quest-reward-card')), '', 'major')
  await page.keyboard.press('Escape')
  ctx.check('choose-one reward', 'Escape closes the dialog in the expected priority order', await page.locator('.dialog-window').count() === 0, '', 'major')
  await openRewardDetail(page, 'sisterAnna', 'chiefWhiskerfang')
  ctx.check('choose-one reward', 'selection clears when the dialog is reopened', await page.locator('.quest-reward-card.selected').count() === 0, '', 'major')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

async function runFixedRewardAndComparison(ctx) {
  const { page } = ctx
  await page.evaluate(() => {
    const game = window.__game
    game.debugGive('paddedVest')
    const index = game.player.bags.findIndex((item) => item?.id === 'paddedVest')
    game.player.equipItem(index)
    game.syncStore(true)
  })
  await openRewardDetail(page, 'marshalDain', 'wolfPelts', [6])
  const fixed = page.locator('.quest-reward-card').first()
  const item = ITEM_TEMPLATES.paddedVest
  const fixedBox = rectFromBox(await fixed.boundingBox())
  const fixedInfoVisible = await fixed.getByRole('button', { name: 'Info', exact: true }).isVisible()
  const fixedActionsValid = ctx.inputMode === 'touch'
    ? fixedInfoVisible
    : await fixed.getByRole('button', { name: 'Select', exact: true }).count() === 0 && !fixedInfoVisible
  ctx.check('fixed reward', ctx.inputMode === 'touch'
    ? 'touch fixed reward stays compact with an explicit Info control'
    : 'desktop fixed reward is a compact row with touch actions hidden', fixedBox.height <= 64 && fixedActionsValid, JSON.stringify(fixedBox), 'major')
  await bringIntoScrollView(fixed)
  await hoverAt(page, fixed)
  await assertTooltip(ctx, 'fixed reward equipped comparison', item, { fixed: true, equippedText: 'Equipped:' })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const game = window.__game
    game.player.unequip('chest')
    game.syncStore(true)
  })
  await openRewardDetail(page, 'marshalDain', 'wolfPelts', [6])
  const emptyFixed = page.locator('.quest-reward-card').first()
  await bringIntoScrollView(emptyFixed)
  await hoverAt(page, emptyFixed)
  await assertTooltip(ctx, 'fixed reward empty-slot comparison', item, { fixed: true, equippedText: 'Empty slot' })
  await ctx.shot('reward-fixed-empty-slot')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

async function runTouchReward(ctx) {
  const { page } = ctx
  await openRewardDetail(page, 'sisterAnna', 'chiefWhiskerfang')
  const card = page.locator('.quest-reward-card').first()
  await bringIntoScrollView(card)
  const before = await page.evaluate(() => ({ chosen: window.__game.questState.chiefWhiskerfang?.chosen, bags: window.__game.player.bags.length }))
  await card.getByRole('button', { name: 'Info', exact: true }).click({ force: true })
  ctx.check('touch reward', 'touch Info opens a separate limited tooltip sheet', await page.locator('.tooltip-layer.item-tooltip:visible').count() === 1 && await card.locator('.reward-inline-inspection').count() === 0, '', 'major')
  await card.getByRole('button', { name: 'Select', exact: true }).click({ force: true })
  const after = await page.evaluate(() => ({ chosen: window.__game.questState.chiefWhiskerfang?.chosen, bags: window.__game.player.bags.length }))
  ctx.check('touch reward', 'touch Select chooses but does not complete or mutate bags', await card.evaluate((element) => element.classList.contains('selected')) && after.chosen === before.chosen && after.bags === before.bags && await page.locator('.dialog-window').count() === 1, JSON.stringify({ before, after }), 'major')
  ctx.check('touch reward', 'touch targets are at least 44x44 CSS px', await page.evaluate(() => [...document.querySelectorAll('.reward-info-button, .reward-select-button')].every((element) => { const r = element.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 })), '', 'major')
  await ctx.shot('reward-touch-select')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
}

async function runWindowsAndSidecars(ctx) {
  const { page } = ctx
  const windows = [
    ['bags', '.bags-window', 'Bags'],
    ['character', '.character-window', 'Character'],
    ['talents', '.talents-window', 'Talents'],
    ['help', '.help-window', 'Help'],
    ['map', '.world-map', 'Map'],
  ]
  for (const [key, selector, name] of windows) {
    console.log(`[uicheck] ${ctx.label} window ${name} start`)
    await openWindow(page, key, selector)
    await assertMinimapStationary(ctx, name)
    await assertGeometry(ctx, name, selector, { selector: name })
    await focusVisibility(ctx, name, selector)
    await ctx.shot(`window-${slug(name)}`)
    console.log(`[uicheck] ${ctx.label} window ${name} done`)
  }
  await resetUi(page)
  await page.evaluate(() => window.__store.setState({ windows: { bags: true, character: true, quests: false, talents: false, help: false, map: false } }))
  await waitVisible(page, '.bags-window')
  await waitVisible(page, '.character-window')
  await assertMinimapStationary(ctx, 'Character + Bags sidecar')
  const sidecar = await panelGeometry(page, ctx.viewport)
  ctx.check('Character + Bags sidecar', 'Character and Bags coexist as sidecars', await page.locator('.bags-window').isVisible() && await page.locator('.character-window').isVisible(), '', 'major', sidecar)
  ctx.check('Character + Bags sidecar', 'Character/Bags sidecar layout does not overflow', !sidecar.documentOverflow && sidecar.panels.every((rect) => inside(rect, ctx.viewport)), JSON.stringify(sidecar.panels), 'major', sidecar)
  await ctx.shot('character-bags-sidecar')

  await resetUi(page)
  await page.evaluate(() => {
    const game = window.__game
    for (const questId of Object.keys(game.questState)) delete game.questState[questId]
    game.questState.threatWithin = { status: 'active', progress: [1] }
    game.questState.wolfPelts = { status: 'active', progress: [6] }
    game.questState.loggersPlight = { status: 'completed', progress: [1] }
    game.refreshQuestUI()
  })
  await openWindow(page, 'quests', '.quest-log')
  ctx.check('Quest Log', 'Quest Log exposes Active, Ready, and Completed tabs', await page.getByRole('tab', { name: /Active/ }).count() === 1 && await page.getByRole('tab', { name: /Ready/ }).count() === 1 && await page.getByRole('tab', { name: /Completed/ }).count() === 1, '', 'major')
  await page.getByRole('tab', { name: /Ready/ }).click({ force: true, noWaitAfter: true })
  ctx.check('Quest Log', 'Ready tab shows a complete objective with current/count', await page.locator('.quest-log-entry.ready').count() >= 1 && await page.locator('.quest-log-objectives .objective-count').first().innerText() === '6/6', '', 'major')
  await page.getByRole('tab', { name: /Completed/ }).click({ force: true, noWaitAfter: true })
  ctx.check('Quest Log', 'Completed tab keeps completed quest visible', await page.locator('.quest-log-entry.completed').count() >= 1, '', 'major')
  await assertGeometry(ctx, 'Quest Log', '.quest-log', { selector: 'Quest Log' })
  await ctx.shot('quest-log')
  await resetUi(page)
}

async function runVendorAndLoot(ctx) {
  const { page } = ctx
  await page.evaluate(() => {
    const game = window.__game
    game.debugGive('breadLoaf')
    const npc = game.npcs.get('vendorBram')
    game.player.pos.set(npc.pos.x + 1, game.world.groundHeight(npc.pos.x + 1, npc.pos.z), npc.pos.z)
    game.interactNpc('vendorBram')
  })
  await waitVisible(page, '.vendor-window')
  await assertMinimapStationary(ctx, 'Vendor')
  ctx.check('Vendor', 'Vendor exposes buy stock and sell sidecar', await page.locator('.vendor-row').count() > 0 && await page.locator('.vendor-sell').isVisible(), '', 'major')
  await hoverAt(page, page.locator('.vendor-row').first())
  const vendorTip = page.locator('.tooltip-layer.item-tooltip:visible').last()
  await vendorTip.waitFor({ state: 'visible' })
  ctx.check('Vendor', 'Vendor item tooltip is inside the viewport', inside(rectFromBox(await vendorTip.boundingBox()), ctx.viewport), '', 'major')
  await assertGeometry(ctx, 'Vendor', '.vendor-window', { selector: 'Vendor' })
  await ctx.shot('vendor')
  await page.keyboard.press('Escape')

  await page.evaluate(() => {
    const game = window.__game
    const mob = [...game.mobs.values()][0]
    game.debugGive('paddedVest')
    const item = game.player.bags.find(Boolean)
    mob.dead = true
    mob.lootItems = [{ ...item, uid: `loot-${Date.now()}-0` }, { ...item, uid: `loot-${Date.now()}-1` }]
    window.__lootFixture = { mobId: mob.id, item: mob.lootItems[0] }
  })
  for (const [x, y, name] of [[8, 8, 'top-left'], [ctx.viewport[0] - 8, 8, 'top-right'], [8, ctx.viewport[1] - 8, 'bottom-left'], [ctx.viewport[0] - 8, ctx.viewport[1] - 8, 'bottom-right']]) {
    await page.mouse.move(x, y)
    await page.evaluate(({ mobId, x: cursorX, y: cursorY }) => window.__store.setState({ loot: { mobId, items: window.__game.mobs.get(mobId).lootItems, x: cursorX, y: cursorY } }), { mobId: await page.evaluate(() => window.__lootFixture.mobId), x, y })
    await waitVisible(page, '.loot-window')
    const box = rectFromBox(await page.locator('.loot-window').boundingBox())
    ctx.check('Loot corners', `${name} loot stays clamped inside viewport`, inside(box, ctx.viewport), JSON.stringify(box), 'major', { corner: [x, y], loot: box })
    await ctx.shot(`loot-${name}`)
    if (name === 'bottom-right') {
      const before = box
      await page.locator('.loot-row').first().click({ force: true, noWaitAfter: true })
      await page.waitForTimeout(80)
      const after = rectFromBox(await page.locator('.loot-window').boundingBox())
      ctx.check('Loot corners', 'partial loot preserves its original position', !!after && Math.abs(after.left - before.left) <= 1 && Math.abs(after.top - before.top) <= 1, JSON.stringify({ before, after }), 'major')
    } else {
      await page.keyboard.press('Escape')
    }
  }
  await page.keyboard.press('Escape')
}

async function runDeathEscapeAndExclusiveWindows(ctx) {
  const { page } = ctx
  await resetUi(page)
  await page.evaluate(() => {
    const state = window.__store.getState()
    window.__store.setState({
      loot: { mobId: 'escape', items: [], x: 20, y: 20 },
      vendor: { npcId: 'vendorBram', name: 'Bram Goodbarrel' },
      dialog: { npcId: 'marshalDain', name: 'Marshal Dain', offers: [], greeting: 'Escape fixture' },
      windows: { bags: true, character: false, quests: false, talents: false, help: false, map: false },
      player: { ...state.player, dead: false },
    })
  })
  await page.keyboard.press('Escape')
  const afterLoot = await page.evaluate(() => window.__store.getState())
  ctx.check('Escape order', 'first Escape closes Loot before Vendor/Dialog/windows', !afterLoot.loot && !!afterLoot.vendor && !!afterLoot.dialog && afterLoot.windows.bags, JSON.stringify({ loot: afterLoot.loot, vendor: afterLoot.vendor, dialog: afterLoot.dialog, windows: afterLoot.windows }), 'major')
  await page.keyboard.press('Escape')
  const afterVendor = await page.evaluate(() => window.__store.getState())
  ctx.check('Escape order', 'second Escape closes Vendor', !afterVendor.vendor && !!afterVendor.dialog, JSON.stringify({ vendor: afterVendor.vendor, dialog: afterVendor.dialog }), 'major')
  await page.keyboard.press('Escape')
  const afterDialog = await page.evaluate(() => window.__store.getState())
  ctx.check('Escape order', 'third Escape closes Dialog', !afterDialog.dialog && afterDialog.windows.bags, JSON.stringify({ dialog: afterDialog.dialog, windows: afterDialog.windows }), 'major')
  await page.keyboard.press('Escape')
  const afterWindows = await page.evaluate(() => window.__store.getState())
  ctx.check('Escape order', 'fourth Escape closes ordinary windows', !Object.values(afterWindows.windows).some(Boolean), JSON.stringify(afterWindows.windows), 'major')

  await page.evaluate(() => {
    const game = window.__game
    game.player.dead = true
    game.player.hp = 0
    game.syncStore(true)
  })
  await waitVisible(page, '.death-overlay')
  ctx.check('Death overlay', 'Death overlay blocks with Release Spirit', await page.locator('.death-overlay').isVisible() && await page.getByRole('button', { name: 'Release Spirit' }).isVisible(), '', 'major')
  const deathBox = rectFromBox(await page.locator('.death-overlay').boundingBox())
  ctx.check('Death overlay', 'Death overlay remains inside the viewport', inside(deathBox, ctx.viewport, 0), JSON.stringify(deathBox), 'major')
  await ctx.shot('death-overlay')
  await page.evaluate(() => window.__game.releaseSpirit())
  await page.waitForTimeout(100)
  ctx.check('Death overlay', 'Release Spirit clears the death overlay', await page.locator('.death-overlay').count() === 0, '', 'major')
}

async function runTooltipEdgesAndPerformance(ctx) {
  const { page } = ctx
  const action = page.locator('.action-slot:not(.empty)').first()
  if (await action.count()) {
    await hoverAt(page, action)
    const tip = page.locator('.spell-tooltip:visible').last()
    await tip.waitFor({ state: 'visible', timeout: 2500 })
    ctx.check('tooltips', 'action tooltip stays inside viewport', inside(rectFromBox(await tip.boundingBox()), ctx.viewport), '', 'major')
    await ctx.shot('tooltip-actionbar')
  } else {
    ctx.check('tooltips', 'an action slot with a spell exists for tooltip coverage', false, 'no non-empty action slot', 'major')
  }
  await page.mouse.move(12, 12)
  const source = readFileSync('src/ui/Nameplates.jsx', 'utf8')
  ctx.check('nameplate performance', 'Nameplates keeps per-frame data out of React state', source.includes('style.transform') && source.includes('requestAnimationFrame') && source.includes('setPlates(list.map'), source.slice(0, 220), 'major')
  const stability = await page.evaluate(() => new Promise((resolve) => {
    const root = document.querySelector('.nameplates')
    const before = root?.children.length || 0
    let childMutations = 0
    const observer = new MutationObserver((records) => {
      childMutations += records.reduce((sum, record) => sum + record.addedNodes.length + record.removedNodes.length, 0)
    })
    if (root) observer.observe(root, { childList: true })
    setTimeout(() => {
      observer.disconnect()
      resolve({ before, after: root?.children.length || 0, childMutations })
    }, 30000)
  }))
  ctx.check('nameplate performance', 'nameplate node count stays stable for 30 seconds', stability.before === stability.after && stability.childMutations === 0, JSON.stringify(stability), 'major', stability)
  metrics.performance = stability
}

async function runRangerSpawn(browser) {
  const viewport = [1440, 810]
  const { context, page, errors } = await createContext(browser, viewport, { touch: false })
  const ctx = makeContext(page, viewport)
  try {
    await page.goto(UI_URL, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('#cs-name').fill(`Ranger${Date.now().toString().slice(-7)}`)
    await page.locator('.cs-class-card').filter({ hasText: 'Ranger' }).click()
    await page.getByRole('button', { name: 'Enter World', exact: true }).click()
    await waitForPlaying(page)
    await page.waitForTimeout(300)
    ctx.check('ranger spawn HUD', 'Ranger spawns player, pet, and target-capable HUD', await page.locator('.player-frame').count() === 1 && await page.locator('.pet-frame').count() === 1 && await page.locator('.action-bar').count() === 1, '', 'blocker')
    await page.evaluate(() => {
      const game = window.__game
      const mob = [...game.mobs.values()].find((candidate) => !candidate.dead && !candidate.tpl.neutral)
      game.setTarget(mob)
    })
    await waitVisible(page, '.target-frame')
    ctx.check('ranger spawn HUD', 'Ranger pet and target coexist in the combat read', await page.locator('.pet-frame').innerText().then((text) => text.includes('Wolf Pup')) && await page.locator('.target-frame').count() === 1, '', 'major')
    await ctx.shot('ranger-spawn-hud')
    if (errors.length) ctx.check('no console/page errors', 'Ranger spawn has no browser errors', false, errors.join(' | '), 'blocker')
  } finally {
    await context.close()
  }
}

async function runViewport(browser, viewport, inputMode = 'mouse') {
  const { context, page, errors } = await createContext(browser, viewport, { touch: inputMode === 'touch' })
  const ctx = makeContext(page, viewport, inputMode)
  try {
    await runScenario(ctx, 'character select + Mage HUD', () => runCharacterSelectAndHud(ctx))
    if (process.env.UI_ONLY_REWARDS === '1') {
      if (viewport[0] === 5120) await runScenario(ctx, 'fixed and choose-one reward inspection', () => runChooseOneRewards(ctx).then(() => runFixedRewardAndComparison(ctx)))
      return
    }
    await runScenario(ctx, 'hostile neutral elite dead targets', () => runTargetStates(ctx))
    await runScenario(ctx, 'quest offer/detail and rail geometry', () => runQuestRail(ctx))
    await runScenario(ctx, 'long quest text and sticky actions', () => runLongQuest(ctx))
    await runScenario(ctx, 'progression windows and sidecars', () => runWindowsAndSidecars(ctx))
    await runScenario(ctx, 'Vendor and four-corner Loot', () => runVendorAndLoot(ctx))
    await runScenario(ctx, 'Escape priority and Death overlay', () => runDeathEscapeAndExclusiveWindows(ctx))
    if (viewport[0] === 5120) {
      await runScenario(ctx, 'fixed and choose-one reward inspection', () => runChooseOneRewards(ctx).then(() => runFixedRewardAndComparison(ctx)))
    } else if (viewport[0] === 1280) {
      await runScenario(ctx, 'fixed reward edge inspection', () => runFixedRewardAndComparison(ctx))
    }
    if (inputMode === 'touch') await runScenario(ctx, 'touch reward Info and Select', () => runTouchReward(ctx))
    if (viewport[0] === 1440 && process.env.UI_SKIP_PERFORMANCE !== '1') await runScenario(ctx, 'tooltip edge and nameplate performance', () => runTooltipEdgesAndPerformance(ctx))
    if (errors.length) ctx.check('no console/page errors', 'no console/page errors', false, errors.join(' | '), 'blocker')
    else ctx.check('no console/page errors', 'no console/page errors', true, '', 'blocker')
  } finally {
    await context.close()
  }
}

const services = await startUiServices()
let browser = await launchBrowser()
try {
  console.log('TEST MATRIX')
  console.log(VIEWPORTS.map(([width, height]) => `- ${width}x${height}: character select, Mage HUD, target states, rail, windows, sidecars, Vendor, Loot corners, Death, tooltips${width === 1280 || width === 5120 ? ', rewards' : ''}`).join('\n'))
  console.log('\nKNOWN RISKS')
  console.log(metrics.knownRisks.map((risk) => `- ${risk}`).join('\n'))
  for (const viewport of VIEWPORTS) {
    console.log(`[uicheck] ${viewportLabel(viewport)} start`)
    try {
      await runViewport(browser, viewport, viewport[0] === 1280 ? 'touch' : 'mouse')
    } catch (error) {
      console.warn(`[uicheck] ${viewportLabel(viewport)} browser retry: ${error.message}`)
      failures.push({ viewport: viewportLabel(viewport), inputMode: viewport[0] === 1280 ? 'touch' : 'mouse', scenario: 'viewport lifecycle', name: 'browser context remains available', detail: error.message, kind: 'blocker' })
      if (!browser.isConnected()) browser = await launchBrowser()
      await runViewport(browser, viewport, viewport[0] === 1280 ? 'touch' : 'mouse')
    }
    console.log(`[uicheck] ${viewportLabel(viewport)} complete`)
  }
  if (process.env.UI_SKIP_RANGER !== '1') {
    try {
      await runRangerSpawn(browser)
    } catch (error) {
      const fallbackBrowser = await launchBrowser()
      try {
        await runRangerSpawn(fallbackBrowser)
      } catch (fallbackError) {
        failures.push({ viewport: '1440x810', inputMode: 'mouse', scenario: 'ranger spawn HUD', name: 'scenario completed without an exception', detail: `${error.message}; fallback: ${fallbackError.message}`, kind: 'blocker' })
      } finally {
        await fallbackBrowser.close()
      }
    }
  }
} finally {
  await browser.close()
  services.cleanup()
}

const summary = {
  generatedAt: metrics.generatedAt,
  viewports: metrics.viewports,
  checks: { pass: metrics.checks.filter((check) => check.status === 'PASS').length, fail: metrics.checks.filter((check) => check.status === 'FAIL').length },
  scenarios: { pass: metrics.scenarios.filter((scenario) => scenario.status === 'PASS').length, fail: metrics.scenarios.filter((scenario) => scenario.status === 'FAIL').length },
  failures: failures.map(({ viewport, inputMode, scenario, name, detail, kind }) => ({ viewport, inputMode, scenario, name, detail, kind })),
  artifacts: SHOTS,
}
writeFileSync(`${SHOTS}/metrics.json`, `${JSON.stringify(metrics, null, 2)}\n`)
writeFileSync(`${SHOTS}/summary.json`, `${JSON.stringify(summary, null, 2)}\n`)
console.log(`\nUI REGRESSION SUMMARY: ${summary.checks.pass} passed, ${summary.checks.fail} failed; ${summary.scenarios.pass} scenarios passed, ${summary.scenarios.fail} failed`)
console.log(`Evidence: ${SHOTS}`)
if (failures.length) {
  console.error('FAILURES')
  for (const failure of failures) console.error(`- [${failure.kind}] ${failure.viewport} ${failure.scenario}: ${failure.name} — ${failure.detail}`)
  process.exitCode = 1
}
