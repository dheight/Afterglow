# Afterglow Overlay project state

Afterglow: Descend now has a five-chapter, fifteen-floor Exandria fan campaign beyond its original three-floor quest, with ten recruitable Critical Role characters, a three-person active party, companion personal quests, mythic rewards, and branching campaign endings. Content version 6 adds campaign save migration. Gold, locked-door feedback, and RPG keyboard routing fixes are included. The latest campaign and UI changes have not yet been run through the RPG tests or verified in the Electron overlay; see `docs/games/IMPLEMENTATION_STATE.md`.

The project is a Windows-first Electron desktop overlay. The default toggle is Shift+Tab. Widget state is independent for each layout. LIFX Room Studio shares configuration and its active lighting session across layouts.

Private Mode is entered and exited by triple-clicking the version number. Its private-only settings menu controls a persistent hidden widget type list; hidden types are omitted from regular layouts, catalog, refresh, and pop-outs, and can be re-enabled in Private Mode. The mode itself is session-only. Private-mode Edge smoke QA passed; native Electron/Windows behavior remains unverified.

Apartment Topology is a screen-sized 3D room view using Room Studio's projection, dimensions, and shared light placements. Device models use physical scale with larger transparent interaction targets. A left column groups lights and devices by room, shows IPs for imported network devices, and focuses the camera when an item is selected. Any device, including Ethernet jacks, can be removed; default jacks are seeded only on initial setup. The Network widget imports discovered devices by MAC/IP and selected device type, saves them into the shared topology, and focuses the imported item. Every widget-library selection creates a new instance with a unique ID, including Apartment Topology; existing widgets do not disable catalog entries. Empty layouts normalize their region; the Add menu captures the selected layout ID, places the first widget in view, and leaves a visible error when the add fails. Layout IDs are repaired on load: the first occurrence keeps its ID, later duplicates get fresh UUIDs, and their widgets, regions, groups, and settings are preserved. New numbered and named layouts also receive collision-safe IDs. Moving a layout footprint invalidates stale camera framing so its next single tab click recenters. Right-hold on a layout tab shows a cancellable one-second circular progress indicator before saving. The zoom percentage opens an exact number/slider control; right-click resets it to 100%. There is no eight-layout cap. Clicking any layout tab while in overview—including the currently selected tab—enters that layout and refreshes active state. The focused-layout empty prompt is suppressed in overview. Room Studio stays a singleton shared view even when multiple widget instances are present. Focused catalog QA passes 13/13, with syntax and diff checks passing. Browser smoke could not run because Chromium is unavailable; no live Electron runtime or build was run. The user's blank Room Studio report remains unresolved at runtime despite the source recovery path. Layout selection, widget additions, and topology visibility are also not live-runtime confirmed. Duplicate persisted active IDs deterministically keep the first matching layout selected until the user chooses the later layout after migration. The Reolink Camera widget uses the camera's local CGI JPEG snapshot command, never cloud or renderer-held credentials; it accepts canonical private IPv4 only, defaults to a 2-second snapshot interval, and pauses refresh whenever the widget is not viewed. Reolink adapter QA passed 7/7, with syntax and diff checks; live camera/model and full renderer behavior remain unverified. No build was made.

## Active TODO queue

Reolink camera setup accepts canonical private IPv4 only; hostnames are rejected so credentials cannot follow public DNS resolution. The CGI request disables redirects and is sent directly to the validated private address.


Steam keeps its News widget and adds New Releases, Popular (Steam top sellers), Sales, and Big Discounts sorted within Valve's featured-specials response only. News tries Valve's JSON API, then falls back to per-app Store RSS and Community RSS on 403 or empty/unusable results; feed parsing is bounded and only same-app Steam links reach the renderer. Its Most Played view parses Valve's official Top 100 chart page; this bounded HTML parser may need updates if Steam changes its markup. Every displayed game card shows current Steam-connected players; counts refresh every five minutes while the widget is visible and the official per-AppID response is cached for two minutes. At most four requests run concurrently. The graph stores local hourly samples only (no retroactive API exists), in the atomic settings file, up to 50 AppIDs, 720 samples/30 days each, and 1 MiB serialized. Sampling starts when a game appears in the widget; SteamCharts links provide retroactive history. SteamDB is link-out only: no API is available and automated scraping is prohibited. Deals.gg is a separate per-AppID price and bundle widget using the documented API; the user supplies a free API key, encrypted with Electron safe storage when available or held for the current session otherwise. Every view attributes and links to GG.deals, preserves provider links, caches and deduplicates requests, caps AppIDs at 20, and enforces 100 records/minute and 1,000/hour. Known-expired bundles are filtered; missing/invalid end dates are labeled unavailable. There is no documented global deals endpoint, and no global scraping is used. Focused Steam data/UI tests pass; main smoke, syntax, and scoped diff checks pass. Browser smoke is blocked by missing standalone Chromium (`spawn chromium ENOENT`); live Steam/GG APIs and Electron rendering are unverified. No build was made.

