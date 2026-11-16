# Afterglow Overlay project state

The project is a Windows-first Electron desktop overlay. The default toggle is Shift+Tab. Widget state is independent for each layout.

## File ownership

| Owner | Files |
| --- | --- |
| Architect | Electron main process, preload, package configuration, architecture notes |
| Coder | Renderer HTML, styles, scripts and renderer assets |
| QA | Test files and verification notes |
| Coordinator | README, state.md, log.md and delivery archive |

Only the listed owner edits a file while work is active. QA sends bugs to the coordinator for assignment. The coordinator records status and verifies fixes before closing queue entries.

## Task queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T01 | Architect | Electron 40+ shell, shortcut settings, local media and API integration | Complete |
| T02 | Coder | Widget controls, five-second title hover, resizing, layout persistence, themes, backgrounds and animations | Complete |
| T03 | QA | Functional regression tests and platform limitations | Complete |
| T04 | Coordinator | Windows run instructions and verified delivery archive | Complete |
| T05 | QA | Verify native Windows shortcut delivery, media playback and game overlay on a Windows host | Blocked here by platform availability |

## Bug queue

| ID | Owner | Issue | Status |
| --- | --- | --- | --- |
| B01 | Coder | Hidden title hover region can intercept widget content clicks | Fixed and verified |
| B02 | Coder | Default Weather card clips location search and Notes shows an unnecessary scrollbar | Fixed and verified |

## Revision queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T06 | Architect | Weather resilience, GPU configuration, Google account sync and media/link interfaces | Complete |
| T07 | Coder | Unified toolbar, title recovery, zoom, clock fitting, themes, and tabbed widget groups | Complete |
| T08 | Coordinator | New widgets, provider research, and themed GPU-composited effects | Complete |
| T09 | QA | Regression verification for the revision | Complete |

| ID | Owner | Issue | Status |
| --- | --- | --- | --- |
| B03 | Coder | Hidden title does not recover on Windows | Fixed in Chromium. Native retest queued |
| B04 | Architect | Weather shows raw Electron fetch failure | Fixed and verified with simulated outages |

| ID | Owner | Follow-up | Status |
| --- | --- | --- | --- |
| T10 | QA | Test native title recovery, GPU compositor, local video, and live Google sign-in | Blocked here by platform and account availability |

## Canvas and dashboard queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T11 | Architect | Review Raven pan, zoom, and glass interactions | Complete |
| T12 | Coordinator | World-coordinate canvas, compact toolbar, theme effects, and glass settings | Complete |
| T13 | Coder | Briefing, Focus Timer, System Monitor, and native pointer sample | Complete |
| T14 | QA | Verify the new interactions, widget data, and existing layout workflows | Chromium and simulated Electron checks passed |
| B05 | Coordinator | Recurring Windows hidden-title hover failure | Native cursor fallback and manual recovery implemented. Native Windows retest open |

## Title recovery and telemetry queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| B06 | Coordinator | Title bar still fails to reappear on Windows | Removed focus gate and added progress and manual recovery. Native Windows retest open |
| T15 | Coder | Per-adapter GPU counters and metric history | Implemented. Live Windows counters remain to be tested |
| T16 | Coordinator | Dot-free canvas and three visual passes | Complete |
| T17 | QA | Title recovery, telemetry and visual regression checks | Chromium and simulated Electron checks passed |

## Local integration queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T18 | Coder | Arr queue, history, search and add, plus NZBGet, Immich, Pi-hole and pinned network devices | Implemented |
| T19 | Coordinator | Individual service widgets and connection setup | Implemented |
| T20 | Coordinator | Home Assistant discovery, favorites, light controls, toggles, scenes, and sensor readouts | Implemented |
| T21 | QA | Service and Home Assistant fixtures, renderer regressions | Passed against Chromium and API fixtures |
| T22 | QA | Verify live LAN services, native Windows title hover and actual GPU counters | Requires a Windows host on the target LAN |

