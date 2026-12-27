// Optional offline probe. Use only trusted local Vue and TDesign release files.
import { join } from 'node:path'
import { chromium } from 'playwright'
import { probe } from '../src/index.mjs'

const modules = 'hoverpaths-report/tdesign/node_modules'
const [vue = join(modules, 'vue/dist'), tdesign = join(modules, 'tdesign-vue-next/dist')] = process.argv.slice(2)
const trigger = '.t-dropdown__menu > div:nth-child(1) > li'
const sibling = '.t-dropdown__menu > div:nth-child(2) > li'
const menu = {
  trigger, sibling, target: trigger + ' .t-dropdown__submenu li', warmupMs: 200,
  panels: { trigger: trigger + ' .t-dropdown__submenu', sibling: sibling + ' .t-dropdown__submenu' }
}

async function run(browser, steps) {
  const page = await browser.newPage({ viewport: { width: 960, height: 680 }, serviceWorkers: 'block' })
  try {
    await page.route('**/*', route => route.abort())
    await page.setContent('<!doctype html><body style="margin:80px"><div id="app"></div>')
    await page.addStyleTag({ path: join(tdesign, 'tdesign.css') })
    await page.addScriptTag({ path: join(vue, 'vue.global.prod.js') })
    await page.addScriptTag({ path: join(tdesign, 'tdesign.js') })
    await page.evaluate(() => {
      const options = ['A', 'B'].map(key => ({
        content: '菜单 ' + key, value: key, children: [{ content: '子项 ' + key, value: key + '0' }]
      }))
      Vue.createApp({
        render: () => Vue.h(TDesign.Dropdown, { options, trigger: 'click' },
          () => Vue.h(TDesign.Button, () => '打开菜单'))
      }).mount('#app')
    })
    // Only open this fixture's launcher. No mouse button input on the route.
    await page.locator('#app button').click({ timeout: 3000 })
    await page.waitForTimeout(340)
    const route = { kind: 'switch', from: [0.125, 0.95], to: [0.66, 0.36], durationMs: 220, steps }
    return await probe(page, menu, route, { errors: { console: true, fail: true } })
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch()
try {
  for (const steps of [12, 13]) {
    const { status, code, latencyMs, moves, errors, detail } = await run(browser, steps)
    console.log(JSON.stringify({ steps, status, code, latencyMs, errors,
      path: moves?.map(({ x, y }) => [x, y]), detail }))
    if (status === 'invalid') process.exitCode = 2
    else if (status === 'fail' && !process.exitCode) process.exitCode = 1
  }
} finally {
  await browser.close()
}
