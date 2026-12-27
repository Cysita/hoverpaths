# One 8 px move or two 4 px moves?

[React Spectrum #11145](https://github.com/adobe/react-spectrum/issues/11145#issuecomment-7897253195) suggested a small leftward nudge before crossing into a submenu. **Splitting that nudge in two flipped the result**, even with the same diagonal path.

This independent Playwright experiment checked whether clicking **Status → Archived** fired its action. [Hoverpaths](../../README.md#shape-the-path) supports a single reverse step with `backtrackPx`. The split input and final click here require a separate script.

| Leftward input | Added wait | Diagonal steps | Time to cross¹ | Archived clicks that fired `onAction` |
|---|---:|---:|---:|---:|
| 8 px | 0 ms | 24 | 32.1–33.3 ms | 3/3 |
| 4 + 4 px | 0 ms | 24 | 33.4–34.9 ms | 0/3 |
| 4 + 4 px | 80 ms | 24 | 99.2–101.6 ms | 3/3 |
| 4 + 4 px | 80 ms | 12 | 91.2–93.4 ms | 0/3 |

¹ From the last horizontal `pointermove` to the first at y ≥ 119, measured with real timers.

## What changed?

The [released hook](https://github.com/adobe/react-spectrum/blob/dc1ebd8570b660daea0af0212b12fe1e3b348fa0/packages/react-aria/src/menu/useSafelyMouseToSubmenu.ts#L83-L156) records the first position after opening. The second sample establishes direction and starts a 50 ms throttle.

With one nudge, that second sample pointed right while still inside Status (y ≈ 114.67). With two, it pointed left. The pointer crossed before 50 ms elapsed. Priority took focus and Status closed before mouse-down in all three split, unpaused runs.

Waiting 80 ms gave the 24-step path another sample inside Status. At 12 steps, the first diagonal sample already landed on Priority (y ≈ 128.33).

## Reproduce the release test

[react-aria-components 1.23.0](https://github.com/adobe/react-spectrum/releases/tag/react-aria-components%401.23.0), react-aria 3.54.0, React and React DOM 19.3.1. Windows, Node 24.14.0, playwright-core 1.60.0, headless Chromium 148.0.7778.96, 960 × 700, DPR 1, LTR.

1. Use six SubmenuTriggers, ten child items each, default delays and one 240 px border-box Popover per level with 4 px padding. Open rightward with zero offset.
2. Match viewport CSS rectangles `(x,y,width,height)`. Status occupies `(52,83,232,36)`, Priority immediately below. Archived is the tenth child at `(288,411,232,36)`.
3. On a fresh page, click the menu button. Wait 100 ms after Status becomes hit-testable. Move to (130,101). Once the submenu is positioned, wait 90 ms. Replay each row using [Playwright](https://playwright.dev/docs/api/class-mouse#mouse-move).

```js
if (split) await page.mouse.move(126, 101);
await page.mouse.move(122, 101);
if (pauseMs) await page.waitForTimeout(pauseMs);
await page.mouse.move(346, 429, {steps});
await page.mouse.down();
await page.mouse.up();
```

## Six-file comparison

An esbuild 0.28.2 comparison replaced six menu files in the release bundle with sources from [#11158](https://github.com/adobe/react-spectrum/pull/11158/files) at [111b7c6](https://github.com/adobe/react-spectrum/blob/111b7c602305f9f6534468ac4caadbc75a5d0f88/packages/react-aria/src/menu/useSafelyMouseToSubmenu.ts#L45-L80). Only `Menu.tsx`, `useMenu.ts`, `useMenuItem.ts`, `useSafelyMouseToSubmenu.ts`, `useSubmenuTrigger.ts` and the menu's `utils.ts` changed.

Each row reached 3/3. A separate sweep aimed at (302,429) with split input and no added wait. Hits were **0/2, 2/2, 0/2, 2/2** at 18, 24, 36 and 60 steps respectively. The full PR build remains untested here.

An AI-assisted standalone script ran independently of Hoverpaths. It counted trusted mouse events and checked the actual action after each click. Steps affect both sampling and elapsed time. These runs cannot estimate real-world failure rates.
