const $ = id => document.getElementById(id)
const { browser, cases, showcase } = JSON.parse($('data').textContent)
const errorDemo = showcase?.errorDemo
const errorCount = trace => trace.errors ? trace.errors.pageerror + (trace.errors.console ?? 0) : 0
const labels = { elbow: 'Elbow', diagonal: 'Diagonal', pause: 'Pause on sibling', switch: 'Quick switch' }
const tracks = ['active', 'switched', 'available', 'onTarget']
const flag = (sample, key) => key === 'onTarget' ? sample.hit === 'target' : sample[key]
const titles = {
  reached: ['Reached', 'Target reached'],
  switched: ['Switched', 'Switched in time'],
  diverted: ['Diverted', 'Sibling took over'],
  dropped: ['Closed', 'Lost the original menu'],
  missed: ['Missed', 'Target hit failed'],
  blocked: ['Blocked', 'Sibling not hit'],
  unsettled: ['Unsettled', 'Switch unsettled at end'],
  late: ['Late', 'Switch over budget']
}
const ms = t => (t < 10 ? t.toFixed(1) : Math.round(t)) + ' ms'
const buttons = []
let selected, cursor, player

function add(parent, tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  parent.append(node)
  return node
}

function vector(tag, attrs, parent = $('plot')) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  parent.append(node)
  return node
}

function download(id, file, content, type = 'application/json') {
  const link = $(id)
  if (link.href) URL.revokeObjectURL(link.href)
  link.download = file
  const text = type === 'application/json' ? JSON.stringify(content, null, 2) + '\n' : content
  link.href = URL.createObjectURL(new Blob([text], { type }))
}

// Private reports never read or change the URL. Only the fixed --demo suite
// supplies IDs. The share target is independent of the current host and query.
const ids = showcase ? cases.map(({ config }) => config.demo + '-' + config.routes[0].kind) : []

function publicControls() {
  const nav = add(document.querySelector('header'), 'nav', undefined, 'links')
  if (!errorDemo) add(nav, 'a', 'Try by hand', 'link').id = 'practice'
  if (document.documentElement.hasAttribute('data-site')) {
    add(nav, 'a', errorDemo ? 'Menu policies' : 'Error demo', 'link').href = errorDemo
      ? './index.html#instant-diagonal' : './errors.html#stale-diagonal'
  }
  add(nav, 'a', 'Test your menu', 'link').href = showcase.repo + '#check-your-own-menu'
  add(nav, 'a', 'GitHub', 'link').href = showcase.repo
  const intro = $('intro')
  intro.hidden = false
  add(intro, 'p', errorDemo
    ? 'All four paths reach Chisel. Select the stale diagonal to inspect both errors.'
    : '12 recorded runs. Select a path to replay it. Three failures are intentional.')
  intro.append($('summary'))
  const paths = add(intro, 'button', 'Show paths', 'link')
  paths.id = 'paths'
  paths.setAttribute('aria-controls', 'runs')
  paths.setAttribute('aria-expanded', 'false')
  paths.onclick = () => {
    const open = paths.getAttribute('aria-expanded') !== 'true'
    paths.setAttribute('aria-expanded', String(open))
    paths.textContent = open ? 'Hide paths' : 'Show paths'
  }
  const links = $('save').parentNode
  const share = add(links, 'button', 'Copy demo link', 'link')
  links.prepend(share)
  share.id = 'share'
  const input = add(links, 'input')
  input.hidden = true
  input.id = 'shareFallback'
  input.readOnly = true
  input.setAttribute('aria-label', 'Public demo link')
  share.onclick = async () => {
    const url = input.value
    try {
      await navigator.clipboard.writeText(url)
      if (url === input.value) share.textContent = 'Link copied'
    } catch {
      if (url !== input.value) return
      input.hidden = false
      input.select()
    }
  }
}

