/**
 * Terminal touch copy — a selectable copy sheet for the DSH Web terminal on
 * touch devices.
 *
 * xterm.js has no touch selection of its own: its selection service runs on
 * mouse events, `.xterm` is `user-select: none`, and the hidden helper textarea
 * grabs the focus on a long press so the phone shows its keyboard instead of a
 * selection. This plugin listens for a ~0.5 s touch long press inside a
 * terminal, reads the DOM renderer's visible rows (`.xterm-rows`), and opens a
 * body-portal sheet whose `<pre>` is native-selectable text with a copy-all
 * button. Normal taps still reach xterm and open the soft keyboard; desktop
 * mouse interaction is left alone.
 *
 * The sheet renders through a body portal because the `shell.overlay` layer
 * (z-index 20) sits below a fullscreen right panel (z-index 40).
 */
window.__ModuleLoader__.load({
  id: 'dsh-terminal-enhanced',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement

    /** Locale namespace of this seat's copy. */
    const NS = 'terminalEnhanced'

    /** How long a finger must rest before the copy sheet opens. */
    const LONG_PRESS_MS = 500
    /** Finger travel (CSS px) that turns the gesture into a pan/scroll. */
    const MOVE_SLOP_PX = 10
    /** How long after opening to swallow the release's synthetic mouse events. */
    const SUPPRESS_MS = 700
    /** First-run discovery hint storage key and show duration. */
    const HINT_KEY = 'dsh-terminal-enhanced:hint.v1'
    /** Hint key used before the plugin's rename; keep honouring a dismissal. */
    const LEGACY_HINT_KEY = 'dsh-terminal-touch-copy:hint.v1'
    const HINT_MS = 9000
    /**
     * Finger travel multiplier for terminal scrollback. Chrome converts a
     * pixel wheel delta to half as many scroll pixels, so 3 turns a finger
     * swipe into 1.5x its travel (about a line per 11px of finger movement).
     */
    const SCROLL_GAIN = 3
    /**
     * Inertia glide: velocity decays per 16 ms frame, stops below the minimum
     * speed, and never outlives the total cap (long glides for long scrolls).
     */
    const INERTIA_DECAY = 0.96
    const INERTIA_MIN_VELOCITY = 0.015
    const INERTIA_MAX_MS = 2600

    /** Simplified Chinese copy. */
    const zh = {
      title: '终端内容',
      hint: '长按文本可选中；「复制全部」复制当前屏幕（软换行按屏幕换行复制）',
      close: '关闭',
      copyAll: '复制全部',
      copied: '已复制',
      copyFailed: '复制失败，请长按文本后手动复制',
      empty: '未读取到终端内容',
      discover: '长按终端可复制文字',
      gotIt: '知道了',
      'aria.dialog': '终端内容复制',
    }

    /** English copy. */
    const en = {
      title: 'Terminal content',
      hint: 'Long-press the text to select it; Copy all copies the visible screen (soft-wrapped lines keep their on-screen breaks).',
      close: 'Close',
      copyAll: 'Copy all',
      copied: 'Copied',
      copyFailed: 'Copy failed. Long-press the text to copy it manually.',
      empty: 'No terminal content captured.',
      discover: 'Long-press the terminal to copy text',
      gotIt: 'Got it',
      'aria.dialog': 'Terminal content copy',
    }

    /**
     * Sheet styles. Only host theme tokens, so light, dark and token overrides
     * apply.
     */
    const STYLE = [
      '.dsh-terminal-enhanced{position:fixed;inset:0;z-index:1200;box-sizing:border-box;',
      'display:flex;align-items:center;justify-content:center;',
      'padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right))',
      'max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));',
      'background:color-mix(in srgb,var(--dsw-alias-bg-base) 55%,transparent)}',
      '.dsh-terminal-enhanced__panel{box-sizing:border-box;display:flex;flex-direction:column;',
      'width:min(720px,92vw);max-height:82vh;max-height:82dvh;overflow:hidden;',
      'background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);',
      'border:1px solid var(--dsw-alias-border-l2);border-radius:12px;',
      'box-shadow:0 12px 40px color-mix(in srgb,var(--dsw-alias-label-primary) 30%,transparent)}',
      '.dsh-terminal-enhanced__panel:focus{outline:none}',
      '.dsh-terminal-enhanced__header{flex:none;display:flex;align-items:flex-start;gap:8px;',
      'padding:10px 8px 6px 14px}',
      '.dsh-terminal-enhanced__heading{flex:1 1 auto;min-width:0;padding-top:4px}',
      '.dsh-terminal-enhanced__title{font-size:15px;font-weight:600;line-height:1.4}',
      '.dsh-terminal-enhanced__hint{margin-top:2px;font-size:11px;line-height:1.45;',
      'color:var(--dsw-alias-label-tertiary)}',
      '.dsh-terminal-enhanced__close{flex:none;width:44px;height:44px;padding:0;border:none;',
      'border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);',
      'font:400 22px/1 system-ui,-apple-system,sans-serif;cursor:pointer}',
      '.dsh-terminal-enhanced__text{flex:1 1 auto;min-height:120px;margin:0;padding:12px;',
      'overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;',
      'font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;',
      'white-space:pre-wrap;word-break:break-word;',
      'user-select:text;-webkit-user-select:text;-webkit-touch-callout:default;',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);',
      'border-top:1px solid var(--dsw-alias-border-l1);border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsh-terminal-enhanced__text:focus{outline:none}',
      '.dsh-terminal-enhanced__empty{flex:1 1 auto;min-height:120px;box-sizing:border-box;',
      'display:flex;align-items:center;justify-content:center;padding:16px;text-align:center;',
      'font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);',
      'background:var(--dsw-alias-bg-layer-1);border-top:1px solid var(--dsw-alias-border-l1);',
      'border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsh-terminal-enhanced__footer{flex:none;display:flex;flex-direction:column;gap:8px;',
      'padding:10px 12px max(10px,env(safe-area-inset-bottom))}',
      '.dsh-terminal-enhanced__notice{font-size:12px;line-height:1.4;',
      'color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
      '.dsh-terminal-enhanced__notice:empty{display:none}',
      '.dsh-terminal-enhanced__actions{display:flex;flex-wrap:wrap;align-items:center;',
      'justify-content:flex-end;gap:8px}',
      '.dsh-terminal-enhanced__button{flex:none;box-sizing:border-box;min-height:44px;padding:8px 16px;',
      'border-radius:10px;border:1px solid var(--dsw-alias-border-l2);',
      'background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);',
      'font:500 13.5px/1.4 system-ui,-apple-system,sans-serif;cursor:pointer}',
      '.dsh-terminal-enhanced__button--primary{border-color:transparent;',
      'background:var(--dsw-alias-button-primary-fill);',
      'color:var(--dsw-alias-label-primary-foreground)}',
      '.dsh-terminal-enhanced__button:disabled{opacity:.4;cursor:default}',
      '.dsh-terminal-enhanced__hint-toast{position:fixed;left:50%;',
      'bottom:calc(env(safe-area-inset-bottom,0px) + 88px);transform:translateX(-50%);z-index:1100;',
      'display:flex;align-items:center;gap:10px;max-width:calc(100vw - 24px);box-sizing:border-box;',
      'padding:6px 8px 6px 14px;border-radius:999px;background:var(--dsw-alias-bg-overlay);',
      'color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);',
      'box-shadow:0 6px 20px color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent);',
      'font:13px/1.4 system-ui,-apple-system,sans-serif}',
      '.dsh-terminal-enhanced__hint-toast button{flex:none;min-height:36px;padding:6px 12px;',
      'border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;',
      'color:var(--dsw-alias-brand-primary);font:inherit;font-weight:600;cursor:pointer}',
      '@media (hover:hover){',
      '.dsh-terminal-enhanced__close:hover{background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 80%,transparent)}',
      '.dsh-terminal-enhanced__button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-terminal-enhanced__button--primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}',
      '}',
      // Touch pan belongs to the terminal, not the page: keeps the browser's
      // pull-to-refresh from firing while a finger scrolls the terminal.
      '.xterm{touch-action:none;overscroll-behavior:contain}',
      // Follow the visual viewport so the soft keyboard does not cover the
      // terminal's bottom until the first key press.
      'html{overscroll-behavior:none}',
      'html,body,#root{height:var(--dsh-touch-vvh,100%)}',
      '#root{position:relative;top:var(--dsh-touch-vvtop,0px)}',
      'body{overflow:hidden}',
    ].join('')

    /**
     * Read the visible terminal screen text from xterm's DOM renderer rows.
     * @param xterm - the `.xterm` element holding `.xterm-rows`.
     * @returns the visible screen lines, without trailing blank rows.
     */
    function readTerminalText(xterm) {
      const rows = xterm.querySelectorAll('.xterm-rows > *')
      const lines = []
      for (const row of rows) {
        const text = String(row.textContent ?? '')
          .replace(/\u00a0/g, ' ')
          .replace(/\s+$/u, '')
        lines.push(text)
      }
      while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
      return lines.join('\n')
    }

    /**
     * Copy through a temporary textarea when the async Clipboard API is
     * unavailable (for example on a plain HTTP LAN address). The previously
     * focused element is restored afterwards.
     * @param text - the text to copy.
     * @returns whether the copy command reported success.
     */
    function fallbackCopy(text) {
      const previous = document.activeElement
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.top = '-1000px'
      area.style.left = '-1000px'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.focus()
      area.select()
      let ok = false
      try {
        ok = document.execCommand('copy')
      } catch (error) {
        ok = false
      }
      area.remove()
      if (previous !== null && previous !== undefined && typeof previous.focus === 'function'
        && previous.isConnected !== false) {
        try {
          previous.focus({ preventScroll: true })
        } catch (error) {
          // Restoring focus is best effort.
        }
      }
      return ok
    }

    /**
     * Feed a finger-pan delta to xterm's scrollable viewport as a wheel event
     * on the screen element (xterm handles scrollback through wheel events).
     * @param xterm - the `.xterm` element being scrolled.
     * @param deltaY - wheel delta in pixels; positive scrolls toward newer output.
     * @param clientX - pointer x for the synthetic wheel event.
     * @param clientY - pointer y for the synthetic wheel event.
     */
    function dispatchTerminalWheel(xterm, deltaY, clientX, clientY) {
      if (!Number.isFinite(deltaY) || deltaY === 0) return
      const target = xterm.querySelector('.xterm-screen') ?? xterm
      const adjusted = deltaY * SCROLL_GAIN
      const event = new WheelEvent('wheel', {
        deltaY: adjusted,
        deltaMode: 0,
        clientX,
        clientY,
        bubbles: true,
        cancelable: true,
      })
      // xterm's StandardWheelEvent prefers the legacy wheelDeltaY over
      // deltaY, and engines disagree on how it is derived for synthetic
      // events. Pin it to the same pixel scale on every browser.
      try {
        Object.defineProperty(event, 'wheelDeltaY', { value: (-adjusted * 120) / 100 })
      } catch (error) {
        // Keep the engine-provided value when the property cannot be redefined.
      }
      target.dispatchEvent(event)
    }

    /**
     * Whether this browser reports a touch-capable device.
     * @returns true on touch devices.
     */
    function isTouchDevice() {
      return ('ontouchstart' in window) || navigator.maxTouchPoints > 0
    }

    /**
     * The first-run discovery hint was dismissed on this browser.
     * @returns whether the hint should be skipped.
     */
    function hintDismissed() {
      try {
        return window.localStorage.getItem(HINT_KEY) === '1'
          || window.localStorage.getItem(LEGACY_HINT_KEY) === '1'
      } catch (error) {
        // Storage can be unavailable; showing the hint is harmless.
        return false
      }
    }

    /** Remember that the discovery hint was shown/dismissed. */
    function rememberHint() {
      try {
        window.localStorage.setItem(HINT_KEY, '1')
      } catch (error) {
        // Storage can be unavailable.
      }
    }

    /**
     * The long-press copy sheet.
     * @param props - the Client locale seat (`t`).
     * @returns the sheet portal while open, else null.
     */
    function TerminalEnhanced(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const [sheet, setSheet] = React.useState(null)
      const [notice, setNotice] = React.useState('')
      const [hintOpen, setHintOpen] = React.useState(false)
      const sheetRef = React.useRef(null)
      const touchRef = React.useRef(null)
      const timerRef = React.useRef(0)
      const suppressRef = React.useRef(0)
      const noticeTimerRef = React.useRef(0)
      const panelRef = React.useRef(null)
      const backdropRef = React.useRef(null)
      const previousFocusRef = React.useRef(null)
      const inertiaRef = React.useRef(0)

      const dismissHint = React.useCallback(() => {
        rememberHint()
        setHintOpen(false)
      }, [])

      const close = React.useCallback(() => {
        if (noticeTimerRef.current !== 0) {
          window.clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = 0
        }
        sheetRef.current = null
        suppressRef.current = 0
        setSheet(null)
        setNotice('')
      }, [])

      /** Open the sheet for one terminal element. */
      const open = React.useCallback((xterm) => {
        if (sheetRef.current !== null) return
        previousFocusRef.current = document.activeElement
        const active = document.activeElement
        if (active !== null && typeof active.closest === 'function'
          && active.closest('.xterm') !== null && typeof active.blur === 'function') {
          active.blur()
        }
        const text = readTerminalText(xterm)
        suppressRef.current = performance.now() + SUPPRESS_MS
        if (typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(12)
          } catch (error) {
            // Haptics are optional.
          }
        }
        if (noticeTimerRef.current !== 0) {
          window.clearTimeout(noticeTimerRef.current)
          noticeTimerRef.current = 0
        }
        const next = { text }
        sheetRef.current = next
        setSheet(next)
        setNotice('')
      }, [])

      /** First-run discoverability hint on touch devices. */
      React.useEffect(() => {
        if (!isTouchDevice() || hintDismissed()) return undefined
        let hintTimer = 0
        let found = false
        const poll = window.setInterval(() => {
          if (found) return
          const terminal = document.querySelector('[data-sidebar-terminal] .xterm-rows')
          if (terminal === null) return
          const rect = terminal.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) return
          found = true
          window.clearInterval(poll)
          setHintOpen(true)
          hintTimer = window.setTimeout(() => {
            hintTimer = 0
            rememberHint()
            setHintOpen(false)
          }, HINT_MS)
        }, 800)
        return () => {
          window.clearInterval(poll)
          if (hintTimer !== 0) window.clearTimeout(hintTimer)
        }
      }, [])

      React.useEffect(() => {
        return () => {
          if (timerRef.current !== 0) window.clearTimeout(timerRef.current)
          if (noticeTimerRef.current !== 0) window.clearTimeout(noticeTimerRef.current)
          if (inertiaRef.current !== 0) cancelAnimationFrame(inertiaRef.current)
        }
      }, [])

      /**
       * Keep the app's layout height equal to the visual viewport, so the
       * Android/iOS soft keyboard does not cover the terminal's bottom until
       * the first key press. Also opt into Chrome's resizing-content behavior.
       */
      React.useEffect(() => {
        const root = document.documentElement
        const viewport = window.visualViewport
        const meta = document.querySelector('meta[name="viewport"]')
        if (meta !== null) {
          const content = meta.getAttribute('content') ?? ''
          if (!content.includes('interactive-widget')) {
            meta.setAttribute('content', `${content}, interactive-widget=resizes-content`)
          }
        }
        let frame = 0
        const apply = () => {
          frame = 0
          if (viewport === undefined || viewport === null) return
          if (viewport.scale !== undefined && Math.abs(viewport.scale - 1) > 0.01) return
          const height = Math.round(viewport.height)
          const top = Math.round(viewport.offsetTop)
          root.style.setProperty('--dsh-touch-vvh', `${height}px`)
          root.style.setProperty('--dsh-touch-vvtop', `${top}px`)
          if (top !== 0) window.scrollTo(0, 0)
        }
        const schedule = () => {
          if (frame !== 0) return
          frame = requestAnimationFrame(apply)
        }
        apply()
        if (viewport !== undefined && viewport !== null) {
          viewport.addEventListener('resize', schedule)
          viewport.addEventListener('scroll', schedule)
        }
        window.addEventListener('resize', schedule)
        return () => {
          if (frame !== 0) cancelAnimationFrame(frame)
          if (viewport !== undefined && viewport !== null) {
            viewport.removeEventListener('resize', schedule)
            viewport.removeEventListener('scroll', schedule)
          }
          window.removeEventListener('resize', schedule)
          root.style.removeProperty('--dsh-touch-vvh')
          root.style.removeProperty('--dsh-touch-vvtop')
        }
      }, [])

      React.useEffect(() => {
        const clearTimer = () => {
          if (timerRef.current !== 0) {
            window.clearTimeout(timerRef.current)
            timerRef.current = 0
          }
        }

        const stopInertia = () => {
          if (inertiaRef.current !== 0) {
            cancelAnimationFrame(inertiaRef.current)
            inertiaRef.current = 0
          }
        }

        /** Glide the terminal scroll after the finger lifts. */
        const startInertia = (xterm, velocity, clientX, clientY) => {
          stopInertia()
          let current = velocity
          const started = performance.now()
          let last = started
          const step = (now) => {
            const dt = Math.min(50, Math.max(1, now - last))
            last = now
            if (Math.abs(current) < INERTIA_MIN_VELOCITY
              || now - started > INERTIA_MAX_MS
              || !xterm.isConnected) {
              inertiaRef.current = 0
              return
            }
            dispatchTerminalWheel(xterm, current * dt, clientX, clientY)
            current *= Math.pow(INERTIA_DECAY, dt / 16)
            inertiaRef.current = requestAnimationFrame(step)
          }
          inertiaRef.current = requestAnimationFrame(step)
        }

        const onTouchStart = (event) => {
          stopInertia()
          if (sheetRef.current !== null) return
          if (event.touches.length !== 1) {
            clearTimer()
            touchRef.current = null
            return
          }
          const target = event.target
          if (target === null || typeof target.closest !== 'function') return
          const xterm = target.closest('.xterm')
          if (xterm === null) return
          const touch = event.touches[0]
          clearTimer()
          touchRef.current = {
            id: touch.identifier,
            x: touch.clientX,
            y: touch.clientY,
            lastX: touch.clientX,
            lastY: touch.clientY,
            lastTime: performance.now(),
            velocity: 0,
            xterm,
            moved: false,
            scrolling: false,
            fired: false,
          }
          timerRef.current = window.setTimeout(() => {
            timerRef.current = 0
            const active = touchRef.current
            if (active === null || active.moved) return
            active.fired = true
            if (sheetRef.current === null) open(active.xterm)
          }, LONG_PRESS_MS)
        }

        const findTouch = (list, id) => {
          for (let i = 0; i < list.length; i += 1) {
            if (list[i].identifier === id) return list[i]
          }
          return null
        }

        const onTouchMove = (event) => {
          const active = touchRef.current
          if (active === null) return
          if (active.fired) {
            // The sheet is open; keep the rest of this held gesture from
            // scrolling the terminal underneath and stale the snapshot.
            if (event.cancelable) event.preventDefault()
            event.stopPropagation()
            return
          }
          const touch = findTouch(event.touches, active.id)
          if (touch === null) return
          if (!active.scrolling) {
            if (Math.abs(touch.clientX - active.x) > MOVE_SLOP_PX
              || Math.abs(touch.clientY - active.y) > MOVE_SLOP_PX) {
              active.moved = true
              clearTimer()
              active.scrolling = true
              active.lastX = touch.clientX
              active.lastY = touch.clientY
              active.lastTime = performance.now()
              active.velocity = 0
              if (event.cancelable) event.preventDefault()
              event.stopPropagation()
            }
            return
          }
          const now = performance.now()
          const dt = Math.max(1, now - active.lastTime)
          // Finger up should reveal newer output, like a real wheel rolled
          // down. The wheel event below pins the legacy wheelDeltaY to the
          // real-wheel sign so Chrome's synthetic-event sign quirk does not
          // reverse the scroll.
          const deltaY = active.lastY - touch.clientY
          if (deltaY !== 0) {
            dispatchTerminalWheel(active.xterm, deltaY, touch.clientX, touch.clientY)
            active.velocity = deltaY / dt
          }
          active.lastX = touch.clientX
          active.lastY = touch.clientY
          active.lastTime = now
          // Swallow the pan: the terminal (not the page) owns this drag.
          if (event.cancelable) event.preventDefault()
          event.stopPropagation()
        }

        const onTouchEnd = (event) => {
          const active = touchRef.current
          clearTimer()
          touchRef.current = null
          if (active === null) return
          if (active.fired) {
            // Suppress the release's click, but let the event reach xterm so
            // its gesture state retires this touch identifier.
            if (event.cancelable) event.preventDefault()
            suppressRef.current = performance.now() + SUPPRESS_MS
            return
          }
          if (active.scrolling && Math.abs(active.velocity) > 0.05) {
            startInertia(active.xterm, active.velocity, active.lastX, active.lastY)
          }
        }

        const onTouchCancel = () => {
          clearTimer()
          touchRef.current = null
        }

        const onContextMenu = (event) => {
          const target = event.target
          if (target === null || typeof target.closest !== 'function') return
          const xterm = target.closest('.xterm')
          if (xterm === null) return
          const active = touchRef.current
          const capabilities = event.sourceCapabilities
          const touchFired = capabilities !== undefined && capabilities !== null
            && capabilities.firesTouchEvents === true
          // Desktop right-clicks keep xterm's own behaviour: require an active
          // touch on a terminal, or a browser-reported touch event.
          if (active === null && !touchFired) return
          event.preventDefault()
          event.stopPropagation()
          if (active !== null) active.fired = true
          open(xterm)
        }

        const suppress = (event) => {
          if (performance.now() > suppressRef.current) return
          const target = event.target
          if (target === null || typeof target.closest !== 'function') return
          if (target.closest('.xterm') === null) return
          event.preventDefault()
          event.stopPropagation()
        }

        document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
        document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
        document.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
        document.addEventListener('touchcancel', onTouchCancel, { capture: true, passive: false })
        document.addEventListener('contextmenu', onContextMenu, true)
        document.addEventListener('mousedown', suppress, true)
        document.addEventListener('mouseup', suppress, true)
        document.addEventListener('click', suppress, true)
        return () => {
          clearTimer()
          stopInertia()
          touchRef.current = null
          document.removeEventListener('touchstart', onTouchStart, true)
          document.removeEventListener('touchmove', onTouchMove, true)
          document.removeEventListener('touchend', onTouchEnd, true)
          document.removeEventListener('touchcancel', onTouchCancel, true)
          document.removeEventListener('contextmenu', onContextMenu, true)
          document.removeEventListener('mousedown', suppress, true)
          document.removeEventListener('mouseup', suppress, true)
          document.removeEventListener('click', suppress, true)
        }
      }, [open])

      /** Dialog focus management, background inerting and scroll lock. */
      React.useEffect(() => {
        if (sheet === null) return undefined
        const panel = panelRef.current
        const backdrop = backdropRef.current
        if (panel !== null) {
          try {
            panel.focus({ preventScroll: true })
          } catch (error) {
            panel.focus()
          }
        }
        const inerted = []
        for (const child of Array.from(document.body.children)) {
          if (child === backdrop) continue
          if (child.tagName === 'STYLE' || child.tagName === 'SCRIPT') continue
          if (child.getAttribute('data-terminal-enhanced') !== null) continue
          inerted.push({
            el: child,
            inert: child.hasAttribute('inert'),
            ariaHidden: child.getAttribute('aria-hidden'),
          })
          child.setAttribute('inert', '')
          child.setAttribute('aria-hidden', 'true')
        }
        const html = document.documentElement
        const previousHtmlOverflow = html.style.overflow
        const previousBodyOverflow = document.body.style.overflow
        html.style.overflow = 'hidden'
        document.body.style.overflow = 'hidden'

        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            close()
            return
          }
          if (event.key !== 'Tab') return
          const current = panelRef.current
          if (current === null) return
          const focusables = Array.from(current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), '
            + 'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ))
          if (focusables.length === 0) {
            event.preventDefault()
            current.focus()
            return
          }
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          const activeInPanel = current.contains(document.activeElement)
          if (event.shiftKey) {
            if (!activeInPanel || document.activeElement === first) {
              event.preventDefault()
              last.focus()
            }
          } else if (!activeInPanel || document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        const onFocusIn = (event) => {
          const current = panelRef.current
          if (current === null) return
          if (event.target === current || current.contains(event.target)) return
          try {
            current.focus({ preventScroll: true })
          } catch (error) {
            current.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        document.addEventListener('focusin', onFocusIn, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          document.removeEventListener('focusin', onFocusIn, true)
          html.style.overflow = previousHtmlOverflow
          document.body.style.overflow = previousBodyOverflow
          for (const record of inerted) {
            if (record.inert) record.el.setAttribute('inert', '')
            else record.el.removeAttribute('inert')
            if (record.ariaHidden === null) record.el.removeAttribute('aria-hidden')
            else record.el.setAttribute('aria-hidden', record.ariaHidden)
          }
          const previous = previousFocusRef.current
          previousFocusRef.current = null
          if (previous !== null && previous !== undefined && typeof previous.focus === 'function'
            && previous.isConnected !== false
            && !(previous.classList && previous.classList.contains('xterm-helper-textarea'))) {
            try {
              previous.focus({ preventScroll: true })
            } catch (error) {
              // Restoring focus is best effort.
            }
          }
        }
      }, [sheet, close])

      const copyAll = React.useCallback(() => {
        const current = sheetRef.current
        if (current === null || current.text === '') return
        const text = current.text
        const finish = (ok) => {
          if (noticeTimerRef.current !== 0) {
            window.clearTimeout(noticeTimerRef.current)
            noticeTimerRef.current = 0
          }
          setNotice(ok ? t('copied') : t('copyFailed'))
          if (ok) {
            noticeTimerRef.current = window.setTimeout(() => {
              noticeTimerRef.current = 0
              if (sheetRef.current !== null) setNotice('')
            }, 1800)
          }
        }
        const clipboard = navigator.clipboard
        if (clipboard !== undefined && clipboard !== null
          && typeof clipboard.writeText === 'function') {
          clipboard.writeText(text).then(
            () => finish(true),
            () => finish(fallbackCopy(text)),
          )
        } else {
          finish(fallbackCopy(text))
        }
      }, [t])

      const hintPortal = hintOpen && sheet === null ? createPortal(
        h('div', {
          key: 'hint',
          className: 'dsh-terminal-enhanced__hint-toast',
          role: 'status',
          'aria-live': 'polite',
        },
          h('span', null, t('discover')),
          h('button', {
            type: 'button',
            onClick: dismissHint,
          }, t('gotIt')),
        ),
        document.body,
      ) : null

      const empty = sheet !== null && sheet.text === ''
      const sheetPortal = sheet === null ? null : createPortal(
          h('div', {
            key: 'backdrop',
            ref: backdropRef,
            className: 'dsh-terminal-enhanced',
            role: 'presentation',
            'data-terminal-enhanced': '',
            onClick: (event) => {
              if (event.target === event.currentTarget) close()
            },
          },
            h('div', {
              className: 'dsh-terminal-enhanced__panel',
              ref: panelRef,
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': t('aria.dialog'),
              'aria-describedby': 'dsh-terminal-enhanced-hint',
              tabIndex: -1,
            },
              h('div', { className: 'dsh-terminal-enhanced__header' },
                h('div', { className: 'dsh-terminal-enhanced__heading' },
                  h('div', { className: 'dsh-terminal-enhanced__title' }, t('title')),
                  h('div', {
                    className: 'dsh-terminal-enhanced__hint',
                    id: 'dsh-terminal-enhanced-hint',
                  }, t('hint')),
                ),
                h('button', {
                  type: 'button',
                  className: 'dsh-terminal-enhanced__close',
                  'aria-label': t('close'),
                  onClick: close,
                }, '\u00D7'),
              ),
              empty
                ? h('div', { className: 'dsh-terminal-enhanced__empty' }, t('empty'))
                : h('pre', {
                  className: 'dsh-terminal-enhanced__text',
                  'data-terminal-enhanced-text': '',
                  tabIndex: 0,
                }, sheet.text),
              h('div', { className: 'dsh-terminal-enhanced__footer' },
                h('div', {
                  className: 'dsh-terminal-enhanced__notice',
                  role: 'status',
                }, notice),
                h('div', { className: 'dsh-terminal-enhanced__actions' },
                  h('button', {
                    type: 'button',
                    className: 'dsh-terminal-enhanced__button',
                    onClick: close,
                  }, t('close')),
                  h('button', {
                    type: 'button',
                    className: 'dsh-terminal-enhanced__button dsh-terminal-enhanced__button--primary',
                    disabled: empty,
                    onClick: copyAll,
                  }, t('copyAll')),
                ),
              ),
            ),
          ),
        document.body,
      )

      return h(React.Fragment, null,
        h('style', { key: 'style', dangerouslySetInnerHTML: { __html: STYLE } }),
        sheetPortal ?? hintPortal,
      )
    }

    return {
      inject: ['slots', 'locale'],
      /**
       * Register the copy and the frame-wide seat.
       * @param ctx - the Client root Context.
       */
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'terminal-enhanced: copy')
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'terminal-enhanced',
          locale: NS,
        }, TerminalEnhanced)), 'terminal-enhanced: seat')
      },
    }
  },
})
