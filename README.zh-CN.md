# [Hoverpaths](https://cysita.github.io/hoverpaths/)

鼠标斜着移向子菜单最后一项，经过相邻行时，原菜单会不会消失？如果用户确实想换行，又要等多久？Hoverpaths 用 Playwright 在 Chromium 中同时测这两件事。

[查看斜移失败](https://cysita.github.io/hoverpaths/#instant-diagonal) · [到达目标却抛错](https://cysita.github.io/hoverpaths/errors.html#stale-diagonal) · [手动体验菜单](https://cysita.github.io/hoverpaths/playground.html#instant-diagonal) · [实测 Base UI 菜单](#实测-base-ui-菜单) · [English · 完整配置与 API](README.md)

再对照[切换超时](https://cysita.github.io/hoverpaths/#delay-switch)和[沿原路线成功到达](https://cysita.github.io/hoverpaths/#aim-diagonal)。在线报告可回放 12 次 Chromium 实测记录。点 **Playwright test** 就能下载所选路径的测试，在本地复跑。

[![实测报告，红叉标出斜穿时相邻菜单第一次抢先打开的位置，虚线是故障后鼠标继续走过的路线。](docs/report.png)](https://cysita.github.io/hoverpaths/#instant-diagonal)

## 快速体验

[下载 v0.3.0 源码 ZIP](https://github.com/Cysita/hoverpaths/archive/refs/tags/v0.3.0.zip) 并解压，或克隆仓库。可先看 [v0.3.0 更新说明](https://github.com/Cysita/hoverpaths/releases/tag/v0.3.0)。准备 Node.js 22+ 和 npm，在仓库根目录运行以下命令。

```sh
npm ci
npx playwright install chromium
npm run demo
```

直接用浏览器打开 `hoverpaths-report/index.html`。点任一格切换案例，窄屏下先点 **Show paths**。拖动时间轴，对照命中位置、两个菜单的开关状态和目标可见性。底图是移动前的截图。点 **Try by hand** 自己试一遍，再点 **Replay this path** 回看对应的实测记录。两个页面都可离线使用。

演示预期 **9 通过、3 失败**。立即切换会让斜穿和中途停顿提前打开其他菜单。固定延迟保住了这两条路径，却超出主动切换的 160 毫秒预算。方向判断样例能通过默认四条路线，仍有边界。把 `case-11.json` 的 `pauseMs` 改成 350 就能试出差异。

**[React Aria 独立实测 · 向左挪 8 像素，分两次会怎样？](docs/case-studies/react-aria-submenu.md)** 在同一条 24 步斜线上，起步前左移一次 8 像素，点击目标的 3 次操作都生效。改成两次各 4 像素，中间不加等待，3 次都没生效。这个案例用独立的 Playwright 脚本检查点击结果，内置演示只检查悬停状态和指针命中。

## 到达了目标，途中有没有报错

**四条路径都能到达 Chisel。** [故障版斜线](https://cysita.github.io/hoverpaths/errors.html#stale-diagonal)把按钮 ID 当成按钮元素保存。点 **pageerror** 回到经过 Textures 的时刻，给它加高亮时抛出了异常。再点 **console.error**，这时鼠标已经停在 Chisel 上，清理高亮又报了一次错。对照[修复后的同一条斜线](https://cysita.github.io/hoverpaths/errors.html#clean-diagonal)和[绕开相邻行的折线](https://cysita.github.io/hoverpaths/errors.html#stale-elbow)，两条都没有报错。[报告截图](docs/errors.png) · [示例源码](demo/preview.html)

运行 `npm run demo:errors`，打开 `hoverpaths-report/errors/index.html`。这组独立演示预期有一条失败。只测故障版斜线时，可依次运行以下命令。

```sh
npm run check -- examples/errors.json --out hoverpaths-report/warn
npm run check -- examples/errors.json --console-errors --fail-on-error --out hoverpaths-report/strict
npm run check -- hoverpaths-report/strict/case-01.json --out hoverpaths-report/again
```

第一行报告一次页面异常，仍是 `pass / reached`，退出码为 **0**。后两行都记录到两次报错，结果为 `fail / runtime`，退出码为 **1**，原路径结果保留在 `pathCode: "reached"`。保存的用例和导出的测试会沿用设置。也可以在自己的 JSON 中，给 `menu` 同级加上 `"errors": { "console": true, "fail": true }`。

| 设置 | 作用 |
| --- | --- |
| 默认 | 只统计 Playwright 收到的 [pageerror](https://playwright.dev/docs/api/class-page#page-event-page-error) 未处理异常，保留路径判定和退出码。 |
| `--console-errors` | 同时统计[控制台消息](https://playwright.dev/docs/api/class-consolemessage#console-message-type)中的 `error` 级别，可能包括浏览器自身的报错。忽略警告和普通日志。 |
| `--fail-on-error` | 只要监测到错误，就让原本通过的路径失败。原本就失败或无效的路径保留原判定码。时间轴仍保留路径判定点、切换延迟和移动耗时。 |

**从何时开始算。** 页面确认开始记录后才挂监听器，到终点停留期结束就移除，包含途中主动停顿。加载页面、点击启动按钮、初次悬停、等待稳定和截图均在窗口外。时间取 Node 收到通知的时刻，近似对齐浏览器的轨迹时钟。消息传递有延迟，可能跨过窗口边界。同一页面的后台任务也可能报错，时间相近无法证明因果。建议对照另一条路径，必要时在本机用 [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer#console) 查看具体消息。

**保留哪些信息。** `trace.errors` 分通道计数，`console: null` 表示未开启控制台监测。每路只保存前 32 条的类型和相对毫秒数 `{ type, t }`，重复报错分别计数。监听器不读取消息文本、参数、网址或堆栈。即使中途退出，也只移除本次添加的监听器。

这个功能源于 [TDesign Vue Next 的一次复现](https://github.com/Tencent/tdesign-vue-next/pull/7206#issuecomment-8113326353)，其中点击回调和自动关闭均正常，按下与清理阶段却分别报错。这里的原创画笔菜单仅靠鼠标移动就能演示同类漏报，工具仍然不会点击终点选项。另有[只靠移动就能触发的 TDesign 案例](#tdesign-菜单走-12-步还是-13-步)。

## 把失败路径变成回归测试

1. 打开[立即切换的斜穿案例](https://cysita.github.io/hoverpaths/#instant-diagonal)，点 **Playwright test → Download .spec.mjs**。把文件放在仓库根目录，命名为 `hoverpaths.spec.mjs`，也可以直接复制代码。
2. 内置演示已包含用例。自测报告还需点 **Save case JSON**，把指定的 `case-NN.json` 放在测试文件旁边，并保持本地应用运行。
3. 按上文安装依赖后，执行 `npx playwright test hoverpaths.spec.mjs`。断言要求路径通过，所以立即切换应报 `diverted`。把测试中的 `"demo": "instant"` 改为 `"demo": "aim"` 再运行，同一条路径应当通过。

生成的测试使用仓库自带的 `playwright/test`。若应用需要登录或其他初始化，可在自己的测试中按[接入代码](README.md#inside-playwright-test)调用 `probe`。

## 测自己的菜单

先启动你控制的本地页面。把下面的配置保存为 `menu.local.json`，替换网址和三个唯一的 CSS 选择器。`target` 应该选原子菜单中较远的具体选项。

```json
{
  "name": "文件菜单",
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
npm run check -- hoverpaths-report/case-02.json --out hoverpaths-report/replay
```

第一行运行四条路径。第二行用当前布局复跑第二条。报告中的 **Save test case** 也能下载可复跑配置。**Trace JSON** 另存本次观测。把配置带回现有 Playwright 测试可参考[接入代码](README.md#inside-playwright-test)。

- 默认检查两个触发器的 `aria-expanded` 是否是 `true` 或 `false`。可在 `menu` 内设置 `"state": { "attribute": "data-state", "open": "open", "closed": "closed" }`。
- 对只在展开时出现的标记，可以用 `"state": { "attribute": "data-popup-open", "mode": "presence" }`。例如 [Base UI](https://base-ui.com/react/components/menu) 的 `data-popup-open` 或 [React Aria](https://react-aria.adobe.com/Menu) 的 `data-open`，请先核对实际 DOM。标记为空字符串也算展开，关闭时必须移除标记。值为 `"false"` 的属性仍然存在，不能这样判定 `aria-expanded`。
- 两个触发器须保持挂载，子菜单可以按需挂载到同一文档中的其他位置。起步时仅首个触发器应有标记，否则准备无效。途中触发器缺失会记录状态未知。
- 也可以改用 `panels` 检查两个常驻面板的可见性。运行 `npm run serve`，再在另一个终端执行 `npm run check -- examples/transit.json --snapshots`。这个独立横向菜单会先点击按钮展开，预期有两条路径失败。使用 Ctrl+C 停止本地服务。
- `elbow` 先进入浮层再转弯，用作对照。`diagonal` 直接斜穿。`pause` 在相邻行内停顿。`switch` 快速切换。可按[参数说明](README.md#shape-the-path)修改起终点、步数、时长和预算。
- 常规检查退出码 `0` 表示全部通过，`1` 表示路径失败或错误检查失败，`2` 表示输入、执行或观测无效。两组内置演示按各自预设的成败组合验收。运行 `npm test` 可执行自动化测试。

## 实测 Base UI 菜单

这个独立的 [React 示例](examples/base-ui/menu.jsx)使用 Base UI 嵌套菜单和按需挂载的浮层。[用例](examples/base-ui/menu.json)先点开 Artwork actions，再从 Export as 移向 PDF，另测主动切换到 Copy as。示例独立锁定依赖，只在启动本地服务时于内存中打包。在仓库根目录运行下列命令。

```sh
npm ci --prefix examples/base-ui --ignore-scripts
npm start --prefix examples/base-ui
```

打开[本地示例](http://127.0.0.1:4174/)，或在另一个终端运行下面的检查。完成后用 Ctrl+C 关闭服务。

```sh
npm run check -- examples/base-ui/menu.json --out hoverpaths-report/artwork
npm run check -- hoverpaths-report/artwork/case-05.json --out hoverpaths-report/reverse
```

使用 Chromium 148、Base UI 1.10.0 和 React 18.3.1 的一次本机实测中，折线、斜穿和先反向 8 像素再斜穿都到达 PDF。在相邻行停顿 120 毫秒会让原菜单关闭。两次主动切换分别约 142 和 169 毫秒，分处默认 160 毫秒预算两侧。出现行为失败时会返回 `1`。这些结果只描述这个示例的运行情况。

**反向起步**适用于[先往反方向挪一点再斜穿](https://github.com/adobe/react-spectrum/issues/11145#issuecomment-7897253195)的复现方式。给 `diagonal` 或 `pause` 添加 `"backtrackPx": 8`，第一步在原触发器内沿远离浮层的方向移动 8 个 CSS 像素，余下步数沿直线走向目标。纵排菜单先横移，横排菜单先纵移。总步数至少为 3，移动总时长不变。

**实际间隔**按连续移动事件的输入时间戳计算。报告单列计划步间隔、跳过主动停顿后的最长间隔 `maxMoveGapMs`，以及跨停顿的实际间隔 `pauseGapMs`。后者包括停顿后的下一步。起步前的悬停不参与统计，间隔本身不决定成败。

## TDesign 菜单走 12 步还是 13 步

[独立脚本](examples/tdesign.mjs)只点击启动按钮，随后从 A 移向 B，计划用时均为 220 毫秒。本机起点为 (97, 153)，终点为 (141, 167)。只改步数，第一次进入 B 的位置就变了。

| 步数 | 首次命中 B | TDesign Vue Next 1.21.1，每组 3 次 |
| --- | --- | --- |
| 12 | (108, 157) | 3 次均切换成功，无报错 |
| 13 | (111, 157) | 3 次均为两个菜单都收起。保留原判定 `unsettled`，每次另记 1 条 `pageerror`。 |

装好 Playwright 后在仓库根目录运行。第一行把示例依赖装入独立目录。如果已有发行包，可跳过安装，给脚本依次传入 Vue 和 TDesign 的 `dist` 目录。

```sh
npm install --prefix hoverpaths-report/tdesign --ignore-scripts --no-save --no-package-lock vue@3.5.41 tdesign-vue-next@1.21.1
node examples/tdesign.mjs
```

上述布局下预期退出码为 **1**。实测环境为 Windows、无头 Chromium 148、960 × 680，菜单行均为 82 × 28 像素。字体不同可能改变布局。另一次对照只在内存中给同一发行包套用[触发元素赋值改动](https://github.com/Tencent/tdesign-vue-next/commit/a632e622bfc658e73b36a03b3178c3ba375ea1da)，两条路径各 3 次均成功切换，无报错。脚本按原样加载提供的文件。未构建上游完整 PR。

## 适用范围和隐私

报告的 **Target** 显示目标是否可见，**Target hit** 显示指针是否命中它。最后一步和其后 100 毫秒停留期内，任一采样丢失命中即失败，恢复后仍保留首次丢失点。

切换计时从首次命中相邻行或进入其原始矩形的那次移动开始，取两者中较早的输入事件时间戳（`inputMs`）。这段时间包含浏览器调度及 `pointerenter` 同步处理的耗时。`t` 记录观测器接到移动事件的时间。延迟终点取相邻行独占打开且保持命中至结束的首个采样，无法反映实际屏幕出图时刻。

适合布局稳定、主文档内的桌面鼠标菜单。暂不处理 iframe、Shadow DOM、触屏与键盘。工具检查命中和状态，没有点击末尾选项。采样之间的瞬时变化可能漏掉。系统负载、事件调度和屏幕刷新节奏都会影响毫秒值。脚本通过率不能代表真人可用率。

只在可信的自有本地页面上运行。命令行入口限定为 `localhost`、`127.0.0.1` 或 `[::1]` 上的 HTTP(S) 地址，不能替代网络隔离。自测页面默认只画元素边界，`--snapshots` 会额外记录局部截图。无遥测、无上传。输出含网址、选择器、交互数据及可能的截图，分享前请检查隐私。

只有两组固定的内置演示提供 **Copy demo link**，链接只带公开案例标识。自测报告和单例复跑不提供分享按钮，不改地址，不在复制的测试代码中写入配置。

分享前检查 `*.local.json`、`case-*.json`、`trace-*.json`、`hoverpaths-report/` 中的 HTML 和 JSON，以及 Playwright 的 `test-results/`、`playwright-report/` 和 `blob-report/`。即使关闭截图，测试失败时生成的 `test-results/**/error-context.md` 也可能包含**被测页面文字**。本仓库的 Git 忽略规则覆盖这些默认路径。自定义 `--out` 请放在 `hoverpaths-report/` 下，或单独设置忽略规则。

`npm run pages` 会重新运行两组内置演示、更新 `docs/` 下的三张图片，并输出全新的 `pages/` 目录，内含三个互链页面、两张预览图、许可文件和 `.nojekyll`。该命令不会发布。只分享这个目录，避免夹带其他报告里的私有用例。

[MIT](LICENSE) © Cysita
