import { execFileSync, spawn } from 'node:child_process'
import { chromium } from 'playwright'

export const UI_URL = process.env.UI_URL || 'http://localhost:5199'
export const UI_PORT = Number(process.env.UI_PORT || 5199)
export const REALM_PORT = Number(process.env.REALM_PORT || 8791)

export function killPort(port) {
  try {
    const output = execFileSync('lsof', ['-ti', `:${port}`], { encoding: 'utf8' })
    for (const value of output.split(/\s+/).filter(Boolean)) {
      const pid = Number(value)
      if (Number.isInteger(pid) && pid > 1) {
        try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
      }
    }
  } catch { /* no process is listening */ }
}

export async function waitForHttp(url, timeout = 20000) {
  const deadline = Date.now() + timeout
  let lastError = 'not attempted'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
      lastError = `HTTP ${response.status}`
    } catch (error) {
      lastError = error.message
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`)
}

export async function startUiServices() {
  killPort(REALM_PORT)
  killPort(UI_PORT)
  const children = []
  const spawnService = (args, label) => {
    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    })
    child.stdout.on('data', (data) => {
      if (process.env.UI_VERBOSE) process.stdout.write(`[${label}] ${String(data)}`)
    })
    child.stderr.on('data', (data) => {
      if (process.env.UI_VERBOSE) process.stderr.write(`[${label}:err] ${String(data)}`)
    })
    children.push(child)
    return child
  }

  spawnService(['server/index.js'], 'realm')
  spawnService(['node_modules/vite/bin/vite.js', '--port', String(UI_PORT), '--strictPort'], 'vite')
  await waitForHttp(UI_URL)
  await new Promise((resolve) => setTimeout(resolve, 500))

  let closed = false
  const cleanup = () => {
    if (closed) return
    closed = true
    for (const child of children) {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
    killPort(REALM_PORT)
    killPort(UI_PORT)
  }
  process.once('exit', cleanup)
  process.once('SIGINT', () => { cleanup(); process.exit(130) })
  return { children, cleanup }
}

export async function launchBrowser() {
  return chromium.launch()
}

export function attachBrowserErrors(page) {
  const errors = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('WebSocket connection')) {
      errors.push(`console: ${message.text()}`)
    }
  })
  return errors
}

export async function createContext(browser, viewport, { touch = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: viewport[0], height: viewport[1] },
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: false,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(Number(process.env.UI_TIMEOUT || 12000))
  page.setDefaultNavigationTimeout(15000)
  return { context, page, errors: attachBrowserErrors(page) }
}

export async function waitForPlaying(page) {
  await page.waitForFunction(() => window.__store?.getState()?.phase === 'playing' && window.__game?.player, null, { timeout: 15000 })
  await page.locator('.hud').waitFor({ state: 'visible' })
}

export async function startCharacter(page, { name, className = 'Mage', screenshotPath } = {}) {
  await page.goto(UI_URL, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#cs-name').fill(name)
  await page.locator('.cs-class-card').filter({ hasText: className }).click()
  if (screenshotPath) await page.screenshot({ path: screenshotPath, fullPage: true })
  await page.getByRole('button', { name: 'Enter World', exact: true }).click()
  await waitForPlaying(page)
  await page.waitForTimeout(250)
}

export async function screenshot(page, path) {
  await page.screenshot({ path, animations: 'disabled' })
}

export function rectFromBox(box) {
  if (!box) return null
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width, height: box.height }
}

export function intersects(a, b) {
  return !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

export function inside(rect, viewport, margin = 8) {
  return !!rect
    && rect.left >= margin
    && rect.top >= margin
    && rect.right <= viewport[0] - margin
    && rect.bottom <= viewport[1] - margin
}
