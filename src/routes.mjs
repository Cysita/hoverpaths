const presets = {
  elbow:    { durationMs: 340, steps: 18 },
  diagonal: { durationMs: 300, steps: 16 },
  pause:    { durationMs: 300, steps: 16, pauseMs: 120 },
  switch:   { durationMs: 80,  steps: 5, budgetMs: 160 }
}

export const defaults = Object.keys(presets)

function check(value, message) {
  if (!value) throw new Error(message)
}

function object(value, keys, where) {
  check(value && typeof value === 'object' && !Array.isArray(value), where + ' must be an object')
  for (const key of Object.keys(value)) check(keys.includes(key), 'Unknown ' + where + ' key: ' + key)
}

function string(value, name) {
  check(typeof value === 'string' && value.trim(), name + ' must be a nonempty string')
}

function integer(value, lo, hi, name) {
  check(Number.isInteger(value) && value >= lo && value <= hi,
    name + ' must be an integer between ' + lo + ' and ' + hi)
}

export function localURL(value) {
  const u = new URL(value)
  check(['http:', 'https:'].includes(u.protocol) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && !u.username && !u.password,
    'Use an HTTP(S) loopback URL without credentials (localhost, 127.0.0.1 or [::1])')
  return u
}

export function menuConfig(input) {
  object(input, ['trigger', 'sibling', 'target', 'open', 'state', 'panels', 'timeoutMs', 'warmupMs'], 'menu')
  const menu = { timeoutMs: 2500, warmupMs: 80, ...input }
  for (const key of ['trigger', 'sibling', 'target']) string(menu[key], 'menu.' + key)
  if ('open' in menu) string(menu.open, 'menu.open')
  integer(menu.timeoutMs, 100, 30000, 'timeoutMs')
  integer(menu.warmupMs, 0, 5000, 'warmupMs')
  if ('panels' in menu) {
    check(!('state' in menu), 'Choose menu.state or menu.panels')
    object(menu.panels, ['trigger', 'sibling'], 'panels')
    for (const k of ['trigger', 'sibling']) string(menu.panels[k], 'panels.' + k)
  } else {
    if (!('state' in menu)) menu.state = { attribute: 'aria-expanded', open: 'true', closed: 'false' }
    const presence = menu.state?.mode === 'presence'
    object(menu.state, presence ? ['attribute', 'mode'] : ['attribute', 'open', 'closed'], 'state')
    string(menu.state.attribute, 'state.attribute')
    if (!presence) {
      for (const k of ['open', 'closed']) string(menu.state[k], 'state.' + k)
      check(menu.state.open !== menu.state.closed, 'Open and closed state values must differ')
    }
  }
  return menu
}

export function routeConfig(input) {
  const options = typeof input === 'string' ? { kind: input } : input
  check(defaults.includes(options?.kind), 'Route kind must be one of ' + defaults.join(', '))
  const preset = presets[options.kind]
  const direct = options.kind === 'diagonal' || options.kind === 'pause'
  object(options, ['kind', 'label', 'from', 'to', ...Object.keys(preset), ...(direct ? ['backtrackPx'] : [])], 'route')
  if ('label' in options) string(options.label, 'route.label')
  const cfg = { from: [0.35, 0.5], ...preset, ...options }
  if (!('to' in cfg)) cfg.to = cfg.kind === 'switch' ? cfg.from : [0.22, 0.5]
  for (const key of ['from', 'to']) {
    const point = cfg[key]
    check(Array.isArray(point) && point.length === 2 &&
      point.every(v => Number.isFinite(v) && v > 0 && v < 1), key + ' must contain two fractions between 0 and 1')
  }
  integer(cfg.durationMs, 10, 10000, 'durationMs')
  integer(cfg.steps, 'backtrackPx' in cfg ? 3 : 2, 240, 'steps')
  if ('backtrackPx' in cfg) integer(cfg.backtrackPx, 1, 4096, 'backtrackPx')
  if (cfg.kind === 'pause') integer(cfg.pauseMs, 1, 5000, 'pauseMs')
  if (cfg.kind === 'switch') integer(cfg.budgetMs, 1, 5000, 'budgetMs')
  return cfg
}

