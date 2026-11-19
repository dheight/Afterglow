# Afterglow Overlay project log

## Current navigation update

- Layout focus centers actual widget cards at 100%, shrinking only when they exceed the viewport. Ctrl/Alt+middle-click selects that frame. Ctrl+right-click exits widget focus to the layout, then returns to the all-layout overview. Earlier saved-view restoration and reset-widget gesture entries below are superseded.
- Earlier RSS/JSON slideshow experiments below are historical and superseded by the current source. Current feed documentation omits the obsolete r/gaming and r/technology RSS presets.

## Widget and feed follow-up

Older JSON-listing and metadata entries in this section are retained as history; the current implementation is the HTML-only path recorded in the latest source-status entry below.

- Independent QA verified actual box/circle drawing, manual mapping, global sampling scale and Default geometry, engine start-payload equality, view flipping/swapping without physical-position changes, and persisted Chase/Pastels/Glacial settings. Legacy Aurora settings migrate correctly. Thirteen engine/geometry tests, syntax checks, and existing canvas/slideshow smoke checks pass.

- Added a locked 70-inch 16:9 sampling canvas alongside physical placement. A selected light gets one box or circle drawn directly on the TV map, independent manual positioning, and visible global sampling scaling. UI-started fixtures always use explicit regions with no hidden secondary sampling. Legacy engine callers without a region keep their prior behavior.
- Added TV/front and rear orientation labels, a physical camera flip, panel swapping, and multi-color complementary, opposing, and pastel palettes independent of effect and speed. Thirteen engine/geometry tests and syntax checks pass. Native light appearance remains unverified.
- Capture lifecycle now releases stream/video/canvas resources idempotently with generation guards against late media callbacks. Capture, overlay, and GPU failures write bounded diagnostics to `capture-errors.json` under user data. GPU failure stops Room Studio capture. Four capture tests and independent QA passed. MPC-HC/SVP crash causation remains unproven.

- Verified the restored anonymous RSS slideshow through four backend regressions, syntax checks, and independent browser checks for direct videos/RedGIFs, 34-slide pagination, 20 combined sources, unavailable-source fallback, viewed-only loads, and no metadata lookups.
- Queued the 70-inch 16:9 TV sampling view, per-light region and manual dead-zone controls, front/back mapping correction, MPC-HC 32-bit/SVP GPU crash diagnosis, and complementary/pastel/opposing palettes. No login feature is being added for the current slideshow request.

- At Daniel's request, reconstructed the earlier anonymous RSS slideshow with images/GIFs, direct MP4/WebM, and feed-exposed RedGIFs players. Retained combined sources, fitting, pagination, playback controls, and viewed-only fetching. Removed the later JSON/metadata/access/cooldown experiments. No committed exact slideshow baseline exists, so this was a surgical local restoration. Earlier log entries below record superseded experiments.

- Treat public-listing HTTP 403 as access refused. Pause scheduled retries until explicit Refresh or source submission, retain loaded slides, and avoid a misleading retry countdown or deleted-source claim.

- Applied common dominant-color tie handling and tiny last-sent color-noise rejection to Default and custom Screen Sync, retaining immediate larger changes, accumulated ramps, and the 500 ms refresh. Default keeps frame-driven capture, 100% sampling, and zero added fade.
- Added a stable installation-path-derived Windows tray GUID and early normal-shutdown cleanup. Coder checks passed ten engine tests and the main smoke test. Live bulb behavior and forced-termination icon cleanup remain unverified.

- Switched Reddit Slideshow to public JSON listings after confirming Reddit retired RSS on November 13. Listing responses carry gallery, RedGIFs, and video metadata, avoiding extra enrichment requests. Pagination uses Reddit's returned cursor. Private, sign-in-only, unavailable, and rate-limited responses remain visible failures. Reddit RSS presets explain retirement. [Official notice](https://support.reddithelp.com/hc/en-us/articles/55472297340308-Changelog-November-10-2026)

- Replaced automatic per-slide wrapper and JSON requests with one metadata request for up to 25 posts, caching each result for five minutes. Direct feed video links still play immediately. Paced missing-source fallback at one source every 30 seconds and cached missing feeds for ten minutes.

- Split video-wrapper and Reddit feed/JSON cooldowns by origin, preserved exact retry deadlines through IPC, and added an honest slideshow countdown. Optional video lookup failures pause further lookups with sparse retries after cooldown. Architect observed a real Reddit feed HTTP 429 today, so provider availability remains external.

- Fixed eager RSS/Reddit loads while widgets are hidden or offscreen. Initial loads, refreshes, source changes, and video lookups now wait until viewed.
- Fixed slideshow timeout recovery with a 15-second feed deadline and a short retry delay. Shared Reddit rate-limit handling now includes media metadata and embedded-player lookups. Serialized and coalesced metadata requests prevent parallel lookup bursts.

- Corrected the widget-data handler's async declaration after feed-error handling introduced an await.

- Fixed Reddit fallback to skip only missing feeds (404/410). Rate limits now pause feed requests across widgets for at least five minutes and honor longer Retry-After delays. Keep loaded slides, deduplicate in-flight requests, accept Reddit source URLs, and report expected feed failures inside widgets.

