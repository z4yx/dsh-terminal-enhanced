# dsh-terminal-enhanced 使用说明

DSH Web 终端在手机、平板等触屏设备上的增强插件。它解决 xterm.js 终端在触屏上的三个短板：长按只能弹出键盘、手指上下滑动不能滚动滚动区反而触发浏览器下拉刷新、软键盘弹出后遮住终端底部。

## 功能

### 1. 长按复制

- 在终端区域长按约 **0.5 秒**，弹出「终端内容」浮层，显示当前可见屏幕的终端文字。
- 浮层内的文字是原生的可选中文本：长按浮层文字即可使用系统的选区手柄选择任意内容，再使用系统复制菜单。
- 或直接点「**复制全部**」一次复制当前可见屏幕的全部文字。优先使用 `navigator.clipboard`，在局域网 HTTP 访问（非安全上下文）下自动降级为 `execCommand('copy')`。
- 点「关闭」、按 Esc 或点浮层外变暗的背景可关闭浮层。
- 长按开始时若终端隐藏输入框已获得焦点，会先失焦以避免软键盘弹出；本次长按松手产生的点击/右键/输入事件会被抑制，不会误触终端。

### 2. 触摸滚动

- 在终端上**上下滑动**即可带惯性滚动终端滚动区内容。
- 方向：**向上滑动查看较新的输出**（与鼠标滚轮手势方向相反，内容跟随手指拖动）。
- 速度：滚动距离约为手指位移的 **1.5 倍**（`SCROLL_GAIN = 3`，经 xterm 的滚轮换算后约 1.5 倍）。
- 惯性：松手后继续滑行，速度每 16ms 乘以 **0.96**，低于 `0.015 px/ms` 或总时长超过 **2.6 秒** 后停止。
- 手指移动超过 10px 即取消长按计时并进入滚动；滚动期间手势事件不会传给页面，**不会触发 Chrome 的下拉刷新**（`.xterm { touch-action: none; overscroll-behavior: contain }`、`html { overscroll-behavior: none }`）。
- 终端程序启用鼠标模式（如 vim / tmux 鼠标模式）时，滚轮事件仍由程序处理，行为与桌面滚轮一致。

### 3. 软键盘避让

- 监听 `window.visualViewport` 的 `resize` / `scroll` 事件，把可视区域高度写入 CSS 变量 `--dsh-touch-vvh`（以及 `--dsh-touch-vvtop`）。
- 注入样式 `html, body, #root { height: var(--dsh-touch-vvh, 100%) }`，并在运行时向 `<meta name="viewport">` 追加 `interactive-widget=resizes-content`。
- 软键盘弹出时页面立即按可视区域缩小，终端自身的 `ResizeObserver` 重新计算行列数，终端底部立刻可见，无需等第一次按键。

### 4. 首次使用提示

- 触屏设备首次打开终端时，页面底部出现一条 9 秒后自动消失的小提示「长按终端可复制文字」，也可点「知道了」关闭；关闭状态记录在 `localStorage`（键 `dsh-terminal-enhanced:hint.v1`，同时兼容旧键 `dsh-terminal-touch-copy:hint.v1`）。

## 桌面鼠标不受影响

长按/滚动逻辑只响应触摸事件。桌面端的鼠标选择、右键菜单、滚轮滚动均保持 xterm 原本行为；只有触摸产生的 contextmenu（活动触摸期间或浏览器标记 `firesTouchEvents`）会打开复制浮层并阻止默认菜单。

## 安装与启用

以 DSH Web profile 为例：

```bash
# 本地目录安装（插件位于工作区 terminal-enhanced/）
dsh plugin --profile web add link:/path/to/terminal-enhanced
# 或在 Web 界面 插件 → 添加插件 中选择本地目录
```

插件 bundle 的补丁会插入宿主行 `terminal-enhanced`（`dsh-terminal-enhanced`）；启用后刷新 Web 页面加载客户端模块。浏览器端模块更新后若未生效，可强制刷新或 `systemctl --user restart dsh-web`。