function prepareTest({ config, file, trace }) {
  const button = $('test')
  button.hidden = trace.status === 'invalid'
  if (button.hidden) return
  // Private code references the local file. No selectors, URLs or custom
  // labels go into the clipboard or the generated test title.
  const source = showcase
    ? 'const saved = ' + JSON.stringify(config, null, 2)
    : "const saved = JSON.parse(readFileSync(new URL('./" + file + "', import.meta.url), 'utf8'))"
  const code = (showcase ? '' : "import { readFileSync } from 'node:fs'\n") +
    `import { test, expect } from 'playwright/test'
import { replayCase } from './src/index.mjs'

${source}

test.use({ viewport: saved.viewport, serviceWorkers: 'block', acceptDownloads: false })

test('submenu ' + saved.routes[0].kind, async ({ page }) => {
  const result = await replayCase(page, saved)
  if (result.errors?.events.length) {
    const { pageerror, console: consoleErrors } = result.errors
    console.warn('Hoverpaths browser errors', { pageerror, consoleErrors })
  }
  expect(result.status, result.code + ' — ' + result.detail).toBe('pass')
})
`
  $('code').textContent = code
  if (showcase) {
    $('caseLink').textContent = 'Get source ZIP'
    $('caseLink').href = showcase.repo + '/archive/refs/tags/v' + showcase.version + '.zip'
  } else {
    $('caseLink').download = file
    $('caseLink').href = $('save').href
  }
  $('setup').textContent = 'Save hoverpaths.spec.mjs next to package.json in the Hoverpaths checkout. ' +
    (showcase ? 'The built-in case is included.' : 'Save ' + file + ' beside it. Keep this JSON private.') +
    (config.url ? ' Keep your local app running.' : '') +
    ' First run npm ci and npx playwright install chromium.'
  $('assertion').textContent = trace.status === 'fail'
    ? 'This assertion expects a pass. Reproducing the recorded failure turns the test red.'
    : 'This assertion expects the same path to pass. Timing can vary between runs.'
  $('assertion').textContent += config.errors?.fail
    ? ' Monitored browser errors also fail this test.' : ' Browser errors are diagnostic only.'
  download('spec', 'hoverpaths.spec.mjs', code, 'text/javascript')
}

$('test').onclick = () => {
  $('copyStatus').textContent = ''
  $('testDialog').showModal()
}
$('close').onclick = () => $('testDialog').close()
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('code').textContent)
    $('copyStatus').textContent = 'Test copied'
  } catch {
    const range = document.createRange()
    range.selectNodeContents($('code'))
    getSelection().removeAllRanges()
    getSelection().addRange(range)
    $('copyStatus').textContent = 'Code selected. Copy it or download the file.'
  }
}

function matrix() {
  const { width, height } = cases[0].config.viewport
  $('info').textContent = browser.split('.')[0] + ' · ' + width + ' × ' + height
  for (const status of ['pass', 'fail', 'invalid']) {
    const count = cases.filter(item => item.trace.status === status).length
    add($('summary'), 'span', count + ' ' + status, 'key ' + status)
  }
  const headings = add($('kinds'), 'tr')
  add(headings, 'th', errorDemo ? 'Brush menu' : 'Menu policy').scope = 'col'
  let row
  for (const [index, { trace, config, group }] of cases.entries()) {
    const label = config.routes[0].label || labels[config.routes[0].kind]
    if (group === 0) add(headings, 'th', label).scope = 'col'
    if (group !== cases[index - 1]?.group) {
      row = add($('matrix'), 'tr')
      add(row, 'th', config.name).scope = 'row'
    }
    const button = add(add(row, 'td'), 'button', undefined, trace.status)
    const outcome = titles[trace.pathCode || trace.code]?.[0] || 'Invalid'
    const count = errorCount(trace)
    const warning = count ? count + (count === 1 ? ' error' : ' errors') : ''
    button.dataset.label = label
    button.setAttribute('aria-label', [config.name, label, outcome, warning, count && trace.status].filter(Boolean).join(' · '))
    const timing = trace.latencyMs ?? trace.at?.t
    const runtime = trace.code === 'runtime'
    add(button, 'span', runtime ? warning : outcome)
    const metric = add(button, 'small', timing == null ? '—' : ms(timing))
    if (count) add(metric, 'b', runtime ? outcome : warning)
    button.title = trace.detail
    button.onclick = () => {
      if (!showcase) return select(index)
      const paths = $('paths')
      if (paths.offsetWidth && paths.getAttribute('aria-expanded') === 'true') {
        paths.click()
        paths.focus()
      }
      location.hash = ids[index]
    }
    buttons.push(button)
  }
}