export function errorConfig(input = {}) {
  object(input, ['console', 'fail'], 'errors')
  for (const key of Object.keys(input)) check(typeof input[key] === 'boolean', 'errors.' + key + ' must be a boolean')
  return { console: false, fail: false, ...input }
}

export function suiteConfig(input) {
  object(input, ['name', 'demo', 'url', 'menu', 'routes', 'viewport', 'errors'], 'config')
  check(('url' in input) !== ('demo' in input), 'Provide either url or demo')
  if ('url' in input) {
    string(input.url, 'url')
    localURL(input.url)
  } else {
    check(['instant', 'delay', 'aim', 'stale', 'clean'].includes(input.demo), 'Unknown demo mode')
  }
  const { name = input.demo || 'Local menu', viewport = { width: 1200, height: 800 },
    routes = defaults } = input
  string(name, 'name')
  object(viewport, ['width', 'height'], 'viewport')
  for (const dim of ['width', 'height']) integer(viewport[dim], 100, 4096, 'viewport.' + dim)
  check(Array.isArray(routes) && routes.length > 0, 'routes must be a nonempty array')
  const config = { ...input, name, viewport, menu: menuConfig(input.menu), routes: routes.map(routeConfig) }
  if ('errors' in input) config.errors = errorConfig(input.errors)
  return config
}

export function anchor(box, [x, y]) {
  return { x: Math.floor(box.x + box.width * x), y: Math.floor(box.y + box.height * y) }
}

export function contains(box, { x, y }) {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height
}

// Freeze geometry before moving. Never chase a menu after the app changes its layout.
export function plan(boxes, route) {
  const { kind, steps, durationMs } = route
  const from = anchor(boxes.trigger, route.from)
  const to = anchor(kind === 'switch' ? boxes.sibling : boxes.target, route.to)
  check(!contains(boxes.sibling, from), 'Start lies inside the sibling. Choose distinct trigger and sibling bounds.')
  check(kind === 'switch' || !contains(boxes.sibling, to), 'Destination lies inside the sibling. Check the target selector.')
  const nodes = [from]
  const main = anchor(boxes.trigger, [0.5, 0.5])
  const next = anchor(boxes.sibling, [0.5, 0.5])
  const axis = Math.abs(main.y - next.y) > Math.abs(main.x - next.x) ? 'x' : 'y'
  if (kind === 'elbow') {
    nodes.push({ ...from, [axis]: to[axis] })
  } else if (route.backtrackPx) {
    const direction = Math.sign(to[axis] - from[axis])
    const back = { ...from, [axis]: from[axis] - direction * route.backtrackPx }
    check(direction && contains(boxes.trigger, back) && !contains(boxes.sibling, back),
      'Backtrack must move away from the target inside the original trigger. Check backtrackPx and from.')
    nodes.push(back)
  }
  nodes.push(to)
  const moves = []
  const firstLeg = route.backtrackPx ? 1 : Math.floor(steps / 2)
  for (let leg = 1; leg < nodes.length; leg++) {
    const a = nodes[leg - 1]
    const b = nodes[leg]
    const n = nodes.length === 2 ? steps : leg === 1 ? firstLeg : steps - firstLeg
    for (let i = 1; i <= n; i++) {
      moves.push({ x: Math.round(a.x + (b.x - a.x) * i / n),
        y: Math.round(a.y + (b.y - a.y) * i / n), ms: durationMs * (moves.length + 1) / steps })
    }
  }
  const crossing = moves.filter(p => contains(boxes.sibling, p))
  if (kind === 'elbow') check(!crossing.length, 'Control path crosses the sibling. Check the menu geometry.')
  if (kind === 'diagonal' || kind === 'pause') {
    check(crossing.length, 'Route misses the sibling. Adjust from, to, steps or the sibling selector.')
    if (kind === 'pause') {
      const stop = crossing[Math.floor(crossing.length / 2)]
      stop.hold = route.pauseMs
      for (const move of moves.slice(moves.indexOf(stop) + 1)) move.ms += route.pauseMs
    }
  }
  return moves
}
