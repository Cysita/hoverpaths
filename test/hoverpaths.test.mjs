import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { probe } from '../src/index.mjs'
import { localURL, routeConfig, menuConfig, plan, suiteConfig } from '../src/routes.mjs'
import { verdict } from '../src/verdict.mjs'

let browser
before(async () => { browser = await chromium.launch() })
after(async () => { await browser?.close() })

const menu = {
  trigger: '#a', sibling: '#b', target: '#dest', warmupMs: 5, timeoutMs: 250,
  state: { attribute: 'data-active', open: 'yes', closed: 'no' }
}

async function fixture(t, script = '') {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.setContent(`
    <style>
      button {position:absolute;width:160px;height:48px;left:50px;top:50px}
      #b {top:98px} #dest {left:250px;top:200px}
    </style>
    <button id="a" data-active="yes">A</button>
    <button id="b" data-active="no">B</button>
    <button id="dest">Destination</button>
    <script>
      const a = document.querySelector('#a'), b = document.querySelector('#b')
      function switchRow() {
        a.dataset.active = 'no'
        b.dataset.active = 'yes'
      }
      ${script}
    </script>
  `)
  return page
}

test('rejects external URLs, credentials, typos and degenerate inputs', () => {
  for (const url of ['https://example.org', 'http://localhost.evil', 'http://a@localhost', 'file:///tmp']) {
    assert.throws(() => localURL(url))
  }
  assert.equal(localURL('http://[::1]:8080').port, '8080')
  assert.throws(() => routeConfig({ kind: 'diagonal', steps: 0 }))
  assert.throws(() => routeConfig({ kind: 'pause', pause: 15 }), /Unknown/)
  assert.throws(() => routeConfig({ kind: 'switch', to: null }), /fractions/)
  assert.throws(() => menuConfig({ ...menu, state: { ...menu.state, open: 'no' } }))
  assert.throws(() => menuConfig({ ...menu, state: { ...menu.state, mode: 'presence' } }), /Unknown/)
  assert.throws(() => menuConfig({ ...menu, state: { attribute: 'x', mode: 'absent' } }), /Unknown/)
  assert.throws(() => routeConfig({ kind: 'switch', backtrackPx: 8 }), /Unknown/)
  assert.throws(() => routeConfig({ kind: 'diagonal', backtrackPx: 0 }), /backtrackPx/)
  for (const errors of [null, true, { console: 'false' }, { fail: 1 }, { includeText: true }]) {
    assert.throws(() => suiteConfig({ demo: 'aim', menu, errors }), /errors/)
  }
  assert.throws(() => plan({
    trigger: { x: 0, y: 0, width: 100, height: 20 }, sibling: { x: 0, y: 50, width: 100, height: 20 },
    target: { x: 200, y: 0, width: 100, height: 20 }
  }, routeConfig('diagonal')), /misses the sibling/)
})

const checkErrors = { errors: { console: true, fail: true } }

