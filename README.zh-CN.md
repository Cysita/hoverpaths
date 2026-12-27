# [Hoverpaths](https://cysita.github.io/hoverpaths/)

鼠标斜着移向子菜单最后一项，经过相邻行时，原菜单会不会消失？如果用户确实想换行，又要等多久？Hoverpaths 用 Playwright 在 Chromium 中同时测这两件事。

[查看斜移失败](https://cysita.github.io/hoverpaths/#instant-diagonal) · [手动体验菜单](https://cysita.github.io/hoverpaths/playground.html#instant-diagonal) · [实测 Base UI 菜单](#实测-base-ui-菜单) · [English · 完整配置与 API](README.md)

再对照[切换超时](https://cysita.github.io/hoverpaths/#delay-switch)和[沿原路线成功到达](https://cysita.github.io/hoverpaths/#aim-diagonal)。在线报告可回放 12 次 Chromium 实测记录。点 **Playwright test** 就能下载所选路径的测试，在本地复跑。

[![实测报告，红叉标出斜穿时相邻菜单第一次抢先打开的位置，虚线是故障后鼠标继续走过的路线。](docs/report.png)](https://cysita.github.io/hoverpaths/#instant-diagonal)

## 快速体验

[下载 v0.2.0 源码 ZIP](https://github.com/Cysita/hoverpaths/archive/refs/tags/v0.2.0.zip) 并解压，或克隆仓库。可先看 [v0.2.0 更新说明](https://github.com/Cysita/hoverpaths/releases/tag/v0.2.0)。准备 Node.js 22+ 和 npm，在仓库根目录运行以下命令。

```sh
npm ci
npx playwright install chromium
npm run demo
```

直接用浏览器打开 `hoverpaths-report/index.html`。点任一格切换案例，窄屏下先点 **Show paths**。拖动时间轴，对照命中位置、两个菜单的开关状态和目标可见性。底图是移动前的截图。点 **Try by hand** 自己试一遍，再点 **Replay this path** 回看对应的实测记录。两个页面都可离线使用。

演示预期 **9 通过、3 失败**。立即切换会让斜穿和中途停顿提前打开其他菜单。固定延迟保住了这两条路径，却超出主动切换的 160 毫秒预算。方向判断样例能通过默认四条路线，仍有边界。把 `case-11.json` 的 `pauseMs` 改成 350 就能试出差异。

**[React Aria 独立实测 · 向左挪 8 像素，分两次会怎样？](docs/case-studies/react-aria-submenu.md)** 在同一条 24 步斜线上，起步前左移一次 8 像素，点击目标的 3 次操作都生效。改成两次各 4 像素，中间不加等待，3 次都没生效。这个案例用独立的 Playwright 脚本检查点击结果，内置演示只检查悬停状态和指针命中。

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
- 常规检查退出码 `0` 表示全部通过，`1` 表示有行为失败，`2` 表示输入、执行或观测无效。只有 `npm run demo` 按预设的成败组合验收。运行 `npm test` 可执行自动化测试。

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

## 适用范围和隐私

报告的 **Target** 显示目标是否可见，**Target hit** 显示指针是否命中它。最后一步和其后 100 毫秒停留期内，任一采样丢失命中即失败，恢复后仍保留首次丢失点。

切换计时从首次命中相邻行或进入其原始矩形的那次移动开始，取两者中较早的输入事件时间戳（`inputMs`）。这段时间包含浏览器调度及 `pointerenter` 同步处理的耗时。`t` 记录观测器接到移动事件的时间。延迟终点取相邻行独占打开且保持命中至结束的首个采样，无法反映实际屏幕出图时刻。

适合布局稳定、主文档内的桌面鼠标菜单。暂不处理 iframe、Shadow DOM、触屏与键盘。工具检查命中和状态，没有点击末尾选项。采样之间的瞬时变化可能漏掉。系统负载、事件调度和屏幕刷新节奏都会影响毫秒值。脚本通过率不能代表真人可用率。

只在可信的自有本地页面上运行。命令行入口限定为 `localhost`、`127.0.0.1` 或 `[::1]` 上的 HTTP(S) 地址，不能替代网络隔离。自测页面默认只画元素边界，`--snapshots` 会额外记录局部截图。无遥测、无上传。输出含网址、选择器、交互数据及可能的截图，分享前请检查隐私。

只有固定的内置演示提供 **Copy demo link**，链接只带公开案例标识。自测报告和单例复跑不提供分享按钮，不改地址，不在复制的测试代码中写入配置。

分享前检查 `*.local.json`、`case-*.json`、`trace-*.json`、`hoverpaths-report/` 中的 HTML 和 JSON，以及 Playwright 的 `test-results/`、`playwright-report/` 和 `blob-report/`。即使关闭截图，测试失败时生成的 `test-results/**/error-context.md` 也可能包含**被测页面文字**。本仓库的 Git 忽略规则覆盖这些默认路径。自定义 `--out` 请放在 `hoverpaths-report/` 下，或单独设置忽略规则。

`npm run pages` 会重新运行内置演示、更新 `docs/` 下的两张图片，并输出全新的 `pages/` 目录，内含两个互链页面、预览图、许可文件和 `.nojekyll`。该命令不会发布。只分享这个目录，避免夹带其他报告里的私有用例。

[MIT](LICENSE) © Cysita