卸载后可手动清理 `localStorage` 中的 `dsh-terminal-enhanced:hint.v1`（可选，仅影响首次提示）。

## 可调参数

以下常量位于 `client.js` 顶部，按需修改后刷新页面：

| 常量 | 默认值 | 作用 |
|---|---|---|
| `LONG_PRESS_MS` | 500 | 长按触发复制浮层的毫秒数 |
| `MOVE_SLOP_PX` | 10 | 长按判定前允许的手指移动像素 |
| `SCROLL_GAIN` | 3 | 滚动距离倍率；xterm 换算后约为手指位移的 1.5 倍，越大越快 |
| `INERTIA_DECAY` | 0.96 | 每 16ms 的速度衰减因子，越接近 1 滑行越远 |
| `INERTIA_MIN_VELOCITY` | 0.015 | 停止惯性的速度阈值（px/ms） |
| `INERTIA_MAX_MS` | 2600 | 单次惯性最长持续时间 |
| `SUPPRESS_MS` | 700 | 长按松手后抑制合成鼠标事件的时长 |
| `HINT_MS` | 9000 | 首次提示显示时长 |

## 已知限制

- 复制浮层只包含当前可见屏幕的 DOM 渲染器行文本（`.xterm-rows`），**不包含滚动历史**；滚动后需要重新长按打开浮层。
- 软换行的长行在复制时按屏幕上的换行成为硬换行（DOM 行不含 `isWrapped` 信息）。
- 依赖 xterm.js 的 DOM 渲染器结构（当前 DSH 终端使用 DOM 渲染器）；若上游更换渲染器，`.xterm-rows` 不存在时会显示「未读取到终端内容」。
- 页面级高度跟随 visualViewport 会作用于整个 DSH Web 页面（`html`/`body`/`#root`），不止终端；这同时让聊天输入框等随键盘上移，符合移动端应用习惯。
- 桌面浏览器上 visualViewport 与窗口视口一致，无可见变化。
- 只处理触摸事件（`touchstart`/`touchmove`/`touchend`）；触控笔/鼠标走浏览器原生路径。

## 实现原理

- **长按复制**：在 `document` 捕获阶段监听触摸事件，识别落在 `.xterm` 内的单指长按；打开时从 `.xterm-rows` 读取每行 `textContent`，渲染到 body portal 的原生 `<pre>` 中，并管理焦点、Tab 循环、背景 `inert`、滚动锁定与关闭后焦点恢复。长按松手不阻止事件冒泡到 xterm，以便 xterm 退休其手势状态；通过 700ms 窗口抑制随后的 mousedown/mouseup/click。
- **触摸滚动**：把垂直位移换算为合成 `WheelEvent` 派发到 `.xterm-screen`（冒泡到 xterm 的 `.xterm-scrollable-element` 滚轮处理）；显式定义 `wheelDeltaY = -deltaY * 120 / 100`，使其与真实滚轮的事件符号一致，避免 Chrome 合成事件 `wheelDeltaY` 与 `deltaY` 同号导致方向相反。松手时按最后速度用 `requestAnimationFrame` 继续派发滚轮事件实现惯性。
- **键盘避让**：`visualViewport` 监听 + CSS 变量；`interactive-widget=resizes-content` 让 Chrome 连布局视口一起缩放。

## 目录结构

```
dsh-terminal-enhanced/
├── package.json        # bundle manifest（dsh.bundle / dsh.client）
├── cordis.patch.yml    # 插入宿主行 terminal-enhanced
├── index.js            # 宿主半边（空激活）
├── client.js           # 客户端全部逻辑（由 __ModuleLoader__ 注册）
├── locale/{zh,en}.json # 插件管理器的标题与描述
├── icon.svg            # 插件图标
├── README.md / README.zh.md
└── docs/USAGE.md / docs/USAGE.zh.md
```
