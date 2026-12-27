# Hoverpaths

**Will the submenu survive a diagonal move? Can the next row still open quickly?** Test both with the same Playwright mouse, then take the failing path back to your suite.

[Explore the recorded report](https://cysita.github.io/hoverpaths/) · [Try the menu by hand](https://cysita.github.io/hoverpaths/playground.html) · [简体中文](README.zh-CN.md) · [Local page example](examples/transit.json)

In the report, compare **Instant → Diagonal** with **Fixed delay → Quick switch**. The online report replays 12 recorded Chromium runs. Run new Playwright checks locally.

![Real Chromium run. Instant switching loses the submenu on two paths. A fixed delay keeps it open but misses the quick-switch budget.](docs/report.png)

The red × marks the first observed loss on this diagonal. The dashed part shows where the mouse went **after** the menu changed. The image behind it is the starting layout. Select a cell in the generated HTML and scrub the timeline. **Target** tracks visibility. **Target hit** shows when the pointer actually hit the destination.

## Try it

[Download the source ZIP](https://github.com/Cysita/hoverpaths/archive/refs/tags/v0.1.0.zip) and extract it, or clone this repository. In the folder containing `package.json`, run these commands with **Node.js 22+** and npm.

```sh
npm ci
npx playwright install chromium
npm run demo
```

Open **`hoverpaths-report/index.html`** directly in a browser. No server, account or npm publication needed. For a hands-on comparison, open `demo/index.html` locally and try to reach Hibiscus from Dawn.

| Palette menu policy | Elbow | Diagonal | Pause on sibling | Quick switch |
| --- | --- | --- | --- | --- |
| Instant | Reached | Diverted | Diverted | In time |
| Fixed 420 ms delay | Reached | Reached | Reached | Late |
| Directional grace | Reached | Reached | Reached | In time |

These are the **expected outcomes of the demo**, including three deliberate failures. The directional example grants 240 ms of grace when moving right. Try increasing `pauseMs` to 350 in its saved pause case to see the limit. None of these toy policies is a production recommendation.

## Check your own menu

Start a local page you control. Save this as `menu.local.json` and replace the URL and CSS selectors. Use a unique destination **inside the original submenu**, ideally a low item across a neighboring row.

```json
{
  "name": "File menu",
  "url": "http://127.0.0.1:5173/",
  "menu": {
    "trigger": "#file",
    "sibling": "#edit",
    "target": "#export-as"
  }
}
```

```sh
npm run check -- menu.local.json
npm run check -- menu.local.json --snapshots --out hoverpaths-report/with-images
```

The default signal is `aria-expanded="true"` on the open trigger and `"false"` on the closed sibling. For different markup, add one of these keys **inside `menu`**.

| Option | Meaning |
| --- | --- |
| `"open": "#toolbar-button"` | Click once before hovering, for menus behind a launcher. |
| `"state": { "attribute": "data-state", "open": "open", "closed": "closed" }` | Read these two exact values on both triggers. Works with lazily mounted submenu content. |
| `"panels": { "trigger": "#file-panel", "sibling": "#edit-panel" }` | Use visibility instead of attributes. Both panels must stay mounted. The first must contain the target. |
| `"timeoutMs": 2500, "warmupMs": 80` | Setup timeout per wait, then extra time after opening for layout to settle. |

`state` and `panels` are mutually exclusive. Without `open`, the two triggers must be available on load. Keep them and the relevant destination points in the viewport. For a horizontal example with a launcher and two panels, run `npm run serve` in one terminal and `npm run check -- examples/transit.json --snapshots` in another. That example intentionally returns **1** on two intercepted paths. Stop the loopback server with Ctrl+C.

### Shape the path

Omit `routes` to run all four presets. To compare speeds, angles or budgets, add top-level options like these to the same JSON object.

```json
{
  "viewport": { "width": 1200, "height": 800 },
  "routes": [
    "elbow",
    { "kind": "diagonal", "label": "From the left", "from": [0.2, 0.5], "to": [0.18, 0.5], "durationMs": 320, "steps": 16 },
    { "kind": "pause", "pauseMs": 180 },
    { "kind": "switch", "budgetMs": 150 }
  ]
}
```

`from` and `to` are [x, y] fractions strictly inside the trigger and destination rectangles, measured from the top left. Defaults are [0.35, 0.5] and [0.22, 0.5]. Switches use the same fractions on both triggers unless overridden. The palette demo starts at x = 0.58 so the path clears the label.

| Preset | Requested travel | What it exercises |
| --- | --- | --- |
| `elbow` | 340 ms, 18 steps | Control path. Move into the flyout first, then along it. The first axis follows the trigger layout. |
| `diagonal` | 300 ms, 16 steps | Take the direct path through the sibling's original bounds. |
| `pause` | 300 ms, 16 steps + 120 ms | Hold at the middle sampled point inside those bounds, then continue. |
| `switch` | 80 ms, 5 steps | Move directly to the sibling. Default takeover budget is 160 ms. |

## Replay one failure

Every cell gets a `case-NN.json`. **Save test case** downloads the same self-contained configuration from the report. Keep the local app running and use a different output directory to preserve the comparison.

```sh
npm run check -- hoverpaths-report/case-02.json --out hoverpaths-report/replay
```

The second demo case should fail again with exit **1**. `results.json` contains the planned coordinates, observed moves, state transitions, hit categories, verdict and timing for every case. **Trace JSON** exports just the selected observation. To replay, use the case file. It applies the saved fractions and timing requests to the current layout.

**CLI exit codes** are `0` for all passing cases, `1` for a behavioral failure and `2` for invalid setup, input or execution. Only `--demo` checks an expected mix of passes and failures. Use `--headed` to see the browser. Matching files in the output directory are replaced. See `node cli.mjs --help`.

### Inside Playwright Test

For an existing project, keep this checkout next to your test or copy `src/` with the [MIT license](LICENSE). The probe accepts the project's own `Page` and uses no runtime packages beyond Node. Here `case-02.json` was exported from **your local app** and placed alongside the test.

```js
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { probe } from './hoverpaths/src/index.mjs'

const saved = JSON.parse(readFileSync(new URL('./case-02.json', import.meta.url)))
test.use({ viewport: saved.viewport })

test('file submenu stays open during transit', async ({ page }) => {
  await page.goto(saved.url)
  const result = await probe(page, saved.menu, saved.routes[0])
  expect(result.status, result.code + ' — ' + result.detail).toBe('pass')
})
```

Use a fresh page per route. Perform custom setup before `probe` and omit `menu.open` if you already opened the launcher. Invalid option shapes throw. An unusable observation returns `status: "invalid"`. The library leaves browser contexts, network policy and cleanup of the page to you.

## How to read a result

- **Transit** requires the original signal and a visible target at each sample, with the sibling closed. The final move and every sample during the following 100 ms hold must hit the target. A sampled loss fails even if hit testing recovers before the end.
- **Switch** starts with the first move that hits the sibling or enters its initial rectangle, whichever happens first. This accounts for fractional edges and pointer shields. The clock starts at the browser's [event timestamp](https://developer.mozilla.org/en-US/docs/Web/API/Event/timeStamp). The lag includes scheduling and synchronous work in handlers such as `pointerenter`. It ends at the first sample from which the sibling remains exclusively open and hit in all subsequent samples. We observe for at least 550 ms after arrival, or the budget plus 120 ms if longer. A blocked endpoint, unsettled state and late switch are distinct failures.
- **Invalid** covers ambiguous or missing elements, unusable baseline state, an initially covered destination, an unexpected crossing on the elbow, a diagonal that misses the sibling, or input that doesn't match the plan. Check selectors, viewport, anchors and timing before interpreting a result.

Each CLI case runs in a fresh Chromium context. Hoverpaths freezes the opening geometry, calls [Playwright Mouse](https://playwright.dev/docs/api/class-mouse) in viewport CSS pixels and records trusted mouse pointer events. It samples on pointer movement and entry, DOM mutations and animation frames. Times are relative to arming the route in the page. Setup and screenshot time are excluded. In a recorded move, `inputMs` is the input timestamp and `t` is when the recorder received the move. The report shows switch lag separately from the verdict time. The measurements describe sampled DOM behavior. Display latency is outside their scope.

**Limits.** Use desktop mouse input, native CSS selectors in the main document and a stable layout. Portals in that document work. Shadow roots, frames, touch, keyboard and destination clicks are outside this check. Visibility relies on layout and browser visibility checks. Attribute mode trusts the chosen signal. Short changes between samples can escape detection. Scheduling, display cadence, app work, observation overhead and CI load affect timing. Compare repeated runs under similar conditions and allow timing headroom. Scripted results cannot estimate human success rates.

**Privacy.** Use only trusted pages you control. The CLI accepts HTTP(S) on `localhost`, `127.0.0.1` or `[::1]`, disables service workers and rejects external requests it intercepts. Use separate network isolation if needed. Hoverpaths has no telemetry or upload. Reports and replays contain names, selectors, the full configured URL and interaction data. Avoid secrets in URLs or selectors. Custom checks use only element bounds for the graphic unless `--snapshots` is enabled. The demo includes cropped initial screenshots. Review artifacts before sharing.

**Sharing the built-in demo.** The `index.html` produced by `npm run demo` is a standalone interactive recording of the palette runs. Share only that file from a fresh demo run. The separate `demo/index.html` lets visitors try the menu by hand. Both work on a static host. Running new probes requires Playwright locally.

## Why this exists

[React Spectrum #11145](https://github.com/adobe/react-spectrum/issues/11145) and [OpenCode #59613](https://github.com/anomalyco/opencode/issues/59613) describe losing a submenu on the way to its last item. [Base UI #6256](https://github.com/mui/base-ui/issues/6256) shows the competing failure when neighboring triggers stop receiving input. [Floating UI](https://floating-ui.com/docs/usehover#safepolygon) and [Prediction Cone](https://github.com/Pavlusha311245/prediction-cone) offer menu behavior primitives. Hoverpaths measures what happens after you choose a policy. The fixtures here are original menus, independent of those projects.

## Verify this checkout

```sh
npm test
npm run demo
```

The tests cover invalid selectors, transient hit loss, a recovered dropout, blocked switches, synchronous and delayed handlers, fractional edges, a horizontal loopback fixture, HTML export, downloaded case replay and CLI exit codes. The demo checks twelve real Chromium runs against the matrix above.

[MIT](LICENSE) © Cysita