function draw(trace) {
  const { frame, image, boxes, moves, at } = trace
  const plot = $('plot')
  plot.replaceChildren()
  plot.setAttribute('viewBox', [frame.x, frame.y, frame.width, frame.height].join(' '))
  $('layout').textContent = image ? 'Initial screenshot' : 'Initial bounds'
  if (image) {
    vector('image', { ...frame, href: 'data:image/png;base64,' + image })
  } else {
    const accents = { trigger: '#5341ae', sibling: '#116d5e', target: '#345483' }
    for (const [name, rect] of Object.entries(boxes)) {
      vector('rect', { ...rect, fill: 'white', stroke: accents[name], rx: 4 })
      // Use the corner farthest from sampled points to avoid painting over labels.
      const font = Math.min(15, rect.height / 3.5, rect.width / 6)
      const half = name.length * font * 0.28
      const positions = [rect.x + 7 + half, rect.x + rect.width - 7 - half].flatMap(x =>
        [rect.y + font, rect.y + rect.height - font].map(y => ({ x, y,
          space: Math.min(...moves.map(p => Math.hypot(Math.max(0, Math.abs(x - p.x) - half), y - p.y)))
        })))
      const best = positions.sort((a, b) => b.space - a.space)[0]
      vector('text', { x: best.x, y: best.y + font / 3, 'text-anchor': 'middle',
        fill: accents[name], 'font-size': font, 'font-weight': 600 }).textContent = name
    }
  }
  const purple = '#5138dd'
  const red = '#d21f43'
  const failed = trace.status === 'fail' && trace.code !== 'runtime'
  // A pointerenter may precede the pointermove at the same location.
  const split = failed ? Math.max(0, moves.findIndex(p => p.x === at.x && p.y === at.y)) : moves.length - 1
  const size = Math.max(0.6, Math.max(frame.width / 585, frame.height / 340))
  const line = (path, color, dash) => vector('polyline', {
    points: path.map(p => p.x + ',' + p.y).join(' '), fill: 'none', stroke: color,
    'stroke-width': (color === 'white' ? 6 : 3) * size, 'stroke-linejoin': 'round',
    'stroke-linecap': 'round', 'stroke-dasharray': dash ? (6 * size + ' ' + 6 * size) : 'none'
  })
  const dot = (p, r, color, fill = 'white', width = 2) => vector('circle', {
    cx: p.x, cy: p.y, r: r * size, stroke: color, fill, 'stroke-width': width * size
  })
  $('after').hidden = split === moves.length - 1
  line(moves, 'white')
  if (failed) line(moves.slice(split), red, true)
  line(moves.slice(0, split + 1), purple)
  moves.forEach((p, i) => {
    if (!i || i === moves.length - 1) dot(p, 5.5, i > split ? red : purple)
    else if (i < split) dot(p, 2.9, purple)
    else if (i > split) dot(p, 2.1, 'white', red, 1)
  })
  const pauseIndex = trace.planned.findIndex(p => p.hold)
  if (pauseIndex >= 0) {
    const p = moves[pauseIndex + 1]
    dot(p, 7, '#714001', '#ffdf8a')
    for (const sign of [-1, 1]) vector('path', { d: 'M' + (p.x + 2 * sign * size) + ' ' +
      (p.y - 3 * size) + 'v' + 6 * size, stroke: '#714001', 'stroke-width': 2 * size })
  }
  if (failed) {
    dot(at, 9, 'white', red, 2)
    const d = 3.5 * size
    vector('path', { d: 'M' + (at.x - d) + ' ' + (at.y - d) + 'l' + 2*d + ' ' + 2*d +
      'm0 ' + -2*d + 'l' + -2*d + ' ' + 2*d, stroke: 'white', 'stroke-width': 2 * size })
  }
  cursor = dot(moves[0], 13, '#172238', 'none', 2)
}

function timeline(trace) {
  for (const key of tracks) {
    const lane = $(key)
    lane.replaceChildren()
    const edges = trace.samples.filter((s, i, list) => !i || flag(list[i - 1], key) !== flag(s, key))
    for (const [i, s] of edges.entries()) {
      if (!flag(s, key)) continue
      const bar = add(lane, 'span')
      bar.style.left = 100 * s.t / trace.totalMs + '%'
      bar.style.width = 100 * ((edges[i + 1]?.t ?? trace.totalMs) - s.t) / trace.totalMs + '%'
    }
    add(lane, 'i')
  }
}

