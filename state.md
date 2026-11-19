# Afterglow Overlay project state

The project is a Windows-first Electron desktop overlay. The default toggle is Shift+Tab. Widget state is independent for each layout. LIFX Room Studio shares configuration and its active lighting session across layouts.

## Active TODO queue

Reddit Slideshow fetches anonymous rendered HTML in the main process for validated subreddit or user sources. It uses no JSON/API endpoint, hidden BrowserWindow, or login flow. Each batch contains up to ten media slides; the renderer prefetches at media item nine and appends unseen slides without moving the current item. Sparse HTML pages are followed for at most three requests, using a cursor at the last consumed post card so later unreturned cards are not skipped. There is no 25-slide cap. It cannot reuse default-browser sign-in; signed-in and age-restricted sources remain deferred. **Open in Presentation Mode** separately hands off to the default browser. SSR extraction and live local Electron/Reddit access remain unverified: Electron startup hit an AppContainer ACL fatal even after the user-approved scoped grant.

Hold **Backquote** and scroll to change the hovered widget's opacity, or the overlay background opacity when over empty canvas. Hidden title bars peek after a two-second hover over their reveal strip.

Local-service HTTP 401/403 errors mean the remote service rejected the configured credential or its permissions. Repeated loads back off; **Refresh** bypasses the cached failure for a manual attempt. Credentials and remote service configuration were not changed or verified by this status update.

Layout tabs and Ctrl/Alt+middle-click center the active layout's widget cards, capped at 100% and shrinking for oversized content. Ctrl+right-click exits widget focus to the layout, then opens the overview. The current camera framing is saved.

Room Studio has a Windows system-output visualizer that captures loopback audio and sends three frequency bands. Automated/simulated coverage exists; native Windows output capture remains unverified. The visualizer is for live computer output, not audio files.

Screen Sync now applies dominant-color tie handling and tiny last-sent color-noise rejection in both Default and custom profiles. Clear color changes and accumulated ramps remain immediate, with periodic color refresh retained. Default still uses frame-driven capture, 100% sampling, and no added fade. The tray has a stable installation-path-derived Windows GUID and early shutdown cleanup. Coder checks passed ten engine tests and the main smoke test. Live bulb appearance and forced-termination tray behavior remain unverified.

RSS and Reddit Slideshow defer initial loads and refreshes until viewed.

Screen Sync has a Default profile toggle, reconstructed from the initial frame-driven capture notes. Custom capture and sampling selections remain saved. Tray creation is guarded and the icon is explicitly removed on normal shutdown and startup failure.

Room Studio effect, color theme, and speed are now independently selectable. Screen-based modes keep screen-derived colors.

Room Studio now includes four additional spatial effects and six color themes. The speed selector extends to 0.02×. Existing engine tests pass. Live bulb appearance remains to be checked.

| Order | Work | Status |
| --- | --- | --- |
| 1 | Always-on-top widget pop-outs. Keep normal minimize behavior and restore the widget to its layout on close | Implemented in source. Native Windows validation pending |
| 2 | Spotify and MusicBee desktop playback controls | Implemented in source. Native player validation pending |
| 3 | Artwork for Radarr, Sonarr, Lidarr, and NZBGet cards | Pending |
| 4 | Signed-in Reddit Slideshow inside Afterglow | Deferred. Current request uses the anonymous slideshow. No login feature is being added |
| 5 | Cross-widget theme effects | Pending |
| 6 | Additional data sources, including freight rail near Boardman | Research pending |
| 7 | Show the locked 70-inch, 16:9 TV sampling view beside the 3D view, with each light's sampling box or circle and a flip control | Implemented. Independent browser tests verify box/circle drawing, swapping, camera flip, and persisted settings |
| 8 | Draw and manually position one sampling region per light, replacing hidden alternate sampling | Implemented. Browser tests verify displayed geometry equals the start payload, and explicit-region engine tests pass |
| 9 | Clarify front/back orientation with TV/front at depth zero and an explicit camera flip | Implemented in source. Saved physical positions retained |
| 10 | Investigate MPC-HC 32-bit with SVP and GPU-related crashes | Capture cleanup and bounded diagnostics implemented. Root cause remains unproven |
| 11 | Add complementary, pastel, and opposing-color lighting palettes | Implemented in source. Engine tests verify distinct opposing hues and pastel saturation |