Radarr, Sonarr, and Lidarr expose month-scoped release calendars in both their widgets and the main Calendar, including when Google Calendar is disconnected. Main Calendar date cells show up to two text-only event chips plus `+N`; clicking or keyboard-selecting a date opens its event details below the month, without a second full upcoming agenda. Each downloader widget has service-specific month navigation and compact text-only release chips. The widgets and main Calendar show poster-and-title cards only for successfully imported/completed downloads; grabbed and failed records are excluded. Arr history is fetched once into a bounded 20-second cache shared by downloader widgets, Calendar, and NZBGet artwork matching. Calendar navigation passes its exact month range through to the Arr API and uses range-specific response caching. Per-service failures remain isolated. Sonarr requests use `includeSeries=true`, and UTC event dates are filtered by local display day with a padded query. Jellyfin's Recently Added widget retains at most 12 items total, grouped into Movies, Shows, and Music poster rails. Every item first requests its metadata-tagged Primary at 480×720, quality 96; tagged Primary retries at 360×540/quality 82 and 240×360/quality 70 precede bounded max-width and Thumb/Backdrop/Series/parent fallbacks. Jellyfin images have a separate 1 MiB cap and a 24-entry/24 MiB estimated-string cache; other provider limits are unchanged. JPEG/PNG/WebP/AVIF are accepted, and placeholder hover status lists safe ordered per-attempt response details. Focused Jellyfin artwork/resilience tests pass 30/30, including oversized-image fallback and cache eviction. Browser widget smoke could not launch because standalone Chromium is unavailable (`spawn chromium ENOENT`); live services and Electron rendering remain unverified. No build was made.

Hold **Backquote** and scroll to change the hovered widget's opacity, or the overlay background opacity when over empty canvas. Hidden title bars peek after a two-second hover over their reveal strip.

Electron 45 async safe-storage decryption returns an object containing `result` and `shouldReEncrypt`; local services had treated that object as the credential string, which broke saved Radarr/Sonarr/Lidarr/NZBGet credentials after restart. Local services, Home Assistant, and Calendar now normalize the returned string and persist refreshed encryption where requested. Focused tests verify Arr API-key and NZBGet Basic-auth headers after restart, Home Assistant token use, and Calendar load/re-encryption. A remote HTTP 401/403 can still indicate credentials rejected by the service; live service credentials were not tested.

Layout tabs and Ctrl/Alt+middle-click center the active layout's widget cards, capped at 100% and shrinking for oversized content. Ctrl+right-click exits widget focus to the layout, then opens the overview. The current camera framing is saved. Moving a footprint clears stale framing; its next tab activation refits in one click. Right-holding a layout number shows cancellable circular progress for the one-second save. Clicking the zoom percentage opens a number and slider; right-click sets exactly 100% around the view center. In overview, all assigned widgets are shown in their footprint regardless of regular-mode hidden-type or inactive-group filters; popped-out widgets stay separate. Focused layout views continue to apply those filters. Room Studio is one shared view mounted on the selected Room Studio card, with a shared-view placeholder in other overview footprints. Focused widget-catalog tests pass 10/10 with syntax and diff checks; no live Electron/browser verification or build is available, and the reported blank Room Studio/overview issue remains unconfirmed.

Room Studio has a Windows system-output visualizer that captures loopback audio and sends three frequency bands. Automated/simulated coverage exists; native Windows output capture remains unverified. The visualizer is for live computer output, not audio files.

Screen Sync applies dominant-color tie handling and last-sent color-noise rejection in both Default and custom profiles. Sub-threshold pixel noise is held for 500 ms; decisive color changes still send on the next captured frame. The bulb now eases toward each exact sampled target over a short retargetable fade (about 50 ms at 30 fps, capped at 75 ms for slower snapshots); Default keeps frame-driven capture and 100% sampling but uses the same fade. The first target remains immediate, and newer frame targets replace older ones without waiting for a fade to finish. Concert keeps its adaptive transition. Capture now offers independent frame-driven and continuous-stream choices at 30 fps and 60 fps targets, plus snapshots. The 60 fps methods request 60 fps display capture and schedule at about 16.7 ms; real capture and lamp delivery rates remain best-effort. Default remains frame-driven 30 fps. Per-light pending-send guards prevent a slow command to one bulb from blocking others. Position mapping and color sampling are unchanged. Focused engine and capture tests cover the selectable cadence and frame production. Live bulb appearance remains unverified.