function diagnostics(trace, config) {
  const { errors } = trace
  const count = errorCount(trace)
  const usable = trace.status !== 'invalid'
  $('events').replaceChildren()
  $('errorTrack').replaceChildren()
  $('errorLane').hidden = !usable || !count
  $('diagnostics').hidden = !errors || (showcase && !errorDemo && !count)
  if ($('diagnostics').hidden) return
  $('counts').textContent = 'Page errors ' + errors.pageerror + '  ·  Console ' +
    (errors.console === null ? 'off' : 'errors ' + errors.console)
  $('errorMode').textContent = config.errors?.fail ? 'Fail on error' : 'Report only'
  $('errorNote').textContent = count
    ? 'Approximate receipt times. Other activity on the tested page can also produce errors.' : ''
  if (!usable || !count) return
  $('errorTotal').textContent = count + ' total'
  for (const { type, t } of errors.events) {
    const marker = add($('errorTrack'), 'b', undefined, 'marker ' + type)
    marker.style.left = 100 * t / trace.totalMs + '%'
    const button = add($('events'), 'button')
    const label = (type === 'console' ? 'console.error' : 'pageerror') + ' · ~' + ms(t)
    button.setAttribute('aria-label', 'Jump to ' + label)
    button.append(marker.cloneNode(), label)
    button.onclick = () => { playback(false); scrub(t) }
  }
  add($('errorTrack'), 'i')
  if (count > errors.events.length) $('errorNote').textContent += ' First 32 times per channel shown.'
}

function scrub(t) {
  const { samples, totalMs } = selected
  const sample = t === selected.at.t ? selected.at : samples.findLast(s => s.t <= t) || samples[0]
  $('time').value = t
  $('stamp').textContent = ms(t) + ' / ' + ms(totalMs)
  $('hit').textContent = '(' + sample.x + ', ' + sample.y + ') · Hit ' + sample.hit
  if (!$('errorLane').hidden) {
    $('errorTrack').lastChild.style.left = 100 * t / totalMs + '%'
    selected.errors.events.forEach((event, i) => {
      $('events').children[i].setAttribute('aria-pressed', String(t === event.t))
    })
  }
  for (const key of tracks) {
    $(key).lastChild.style.left = 100 * t / totalMs + '%'
    const output = $(key + 'Text')
    if (key === 'onTarget') output.textContent = flag(sample, key) ? 'Yes' : 'No'
    else if (key === 'available') output.textContent = sample[key] ? 'Visible' : 'Hidden'
    else output.textContent = sample.stateOK ? (sample[key] ? 'Open' : 'Closed') : 'Unknown'
  }
  cursor.setAttribute('cx', sample.x)
  cursor.setAttribute('cy', sample.y)
}

