#!/usr/bin/env node
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { defaults, replayCase } from './src/index.mjs'
import { errorConfig, suiteConfig } from './src/routes.mjs'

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

const previews = [
  { demo: 'stale', name: 'Stale preview' },
  { demo: 'clean', name: 'Fixed preview' }
].map(item => suiteConfig({
  ...item, menu: { trigger: '#brushes', sibling: '#textures', target: '#chisel' },
  errors: { console: true, fail: true },
  routes: ['elbow', 'diagonal'].map(kind => ({ kind, from: [0.62, 0.5], to: [0.59, 0.5] }))
}))

const usage = `Hoverpaths · submenu regression checks

  node cli.mjs --demo [--out directory]
  node cli.mjs --demo-errors [--out directory]
  node cli.mjs menu.json [--console-errors] [--fail-on-error] [--snapshots] [--out directory]

  --demo           Compare three built-in menus and include playground.html
  --demo-errors    Compare a broken preview with its fix (hoverpaths-report/errors)
  --console-errors Count error-level console messages as well as pageerror
  --fail-on-error  Fail passing paths on any monitored error (default: report only)
  --snapshots      Include a cropped image of the initial menu in the HTML
  --out            Write index.html, results.json and case-NN.json here
                   (default: hoverpaths-report, matching files replaced)
  --headed         Show Chromium during the run
  --help           Print these options

  Errors are counted from departure through the final hold. No error text is saved.
  Error flags apply to JSON inputs and are preserved in saved cases.`

function errorSummary({ errors }) {
  if (!errors) return ''
  const channels = ['pageerror=' + errors.pageerror]
  if (errors.console !== null) channels.push('console.error=' + errors.console)
  const first = errors.events[0]
  if (first) channels.push('first ~' + first.t + ' ms')
  return ' · ' + channels.join(' ')
}

async function runCase(browser, config, options) {
  const context = await browser.newContext({
    viewport: config.viewport, serviceWorkers: 'block', acceptDownloads: false
  })
  try {
    return await replayCase(await context.newPage(), config, {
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
    'demo-errors': { type: 'boolean' }, 'console-errors': { type: 'boolean' }, 'fail-on-error': { type: 'boolean' },
    out: { type: 'string' }, help: { type: 'boolean', short: 'h' }
  } })
  if (values.help) return console.log(usage)
  const errorDemo = values['demo-errors']
  const fixed = values.demo || errorDemo
  values.out ??= errorDemo ? 'hoverpaths-report/errors' : 'hoverpaths-report'
  if ((values.demo && errorDemo) || positionals.length !== (fixed ? 0 : 1) || !values.out.trim()) throw Error(usage)
  const flags = values['console-errors'] || values['fail-on-error']
  if (fixed && flags) throw Error('Use error flags with a JSON file. The two demos use fixed settings.')
  let suites = errorDemo ? previews : demo
  if (!fixed) {
    const input = suiteConfig(JSON.parse((await readFile(positionals[0], 'utf8')).replace(/^\uFEFF/, '')))
    if (flags) {
      input.errors ??= errorConfig()
      if (values['console-errors']) input.errors.console = true
      if (values['fail-on-error']) input.errors.fail = true
    }
    suites = [input]
  }

  // Only fixed suites get share links. A replay, even of a demo JSON, is private.
  const data = { cases: [] }
  if (fixed) {
    const { version } = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'))
    data.showcase = {
      home: 'https://cysita.github.io/hoverpaths/' + (errorDemo ? 'errors.html' : ''),
      repo: 'https://github.com/Cysita/hoverpaths', version, errorDemo
    }
  }
  const browser = await chromium.launch({ headless: !values.headed })
  data.browser = 'Chromium ' + browser.version()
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
          route.kind.padEnd(9), trace.pathCode ? trace.code + ' (' + trace.pathCode + ')' : trace.code,
          metric === undefined ? trace.detail : metric + ' ms'].join(' ') + errorSummary(trace))
      }
    }
  } finally {
    await browser.close()
  }
  await report(data, values.out)
  if (values.demo) {
    await copyFile(new URL('./demo/index.html', import.meta.url), join(values.out, 'playground.html'))
  }
  const errors = data.cases.some(c => c.trace.status === 'invalid')
  const regression = data.cases.some(({ trace }, i) => {
    if (values.demo) return trace.code !== expected[i]
    if (!errorDemo) return trace.status !== 'pass'
    const broken = i === 1
    return trace.code !== (broken ? 'runtime' : 'reached') ||
      trace.errors?.pageerror !== Number(broken) || trace.errors?.console !== Number(broken)
  })
  if (fixed) console.log(regression
    ? 'Unexpected demo result. Inspect the report.'
    : errorDemo ? 'All four paths reached Chisel. Only the stale diagonal reported both errors.'
      : 'Expected demo results: 9 passes and 3 intentional failures.')
  process.exitCode = errors ? 2 : regression ? 1 : 0
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 2
})