RSS feeds defer initial loads and refreshes until viewed.

Screen Sync has a Default profile toggle, reconstructed from the initial frame-driven capture notes. Custom capture and sampling selections remain saved. Tray creation is guarded and the icon is explicitly removed on normal shutdown and startup failure.

LIFX Lights includes a separate manual Neon card routed through ChromaLink. It supports power, brightness, and solid color; Monster Smart Desktop and Razer Synapse with Chroma are required. Room Studio and screen sync do not send Monster commands. Automated bridge/widget routing checks pass; actual hardware response is unverified.

Room Studio effect, color theme, and speed are now independently selectable. Screen-based modes keep screen-derived colors.

Room Studio placement now stores stable apartment room IDs and room-local coordinates. Fixtures can be dragged between rooms in the apartment view or assigned with the selected light's room dropdown; older positions migrate to the living room unchanged. Each LIFX light has a persisted include-in-effect toggle, applied when the effect starts and locked while running. Excluded lights receive no active effect color commands but remain available to manual LIFX controls. If no included LIFX light remains, effects cannot start. Focused geometry/engine tests pass 21/21 and syntax/diff checks pass. Room Studio browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`).

Room Studio now includes four additional spatial effects and six color themes. The speed selector extends to 0.02×. Existing engine tests pass. Live bulb appearance remains to be checked.

| Order | Work | Status |
| --- | --- | --- |
| 1 | Always-on-top widget pop-outs. Keep normal minimize behavior and restore the widget to its layout on close | Implemented in source. Native Windows validation pending |
| 2 | Spotify and MusicBee desktop playback controls | Implemented in source. Native player validation pending |
| 3 | Artwork for Radarr, Sonarr, Lidarr, and NZBGet cards | Implemented in source: successful downloads use poster/title cards; grabbed and failed history is excluded. Browser smoke blocked by missing standalone Chromium; live Arr behavior unverified |
| 5 | Cross-widget theme effects | Pending |
| 6 | Additional data sources, including freight rail near Boardman | Research pending |
| 7 | Show the locked 70-inch, 16:9 TV sampling view beside the 3D view, with each light's sampling box or circle and a flip control | Implemented. Independent browser tests verify box/circle drawing, swapping, camera flip, and persisted settings |
| 8 | Draw and manually position one sampling region per light, replacing hidden alternate sampling | Implemented. Browser tests verify displayed geometry equals the start payload, and explicit-region engine tests pass |
| 9 | Clarify front/back orientation with TV/front at depth zero and an explicit camera flip | Implemented in source. Saved physical positions retained |
| 10 | Investigate MPC-HC 32-bit with SVP and GPU-related crashes | Capture cleanup and bounded diagnostics implemented. Root cause remains unproven |
| 11 | Add complementary, pastel, and opposing-color lighting palettes | Implemented in source. Engine tests verify distinct opposing hues and pastel saturation |

The four active standalone RSS widgets and supported article thumbnails are present in local source. Reddit RSS presets are hidden, while old saved Reddit RSS widgets show a retirement notice.

The finance widgets are **Stocks** and **Treasury Yields**; neither requires an account or API key. Stocks uses public Nasdaq quote data, defaults to 20 stable ticker-ordered symbols, supports up to 20, caches for one hour, labels quotes delayed, and falls back to stale cached data if refresh fails. Its compact rows and collapsed add form reduce top controls. The fixed-host Nasdaq endpoint is undocumented and may change. Its main-process request omits manually supplied `Origin` and `Referer` headers after architect review traced Chromium's cancellation to the invalid cross-origin referrer. Treasury Yields uses the official current-year Treasury nominal par-yield XML feed, cached for six hours; its interpolated yields are not bond or ETF prices. Alpha Vantage and QuiverQuant account-backed widgets, their credential IPC, and stored provider keys were removed. Focused finance tests pass 9/9; syntax and diff checks pass. Browser smoke could not start (`spawn chromium ENOENT`), and the no-build Electron smoke hung without a usable response, so live provider/Electron behavior remains unverified. No build was made.

### Retired Reddit Slideshow notes (historical)


