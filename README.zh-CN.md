# Hoverpaths

鼠标斜着移向子菜单最后一项，经过相邻行时，原菜单会不会消失？如果用户确实想换行，又要等多久？Hoverpaths 用 Playwright 在 Chromium 中同时测这两件事。

[查看交互报告](https://cysita.github.io/hoverpaths/) · [手动体验菜单](https://cysita.github.io/hoverpaths/playground.html) · [English · 完整配置与 API](README.md) · [横向菜单配置](examples/transit.json)

在报告里先看 **Instant → Diagonal**，再点 **Fixed delay → Quick switch** 比较。在线报告可回放 12 次 Chromium 实测记录，新的 Playwright 测试需在本地运行。

![实测报告，红叉标出斜穿时相邻菜单第一次抢先打开的位置，虚线是故障后鼠标继续走过的路线。](docs/report.png)

## 快速体验

[下载源码 ZIP](https://github.com/Cysita/hoverpaths/archive/refs/tags/v0.1.0.zip) 并解压，或克隆仓库。准备 Node.js 22+ 和 npm，在含有 `package.json` 的目录运行以下命令。

```sh
npm ci
npx playwright install chromium
npm run demo
```

直接用浏览器打开 `hoverpaths-report/index.html`。点任一格切换案例，拖动时间轴，对照命中位置、两个菜单的开关状态和目标可见性。底图是移动前的截图。也可以在本地打开 `demo/index.html`，自己从 Dawn 斜移到 Hibiscus，再从 Dawn 快速切到 Reef。

演示预期 **9 通过、3 失败**。立即切换会让斜穿和中途停顿提前打开其他菜单。固定延迟保住了这两条路径，却超出主动切换的 160 毫秒预算。方向判断样例能通过默认四条路线，仍有边界。把 `case-11.json` 的 `pauseMs` 改成 350 就能试出差异。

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
- 也可以改用 `panels` 检查两个常驻面板的可见性。运行 `npm run serve`，再在另一个终端执行 `npm run check -- examples/transit.json --snapshots`。这个独立横向菜单会先点击按钮展开，预期有两条路径失败。使用 Ctrl+C 停止本地服务。
- `elbow` 先进入浮层再转弯，用作对照。`diagonal` 直接斜穿。`pause` 在相邻行内停顿。`switch` 快速切换。可按[参数说明](README.md#shape-the-path)修改起终点、步数、时长和预算。
- 常规检查退出码 `0` 表示全部通过，`1` 表示有行为失败，`2` 表示输入、执行或观测无效。只有 `npm run demo` 按预设的成败组合验收。运行 `npm test` 可执行自动化测试。

## 适用范围和隐私

报告的 **Target** 显示目标是否可见，**Target hit** 显示指针是否命中它。最后一步和其后 100 毫秒停留期内，任一采样丢失命中即失败，恢复后仍保留首次丢失点。

切换计时从首次命中相邻行或进入其原始矩形的那次移动开始，取两者中较早的输入事件时间戳（`inputMs`）。这段时间包含浏览器调度及 `pointerenter` 同步处理的耗时。`t` 记录观测器接到移动事件的时间。延迟终点取相邻行独占打开且保持命中至结束的首个采样，无法反映实际屏幕出图时刻。

适合布局稳定、主文档内的桌面鼠标菜单。暂不处理 iframe、Shadow DOM、触屏与键盘。工具检查命中和状态，没有点击末尾选项。采样之间的瞬时变化可能漏掉。系统负载、事件调度和屏幕刷新节奏都会影响毫秒值。脚本通过率不能代表真人可用率。

只在可信的自有本地页面上运行。命令行入口限定为 `localhost`、`127.0.0.1` 或 `[::1]` 上的 HTTP(S) 地址，不能替代网络隔离。自测页面默认只画元素边界，`--snapshots` 会额外记录局部截图。无遥测、无上传。输出含网址、选择器、交互数据及可能的截图，分享前请检查隐私。

若要分享内置示范，可单独使用刚运行 `npm run demo` 生成的 `hoverpaths-report/index.html`，也可以用 `demo/index.html` 手动体验菜单。两个文件均能独立静态浏览。请勿直接分享整个输出目录，以免夹带先前的私有用例。重新执行测试需在本地运行 Playwright。

[MIT](LICENSE) © Cysita
