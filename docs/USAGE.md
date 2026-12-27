# dsh-terminal-enhanced user guide

Touch-device enhancements for the DSH Web terminal. It fixes three xterm.js touch shortcomings: a long press only opens the keyboard, a vertical finger pan does not scroll the terminal (and triggers the browser's pull-to-refresh instead), and the soft keyboard covers the bottom of the terminal.

## Features

### 1. Long-press copy

- Long-press the terminal for about **0.5 s** to open a "Terminal content" sheet with the currently visible terminal screen text.
- The sheet text is native selectable text: long-press inside the sheet to use the OS selection handles, then the OS copy action.
- Or tap **Copy all** to copy the whole visible screen. Uses `navigator.clipboard` when available and falls back to `execCommand('copy')` on a plain HTTP LAN address.
- Tap **Close**, press Escape, or tap the dimmed backdrop to return to the terminal.
- If xterm's hidden helper textarea had focus, it is blurred first so the soft keyboard does not open; the release's synthetic click / context menu / input events for that gesture are suppressed.

### 2. Touch scrolling

- Pan up and down on the terminal to scroll its scrollback with inertia.
- Direction: **swiping up reveals newer output** (opposite to the mouse-wheel gesture direction; content follows the finger).
- Distance: the scroll distance is about **1.5x the finger travel** (`SCROLL_GAIN = 3` after xterm's wheel conversion).
- Inertia: after release the glide continues, velocity decays by **0.96 per 16 ms frame**, and stops below `0.015 px/ms` or after a **2.6 s** cap.
- Moving more than 10 px cancels the long-press timer and starts scrolling; the pan is consumed by the terminal so **Chrome's pull-to-refresh no longer fires** (`.xterm { touch-action: none; overscroll-behavior: contain }`, `html { overscroll-behavior: none }`).
- When a terminal program enables mouse mode (e.g. vim / tmux mouse mode), wheel events go to the program as on the desktop.

### 3. Soft-keyboard avoidance

- Listens to `window.visualViewport` `resize` / `scroll` and writes the visible height into the CSS variable `--dsh-touch-vvh` (and `--dsh-touch-vvtop`).
- Injects `html, body, #root { height: var(--dsh-touch-vvh, 100%) }` and appends `interactive-widget=resizes-content` to `<meta name="viewport">` at runtime.
- When the soft keyboard opens the page shrinks to the visible area immediately; the terminal's own `ResizeObserver` refits rows/cols, so the bottom of the terminal is visible without waiting for the first key press.

### 4. First-run hint

- On a touch device the first time a terminal is opened, a small hint "Long-press the terminal to copy text" appears near the bottom of the page for 9 s and is dismissible with **Got it**. Dismissal is stored in `localStorage` (`dsh-terminal-enhanced:hint.v1`, with compatibility for the legacy key `dsh-terminal-touch-copy:hint.v1`).

## Desktop mouse untouched

Long-press and swipe logic only reacts to touch events. Desktop mouse selection, right-click menus and wheel scrolling keep xterm's original behavior; only a touch-originated context menu (an active touch or a browser-reported `firesTouchEvents`) opens the copy sheet and suppresses the default menu.

## Install and enable

For a DSH Web profile:

```bash
# Install a local directory (plugin lives in workspace terminal-enhanced/)
dsh plugin --profile web add link:/path/to/terminal-enhanced
# Or use Plugins > Add plugin in the Web UI and pick the local directory
```

The bundle patch inserts the Host row `terminal-enhanced` (`dsh-terminal-enhanced`). After enabling, refresh the Web page to load the Client module. If the module does not update, force-refresh or run `systemctl --user restart dsh-web`.

After uninstalling, optionally clear `dsh-terminal-enhanced:hint.v1` from `localStorage` (only affects the first-run hint).

## Tuning constants

These constants live at the top of `client.js`; edit and refresh the page:

| Constant | Default | Purpose |
|---|---|---|
| `LONG_PRESS_MS` | 500 | Milliseconds to hold before the copy sheet opens |
| `MOVE_SLOP_PX` | 10 | Finger travel allowed before the long press is cancelled |
| `SCROLL_GAIN` | 3 | Scroll distance multiplier; about 1.5x finger travel after xterm conversion |
| `INERTIA_DECAY` | 0.96 | Per-16 ms velocity decay; closer to 1 glides farther |
| `INERTIA_MIN_VELOCITY` | 0.015 | Velocity threshold that stops the glide (px/ms) |
| `INERTIA_MAX_MS` | 2600 | Maximum duration of a single glide |
| `SUPPRESS_MS` | 700 | How long to suppress synthetic mouse events after a long-press release |
| `HINT_MS` | 9000 | How long the first-run hint stays visible |

## Known limitations

- The copy sheet only contains the visible screen's DOM-renderer rows (`.xterm-rows`), **not scrollback**; long-press again after scrolling.
- Soft-wrapped long lines become hard line breaks on copy (the DOM rows carry no `isWrapped` information).
- Relies on xterm.js's DOM renderer (the current DSH terminal uses it); if upstream switches renderers and `.xterm-rows` disappears, the sheet shows "No terminal content captured."
- The visualViewport height applies to the whole DSH Web page (`html`/`body`/`#root`), not just the terminal; chat inputs and other surfaces move up with the keyboard too, matching mobile app conventions.
- On desktop browsers the visual viewport equals the window viewport, so nothing visibly changes.
- Only touch events are handled (`touchstart`/`touchmove`/`touchend`); pen/mouse use native browser paths.

## How it works

- **Long-press copy**: capture-phase touch listeners on `document` detect a single-finger long press inside `.xterm`; on trigger the plugin reads each `.xterm-rows` child's `textContent` and renders it in a body-portal native `<pre>`, with focus management, Tab trap, background `inert`, scroll lock and focus restoration. The release is not stopped from reaching xterm so xterm retires its gesture state; a 700 ms window suppresses the following mousedown/mouseup/click.
- **Touch scrolling**: vertical finger travel is converted into synthetic `WheelEvent`s dispatched on `.xterm-screen` (bubbling to xterm's `.xterm-scrollable-element` wheel handler). `wheelDeltaY = -deltaY * 120 / 100` is defined explicitly to match the sign convention of a real wheel event, avoiding Chrome's synthetic-event quirk where `wheelDeltaY` and `deltaY` share a sign and the scroll direction flips. On release, the last velocity drives a `requestAnimationFrame` wheel-dispatch inertia.
- **Keyboard avoidance**: `visualViewport` listeners + CSS variable; `interactive-widget=resizes-content` makes Chrome also resize the layout viewport.

## Layout

```
dsh-terminal-enhanced/
├── package.json        # bundle manifest (dsh.bundle / dsh.client)
├── cordis.patch.yml    # inserts the Host row terminal-enhanced
├── index.js            # Host half (empty activation)
├── client.js           # all Client logic (registered via __ModuleLoader__)
├── locale/{zh,en}.json # Plugin Manager title and description
├── icon.svg            # plugin icon
├── README.md / README.zh.md
└── docs/USAGE.md / docs/USAGE.zh.md
```
