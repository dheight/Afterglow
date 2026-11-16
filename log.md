# Afterglow Overlay project log

## 2026-11-15

- Assigned separate architecture, coding and QA work with exclusive file ownership.
- Opened the task and bug queues in state.md.
- Targeted a desktop overlay on Windows, with keyboard toggling and independent widget placement per layout.
- Verified SHA-256 hashes of the official Electron 45.3.3 Windows and Linux runtimes.
- Confirmed HTTP responses from the Open-Meteo, CoinGecko and Hacker News public endpoints.
- Logged an interaction defect involving the hidden-title hover area and assigned it to the renderer owner.
- Main-process tests passed for shortcuts, selected media streaming and public data handling. Browser tests passed layout isolation, drag and lock, five-second hover, hidden-title resizing, and settings persistence.
- Visual QA found initial Weather and Notes sizing defects and queued fixes.
- Made the hidden-title hover area transparent to content clicks. Increased the default Weather height, removed Notes layout overflow, and added stale-data refresh to visible feed widgets.
- Reran functional tests after the fixes. Verified editing beneath the hidden title, media settings and layout persistence, and reviewed the corrected default layout.
- Assembled the Windows x64 portable app on Electron 45.3.3 and the editable source bundle. Native Windows verification remains queued.

## Overlay revision

- Used the Windows screenshot to review toolbar height, clock sizing and widget padding.
- Queued the reported title bar and weather problems and assigned architecture, renderer and QA ownership.
- Added tabbed widget groups and drag-out behavior to the renderer scope.
- Implemented the compact toolbar, per-widget zoom, clock fitting, copy support, accent glows and interaction effects. Added tabs with drag-out and animated same-type movement across layouts.
- Added local productivity and media widgets, public Steam news, Spotify embeds, YouTube and PlayStation links, and optional Google Calendar account sync. Documented provider access in integrations.md.
- Verified Fahrenheit, network retries, cached weather and friendly errors with simulated transport failures. Browser suites covered title recovery, tab grouping and detachment, and fully opaque midpoint layout transitions.

## Canvas and dashboard revision

- Architecture reviewed Raven’s cursor-anchored zoom, middle-button pan, glass materials, and compact controls. Afterglow implements these interactions in Electron.
- Rendering moved widgets to a pannable scene with world coordinates. Layout motion, drag, resize, and grouping translate between screen and scene coordinates.
- Hidden title recovery now reconciles screen position and widget hit-testing while the pointer is stationary. Electron supplies window-local cursor coordinates. Settings can restore all titles in the active layout.
- Added twelve distinct effects, three glass materials, Briefing, Focus Timer, and System Monitor. Existing media widgets remain readable in saved layouts.
- QA reproduced a rapid leave-and-return regression after resizing. The renderer now clears the resize suppression on the actual pointer exit, and the targeted browser regression passed. Windows hover over the transparent overlay remains to be tested on a Windows host.

## Title recovery, GPU telemetry, and visual revision

- Title recovery now tracks the rendered title band, reconciles DOM and native cursor input, and samples while the visible overlay is unfocused. The revealed controls stay open while the pointer remains in the widget. Added a dwell-progress line and a one-click reveal chevron.
- System Monitor shows CPU, memory, and a GPU card for each adapter reported by Windows GPU Engine counters. Each metric shows recent history. Unavailable readings show an explicit status.
- Removed canvas dots and their camera-dependent calculations. Restyled the dashboard in three passes covering lighting and materials, at-a-glance data hierarchy, and hover and reveal feedback.

## Local services and Home Assistant

- Added independent Radarr, Sonarr, Lidarr, Immich, Pi-hole, NZBGet, Network, and Home Assistant widgets.
- Arr services show queue, history, and health and accept catalog additions through configured profiles and folders. Network reports local interfaces and pinned endpoints.
- Home Assistant uses a long-lived access token, entity search, widget-specific favorites, light controls, switch and fan toggles, scenes, and sensor and device readouts.
- Added Spectrum with a high-contrast palette, individual widget accents, and its own motion effect. Existing theme selections are preserved.
- Verified native-dialog submission workflows with simulated service APIs: NZBGet append, Immich upload and duplicate handling, and Pi-hole v6 exact domain rules. Chromium also covered light effects, scene activation, and pinned network devices. Live LAN checks remain open.

## Version 1.1.0 delivery correction

- Versioned both archive names, the Windows extraction folder and executable, and the visible build label. Older running instances must be exited from the tray before starting the new build.
- Hidden title bars now start the five-second reveal timer over the entire widget. DOM mouse events take priority within widgets, with native cursor sampling available as a fallback.

## Version 1.1.1 pointer feedback

- Restored title-strip-only dwell. Widget content hover lights the outer glow without opening the title or requiring a click.

## Version 1.2.0 interaction and integration update

- Reworked the 13 theme effects into varied halos, blooms, particle bursts, and streaks. The effects layer sits at the back of the canvas and cuts out visible widget rectangles.
- Moved title recovery to a quiet two-second dwell and removed the painted resize grip. Scrollbar colors now follow the theme.
- Grouped and indexed the widget catalog. Connection shortcuts open a single Settings section for each service.
- Added standalone LIFX, WLED, and Shelly controls, LAN neighbor inventory, and five live feeds.

## Version 1.3.0

- Removed the explicit title-bar reveal button. Synthwave now alternates three neon wave variants and emits reflected arcs when waves reach widget edges.
- Added adaptive LIFX cards, hue/saturation wheel, and a distinct spatial LIFX Room widget with themes, local audio visualization and selected-display color sync.
- Added Z-Wave JS bridging, LAN device names and new-device highlights, the Earthquakes globe, RSS presets, a Weather Map, and ranked Crypto movers with inspectable charts.
- Added per-widget copy to a different layout.
- Expanded the daily-use widgets with time zones, note counts, task filters, and fastest-lap highlighting. Crypto also has a local watchlist.
- Added Space with a live ISS position feed, launch schedule and countdowns, and time-stamped satellite orbital elements.


## 16 November 2026 · map, titlebar, LIFX persistence and performance

- Reworked Earthquakes to use the globe as the widget surface, removed the event list, and moved selected-event details onto a clickable map overlay. The globe recenters on a newly latest feed event. USGS depth is included in the event data.
- Added a direct Ctrl-click handler on widget titlebars to fit one widget with Ctrl + left click and fit the layout with Ctrl + right click.
- Added per-layout snapshots for widget `extra` settings. Closing a configured widget keeps its settings available when it is added again; this includes LIFX fixture placement and room dimensions.
- Added saved LIFX room zoom controls, with a larger default view.
- Screen sync now samples at 160 ms, spreads light commands across the cycle, and refreshes the powered-light inventory every 1.5 seconds instead of on every sample. This is intended to reduce command bursts and UI/network load while keeping updates responsive.
- Fixed flex sizing so the earthquake globe can fill the map widget area.
- Source changes committed directly to `main`. The local checkout is not mounted here; Windows runtime validation is pending. No build was produced.
