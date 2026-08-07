// Emberline UI sweep: screenshots every surface, checks focus containment and
// catches viewport overflow at the product's acceptance resolutions.
import { chromium } from 'playwright'
import { spawn, execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const URL = process.env.UI_URL || 'http://localhost:5199'
const SHOTS = 'shots/ui-consistency'
const VIEWPORTS = (process.env.UI_VIEWPORTS
  ? process.env.UI_VIEWPORTS.split(',').map((size) => size.split('x').map(Number))
  : [[1280, 720], [1440, 810], [1920, 1080], [3440, 1440], [900, 600]])
mkdirSync(SHOTS, { recursive: true })

for (const port of [8791, 5199]) {
  try { execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null`) } catch {}
}

const processes = []
const launch = (command, args) => processes.push(spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }))
const cleanup = () => processes.forEach((child) => { try { child.kill('SIGKILL') } catch {} })
process.on('exit', cleanup)
process.on('SIGINT', () => { cleanup(); process.exit(1) })
launch('node', ['server/index.js'])
launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5199', '--strictPort'])
await new Promise((resolve) => setTimeout(resolve, 3500))

const failures = []
const metrics = []
const check = (ok, message) => { if (!ok) failures.push(message) }

async function createCharacter(page, name) {
  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.fill('#cs-name', name)
  await page.getByText('Mage', { exact: true }).click()
  await page.getByText('Enter World', { exact: true }).click()
  await page.waitForFunction(() => window.__store?.getState()?.phase === 'playing' && window.__game?.player, null, { timeout: 15000 })
  await page.waitForTimeout(500)
}

async function openWindow(page, key, selector, name) {
  await page.keyboard.press(key)
  await page.locator(selector).waitFor({ state: 'visible', timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
  const layout = await page.evaluate(() => {
    const active = [...document.querySelectorAll('.panel')].filter((panel) => getComputedStyle(panel).visibility !== 'hidden')
    const overflow = document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth
    const outside = active.some((panel) => {
      const rect = panel.getBoundingClientRect()
      return rect.left < -1 || rect.top < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1
    })
    return { overflow, outside, focusable: active.reduce((count, panel) => count + panel.querySelectorAll('button:not(:disabled), [tabindex="0"], input').length, 0) }
  })
  check(!layout.overflow, `${name}: horizontal overflow`)
  check(!layout.outside, `${name}: active panel outside viewport`)
  metrics.push({ name, layout })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(120)
}

async function openInteraction(page, name, npcId) {
  await page.evaluate((id) => {
    const game = window.__game
    const npc = game.npcs.get(id)
    game.player.pos.set(npc.pos.x + 1, game.world.groundHeight(npc.pos.x + 1, npc.pos.z), npc.pos.z)
    game.interactNpc(id)
  }, npcId)
  await page.locator('.dialog-window').waitFor({ state: 'visible', timeout: 5000 })
  await page.screenshot({ path: `${SHOTS}/${name}-offers.png` })
  const geometry = await page.evaluate(() => {
    const rail = document.querySelector('.dialog-window').getBoundingClientRect()
    const point = window.__game.player.pos.clone()
    point.y += window.__game.player.height * 0.5
    point.project(window.__game.engine.camera)
    const x = (point.x * 0.5 + 0.5) * innerWidth
    const y = (-point.y * 0.5 + 0.5) * innerHeight
    const character = { left: x - 42, top: y - 112, right: x + 42, bottom: y + 18 }
    return { rail: { left: rail.left, top: rail.top, right: rail.right, bottom: rail.bottom }, character }
  })
  const rail = geometry.rail
  const character = geometry.character
  const viewport = page.viewportSize()
  const inside = rail.left >= 8 && rail.top >= 8 && rail.right <= viewport.width - 8 && rail.bottom <= viewport.height - 8
  const intersects = rail.left < character.right && rail.right > character.left && rail.top < character.bottom && rail.bottom > character.top
  check(inside, `${name}: interaction surface outside viewport`)
  check(!intersects, `${name}: interaction surface covers projected player`)

  const first = page.locator('.dialog-offer').first()
  await first.focus()
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    const insideSurface = await page.evaluate(() => !!document.activeElement?.closest('.dialog-window'))
    check(insideSurface, `${name}: tab escaped interaction surface at step ${i}`)
  }
  await page.screenshot({ path: `${SHOTS}/${name}-focus.png` })
  metrics.push({ name, geometry, inside, intersects })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(120)
}

const browser = await chromium.launch()
for (const [width, height] of VIEWPORTS) {
  const label = `${width}x${height}`
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  page.setDefaultNavigationTimeout(15000)
  page.on('pageerror', (error) => failures.push(`${label}: ${error.message}`))
  try {
    console.log(`[ui-consistency] ${label} start`)
    await createCharacter(page, `Sweep${width}`)
    console.log(`[ui-consistency] ${label} playing`)
    await page.screenshot({ path: `${SHOTS}/${label}-spawn.png` })
    for (const [key, selector, name] of [
      ['b', '.bags-window', 'bags'],
      ['c', '.character-window', 'character'],
      ['n', '.talents-window', 'talents'],
      ['h', '.help-window', 'help'],
      ['m', '.world-map', 'world-map'],
    ]) await openWindow(page, key, selector, `${label}-${name}`)

    await openInteraction(page, `${label}-dialog`, 'marshalDain')
    await page.evaluate(() => {
      const game = window.__game
      const npc = game.npcs.get('vendorBram')
      game.player.pos.set(npc.pos.x + 1, game.world.groundHeight(npc.pos.x + 1, npc.pos.z), npc.pos.z)
      game.interactNpc('vendorBram')
    })
    await page.locator('.vendor-window').waitFor({ state: 'visible', timeout: 5000 })
    await page.screenshot({ path: `${SHOTS}/${label}-vendor.png` })
    await page.keyboard.press('Escape')

    await page.evaluate(() => {
      const game = window.__game
      const item = Object.values(game.player.equipment).find(Boolean) || game.player.bags.find(Boolean)
      window.__store.setState({ loot: { mobId: 'ui-check', items: [item], x: window.innerWidth - 12, y: window.innerHeight - 12 } })
    })
    await page.locator('.loot-window').waitFor({ state: 'visible', timeout: 5000 })
    await page.screenshot({ path: `${SHOTS}/${label}-loot.png` })
    const lootPosition = await page.locator('.loot-window').boundingBox()
    check(lootPosition?.x >= 8 && lootPosition?.y >= 8 && lootPosition?.x + lootPosition.width <= width - 8 && lootPosition?.y + lootPosition.height <= height - 8, `${label}: loot clamp failed`)
    await page.keyboard.press('Escape')

    await page.evaluate(() => window.__store.setState({ toasts: [{ id: 'ui-sweep', text: 'Quest route updated', kind: 'quest' }] }))
    await page.screenshot({ path: `${SHOTS}/${label}-feedback.png` })
    await page.evaluate(() => {
      const state = window.__store.getState()
      window.__store.setState({ player: { ...state.player, dead: true } })
    })
    await page.screenshot({ path: `${SHOTS}/${label}-death.png` })
    await page.evaluate(() => {
      const state = window.__store.getState()
      window.__store.setState({ player: { ...state.player, dead: false }, toasts: [] })
    })
  } catch (error) {
    failures.push(`${label}: ${error.message}`)
  } finally {
    await context.close()
  }
}

await browser.close()
writeFileSync('shots/ui-consistency-metrics.json', `${JSON.stringify(metrics, null, 2)}\n`)
console.log(`UI consistency metrics: ${metrics.length}`)
console.log(failures.length ? `FAILURES: ${failures.join(' | ')}` : 'UI CONSISTENCY CHECK PASSED')
cleanup()
process.exit(failures.length ? 1 : 0)