- Added Screen Sync's Default profile toggle, preserving custom capture and sampling settings. Reconstructed the original frame-driven profile from the log because that intermediate state has no separate commit.
- Prevent duplicate tray creation and explicitly destroy the notification icon on normal shutdown and startup failure. Windows may retain ghost icons after a forced termination until the notification area refreshes.

- Separated room color themes from spatial effects and speed. Theme colors replace hue and saturation while the selected effect controls spatial brightness. Existing theme-only selections migrate to Breathing Room with that theme.

- Added four position-aware room effects and six color themes. Extended effect speed down to 0.02× and reduced Slow from 0.5× to 0.1×. The eight existing room-engine tests pass.

- Redesigned MusicBee around cover art, track details, and icon controls. Read now-playing details from MusicBee's Windows media session.

- Added themed rotary controls for the default Windows output and its app audio sessions.

- Confirmed RedGIFs playback on Daniel's setup. Added separate Spotify Desktop and MusicBee widgets for previous, play/pause, and next.

- Start Reddit Slideshow automatically when the widget opens. A manual pause applies while that widget is open.

- When an active Reddit slide has only a thumbnail, check the post metadata for a playable URL. Keep the thumbnail if Reddit does not expose the clip.

- Reddit Slideshow opens RedGIFs links in the embedded player when the public feed exposes a watch or embed URL.

- Reddit Slideshow plays direct MP4 and WebM clips exposed by public feeds on Reddit media hosts. Clips loop muted and pause with the slideshow or when it is out of view.

- Removed the Reddit Slideshow's 25-image cap. It appends unseen previews from later public feed pages and loops loaded slides when there are no more.

- Added Local, Metro, Regional, and Wide Weather Map zoom levels with separate model grids and a displayed map span.
- Added layout renaming and placed zoom percentage and hotkey immediately left of Settings. Added Jellyfin library counts and active streams through Connections.
- Added the background-effects toggle and reduced mask updates. Reddit Slideshow now fits its image, supports combined subreddits, and pauses out of view. The clock uses local time and GPU entries require usable telemetry.

- Widget snapping now happens on release. Reddit Slideshow adds keyboard navigation, slide timing, multi-image previews, and a handoff to the Presentation Mode browser extension.
- Added Reddit Slideshow with source selection, post links, automatic playback, and manual navigation. It uses public image previews when Reddit’s feeds return them. Signed-in access is a separate queue item.
- Added thumbnails announced by RSS and Atom feeds. Kept separate widgets for all six presets and tracked remaining feature work in the active TODO queue.
- Added individual widgets for the six RSS feed presets while preserving existing RSS Reader layouts.
- Added a 16-pixel snap grid for widget moves and resizes, with a Widgets setting and a temporary Shift override.
- Removed the duplicate title bar accent stroke and removed the extra delay ahead of the two-second hover to reveal a hidden title bar.
- Matched the Weather Map viewport to its sampled model grid and added numeric layer legends and a selected-area readout.
- Added an Airplanes.live fallback and retry cooldown for Air Traffic. Expected outages show in the widget, which retains its last aircraft snapshot.

## Room Studio screen sync follow-up

