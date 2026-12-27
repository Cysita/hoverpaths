#!/usr/bin/env node
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { defaults, probe } from './src/index.mjs'
import { localURL, suiteConfig } from './src/routes.mjs'

const demo = [
  { demo: 'instant', name: 'Instant' },
  { demo: 'delay', name: 'Fixed delay' },
  { demo: 'aim', name: 'Directional' }
].map(item => suiteConfig({
  ...item, menu: { trigger: '#dawn', sibling: '#reef', target: '#hibiscus' },
  routes: defaults.map(kind => ({ kind, from: [0.58, 0.5] }))
}))

const expected = [
  'reached', 'diverted', 'diverted', 'switched',
  'reached', 'reached', 'reached', 'late',
  'reached', 'reached', 'reached', 'switched'
]

const usage = `Hoverpaths · submenu regression checks

  node cli.mjs --demo [--out directory]
  node cli.mjs menu.json [--snapshots] [--out directory]

  --demo        Compare three built-in menus with expected failures
  --snapshots   Include a cropped image of the initial menu in the HTML
  --out         Write index.html, results.json and case-NN.json here
                (default: hoverpaths-report, matching files replaced)
  --headed      Show Chromium during the run
  --help        Print these options`

async function runCase(browser, config, options) {
  const context = await browser.newContext({
    viewport: config.viewport, serviceWorkers: 'block', acceptDownloads: false
  })
  try {
    const page = await context.newPage()
    if (config.demo) {
      await page.goto(new URL('./demo/index.html?mode=' + config.demo, import.meta.url).href)
    } else {
      await context.route('**/*', route => {
        try {
          localURL(route.request().url())
          return route.continue()
        } catch {
          return route.abort()
        }
      })
      await context.routeWebSocket('**/*', socket => {
        try {
          localURL(socket.url().replace(/^ws/, 'http'))
          socket.connectToServer()
        } catch {
          socket.close()
        }
      })
      await page.goto(config.url, { waitUntil: 'domcontentloaded', timeout: 10000 })
      localURL(page.url())
    }
    return await probe(page, config.menu, config.routes[0], {
      screenshot: Boolean(config.demo || options.snapshots)
    })
  } catch (error) {
    return { status: 'invalid', code: 'navigation', detail: error.message.split('\n')[0] }
  } finally {
    await context.close()
  }
}

async function report(data, dir) {
  const template = await readFile(new URL('./src/report.html', import.meta.url), 'utf8')
  // Keep user-provided selectors and labels inside inert JSON, including "</script>".
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  const client = await readFile(new URL('./src/report.js', import.meta.url), 'utf8')
  const html = template.replace('/*CLIENT*/', () => client).replace('<!--DATA-->', () => json)
  await mkdir(dir, { recursive: true })
  for (const entry of data.cases) {
    await writeFile(join(dir, entry.file), JSON.stringify(entry.config, null, 2) + '\n')
  }
  await writeFile(join(dir, 'results.json'),
    JSON.stringify(data, (key, value) => key === 'image' ? undefined : value, 2) + '\n')
  const filename = join(dir, 'index.html')
  await writeFile(filename, html)
  console.log('\nReport: ' + filename)
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    demo: { type: 'boolean' }, snapshots: { type: 'boolean' }, headed: { type: 'boolean' },
    out: { type: 'string', default: 'hoverpaths-report' }, help: { type: 'boolean', short: 'h' }
  } })
  if (values.help) return console.log(usage)
  if (positionals.length !== (values.demo ? 0 : 1) || !values.out.trim()) throw Error(usage)
  const suites = values.demo ? demo :
    [suiteConfig(JSON.parse((await readFile(positionals[0], 'utf8')).replace(/^\uFEFF/, '')))]

  const browser = await chromium.launch({ headless: !values.headed })
  const data = { browser: 'Chromium ' + browser.version(), cases: [] }
  try {
    for (const [group, suite] of suites.entries()) {
      for (const route of suite.routes) {
        const config = { ...suite, routes: [route] }
        const trace = await runCase(browser, config, values)
        const id = String(data.cases.length + 1).padStart(2, '0')
        const file = 'case-' + id + '.json'
        data.cases.push({ group, file, config, trace })
        const metric = trace.latencyMs ?? trace.at?.t
        console.log([id, trace.status.toUpperCase().padEnd(7), suite.name.padEnd(13),
          route.kind.padEnd(9), trace.code, metric === undefined ? trace.detail : metric + ' ms'].join(' '))
      }
    }
  } finally {
    await browser.close()
  }
  await report(data, values.out)
  const errors = data.cases.some(c => c.trace.status === 'invalid')
  const regression = data.cases.some(({ trace }, i) =>
    values.demo ? trace.code !== expected[i] : trace.status !== 'pass')
  if (values.demo) console.log(regression
    ? 'Unexpected demo result. Inspect the report.'
    : 'Expected demo results: 9 passes and 3 intentional failures.')
  process.exitCode = errors ? 2 : regression ? 1 : 0
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 2
})