## Version identification and full-widget hover

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| B07 | Coordinator | Distinguish current build from stale saved ZIP or already-running instance | Versioned archive, folder, executable and UI |
| B08 | Coordinator | Start title-bar hover over the widget body | Implemented |
| B09 | Coordinator | Keep title reveal in the title strip and light the outer glow on pointer hover | Implemented |

## Version 1.2.0

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T23 | Coordinator | Background effects, title recovery, scrollbars, resize corners, and searchable library | Implemented |
| T24 | Coordinator | Centralized Connections, direct device widgets and live feeds | Implemented |
| T25 | Coder | Standalone device adapters, device inventory and public feeds | Implemented; live LAN validation requires the target hardware |

## Version 1.3.0

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T26 | Coordinator | Background-only Synthwave wave variants, clean title recovery, LIFX grid and wheel | Implemented |
| T27 | Globe | Offline map geometry and rotating Earthquakes globe | Implemented and browser-tested |
| T28 | LAN | Device names, new observations, and Z-Wave JS controls | Implemented and protocol-tested |
| T29 | Room | LIFX 3D placement, selected-display sync, audio-file visualizer and spatial effects | Implemented |
| T30 | Crypto | Top movers and clickable price charts | Implemented and browser-tested |
| T31 | Coordinator | RSS presets, regional Weather Map and copy to layout | Implemented |


## Follow-up changes after the 1.4.0 source refresh

| ID | Request | Status |
| --- | --- | --- |
| T32 | Raise LIFX Room sampling from 520 ms to 200 ms and add a persisted minimum brightness alongside the existing maximum | Implemented in source. Runtime and device validation pending |
| T33 | Save zoom and pan independently per layout. Add Ctrl+middle-click reset, Ctrl+left-click widget fit, and Ctrl+right-click layout fit | Implemented in source. Browser verification pending |
| T34 | Keep the regional Weather Map's geographic projection proportional as its widget is resized | Implemented in source. Visual verification pending |
| T35 | Correct the LIFX apartment model proportions and make its room-view canvas independently resizable | Approximate 2:1 apartment proportions and a saved room-view size control implemented. Floorplan geometry still needs visual review |
| T36 | Make theme effects react to widget frames and move between widgets, including Dracula bats and Forest animals | Existing effects have theme-specific motifs and widget clipping. Cross-widget interactions still need implementation and review |
| T37 | Give each RSS feed its own widget and show feed images. Add artwork to Radarr, Sonarr, Lidarr, and NZBGet cards | Outstanding |
| T38 | Add a Reddit media slideshow for subreddit or user posts, with available signed-in age-restricted access | Outstanding |
| T39 | Pop widgets into their own always-on-top windows that minimize normally and return to the overlay when closed | Outstanding |
| T40 | Review outstanding data feeds, including freight rail activity near Boardman, and add sources where usable live data exists | Outstanding |

The latest source edits are committed directly on `main`. This session has no local build or test runner, so the edits above are not yet runtime-verified. The Windows build remains unchanged.


## Follow-up work · 16 November 2026

| ID | Request | Status |
| --- | --- | --- |
| T41 | Make Earthquakes map dominant, remove the event list, and reveal event details on marker click | Implemented in source; verify layout and hit targets in the Windows app |
| B10 | Make Ctrl + left/right click work on visible widget titlebars as well as widget bodies | Added direct titlebar event handling; verify with the actual Windows app |
| T42 | Preserve widget settings when closed and restored, including LIFX room placements | Added per-layout config snapshots and restore on re-add; runtime verification pending |
| T43 | Add persistent zoom controls to the LIFX apartment floorplan | Implemented in source; visual verification pending |
| T44 | Reduce screen-sync stutter by spacing per-light commands and reducing repeated LAN discovery | Uses 160 ms sampling, staggered writes, and a 1.5 s powered-device cache; measure smoothness and latency on target hardware |

The source is being updated directly on the repository's `main` branch. The local project workspace is not mounted in this session, so source edits are not runtime-tested here. No build has been made.