Local source also includes layout renaming, the titlebar control reorder, four Weather Map zoom levels, and Jellyfin media tools. Jellyfin keeps a compact 12-item recent grid and reports item-specific artwork failure reasons on placeholder covers; items outside the latest 12 have no card to hover. Movie cards have a 0.6-second hold-to-play action using a Jellyfin ID-only IPC request; the main process verifies media type, Windows drive/UNC path, allowed extension, and local file accessibility before asking Windows to open it. This requires the server media path to be mounted on the Windows client. Comics uses Jellyfin's Book library and an in-widget CBZ/ZIP reader, with archives/pages bounded in memory; PDF, CBR/RAR, and 7z are unsupported. The existing pop-out control is the only way to move the comic reader into a separate window. Focused parser/service tests and source syntax checks pass; live Jellyfin and Windows default-player behavior remain unverified.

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
| T33 | Shared-world canvas with movable layout camera footprints, cross-layout widget movement, and Ctrl+middle widget drag | Source renders all assigned widgets in overview footprints despite regular-mode hidden-type/inactive-group filters, keeps popped-out widgets separate, moves assigned widgets with footprints, transfers cards between layouts, saves/restores each layout camera, and supports Ctrl+middle drag. The zoom-out empty-square regression was corrected; focused widget-catalog tests pass 10/10 with syntax/diff checks. Browser smoke could not run because Chromium is unavailable, so runtime behavior is unverified |
| T34 | Keep the regional Weather Map's geographic projection proportional as its widget is resized | Implemented in source. Visual verification pending |
| T35 | Correct the LIFX apartment model proportions and make its room-view canvas independently resizable | Supplied floor plan traced around the measured living room. Expanded view, saved height, independent floor plan zoom, movable room-local light placement, and per-light effect inclusion are implemented. Geometry/engine QA passed; browser smoke remains unverified because Chromium is unavailable |
| T36 | Make theme effects react to widget frames and move between widgets, including Dracula bats and Forest animals | Existing effects have theme-specific motifs and widget clipping. Cross-widget interactions still need implementation and review |
| T37 | Give each RSS feed its own widget and show feed images. Add artwork to Radarr, Sonarr, Lidarr, and NZBGet cards | Supported RSS widgets and feed thumbnails are implemented. Obsolete Reddit RSS presets are omitted from current documentation |
| T39 | Pop widgets into their own always-on-top windows that minimize normally and return to the overlay when closed | Outstanding. The main overlay window has always-on-top behavior |
| T40 | Review outstanding data feeds, including freight rail activity near Boardman, and add sources where usable live data exists | Outstanding |
| T41 | Control Spotify and MusicBee desktop playback | Previous, play/pause, and next implemented. Browser wiring verified. Native player validation pending |
| T42 | File Browser should open Desktop first, then remember the last selected folder | Implemented: persists the canonical path, validates it on launch, falls back to Desktop, and recreates ephemeral access grants. Independent QA passed 2/2 focused tests and main smoke, plus syntax/diff checks. Electron runtime was not launched |
| T43 | Add stock, Treasury bond, and publicly available finance widgets | Implemented in source: public Nasdaq delayed quote watchlist (20 symbols) and no-key U.S. Treasury daily par-yield curve. Alpha Vantage and QuiverQuant account-backed widgets and credentials were removed per user request. Focused QA passed 9/9 data/UI tests and syntax/diff checks. Browser smoke blocked by missing standalone Chromium; live API/Electron behavior unverified |
| T44 | Add Radarr, Sonarr, and Lidarr release calendars and merge events into the main Calendar; show matching artwork | Implemented in source: main month cells show up to two text event chips plus overflow count; keyboard/click selection opens event details without a duplicate agenda. Arr widgets have service-specific month mini-calendars and recent completed poster/title grids only; upcoming events are text-only. History is filtered to imported/completed records and shared in a bounded 20-second cache; month navigation passes exact ranges and uses a distinct cache entry per month. Sonarr uses `includeSeries=true` and local-day filtering. Recent posters in both downloader widgets and Calendar match Jellyfin metadata first (Movie, parent Series, or MusicAlbum then MusicArtist), then use validated Arr covers/placeholders. Jellyfin has a bounded Recently Added grid for movies, series, and albums. Focused service/artwork/calendar/resilience/IPC tests pass 26/26. Browser widget smoke is blocked by missing standalone Chromium; live Arr/Jellyfin and Electron rendering remain unverified |
| T45 | Improve Steam widget and add standalone Deals.gg widget | Implemented in source. Steam preserves News and adds releases, top sellers, sales, and discounts among featured specials; SteamDB is link-only because it has no API and disallows scraping. Deals.gg supports selected-AppID price and bundle data through its documented API, attributed links, safe key storage, caching/deduplication, a 100-record/minute and 1,000/hour limiter, and expired-bundle filtering. QA passed 14/14 focused tests, main smoke, syntax, and diff checks. Browser smoke blocked by missing Chromium; live APIs and Electron rendering unverified |
| T46 | Add Steam Most Played, visible current counts, and player history; improve Steam News | Implemented in source: official Most Played Top 100 is parsed with bounded HTML parsing and stale fallback; visible cards show counts refreshed every five minutes, with a two-minute API cache and four-request concurrency cap. Per-game hourly local history persists across restarts, prunes at 30 days, and is capped at 50 games/1 MiB. SteamCharts links offer retroactive history; SteamDB is not scraped. News uses the unauthenticated global Featured RSS first, with Official News as fallback; cards show sanitized source, image, summary, date and link. The AppID UI and per-game endpoint are gone. Main smoke and focused tests pass; browser rendering and live feed behavior remain unverified |
| T47 | Add Govee support to LIFX Lights and Room Studio | Govee local UDP controls power, brightness, solid color/white temperature, and Room Studio effects. H6076 screen sync maps seven vertical samples to seven LAN color segments with standard `33 05 15 01` RGB frames, grouped under one lamp device. The LAN protocol has no color-write acknowledgement; locally queued datagrams do not prove the lamp applied a color. Requires LAN Control enabled, same network, and frame-driven or continuous capture. Stopping the effect stops new frames without sending power-off. LIFX and other Govee behavior is unchanged |

