# [Hoverpaths](https://cysita.github.io/hoverpaths/)

**Will the submenu survive a diagonal move? Can the next row still open quickly?** Test both with the same Playwright mouse, then take the failing path back to your suite.

[See the diagonal fail](https://cysita.github.io/hoverpaths/#instant-diagonal) · [Reached with errors](https://cysita.github.io/hoverpaths/errors.html#stale-diagonal) · [Try it by hand](https://cysita.github.io/hoverpaths/playground.html#instant-diagonal) · [Run a Base UI menu](#try-a-real-base-ui-menu) · [简体中文](README.zh-CN.md)

Compare that diagonal with [a slow switch](https://cysita.github.io/hoverpaths/#delay-switch) and [a successful crossing](https://cysita.github.io/hoverpaths/#aim-diagonal). The main report replays 12 Chromium recordings. Choose **Playwright test** on any path to download a regression test for local use.

[![Real Chromium run. Instant switching loses the submenu on two paths. A fixed delay keeps it open but misses the quick-switch budget.](docs/report.png)](https://cysita.github.io/hoverpaths/#instant-diagonal)

The red × marks the first observed loss on this diagonal. The dashed part shows where the mouse went **after** the menu changed. The image behind it is the starting layout. Select a cell in the generated HTML and scrub the timeline. **Target** tracks visibility. **Target hit** shows when the pointer actually hit the destination.

## Try it

[Download the v0.3.0 source ZIP](https://github.com/Cysita/hoverpaths/archive/refs/tags/v0.3.0.zip) and extract it, or clone this repository. See [what changed in v0.3.0](https://github.com/Cysita/hoverpaths/releases/tag/v0.3.0). In the root folder, run these commands with **Node.js 22+** and npm.

```sh
npm ci
npx playwright install chromium
npm run demo
```

Open **`hoverpaths-report/index.html`** directly in a browser. Choose **Try by hand** to practice the selected path and **Replay this path** to return to the recording. Both files work offline. On narrow screens, select **Show paths** to change cases.

| Palette menu policy | Elbow | Diagonal | Pause on sibling | Quick switch |
| --- | --- | --- | --- | --- |
| Instant | Reached | Diverted | Diverted | In time |
| Fixed 420 ms delay | Reached | Reached | Reached | Late |
| Directional grace | Reached | Reached | Reached | In time |

These are the **expected outcomes of the demo**, including three deliberate failures. The directional example grants 240 ms of grace when moving right. Try increasing `pauseMs` to 350 in its saved pause case to see the limit. None of these toy policies is a production recommendation.

**[React Aria case study · One 8 px move or two 4 px moves?](docs/case-studies/react-aria-submenu.md)** A separate Playwright script clicked the same destination after each gesture. With a 24-step diagonal and no added wait, the action fired 3/3 times after one nudge and 0/3 after two. The built-in demo checks hover and hit testing only.

## Catch errors on a successful path

**All four paths reach Chisel.** On the [broken diagonal](https://cysita.github.io/hoverpaths/errors.html#stale-diagonal), the preview stores a button ID where it needs the button. Select **pageerror** to inspect the crossing over Textures, then **console.error** to see cleanup fail while the mouse is already on Chisel. Compare the [same path after the fix](https://cysita.github.io/hoverpaths/errors.html#clean-diagonal) or [turn before crossing](https://cysita.github.io/hoverpaths/errors.html#stale-elbow). [Screenshot](docs/errors.png) · [Fixture](demo/preview.html)

Run `npm run demo:errors` and open `hoverpaths-report/errors/index.html`. This separate demo expects one failure. To compare policies on just the broken diagonal, run these commands in order.

```sh
npm run check -- examples/errors.json --out hoverpaths-report/warn
npm run check -- examples/errors.json --console-errors --fail-on-error --out hoverpaths-report/strict
npm run check -- hoverpaths-report/strict/case-01.json --out hoverpaths-report/again
```

The first check exits **0** with `pass / reached` and one page error. The next two exit **1** with `fail / runtime`, `pathCode: "reached"` and both errors. Saved JSON and downloaded tests keep the settings. Add `"errors": { "console": true, "fail": true }` beside `menu` in your own JSON to enable both flags.

| Setting | Behavior |
| --- | --- |
| Default | Count Playwright [pageerror](https://playwright.dev/docs/api/class-page#page-event-page-error) notifications. Keep the path verdict and exit code. |
| `--console-errors` | Also count [console messages](https://playwright.dev/docs/api/class-consolemessage#console-message-type) of type `error`, including browser diagnostics. Warnings and ordinary logs are ignored. |
| `--fail-on-error` | Fail an otherwise passing path on any monitored error. Existing path failures and invalid observations keep their codes. The original path verdict point, switch lag and travel time stay intact. |

**Window and timing.** Listeners run on this Page from the acknowledgement that recording has started until the final hold ends, including pauses. Navigation, the optional launcher click, setup hover, warmup and screenshot are outside the window. Times mark receipt in Node, approximately aligned to the browser's route clock. Delivery can lag or cross a window boundary. Background work on the same page can contribute. An error near a move does not establish its cause. Compare a control path and use [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer#console) locally for message details.

**Data.** `trace.errors` contains counts (`console: null` means off) and the first 32 receipt times per channel as `{ type, t }` in milliseconds. Repeated events count separately. The listener never reads message text, arguments, URLs or stacks. It removes only its own listeners, including on interruption.

The [TDesign Vue Next report](https://github.com/Tencent/tdesign-vue-next/pull/7206#issuecomment-8113326353) that motivated this check described errors on mouse-down and cleanup despite a successful selection. This original brush example reproduces the diagnostic gap with mouse movement alone. Hoverpaths never clicks the destination. [Try a separate mouse-only TDesign case](#tdesign-dropdown-in-12-or-13-steps).

## Turn a recording into a regression test

1. Open [Instant / Diagonal](https://cysita.github.io/hoverpaths/#instant-diagonal). Choose **Playwright test → Download .spec.mjs**, or copy the code into `hoverpaths.spec.mjs` in the checkout root.
2. For a custom report, also save the named `case-NN.json` next to the test and keep your app running. Built-in demo tests include their case.
3. After the installation steps above, run `npx playwright test hoverpaths.spec.mjs`. The test expects a pass. The instant diagonal should go red with `diverted`. Change `"demo": "instant"` to `"demo": "aim"` in that test and rerun it to see the same path go green.

The generated test uses `playwright/test` from this checkout, with no extra runner package. It calls `replayCase(page, saved)` for one route in a fresh context with service workers disabled. For apps that require sign-in or other setup, use the [lower-level probe](#inside-playwright-test) in your own suite.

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
| `"state": { "attribute": "data-popup-open", "mode": "presence" }` | An attribute on the trigger means open, even if its value is empty. Closing removes it. Submenus can mount on demand in a portal. |
| `"panels": { "trigger": "#file-panel", "sibling": "#edit-panel" }` | Use visibility instead of attributes. Both panels must stay mounted. The first must contain the target. |
| `"timeoutMs": 2500, "warmupMs": 80` | Setup timeout per wait, then extra time after opening for layout to settle. |

`state` and `panels` are mutually exclusive. Without `open`, the two triggers must be available on load. Keep them and the relevant destination points in the viewport. For a horizontal example with a launcher and two panels, run `npm run serve` in one terminal and `npm run check -- examples/transit.json --snapshots` in another. That example intentionally returns **1** on two intercepted paths. Stop the loopback server with Ctrl+C.

In presence mode, both trigger nodes must stay mounted. A missing trigger gives an unknown state. Setup is invalid unless only the first trigger has the marker. An attribute set to the literal string `"false"` is still present, so use exact values for `aria-expanded`. The marker depends on your markup, e.g. [Base UI's `data-popup-open`](https://base-ui.com/react/components/menu) or [React Aria's `data-open`](https://react-aria.adobe.com/Menu). Verify the actual DOM before choosing it.

### Try a real Base UI menu

The optional [React example](examples/base-ui/menu.jsx) uses two Base UI submenu triggers and mounts their popups on demand. Its [configuration](examples/base-ui/menu.json) opens **Artwork actions** and compares moving to **Export as → PDF** with switching to **Copy as**. Run from the checkout root. The example has its own lockfile and bundles in memory on localhost.

```sh
npm ci --prefix examples/base-ui --ignore-scripts
npm start --prefix examples/base-ui
```

Open [the local menu](http://127.0.0.1:4174/) or run in another terminal, then stop the server with Ctrl+C.

```sh
npm run check -- examples/base-ui/menu.json --out hoverpaths-report/artwork
npm run check -- hoverpaths-report/artwork/case-05.json --out hoverpaths-report/reverse
```

On one local Chromium 148 run with Base UI 1.10.0 and React 18.3.1, the elbow, diagonal and 8 px reverse start reached PDF. A 120 ms pause closed the original submenu. The switch took 142 ms in this run and 169 ms in another, crossing the 160 ms budget. Exit **1** is possible. These are observations of this fixture, with no claim about other apps or versions.

### TDesign Dropdown in 12 or 13 steps

The optional [local probe](examples/tdesign.mjs) clicks only the launcher, then moves from A to B in 220 ms of requested travel. Both runs start at (97, 153) and end at (141, 167) on the layout measured here. One extra step changes where the mouse first hits B.

| Steps | First hit on B | TDesign Vue Next 1.21.1, three runs each |
| --- | --- | --- |
| 12 | (108, 157) | Switched 3/3 without errors |
| 13 | (111, 157) | Both menus closed 3/3. Each run kept the `unsettled` verdict and recorded one `pageerror`. |

Run from the checkout root after installing Playwright. The first command installs the optional example in a separate directory. If you already have the releases, skip it and pass the Vue and TDesign `dist` directories to the script, in that order.

```sh
npm install --prefix hoverpaths-report/tdesign --ignore-scripts --no-save --no-package-lock vue@3.5.41 tdesign-vue-next@1.21.1
node examples/tdesign.mjs
```

Exit **1** is expected on the layout above. Windows, headless Chromium 148, 960 × 680, two 82 × 28 px rows. Different font metrics can change the path. In a separate in-memory comparison, applying only the [trigger assignment change](https://github.com/Tencent/tdesign-vue-next/commit/a632e622bfc658e73b36a03b3178c3ba375ea1da) to the same release made both routes switch 3/3 without errors. The script runs the files you provide unchanged. The full upstream PR was not built.

### Shape the path

Omit `routes` to run all four presets. To compare speeds, angles or budgets, add top-level options like these to the same JSON object.

```json
{
  "viewport": { "width": 1200, "height": 800 },
  "routes": [
    "elbow",
    { "kind": "diagonal", "label": "Reverse start", "backtrackPx": 8 },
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

**Reverse start.** Add `backtrackPx` to `diagonal` or `pause` for a [small move away before crossing](https://github.com/adobe/react-spectrum/issues/11145#issuecomment-7897253195). The first step moves away from the flyout along the horizontal axis for stacked rows, or vertically for side-by-side triggers. It must stay inside the trigger. The remaining steps go directly to the target. The total step count (at least three) and travel budget stay the same.

**Input spacing.** The report compares the requested step interval with `maxMoveGapMs`, the largest gap between consecutive move event timestamps outside an intentional pause. `pauseGapMs` measures the interval across the hold, including the next step. The initial setup hover is excluded. Neither gap changes the verdict.

## Replay one failure

Every cell gets a `case-NN.json`. **Save test case** downloads the same self-contained configuration from the report. Keep the local app running and use a different output directory to preserve the comparison.

```sh
npm run check -- hoverpaths-report/case-02.json --out hoverpaths-report/replay
```

The second demo case should fail again with exit **1**. `results.json` contains the planned coordinates, observed moves, state transitions, hit categories, verdict and timing for every case. **Trace JSON** exports just the selected observation. To replay, use the case file. It applies the saved fractions and timing requests to the current layout.

**CLI exit codes** are `0` for all passing cases, `1` for a path failure or a failed error check and `2` for invalid setup, input or execution. The fixed `--demo` and `--demo-errors` suites check their expected outcomes. Use `--headed` to see the browser. Matching files in the output directory are replaced. See `node cli.mjs --help`.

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
  const result = await probe(page, saved.menu, saved.routes[0], { errors: saved.errors })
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

**Sharing.** Only the two fixed demos offer **Copy demo link**, which copies the public URL with one built-in path ID. Custom reports and single-case replays have no share control, leave the address unchanged and keep the configuration out of copied test code.

Before sharing, inspect `*.local.json`, `case-*.json`, `trace-*.json`, the HTML and JSON in `hoverpaths-report/`, and Playwright's `test-results/`, `playwright-report/` and `blob-report/`. Failed tests can save **page text** in `test-results/**/error-context.md` even with screenshots off. Git ignores these default paths here. Keep custom `--out` folders under `hoverpaths-report/` or exclude them separately.

**Static preview.** `npm run pages` runs both demos, refreshes three images in `docs/` and prints a fresh `pages/` directory containing three linked HTML files, two previews, the license and `.nojekyll`. It does not publish. Share only this directory, never its parent or a mixed report folder.

## Why this exists

[React Spectrum #11145](https://github.com/adobe/react-spectrum/issues/11145) and [OpenCode #59613](https://github.com/anomalyco/opencode/issues/59613) describe losing a submenu on the way to its last item. [Base UI #6256](https://github.com/mui/base-ui/issues/6256) shows the competing failure when neighboring triggers stop receiving input. [Floating UI](https://floating-ui.com/docs/usehover#safepolygon) and [Prediction Cone](https://github.com/Pavlusha311245/prediction-cone) offer menu behavior primitives. Hoverpaths measures what happens after you choose a policy. The public palette demo is original. The independent Base UI example installs its dependencies locally.

## Verify this checkout

```sh
npm test
npm run demo
npm run demo:errors
```

The tests cover invalid selectors, transient hit loss, a recovered dropout, blocked switches, synchronous and delayed handlers, fractional edges, a horizontal loopback fixture, error timing and privacy, listener cleanup, HTML export, downloaded case replay and CLI exit codes. The demos check twelve palette runs and four brush runs in Chromium.

[MIT](LICENSE) © Cysita
