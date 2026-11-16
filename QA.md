# Verification

Run these commands from the source directory with Node.js 22 or later.

```sh
npm run check
node --check renderer.js
node --check canvas.js
node --check effects.js
node --check extras.js
node --check groups.js
node tests/main-smoke.mjs
node tests/calendar-smoke.mjs
node tests/groups-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/overlay-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/canvas-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/widgets-smoke.mjs
```

The browser suites use a local Chromium executable, temporary profiles, and preload fixtures. They default to `chromium` on PATH. Set `OVERLAY_QA_SCREENSHOT` when running `overlay-smoke.mjs` to capture the default layout. The revision was checked with Node 24.22.1 and Chromium 153.0.8010.0 from the @sparticuz/chromium headless shell.

| Coverage | Verification |
| --- | --- |
| 34-pixel top bar, no visible activity log or widget count, centered clock, Notes and weather at 1440 × 900 | Browser and visual review |
| Five-second hidden-title reveal at the widget edge, staying visible above a control, resize suppression, and editable content under the hidden bar | Browser mouse input |
| Hidden title recovery while zoomed, with a stationary sampled cursor and no DOM mouse movement, and through Settings | Browser mouse input and native sampling fixture |
| Scoped native mouse coordinates on a display offset from the desktop origin | Simulated Electron screen and window |
| Left Alt only zoom, cursor anchor, middle-button and dual-button pan, screen-fixed controls, drag at non-default scale, and view reset preserving widget geometry | Browser mouse and key input |
| Move, resize, lock, minimize, restore, close, and widget-only Ctrl-wheel zoom | Browser mouse input |
| Layout isolation, same-type transition animation, note persistence, tab grouping, reload, and drag-out detachment | Browser integration and tab model |
| Twelve distinct animated theme motifs, reduced-motion behavior, custom padding/glow, solid color, GIF and video selection | Browser integration with media picker fixtures |
| Fahrenheit, weather refresh errors, retry, direct fallback and last-known readings | Browser integration and simulated Electron transports |
| Briefing task and calendar summaries, System Monitor readings, deadline-based Focus Timer, Stopwatch, To-do and Calendar | Browser integration with provider fixtures |
| CPU usage via delta samples, memory usage, and system uptime | Simulated host system metrics |
| Legacy media widgets open from saved layouts, while their options are absent from the main picker | Browser integration |
| Steam news, crypto prices and Hacker News | Provider fixtures |
| Google Calendar read-only OAuth scope, loopback callback, state/PKCE, events, token refresh and storage fallback | Local callback with mocked browser, provider and keychain |
| Shortcut updates, registration rollback, window toggling and media byte ranges | Mock Electron integration |

Native Windows verification remains open for cursor delivery over the transparent window, the global shortcut, GPU compositing, tray behavior, monitor placement, media decoding and stacking above borderless games. Live account and provider connectivity were simulated in the automated suites.
