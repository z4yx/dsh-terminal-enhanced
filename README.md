# dsh-terminal-enhanced

English | [中文](README.zh.md)

Touch-device enhancements for the DSH Web terminal:

- **Long-press copy**: long-press a Web terminal for about half a second to open a sheet with the currently visible terminal screen text. Long-press inside the sheet to select text with the OS handles, or tap **Copy all** to copy the visible screen at once (soft-wrapped lines keep their on-screen breaks). Tap **Close**, press Escape, or tap the dimmed backdrop to return to the terminal. A dismissible hint appears once near the bottom of the page on touch devices.
- **Touch scrolling**: pan up and down on the terminal to scroll its scrollback with a slow-decaying inertia glide that makes long scrolls easier. Swiping up reveals newer output (opposite to the mouse-wheel gesture direction), and the scroll distance is 1.5x the finger travel. The gesture is consumed by the terminal, so Chrome's pull-to-refresh no longer fires while scrolling the terminal.
- **Keyboard avoidance**: when the Android/iOS soft keyboard opens, the app layout follows the visual viewport height, so the terminal's bottom is visible immediately instead of staying covered until the first key press.

A normal tap still focuses the terminal and opens the soft keyboard. Desktop mouse use is unaffected. The copy sheet shows only what is currently on screen; scrollback beyond the visible rows is not included.

The terminal's underlying xterm.js renderer has no touch scrolling or touch selection of its own, which is why this plugin re-maps finger pans to wheel scrolling, renders the screen text into a native selectable `<pre>` overlay, and resizes the app to the visual viewport. No data leaves the page.

Full documentation: [docs/USAGE.md](docs/USAGE.md).
