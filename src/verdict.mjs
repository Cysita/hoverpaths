import { contains } from './routes.mjs'

/** Judge the whole observation window, including a short hold on the destination. */
export function verdict({ moves, samples, invalid, boxes, planned, route }) {
  const result = (status, code, detail, at = samples.at(-1), metrics = {}) =>
    ({ status, code, detail, at, ...metrics })
  const last = samples.at(-1)
  if (invalid || !last || moves.length !== planned.length + 1 ||
    planned.some((p, i) => p.x !== moves[i + 1].x || p.y !== moves[i + 1].y)) {
    return result('invalid', 'input', invalid || 'Observed pointer moves differ from the plan. Retry with fewer steps.')
  }
  const arrival = moves.at(-1)
  if (!Number.isInteger(arrival.sampleIndex) || !samples[arrival.sampleIndex]) {
    return result('invalid', 'input', 'Missing the sample corresponding to the final move.')
  }
  const metrics = { travelMs: arrival.t, totalMs: last.t }
  // Move zero marks arming, not an input. Don't mix a requested hold into
  // the largest ordinary event interval or use cadence as a pass/fail gate.
  for (let i = 2; i < moves.length; i++) {
    const gap = Math.round((moves[i].inputMs - moves[i - 1].inputMs) * 10) / 10
    if (!Number.isFinite(gap) || gap < 0) continue
    if (planned[i - 2].hold) metrics.pauseGapMs = gap
    else metrics.maxMoveGapMs = Math.max(metrics.maxMoveGapMs ?? 0, gap)
  }
  const finish = (status, code, detail, at) => result(status, code, detail, at, metrics)
  if (route.kind !== 'switch') {
    for (const [i, sample] of samples.entries()) {
      if (sample.switched) return finish('fail', 'diverted', 'Sibling opened during transit or the final hold.', sample)
      if (!sample.active || !sample.available || !sample.stateOK) {
        return finish('fail', 'dropped', 'Original menu or its target disappeared, or the state signal was lost.', sample)
      }
      if (i >= arrival.sampleIndex && sample.hit !== 'target') {
        return finish('fail', 'missed', i === arrival.sampleIndex
          ? 'The final move did not hit the target.'
          : 'The target lost the pointer during the final hold.', sample)
      }
    }
    return finish('pass', 'reached', 'Menu open in every sample. Target hit on arrival and in every hold sample.',
      samples[arrival.sampleIndex])
  }

  // Fractional edges can register a hit just outside the DOMRect. Geometry also
  // catches the opposite case where a shield intercepts every sibling event.
  const entry = moves.find(p => p.hit === 'sibling' || contains(boxes.sibling, p))
  if (!entry) return finish('invalid', 'geometry', 'No input inside the sibling bounds.')
  if (!Number.isFinite(entry.inputMs) || entry.inputMs < 0 || entry.inputMs > entry.t) {
    return finish('invalid', 'clock', 'Input timestamp outside the observation window. Check the page clock.')
  }
  metrics.entryMs = entry.inputMs
  const exclusive = s => s.switched && !s.active && s.stateOK && s.hit === 'sibling'
  const afterEntry = samples.filter(s => s.t >= metrics.entryMs)
  if (last.hit !== 'sibling') {
    return finish('fail', 'blocked', 'Pointer ended inside the original sibling bounds but hit a different element.', last)
  }
  if (!exclusive(last)) {
    return finish('fail', 'unsettled', 'Sibling was not exclusively open at the end of the observation window.', last)
  }
  const firstStable = afterEntry[afterEntry.findLastIndex(s => !exclusive(s)) + 1]
  metrics.latencyMs = Math.round((firstStable.t - metrics.entryMs) * 10) / 10
  if (metrics.latencyMs > route.budgetMs) {
    return finish('fail', 'late', 'Sibling settled after its ' + route.budgetMs + ' ms budget.', firstStable)
  }
  return finish('pass', 'switched', 'Sibling took over within budget and was open in all subsequent samples.', firstStable)
}
