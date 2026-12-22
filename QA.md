# Verification

Run these commands from the source directory with Node.js 22 or later.

```sh
npm run check
node --check renderer.js
node --check canvas.js
node --check effects.js
node --check extras.js
node --check groups.js
node --check gpu-telemetry.cjs
node --check local-widgets.js
node --check local-services.cjs
node --check home-assistant.cjs
node --check lifx.cjs
node --check network-neighbors.cjs
node --check public-widget-data.cjs
node --check public-widgets.js
node --check lan-controls.cjs
node tests/main-smoke.mjs
node tests/gpu-smoke.mjs
node tests/services-smoke.mjs
node tests/home-assistant-smoke.mjs
node tests/lifx-smoke.mjs
node tests/network-smoke.mjs
node tests/public-widgets-smoke.mjs
node tests/lan-controls-smoke.mjs
node tests/calendar-smoke.mjs
node tests/groups-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/overlay-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/canvas-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/widgets-smoke.mjs
CHROMIUM_PATH=/path/to/chromium node tests/connections-ui.mjs
```

The browser suites use a local Chromium executable, temporary profiles, and preload fixtures. They default to `chromium` on PATH. Set `OVERLAY_QA_SCREENSHOT` when running `overlay-smoke.mjs` to capture the default layout. The revision was checked with Node 24.22.1 and Chromium 153.0.8010.0 from the @sparticuz/chromium headless shell.

| Coverage | Verification |
| --- | --- |
| 34-pixel top bar, no visible activity log or widget count, canvas without the dot grid, centered clock, Notes and weather at 1440 × 900 | Browser and visual review |
| Two-second hidden-title reveal at the widget edge, retention while inside the widget, grace period on exit, no chevron or countdown decoration, resize suppression, and editable content under the hidden bar | Browser mouse input |
| Hidden title recovery while zoomed, with a stationary sampled cursor and no DOM mouse movement, and through Settings | Browser mouse input and native sampling fixture |
| Scoped native mouse coordinates on a display offset from the desktop origin, including visible unfocused and hidden windows | Simulated Electron screen and window |
| Left Alt only zoom, cursor anchor, middle-button and dual-button pan, screen-fixed controls, drag at non-default scale, and view reset preserving widget geometry | Browser mouse and key input |
| Move, resize, lock, minimize, restore, close, invisible resize corners and widget-only Ctrl-wheel zoom | Browser mouse input |
| Layout isolation, same-type transition animation, note persistence, tab grouping, reload, and drag-out detachment | Browser integration and tab model |
| Spectrum as the default for new profiles, 13 animated motifs behind the canvas, screen opacity/intensity, reduced-motion behavior, theme-matched scrollbars, custom padding/glow, solid color, GIF and video selection | Browser integration with media picker fixtures |
| Fahrenheit, weather refresh errors, retry, direct fallback and last-known readings | Browser integration and simulated Electron transports |
| Briefing task and calendar summaries, System Monitor readings, deadline-based Focus Timer, Stopwatch, To-do and Calendar | Browser integration with provider fixtures |
| CPU delta samples, memory usage, uptime, GPU loading/unavailable states and multiple adapter readings | Simulated host system metrics |
| Windows GPU worker reuse, parsing, stale readings, failures and restart | Simulated PowerShell worker |
| Legacy media widgets open from saved layouts, while their options are absent from the main picker | Browser integration |
| Steam news, crypto prices and Hacker News | Provider fixtures |
| Home Assistant URL/token configuration, light toggle, brightness, RGB and advertised effects, scene activation, favorites and sensor display | Chromium and simulated Home Assistant |
| Home Assistant URL/route validation, secure and session-only credentials, device mapping and allowlisted service calls | Mock API and OS token store |
| Radarr, Sonarr and Lidarr queues, downloads and health; Radarr catalog lookup and add with server-provided profile and folder | Mock API and Chromium fixtures |
| NZBGet queue/history and file addition, Immich counts and file upload/duplicate feedback, Pi-hole v5/v6 statistics and v6 domain rules, Network observed neighbors and pin/unpin | Mock APIs, OS interfaces and browser IPC |
| Network square-node latency bands, private-address-only ICMP probes, target/concurrency/time limits, timeout/null handling, and shell-free command arguments | `tests/network-latency.test.cjs`; widget fixture in `tests/widgets-smoke.mjs` |
| Searchable categorized widget catalog and centralized Connections for LAN services, Home Assistant and Google Calendar | Chromium and visual review |
| LIFX discovery, direct refresh, brightness, color, power and packet acknowledgements | Simulated LAN socket and browser IPC |
| WLED address, brightness/color/power and Shelly Gen2 address, relay and power telemetry | LAN provider fixtures and Chromium |
| Neighbor cache parsing, multicast/incomplete filtering, and host details excluded from Network widget | Windows/Linux/macOS fixtures and Chromium |
| AQI forecast, NWS Alerts, USGS magnitude, GitHub status and chosen public repository releases | Mock public API transports and Chromium |
| Connection launch/configuration and absence of plaintext tokens in app/browser settings | Electron mock and Chromium |
| Google Calendar read-only OAuth scope, loopback callback, state/PKCE, events, token refresh and storage fallback | Local callback with mocked browser, provider and keychain |
| Shortcut updates, registration rollback, window toggling and media byte ranges | Mock Electron integration |

Native Windows verification remains open for cursor delivery over the transparent window, the global shortcut, GPU compositing and live Windows GPU utilization counters, tray behavior, monitor placement, media decoding and stacking above borderless games. Account and provider connectivity, including the local-network services, LIFX, WLED, Shelly and Home Assistant, were simulated in the automated suites.

### Version 1.3.0 additions

| Coverage | Test |
| --- | --- |
| LIFX room placement and rotation, selected display and start/stop | `tests/lifx-room-ui.mjs` |
| LIFX screen zones, spatial effects and local audio levels | `tests/lifx-room-engine-smoke.mjs` |
| Network name and Z-Wave discovery/control | `tests/network-smoke.mjs`, `tests/zwave-smoke.mjs` |
| RSS, Weather Map and three Space views | `tests/map-feed-smoke.mjs` |
| Crypto rankings, watchlist flow and price-chart data | `tests/crypto-widget-smoke.mjs` |

New browser tests use mocked data. Live desktop capture, bulb effects and Z-Wave devices require verification on the target system.