## Local follow-up

The local review began on main at 0e54e69 with an untracked node_modules directory. The pull was skipped and the directory was preserved. Source changes in this pass have no packaged build.

- Canvas smoke in Edge covered widget fit from the title-bar close control, layout fit from the title bar, and Notes settings surviving close, reload, and re-add.
- Room Studio shares its settings and session across layouts. Migration prefers the active layout’s saved Room Studio settings when available.
- Canvas smoke also verified that Room Studio keeps the same controls and session across layouts, including a layout with no Room Studio widget.
- Edge smoke verified that Earthquakes centers on the most recent event on arrival and opens event details only after selection. Refresh retains the selected event and map orientation when the event remains available.
- Syntax checks and the main-process, grouping, and calendar smoke suites passed. The broader overlay and widget suites hit stale fixture expectations for the north resize grip and the Calendar details selector.
- Simulated tests cover screen capture, color selection, slow fixtures, and recovery when video callbacks stall. Live bulb frame rate and latency remain unmeasured.
- Integrated upstream saved widget snapshots, floor plan zoom, and earthquake map details. Older saved layout configurations are read on load.

| T48 | Fix overview footprint dragging and default layout placement | Header hit target remains above overview cards and keeps its screen-space size during zoom. Newly created layouts search for an unoccupied footprint slot; manual overlap remains allowed. Canvas smoke coverage added; runtime verification pending |
| T49 | Fix layout centering, layout 9 widget addition, and blank Room Studio | Source captures the selected layout ID when adding, verifies the add before closing, repairs missing region data, and repairs duplicate layout IDs without dropping layout contents. Widget catalog entries always create new widget instances with unique IDs, including Apartment Topology. Layout views are mode-tagged; ambiguous unmarked saved views fit once, and overview holds save a computed layout fit rather than overview framing. Room Studio validates pop-out content ownership and remounts if stale. Catalog QA passed 12/12 plus syntax/diff; canvas smoke could not run without Chromium. The user's latest screenshot still shows Room Studio blank and layout 9 selection issue; live layout selection/centering and Room Studio behavior remain unverified |

## 2026-11-29 Room Studio mount repair follow-up

- The latest targeted renderer repair selects a connected `.widget-content` host deterministically for the shared Room Studio panel. It prefers a healthy popup host; if popup ownership is stale, it falls back to the canvas, and it remounts when content is uninitialized or empty. Non-owner Room Studio cards receive an explicit shared-view/pop-out placeholder rather than a blank card.
- The room view remains one shared singleton and the existing 30 fps and 60 fps capture options are preserved. The 60 fps options are local uncommitted changes, so no broad rollback was performed.
- Focused catalog QA passes 15/15, and syntax/diff checks pass. No live Chromium/Electron session or build was available; the user's visible Room Studio recovery is not yet confirmed.