- Integrated the upstream map and saved-layout changes through 2942883. The earthquake details overlay includes depth and coordinates, and current Room Studio keeps compatibility with older saved configurations and zoom values.
- Screen Sync now picks a representative pixel from the strongest local color group near each fixture’s mapped point. It no longer averages distinct neighboring hues into colors absent from the picture.
- Added seed-varied Concert cues with spatial runs, blended pattern handoffs, and subtle brightness shimmer. Auto, Smooth, and Energetic styles share the current on-screen palette.
- Added an experimental frame-driven stream that samples completed video frames when available. The existing continuous polling and snapshot capture methods remain selectable for rollback.
- Removed programmed transitions and bulb-rate throttling from regular Screen Sync and made continuous capture the default for new settings. Grayscale targets use the coolest supported white setting of 9000 K, and black dims the lamps to zero.
- Replaced the old apartment schematic with a trace of the supplied three-bedroom plan, using the left-wall TV to orient the measured living room.
- Anchored the apartment view to the measured living room and drew the 70-inch TV at physical scale on its front wall. Surrounding rooms remain schematic. Bezel sampling uses a slightly wider region and checks farther into the picture when the edge is dark.
- Room dimensions, fixture distances, and TV mounting height are shown in feet. The TV diagonal is fixed at 70 inches. Saved room measurements keep their original physical sizes.
- Added an expanded floor plan with more room for the map and fixture controls. Added Comet Orbit, Color Cascade, Warm Embers, Deep Ocean, and Ultraviolet, and grouped lighting choices by type.
- Concert now builds its palette from the whole captured picture and uses those colors in spatial sweeps, chases, and ripples. Black adds no hue, and black-and-white footage produces neutral light.
- Narrowed screen sampling around each light’s mapped point. Each fixture can override its screen position with percentages from the left and top edges for paused-frame alignment.
- Screen Sync now interpolates locally between exact sampled colors, with intermediate updates every 40 ms over a 160 ms transition. This keeps the edge lighting moving between capture frames without relying on a single bulb-side fade.
- Fresh stream frames now wake the lighting engine immediately. Fades are capped at 170 ms during uneven capture while changing bulb commands remain spaced at least 100 ms apart.
- Separated capture rate from light update rate after reports of strobe-like jumps. Capture still targets 30 fps in stream mode, while each bulb gets changing colors at most every 100 ms. Fades now follow measured capture timing, and Room Studio shows both frame and changed-color intervals.
- Continuous capture and color sampling now target 30 fps. Fades fit within the update interval, and unchanged colors skip repeat sends briefly so they can settle on the target.
- Screen Sync sends each sampled target hue directly and relies on the bulb’s fade. This removes the extra software color blending that could pull a new hue toward the previous frame.
- Concert now samples the selected display. Its position-aware beams use the sampled screen colors and their complements. Screen Sync continues to extend the screen's edge colors into the room.
- Restored snapshot capture as the default after a report of green output on a pink-and-black picture. Continuous capture remains selectable. Active fixture rows show the sampled screen colors so capture and bulb output can be compared.
- Calibrated screen sampling to the pink TV guide and a 70-inch display with its lower edge 24 inches above the floor. Both measurements are editable in Screen sync. Fixture height now maps against the TV’s physical height.
- Used HyperHDR’s continuous-capture approach as a reference. Room Studio now samples a small latest-frame buffer from a dedicated renderer and falls back to Electron thumbnails if the stream is unavailable. Added the position-aware Concert, Spotlight Sweep, and Room Ripple effects.
- Increased adaptive fades to 145–205 ms after reports of abrupt changes. Fades overlap the 120 ms sampling cadence and larger color changes ease in over consecutive samples.
- Reduced the screen capture target to 120 ms and added 85–120 ms color fades based on how much the image changes. New captures are deferred for 240 ms when the overlay opens. Widget drag updates are coalesced to animation frames.
- Disabled Monster Neon updates through Chroma after reports of stalled lighting and missing Neon output. Existing saved positions can still be removed from Room Studio.
- Kept the 160 ms screen sampling target and made each LIFX bulb send independently. A pending acknowledgement suppresses further commands for that bulb while capture and other bulbs continue. Live overlay and bulb retests are pending.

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

## 2026-11-16 local source follow-up

- Continued from local main at 0e54e69. Preserved untracked node_modules and skipped the pull. Assigned earthquake, Room Studio, and independent review work separately.
- Verified canvas shortcuts from title-bar controls. Added per-layout saved widget settings for re-add and verified Notes across close, reload, and re-add.
- Shared Room Studio configuration and session identity across layouts while retaining widget placement and dimensions per layout. Browser smoke covered an active session continuing while Room Studio controls were absent from the current layout.
- Added saved floorplan zoom independently of room view height. Screen sync samples one bitmap per capture on a 160 ms target interval, refreshes its powered-light cache every two seconds, and staggers commands by 8 ms. Added a fake-clock engine test. Running that test and verifying with a live display and bulbs remain pending.
- Gave the Earthquakes globe most of the widget space. Edge smoke covered marker details, Reset, and feed refresh preserving the view.
- Confirmed that the Spotify widget embeds Spotify content and the main overlay owns the always-on-top window. Desktop playback controls for Spotify and MusicBee and separate widget pop-outs remain open.
- Syntax checks and the targeted canvas, main-process, grouping, and calendar smoke suites passed. The broader overlay and widget suites reached stale expectations around the north resize grip and Calendar details UI. No build was made.

## Current verified source status

- Superseded navigation behavior recorded for history: layout canvas zoom and pan were stored per layout, and returning to a layout restored its saved view. The current independently verified navigation centers widget-card content at up to 100%, hides the active outline in layout focus, and uses Ctrl+right-click to move from layout focus to the all-layout overview.
- Replaced the audio-file visualizer path with live Windows system-output loopback and three frequency bands. Automated capture/analyzer coverage is present; native Windows output capture remains unverified.
- Superseding the earlier JSON-primary iteration, Reddit Slideshow now fetches anonymous rendered HTML in the main process; it uses no JSON/API endpoint, hidden BrowserWindow, or login. It gathers ten media slides, prefetches at item nine, and continues from the last consumed post card. Sparse pages use at most three bounded HTML requests. Fixture tests cover combined subreddit paths, post/image/gallery/player/RedGIFs parsing, decoy rejection, cursors, viewed-only behavior, deduplication, and bounded errors. Actual Reddit SSR and live local Electron access remain unverified because Electron startup hit the AppContainer ACL fatal after the scoped grant; fixture results are not live proof.

- Added Backquote+wheel opacity controls for widgets and the overlay background; hidden title bars briefly peek after a two-second hover over the reveal strip.
- Local service HTTP 401/403 responses now surface as remote credential/permission rejections with repeat-load backoff and manual Refresh. This is an error-handling change, not evidence that service credentials or permissions were fixed.