The six standalone RSS widgets and supported article thumbnails are present in local source. Reddit-focused fixture regressions cover rendered HTML card parsing, combined-source URL construction, media/gallery/video/RedGIFs extraction, decoy rejection, last-consumed-card cursors, bounded sparse fill, ten-media batches, viewed-only prefetch at item nine, deduplication, and preserved playback position. Actual Reddit SSR structure and local Electron/Reddit access remain unverified because startup hit the AppContainer ACL fatal after the scoped ACL grant.

Reddit uses anonymous rendered HTML and creates no isolated page session or hidden BrowserWindow. It cannot reuse the default browser's Reddit session. The external Presentation Mode handoff remains available. Earlier JSON-primary work is superseded by this HTML-only path.

Local source also includes layout renaming, the titlebar control reorder, four Weather Map zoom levels, and a read-only Jellyfin widget. Live weather and Jellyfin validation remain pending. Background effects have a toggle, Reddit Slideshow accepts multi-subreddit sources, the clock shows local time, and GPU entries require measured engine activity.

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
| T29 | Room | LIFX 3D placement, selected-display sync, live system-output visualizer and spatial effects | Implemented in source. Windows loopback capture exists; native output validation pending |
| T30 | Crypto | Top movers and clickable price charts | Implemented and browser-tested |
| T31 | Coordinator | RSS presets, regional Weather Map and copy to layout | Implemented |


## Follow-up changes after the 1.4.0 source refresh

| ID | Request | Status |
| --- | --- | --- |
| T32 | Improve LIFX Room screen sync sampling and persist minimum and maximum brightness | User reported a clear improvement with frame-driven capture and prominent local colors. Simulated fallback and color checks passed. Native frame rate and end-to-end latency remain unmeasured |
| T33 | Layout content focus, widget focus, and all-layout overview | Ctrl/Alt+middle-click fits layout cards at a maximum 100%. Ctrl+left-click fits a widget. Ctrl+right-click exits widget focus to layout, then layout to overview. Revised navigation verified by independent QA |
| T34 | Keep the regional Weather Map's geographic projection proportional as its widget is resized | Implemented in source. Visual verification pending |
| T35 | Correct the LIFX apartment model proportions and make its room-view canvas independently resizable | Supplied floor plan traced around the measured living room. Expanded view, saved height, and independent floor plan zoom are implemented. Visual verification pending |
| T36 | Make theme effects react to widget frames and move between widgets, including Dracula bats and Forest animals | Existing effects have theme-specific motifs and widget clipping. Cross-widget interactions still need implementation and review |
| T37 | Give each RSS feed its own widget and show feed images. Add artwork to Radarr, Sonarr, Lidarr, and NZBGet cards | Supported RSS widgets and feed thumbnails are implemented. Obsolete Reddit RSS presets are omitted from current documentation |
| T38 | Add a Reddit media slideshow for subreddit or user posts, with available signed-in age-restricted access | Anonymous main-process rendered-HTML path; no JSON/API, hidden BrowserWindow, or login. Ten-media batches, bounded sparse fill, cursor after the last consumed card, and prefetch at item nine. Sign-in and age-restricted access remain deferred. SSR and local Electron runtime validation are pending after an AppContainer ACL startup fatal; external Presentation Mode handoff remains available |
| T39 | Pop widgets into their own always-on-top windows that minimize normally and return to the overlay when closed | Outstanding. The main overlay window has always-on-top behavior |
| T40 | Review outstanding data feeds, including freight rail activity near Boardman, and add sources where usable live data exists | Outstanding |
| T41 | Control Spotify and MusicBee desktop playback | Previous, play/pause, and next implemented. Browser wiring verified. Native player validation pending |

## Local follow-up

The local review began on main at 0e54e69 with an untracked node_modules directory. The pull was skipped and the directory was preserved. Source changes in this pass have no packaged build.

- Canvas smoke in Edge covered widget fit from the title-bar close control, layout fit from the title bar, and Notes settings surviving close, reload, and re-add.
- Room Studio shares its settings and session across layouts. Migration prefers the active layout’s saved Room Studio settings when available.
- Canvas smoke also verified that Room Studio keeps the same controls and session across layouts, including a layout with no Room Studio widget.
- Edge smoke verified that Earthquakes centers on the most recent event on arrival and opens event details only after selection. Refresh retains the selected event and map orientation when the event remains available.
- Syntax checks and the main-process, grouping, and calendar smoke suites passed. The broader overlay and widget suites hit stale fixture expectations for the north resize grip and the Calendar details selector.
- Simulated tests cover screen capture, color selection, slow fixtures, and recovery when video callbacks stall. Live bulb frame rate and latency remain unmeasured.
- Integrated upstream saved widget snapshots, floor plan zoom, and earthquake map details. Older saved layout configurations are read on load.
