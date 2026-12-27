// This function runs entirely in the page. It never dispatches events or alters the DOM.
export function observe(menu) {
  let pointer
  let zero
  let frame
  let invalid
  const samples = []
  const moves = []
  const observer = new MutationObserver(() => sample())

  function find(selector, label) {
    let nodes
    try {
      nodes = document.querySelectorAll(selector)
    } catch {
      throw Error('Invalid CSS selector for ' + label)
    }
    if (nodes.length > 1) throw Error(label + ' matched ' + nodes.length + ' elements. Use a unique selector.')
    return nodes[0]
  }

  function visible(node) {
    if (!node || !node.getClientRects().length) return false
    const { width, height } = node.getBoundingClientRect()
    if (width <= 0 || height <= 0) return false
    if (node.checkVisibility) return node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    const style = getComputedStyle(node)
    return style.visibility === 'visible' && style.opacity !== '0'
  }

  function read(eventTarget) {
    const trigger = find(menu.trigger, 'trigger')
    const sibling = find(menu.sibling, 'sibling')
    const target = find(menu.target, 'target')
    const elements = { trigger, sibling, target }
    const present = Object.values(elements).filter(Boolean)
    if (new Set(present).size < present.length) throw Error('trigger, sibling and target must be different elements')
    let active, switched, stateOK
    if (menu.panels) {
      const main = find(menu.panels.trigger, 'panels.trigger')
      const next = find(menu.panels.sibling, 'panels.sibling')
      if (main && main === next) throw Error('Use two distinct panels')
      active = visible(main)
      switched = visible(next)
      stateOK = !!(trigger && sibling && main && next)
    } else if (menu.state.mode === 'presence') {
      // A missing marker means closed only on a trigger we can still observe.
      const marked = node => !!node?.hasAttribute(menu.state.attribute)
      active = marked(trigger)
      switched = marked(sibling)
      stateOK = !!(trigger && sibling)
    } else {
      const { attribute, open, closed } = menu.state
      const value = node => node?.getAttribute(attribute)
      active = value(trigger) === open
      switched = value(sibling) === open
      stateOK = [trigger, sibling].every(node => [open, closed].includes(value(node)))
    }
    const hitNode = eventTarget || (pointer && document.elementFromPoint(pointer.x, pointer.y))
    const hit = ['target', 'sibling', 'trigger'].find(k => elements[k]?.contains(hitNode)) || 'other'
    return { elements, state: { active, switched, stateOK, available: visible(target), hit } }
  }

  const relative = time => Math.round((time - zero) * 10) / 10
  const stamp = () => ({ t: relative(performance.now()), ...pointer })

  function sample(force = false, eventTarget) {
    if (invalid) return
    try {
      const { state } = read(eventTarget)
      const prev = samples.at(-1)
      if (force || !prev || Object.keys(state).some(k => prev[k] !== state[k])) {
        samples.push({ ...stamp(), ...state })
      }
      return state.hit
    } catch (error) {
      invalid = error.message
    }
  }

  // Enter handlers may change state before the corresponding pointermove fires.
  function track(event) {
    if (!event.isTrusted || event.pointerType !== 'mouse') return
    pointer = { x: event.clientX, y: event.clientY }
    if (zero !== undefined && event.type === 'pointerover') sample(false, event.target)
    return true
  }

  function onMove(event) {
    if (!track(event)) return
    if (zero !== undefined) {
      // In Chromium the native timestamp precedes synchronous boundary handlers.
      // Keep dispatch time and the exact sample index as well, even for equal rounded times.
      const move = { ...stamp(), inputMs: relative(event.timeStamp), sampleIndex: samples.length }
      move.hit = sample(true, event.target)
      moves.push(move)
    }
  }

  function tick() {
    sample()
    frame = requestAnimationFrame(tick)
  }

  function dispose() {
    window.removeEventListener('pointerout', track, true)
    window.removeEventListener('pointerover', track, true)
    window.removeEventListener('pointermove', onMove, true)
    observer.disconnect()
    cancelAnimationFrame(frame)
  }

  // The target may mount lazily, but the two trigger nodes must be present.
  async function ready(opened) {
    const until = performance.now() + menu.timeoutMs
    do {
      const { elements, state } = read()
      const hidden = Object.keys(elements).find(k => (opened || k !== 'target') && !visible(elements[k]))
      let problem
      if (hidden) problem = hidden + ' missing or hidden'
      else if (opened && !state.stateOK) problem = menu.panels
        ? 'Both panel selectors must match mounted elements' : 'State attribute missing or outside configured values'
      else if (opened && (!state.active || state.switched)) problem = menu.state?.mode === 'presence'
        ? 'Expected the presence attribute on the trigger only. Check state.attribute and opening behavior.'
        : 'Expected only the trigger menu to be open'
      else if (opened && state.hit !== 'trigger') problem = 'Trigger did not receive the pointer'
      if (!problem) {
        if (opened && menu.panels && !find(menu.panels.trigger, 'panels.trigger').contains(elements.target)) {
          throw Error('The trigger panel must contain the target')
        }
        const boxes = {}
        for (const [key, node] of Object.entries(elements)) {
          if (!node) continue
          const { x, y, width, height } = node.getBoundingClientRect()
          boxes[key] = { x, y, width, height }
        }
        return { boxes, viewport: { width: innerWidth, height: innerHeight } }
      }
      if (performance.now() >= until) throw Error('Setup: ' + problem)
      await new Promise(resolve => setTimeout(resolve, 25))
    } while (true)
  }

  window.addEventListener('pointerout', track, true)
  window.addEventListener('pointerover', track, true)
  window.addEventListener('pointermove', onMove, true)
  return {
    ready, dispose,
    start({ start, end, transit }) {
      if (!pointer || pointer.x !== start.x || pointer.y !== start.y) throw Error('Trigger moved or mouse input was lost')
      const { state, elements } = read()
      if (!state.stateOK || !state.active || state.switched || !state.available || state.hit !== 'trigger') {
        throw Error('Unstable initial menu state. Check warmupMs and selectors.')
      }
      if (transit && !elements.target.contains(document.elementFromPoint(end.x, end.y))) {
        throw Error('Target point is covered or not hittable before departure. Check the target or to fractions.')
      }
      zero = performance.now()
      moves.push({ ...stamp(), hit: state.hit })
      observer.observe(document, { attributes: true, subtree: true, childList: true })
      tick()
      return relative(performance.now())
    },
    finish() {
      dispose()
      sample(true)
      return { moves, samples, invalid }
    }
  }
}