test('runtime events are scoped to the route and hold, redacted and safe on a reused Page', async t => {
  const page = await fixture(t, `
    a.onpointerenter = () => { console.error('setup'); throw Error('warmup') }
    b.onpointerenter = () => { console.warn('ignored'); throw Error('private-exception') }
    document.querySelector('#dest').onpointermove = e => {
      if (e.clientY === 224) setTimeout(() => console.error('private-log', { value: 'private-arg' }), 35)
    }
  `)
  const observed = []
  page.on('pageerror', e => observed.push(e.message))
  page.on('console', msg => observed.push(msg.type()))
  const listeners = () => ['pageerror', 'console'].map(key => page.listeners(key))
  const original = listeners()
  const plain = await probe(page, menu)
  assert.equal(plain.status, 'pass')
  assert.equal(plain.code, 'reached')
  assert.equal(plain.errors.console, null)
  assert.equal(plain.errors.pageerror, 1)
  assert.deepEqual(listeners(), original)
  assert.deepEqual(observed, ['error', 'warmup', 'warning', 'private-exception', 'error'])

  const strict = await probe(page, menu, 'diagonal', checkErrors)
  assert.deepEqual([strict.status, strict.code, strict.pathCode], ['fail', 'runtime', 'reached'])
  assert.equal(strict.at.hit, 'target')
  assert.deepEqual(listeners(), original)
  const { events } = strict.errors
  assert.deepEqual(events.map(e => e.type), ['pageerror', 'console'])
  assert.ok(events[0].t >= 0 && events[0].t < strict.travelMs)
  assert.ok(events[1].t > strict.travelMs && events[1].t <= strict.totalMs)
  assert.ok(events.every(event => Object.keys(event).sort().join() === 't,type'))
  assert.doesNotMatch(JSON.stringify([plain, strict]), /private-|ignored|warmup"/)
  await page.evaluate(() => console.error('after hold'))
  assert.equal(strict.errors.console, 1)
  assert.equal(observed.length, 11)
})

test('console monitoring is opt-in, including for the switch hold', async t => {
  const page = await fixture(t, `
    b.onpointerenter = () => {
      switchRow()
      setTimeout(() => console.error('cleanup'), 210)
    }
  `)
  const first = await probe(page, menu, 'switch', { errors: { fail: true } })
  assert.equal(first.code, 'switched')
  assert.deepEqual(first.errors, { pageerror: 0, console: null, events: [] })
  await page.evaluate(() => { a.dataset.active = 'yes'; b.dataset.active = 'no' })
  const second = await probe(page, menu, 'switch', checkErrors)
  assert.deepEqual([second.code, second.pathCode], ['runtime', 'switched'])
  assert.ok(second.latencyMs <= second.route.budgetMs)
  assert.equal(second.errors.console, 1)
  assert.ok(second.errors.events[0].t > second.travelMs + 100)
})

test('error bursts keep per-channel counts and never mask a path failure or invalid input', async t => {
  for (const [change, code] of [['switchRow()', 'diverted'], ['b.after(b.cloneNode())', 'input']]) {
    const page = await fixture(t, `
      b.onpointerenter = () => {
        ${change}
        for (let i = 0; i < 37; i++) console.error('repeat', i)
        throw Error('also failed')
      }
    `)
    const result = await probe(page, menu, 'diagonal', checkErrors)
    assert.equal(result.code, code)
    assert.equal(result.status, code === 'input' ? 'invalid' : 'fail')
    assert.equal(result.errors.console, 37)
    assert.equal(result.errors.pageerror, 1)
    assert.equal(result.errors.events.length, 33)
    assert.equal(result.errors.events.at(-1).type, 'pageerror')
    assert.equal(page.listenerCount('pageerror') + page.listenerCount('console'), 0)
  }
})

test('listeners are removed when the Page closes during a move', async t => {
  const page = await fixture(t, 'b.onpointerenter = () => { throw Error("interrupt") }')
  page.once('pageerror', () => page.close())
  assert.equal((await probe(page, menu, 'diagonal', checkErrors)).status, 'invalid')
  assert.equal(page.listenerCount('pageerror') + page.listenerCount('console'), 0)
})

test('presence markers work with portalled content mounted only when open', async t => {
  const marker = { ...menu, state: { attribute: 'data-popup-open', mode: 'presence' } }
  const script = `
    const dest = document.querySelector('#dest')
    dest.remove()
    a.onpointerenter = () => {
      a.toggleAttribute('data-popup-open', true)
      document.body.append(dest)
    }
    function openNext() {
      a.removeAttribute('data-popup-open')
      b.setAttribute('data-popup-open', 'yes')
      dest.remove()
    }
  `
  const run = async (action, route, cfg = marker) => probe(await fixture(t, script + action), cfg, route)
  const back = await run('', { kind: 'diagonal', backtrackPx: 8 })
  assert.equal(back.code, 'reached')
  assert.equal(back.moves[1].x, back.moves[0].x - 8)
  assert.equal(back.moves.length, 17)
  assert.equal((await run('', { kind: 'diagonal', backtrackPx: 120 })).status, 'invalid')
  assert.equal((await run('b.onpointerenter = openNext', 'diagonal')).code, 'diverted')
  assert.equal((await run('b.onpointerenter = openNext', 'switch')).code, 'switched')
  // Remove after capture so the trusted move itself can still be observed.
  const lost = await run('b.onpointermove = () => b.remove()', 'diagonal')
  assert.equal(lost.code, 'dropped')
  assert.equal(lost.at.stateOK, false)
  const typo = await run('', 'elbow', { ...marker, state: { ...marker.state, attribute: 'data-typo' } })
  assert.equal(typo.status, 'invalid')
  assert.match(typo.detail, /presence attribute/)
})

test('event gap diagnostics exclude the scheduled pause and never fail a route', () => {
  const planned = [{ x: 1, y: 1 }, { x: 2, y: 2, hold: 120 }, { x: 3, y: 3 }, { x: 4, y: 4 }]
  const moves = [{ t: 0 }, ...planned.map((point, i) => ({
    ...point, inputMs: [5, 28, 168, 270][i], t: 310, sampleIndex: 0
  }))]
  const samples = [{ hit: 'target', t: 311, active: true, available: true, stateOK: true }]
  const result = verdict({ moves, planned, samples, route: { kind: 'pause' } })
  assert.equal(result.code, 'reached')
  assert.equal(result.maxMoveGapMs, 102)
  assert.equal(result.pauseGapMs, 140)
})

test('false preconditions are invalid, never a green transit', async t => {
  const page = await fixture(t)
  for (const [diff, pattern] of [
    [{ trigger: 'a[=' }, /Invalid CSS/], [{ target: 'button' }, /matched 3/],
    [{ sibling: '#absent' }, /missing or hidden/], [{ target: '#a' }, /different elements/],
    [{ state: { ...menu.state, attribute: 'typo' } }, /State attribute/]
  ]) {
    const result = await probe(page, { ...menu, ...diff })
    assert.equal(result.status, 'invalid')
    assert.match(result.detail, pattern)
  }
  await page.locator('#dest').evaluate(el => { el.style.pointerEvents = 'none' })
  assert.match((await probe(page, menu)).detail, /not hittable/)
})

test('partial closure during a pause is visible even when the final state recovers', async t => {
  const page = await fixture(t, `
    let timer
    b.onpointerenter = () => { timer = setTimeout(() => { a.dataset.active = 'no' }, 60) }
    b.onpointerleave = () => { clearTimeout(timer); a.dataset.active = 'yes' }
  `)
  const r = await probe(page, menu, { kind: 'pause', pauseMs: 180 })
  assert.equal(r.code, 'dropped')
  assert.equal(r.at.hit, 'sibling')
  assert.equal(r.samples.at(-1).active, true)
  assert.equal(r.moves.at(-1).hit, 'target')
  const stop = r.planned.findIndex(p => p.hold) + 1
  assert.ok(r.moves[stop + 1].t - r.moves[stop].t >= 160)
})

test('a visible destination can become a miss', async t => {
  const page = await fixture(t, "b.onpointerenter = () => document.querySelector('#dest').style.pointerEvents = 'none'")
  const r = await probe(page, menu)
  assert.equal(r.code, 'missed')
  assert.equal(r.samples.at(-1).available, true)
})

test('a recovered loss of hit testing during the final hold fails at the first miss', async t => {
  const page = await fixture(t, `
    const dest = document.querySelector('#dest')
    dest.onpointermove = event => {
      if (event.clientY !== 224) return // last planned point
      setTimeout(() => { dest.style.pointerEvents = 'none' }, 15)
      setTimeout(() => { dest.style.pointerEvents = 'auto' }, 78)
    }
  `)
  const r = await probe(page, menu)
  assert.equal(r.moves.at(-1).hit, 'target')
  assert.equal(r.samples.at(-1).hit, 'target')
  const miss = r.samples.find(s => s.t > r.travelMs && s.hit !== 'target')
  assert.equal(miss?.available, true)
  assert.equal(r.code, 'missed')
  assert.deepEqual(r.at, miss)
})

test('a pointer shield is distinct from an unresponsive state signal', async t => {
  const blocked = await fixture(t, "b.style.pointerEvents = 'none'; b.onpointerenter = switchRow")
  const r = await probe(blocked, menu, 'switch')
  assert.equal(r.code, 'blocked')
  assert.ok(r.entryMs > 0)
  assert.equal(r.moves.at(-1).hit, 'other')
  const both = await fixture(t, "b.onpointerenter = () => { b.dataset.active = 'yes' }")
  assert.equal((await probe(both, menu, 'switch')).code, 'unsettled')
})

test('a late but ultimately successful switch still violates the budget', async t => {
  const page = await fixture(t, 'b.onpointerenter = () => setTimeout(switchRow, 300)')
  const r = await probe(page, menu, { kind: 'switch', budgetMs: 80 })
  assert.equal(r.code, 'late')
  assert.ok(r.latencyMs > 80)
  assert.equal(r.at.switched, true)
})

const busySwitch = `
    b.onpointerenter = () => {
      const start = performance.now()
      while (performance.now() - start < 230) {} // block the actual event handler
      switchRow()
    }
  `

test('synchronous pointerenter work counts even before pointermove is delivered', async t => {
  const page = await fixture(t, busySwitch)
  const r = await probe(page, menu, 'switch')
  assert.equal(r.samples.at(-1).switched, true)
  assert.equal(r.code, 'late')
  assert.ok(r.latencyMs >= 229, 'missing the 230 ms handler: ' + r.latencyMs)
  const entry = r.moves.find(move => move.hit === 'sibling')
  assert.ok(entry.t - r.entryMs >= 229)
})

test('an actual sibling hit counts at a fractional edge of its initial rectangle', async t => {
  const page = await fixture(t, busySwitch + "a.style.top = '50.625px'; b.style.top = '98.625px'")
  const r = await probe(page, menu, { kind: 'switch', steps: 4 })
  assert.equal(r.code, 'late')
  assert.equal(r.entryMs, r.moves.find(move => move.hit === 'sibling').inputMs)
  assert.ok(r.latencyMs >= 229)
})

async function cliReport(t) {
  const root = resolve('hoverpaths-report')
  await mkdir(root, { recursive: true })
  const temp = await mkdtemp(join(root, 'test-'))
  t.after(async () => {
    assert.equal(dirname(temp), root)
    await rm(temp, { recursive: true, force: true })
  })
  const run = async (path, expected, ...flags) => {
    const output = await promisify(execFile)(process.execPath, ['cli.mjs', path, '--out', temp, ...flags])
      .catch(error => error)
    assert.equal(output.code ?? 0, expected, output.stderr || output.stdout)
    return { ...JSON.parse(await readFile(join(temp, 'results.json'))), stdout: output.stdout }
  }
  return { temp, run }
}

test('CLI error flags survive case export, trace inspection and private replay', async t => {
  const { temp, run } = await cliReport(t)
  const json = 'examples/errors.json'
  const warning = await run(json, 0, '--console-errors')
  assert.match(warning.stdout, /PASS.*reached.*pageerror=1 console.error=1/)
  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(2500)
  await page.goto(pathToFileURL(join(temp, 'index.html')).href)
  assert.equal(await page.locator('#errorMode').innerText(), 'Report only')
  assert.equal(await page.locator('#events button').count(), 2)
  assert.match(await page.locator('#matrix').innerText(), /2 errors/)

  const result = await run(json, 1, '--console-errors', '--fail-on-error')
  assert.match(result.stdout, /FAIL.*runtime \(reached\).*pageerror=1 console.error=1/)
  const [{ config, trace }] = result.cases
  assert.deepEqual(config.errors, checkErrors.errors)
  await page.reload()
  assert.equal(await page.locator('#share, #practice, a[href^="http"]').count(), 0)
  assert.equal(await page.locator('#headline').innerText(), 'Target reached with errors')
  assert.equal(await page.locator('#after').isVisible(), false)
  assert.equal(await page.locator('#errorTrack .marker').count(), 2)
  for (const [i, event] of trace.errors.events.entries()) {
    await page.locator('#events button').nth(i).click()
    assert.equal(Number(await page.locator('#time').inputValue()), event.t)
  }
  assert.match(await page.locator('#hit').innerText(), /target/)
  await page.locator('#jump').click()
  assert.equal(Number(await page.locator('#time').inputValue()), trace.at.t)
  await page.locator('#test').click()
  const spec = await page.locator('#code').innerText()
  assert.match(spec, /case-01.json/)
  assert.doesNotMatch(spec, /#textures|Stale preview/)
  await page.keyboard.press('Escape')
  const save = page.waitForEvent('download')
  await page.locator('#save').click()
  const path = join(temp, 'saved.json')
  await (await save).saveAs(path)
  assert.deepEqual(JSON.parse(await readFile(path)), config)
  const replay = await run(path, 1)
  assert.equal(replay.cases[0].trace.code, 'runtime')
  assert.deepEqual(replay.cases[0].trace.errors.events.map(e => e.type), ['pageerror', 'console'])
})

test('CLI on an independent horizontal menu: report, offline replay and exit codes', async t => {
  const { temp, run } = await cliReport(t)
  const html = await readFile('examples/transit.html')
  const server = createServer((req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end(html))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const config = JSON.parse(await readFile('examples/transit.json'))
  config.url = 'http://127.0.0.1:' + server.address().port
  config.name = '</script><script>window.injected = true</script>'
  const input = join(temp, 'input.json')
  await writeFile(input, JSON.stringify(config))
  const { cases } = await run(input, 1)
  assert.deepEqual(cases.map(c => c.trace.code), ['reached', 'diverted', 'diverted', 'switched'])
  assert.ok(cases.every(c => !c.trace.image))

  const page = await browser.newPage()
  t.after(() => page.close())
  page.setDefaultTimeout(2500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.goto(pathToFileURL(join(temp, 'index.html')).href)
  assert.equal(await page.evaluate(() => window.injected), undefined)
  assert.equal(await page.locator('#headline').innerText(), 'Sibling took over')
  assert.equal(await page.locator('#plot image').count(), 0)
  assert.equal(await page.locator('#share, #practice, a[href^="http"]').count(), 0)
  const reportURL = page.url()
  await page.locator('#test').click()
  const code = await page.locator('#code').textContent()
  assert.match(code, /case-02\.json/)
  assert.doesNotMatch(code, /127\.0|#trains|window\.injected/)
  assert.equal(await page.locator('#caseLink').getAttribute('download'), 'case-02.json')
  await page.keyboard.press('Escape')
  const download = page.waitForEvent('download')
  await page.locator('#save').click()
  const saved = join(temp, 'saved.json')
  await (await download).saveAs(saved)
  assert.deepEqual(JSON.parse(await readFile(saved)), cases[1].config)
  await page.locator('#matrix button').last().click()
  assert.equal(page.url(), reportURL)
  assert.equal(await page.locator('#headline').innerText(), 'Switched in time')
  assert.deepEqual(errors, [])
  const single = await run(saved, 1)
  assert.deepEqual(single.cases.map(c => c.trace.code), ['diverted'])
  await writeFile(input, JSON.stringify(cases[3].config))
  await run(input, 0)
  config.menu.trigger = '???'
  config.routes = ['diagonal']
  await writeFile(input, JSON.stringify(config))
  assert.equal((await run(input, 2)).cases[0].trace.status, 'invalid')
  await page.reload()
  assert.equal(await page.locator('#plot').isVisible(), false)
  assert.equal(await page.locator('#test').isVisible(), false)
})
