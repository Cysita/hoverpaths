import { setTimeout as sleep } from 'node:timers/promises'
import { anchor, contains, localURL, menuConfig, plan, routeConfig, suiteConfig } from './routes.mjs'
import { observe } from './observe.mjs'
import { verdict } from './verdict.mjs'

export { defaults } from './routes.mjs'

/** Replay a saved case in a fresh context with service workers disabled. */
export async function replayCase(page, input, options) {
  const config = suiteConfig(input)
  if (config.routes.length !== 1) throw Error('Replay requires exactly one saved route')
  if (config.demo) {
    await page.goto(new URL('../demo/index.html?mode=' + config.demo, import.meta.url).href)
  } else {
    const context = page.context()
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
  return probe(page, config.menu, config.routes[0], options)
}

function frame({ boxes, viewport }) {
  const rects = Object.values(boxes)
  const x = Math.max(0, Math.floor(Math.min(...rects.map(b => b.x)) - 24))
  const y = Math.max(0, Math.floor(Math.min(...rects.map(b => b.y)) - 24))
  const right = Math.min(viewport.width, Math.ceil(Math.max(...rects.map(b => b.x + b.width)) + 24))
  const bottom = Math.min(viewport.height, Math.ceil(Math.max(...rects.map(b => b.y + b.height)) + 24))
  return { x, y, width: right - x, height: bottom - y }
}

function requireInside(box, point, viewport) {
  if (!contains(box, point) || !contains({ x: 0, y: 0, ...viewport }, point)) {
    throw Error('Anchor outside element or viewport. Check layout, from and to.')
  }
}

/**
 * Runs one route on a fresh, manually prepared Playwright page.
 * Configuration errors throw. Bad observations return status "invalid".
 */
export async function probe(page, menuInput, routeInput = 'diagonal', { screenshot = false } = {}) {
  const menu = menuConfig(menuInput)
  const route = routeConfig(routeInput)
  const checkPage = () => {
    const url = page.url()
    if (url !== 'about:blank' && !url.startsWith('file:')) localURL(url)
  }
  checkPage()
  const trace = { route }
  let monitor
  try {
    if (menu.open) {
      await page.locator('css=' + menu.open).click({ timeout: menu.timeoutMs })
      checkPage()
    }
    monitor = await page.evaluateHandle(observe, menu)
    const before = await monitor.evaluate(m => m.ready(false))
    const start = anchor(before.boxes.trigger, route.from)
    requireInside(before.boxes.trigger, start, before.viewport)
    await page.mouse.move(start.x, start.y)
    await monitor.evaluate(m => m.ready(true))
    if (menu.warmupMs) await sleep(menu.warmupMs)
    Object.assign(trace, await monitor.evaluate(m => m.ready(true)))
    const { boxes, viewport } = trace
    const transit = route.kind !== 'switch'
    trace.planned = plan(boxes, route)
    if (route.backtrackPx) requireInside(boxes.trigger, trace.planned[0], viewport)
    const end = trace.planned.at(-1)
    requireInside(boxes.trigger, start, viewport)
    requireInside(transit ? boxes.target : boxes.sibling, end, viewport)
    trace.frame = frame(trace)
    if (screenshot) {
      const image = await page.screenshot({ clip: trace.frame, scale: 'css', timeout: menu.timeoutMs })
      trace.image = image.toString('base64')
    }

    await monitor.evaluate((m, options) => m.start(options), { start: anchor(boxes.trigger, route.from), end, transit })
    const zero = performance.now()
    for (const move of trace.planned) {
      const left = move.ms - (performance.now() - zero)
      if (left > 0) await sleep(left)
      await page.mouse.move(move.x, move.y)
      if (move.hold) await sleep(move.hold)
    }
    await sleep(transit ? 100 : Math.max(550, route.budgetMs + 120))
    Object.assign(trace, await monitor.evaluate(m => m.finish()))
    return { ...trace, ...verdict(trace) }
  } catch (error) {
    const detail = error.message.split('\n')[0].replace(/^(?:jsHandle|page)\.evaluate: Error: /, '')
    return { ...trace, status: 'invalid', code: 'setup', detail }
  } finally {
    if (monitor) {
      await monitor.evaluate(m => m.dispose()).catch(() => {})
      await monitor.dispose().catch(() => {})
    }
  }
}