function playback(playing) {
  cancelAnimationFrame(player)
  player = null
  $('play').setAttribute('aria-label', playing ? 'Pause trace' : 'Play trace')
  $('play').replaceChildren()
  const icon = vector('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'currentColor' }, $('play'))
  vector('path', { d: playing ? 'M3 2h4v12H3zM9 2h4v12H9z' : 'M4 1l11 7-11 7z' }, icon)
  if (!playing) return
  const zero = performance.now()
  const start = Number($('time').value)
  function advance() {
    const t = Math.min(start + (performance.now() - zero) / 4, selected.totalMs)
    scrub(t)
    if (t < selected.totalMs) player = requestAnimationFrame(advance)
    else playback(false)
  }
  advance()
}

function select(index) {
  const { trace, config, file } = cases[index]
  if ($('testDialog').open) $('testDialog').close()
  if (showcase) {
    const hash = '#' + ids[index]
    if (!errorDemo) $('practice').href = './playground.html' + hash
    $('share').textContent = 'Copy demo link'
    $('shareFallback').hidden = true
    $('shareFallback').value = showcase.home + hash
  }
  const route = config.routes[0]
  selected = trace
  playback(false)
  buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(index === i)))
  $('caseName').textContent = config.name
  add($('caseName'), 'span', '/', 'slash')
  add($('caseName'), 'span', route.label || labels[route.kind])
  $('badge').className = 'badge ' + trace.status
  const timing = trace.latencyMs != null
    ? 'switch lag ' + trace.latencyMs + ' ms'
    : trace.at && (route.kind === 'switch' ? 'at ' : '') + ms(trace.at.t)
  const runtime = trace.code === 'runtime'
  const prefix = runtime && trace.pathCode === 'reached' ? 'reached in ' : ''
  $('badge').textContent = trace.status + (timing ? ' · ' + prefix + timing : '')
  $('headline').textContent = runtime
    ? (trace.pathCode === 'switched' ? 'Switched with errors' : 'Target reached with errors')
    : titles[trace.code]?.[1] || 'Check the setup'
  $('reason').textContent = errorDemo && runtime
    ? 'The preview stored a button ID. Highlighting Textures threw an exception. Cleaning up the highlight logged a second error.'
    : trace.detail
  $('jump').textContent = runtime ? 'Jump to path verdict' : 'Jump to verdict'
  $('file').textContent = 'Reproduce with ' + file
  $('config').textContent = 'npm run check -- ' + file + ' --out hoverpaths-replay\n\n' + JSON.stringify(config, null, 2)
  $('notes').textContent = [route.steps + ' steps', route.durationMs + ' ms requested travel',
    Number((route.durationMs / route.steps).toFixed(1)) + ' ms planned per step',
    route.backtrackPx && route.backtrackPx + ' px reverse start',
    trace.maxMoveGapMs != null && ms(trace.maxMoveGapMs) + ' longest input gap' + (route.pauseMs ? ' outside pause' : ''),
    trace.entryMs != null && 'sibling input at ' + ms(trace.entryMs),
    route.pauseMs && route.pauseMs + ' ms requested pause',
    trace.pauseGapMs != null && ms(trace.pauseGapMs) + ' measured gap across pause (includes next step)',
    route.budgetMs && route.budgetMs + ' ms switch budget',
    trace.totalMs && ms(trace.totalMs) + ' observed including final hold'].filter(Boolean).join('  ·  ')
  const { image, ...noImage } = trace
  download('raw', file.replace('case-', 'trace-'), { browser, config, trace: noImage })
  download('save', file, config)
  prepareTest(cases[index])
  diagnostics(trace, config)
  const ok = trace.status !== 'invalid'
  for (const name of ['plot', 'legend', 'live', 'scrub', 'metrics']) $(name).toggleAttribute('hidden', !ok)
  $('empty').hidden = ok
  if (!ok) return
  $('metrics').replaceChildren()
  for (const [key, value] of [['Travel', ms(trace.travelMs)], ['Moves', trace.moves.length - 1],
    runtime ? ['First error', '~' + ms(trace.errors.events[0].t)] :
    [trace.entryMs != null ? 'Switch lag' : 'First loss',
      trace.entryMs != null ? (trace.latencyMs != null ? ms(trace.latencyMs) : '—') :
        (trace.status === 'fail' ? ms(trace.at.t) : '—')]]) {
    const cell = add($('metrics'), 'div')
    add(cell, 'dt', key)
    add(cell, 'dd', value)
  }
  draw(trace)
  timeline(trace)
  $('time').max = trace.totalMs
  scrub(trace.at.t)
}

$('time').oninput = event => { playback(false); scrub(Number(event.target.value)) }
$('jump').onclick = () => { playback(false); scrub(selected.at.t) }
$('play').onclick = () => {
  if (player) return playback(false)
  if (Number($('time').value) >= selected.totalMs || Number($('time').value) === selected.at.t) scrub(0)
  playback(true)
}

matrix()
const failure = cases.findIndex(item => item.trace.status !== 'pass')
const first = failure >= 0 ? failure : Math.max(0, cases.findIndex(item => errorCount(item.trace)))
if (showcase) {
  publicControls()
  const openPath = () => {
    const index = ids.indexOf(location.hash.slice(1))
    select(index >= 0 ? index : first)
  }
  window.addEventListener('hashchange', openPath)
  openPath()
} else select(first)
