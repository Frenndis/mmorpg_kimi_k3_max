// Renders main/recovered screenshots side by side for human visual review.
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const root = resolve(process.env.VISUAL_COMPARE_ROOT || 'shots/ui-recovery')
const viewports = [[1280, 720], [1366, 768], [1440, 810], [1920, 1080]]
const states = [
  '01-spawn-npcs-pet', '02-enemy-target', '03-combat', '04-quest-fixed-reward',
  '05-quest-choose-one', '06-character', '07-bags-item-tooltip',
]
const browser = await chromium.launch()
try {
  for (const [width, height] of viewports) {
    const viewport = `${width}x${height}`
    const output = `${root}/comparisons/${viewport}`
    mkdirSync(output, { recursive: true })
    const context = await browser.newContext({ viewport: { width: width * 2, height: height + 30 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    for (const state of states) {
      const main = `data:image/png;base64,${readFileSync(`${root}/main/${viewport}/${state}.png`).toString('base64')}`
      const recovered = `data:image/png;base64,${readFileSync(`${root}/recovered/${viewport}/${state}.png`).toString('base64')}`
      await page.setContent(`<style>*{box-sizing:border-box}html,body{margin:0;background:#08090a;color:#d7c389;font:12px system-ui;overflow:hidden}.labels{height:30px;display:grid;grid-template-columns:1fr 1fr;align-items:center;text-align:center}.pair{display:flex}.pair img{display:block;width:${width}px;height:${height}px;object-fit:contain}</style><div class="labels"><b>main baseline</b><b>codex/ui-recovery</b></div><div class="pair"><img src="${main}"><img src="${recovered}"></div>`)
      await page.locator('.pair img').last().waitFor({ state: 'visible' })
      await page.screenshot({ path: `${output}/${state}.png`, animations: 'disabled' })
    }
    await context.close()
  }
} finally {
  await browser.close()
}
