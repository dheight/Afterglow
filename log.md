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
