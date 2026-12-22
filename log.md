# Afterglow Overlay project log

## 2026-11-29 Apartment Topology and Reolink camera

- Added the screen-sized Apartment Topology widget as an isometric view over the existing apartment rooms. It reads and writes Room Studio's shared fixture placements, creates one draggable Ethernet jack per room, and supports manually placed PC, TV, Steam Link, PS5/PS4, Switch, Vive, Valve Index, modem, router, 5-port switch, and Reolink camera nodes. Users can link nodes with Ethernet, Wi-Fi, HDMI, or USB and change device labels and room placement. The diagram represents user-entered connections, not discovered physical topology.
- Added an independent persisted Apartment Topology camera: empty-floor drag rotates and adjusts elevation, middle/right drag pans, wheel and toolbar controls zoom, and **Fit view** frames the apartment and its contents. The map remains an SVG pseudo-3D projection. Syntax and focused topology/LIFX geometry QA passed 10/10; browser gesture behavior was not verified. No build was made.
- Improved Apartment Topology camera framing after a clipped-node report: **Fit view** now bounds the apartment shell, device/light cards, and cable curves/labels, then centers and scales the whole map while retaining the current orbit. Pointer movement uses SVG screen-to-map coordinates, and toolbar zoom shares the wheel's zoom math while remaining centered. Geometry/syntax checks pass 12/12; browser gesture rendering remains unverified. No build was made.
- Reworked Apartment Topology to use Room Studio's 3D projection, room dimensions, and shared fixture placements; device models use physical scale while keeping separate transparent hit targets. Added a left-side list grouped by room, with imported IPs and camera focus on selection. Ethernet jacks and all other devices are removable, and default jacks seed only during first initialization.
- Connected Network device discovery to topology import using MAC/IP identity and a selectable device type. Imports save shared topology state and select/focus the new node; discovery does not infer physical room placement or cabling. Focused topology QA passed 12/12; syntax and diff checks passed. No browser/Electron runtime check or build was run.
- Existing widget types on the active layout now offer **Show existing**; popped-out widgets offer **Return to canvas**. These actions restore hidden/minimized/transparent instances, activate the owning layout and group, focus the camera, and avoid creating duplicates. Empty-layout camera fitting uses region bounds, and first-widget placement is brought into view. The add path also repairs an invalid/missing region before placing a widget. No eight-layout cap was found. Focused widget catalog tests pass 7/7, with syntax and diff checks. The user still reports that topology and widget additions are not visible in the running app; no Electron runtime was available to inspect its active layout/state, so live resolution is unconfirmed. No build was made.
- Added a separate Reolink camera widget backed by the local CGI Snap endpoint. Camera records accept canonical private IPv4 addresses only and validate bounded ports/channels; credentialed requests cannot follow hostname resolution or redirects. Credentials are encrypted in main-process safe storage and are not returned to the renderer. Snapshot responses have redirects disabled, a nine-second deadline, a 3 MiB body cap, and JPEG/PNG content-type checks. Refresh pauses while the widget is not viewed; the interval is configurable from one to 30 seconds and defaults to two seconds. Continuous RTSP video is not included.
- Focused Reolink QA found and fixed a WHATWG IPv4 normalization issue: dotted IPv4 with leading zeros could be interpreted as a different public host, so non-canonical dotted-decimal addresses and hostnames are now rejected. The Reolink adapter suite passes 7/7 for address restrictions, encrypted-secret handling, redirects, timeout, MIME/size limits, and interval bounds; owned-file syntax and diff checks pass. Actual widget rendering, Electron IPC, and live camera/model compatibility remain unverified. No build was made.

## 2026-11-27 Afterglow: Descend kickoff

- Added the supplied game specifications under `docs/games/` and started a separate `rpg/` implementation.
- Registered an early `Afterglow: Descend` widget with seeded room-and-corridor generation, player movement, basic melee against one cave rat, line-of-sight fog, stairs completion, and restart. Session settings are attached to the widget.

## 2026-11-27 Afterglow: Descend implementation and verification

- Expanded the RPG to a three-floor seeded run with a reachable-exit fallback, multiple enemy archetypes and a telegraphing boss, six abilities, turn-based effects, loot/equipment/consumables, XP/build progression, town services, quest rewards, and a recoverable death pack. Added deterministic command recording/replay and ensured invalid commands and repeated keyboard events do not consume extra turns.
- Added a separate RPG save bridge/store with multiple slots, atomic main-process writes, optimistic revisions, stale-writer rejection, backup recovery, and per-save/aggregate size limits. Added game-specific engine, save, main IPC, and Edge widget smoke coverage. Rendering includes fog, movement interpolation, reduced-motion handling, and focused gamepad input.
- Focused engine/save tests passed 12/12; `node tests/main-smoke.mjs`, `npm run check`, and the Edge `tests/rpg-widget-smoke.mjs` passed. Edge smoke used mocked host IPC. The full browser-oriented suite had three failures in pre-existing dirty canvas zoom, earthquake drag, and calendar details cases; Descend and the other listed suites passed. No baseline-clean run or actual Electron launch was available, so those failures are not attributed to Descend and Electron lifecycle remains unverified.
- The prototype does not yet cover the full roadmap: world travel/additional biomes/factions/persistent map edits, richer effects/audio/synchronized views, seeded economy/balance simulations, performance measurement, and release extraction remain. No dependencies/assets or build were added.
- Follow-up progression work added a six-choice talent tree across Vanguard, Warden, and Arcanist. Each branch has an active skill and a passive effect; leveling choices now spend the same scarce talent point as legacy passive perks. Learned skills unlock hotbar actions; content version 2 migrates pre-tree saves without losing their run, and save validation only accepts unique known skill IDs. Focused QA passes 15/15, including level gates, clustered Frost Nova damage, passive health/healing, version migration, and rejection of malformed skill state. Edge smoke also exercised skill learning and hotbar unlock.
- Readability follow-up: darkened and varied the hub/dungeon floor palette, removed the harsh tile gaps, added town building silhouettes and landmark glyphs, and gave actors/player high-contrast circular markers. Hidden inactive layout footprints outside overview mode so their dashed canvas frames no longer show behind a focused widget. RPG focused tests pass 16/16; the Edge RPG smoke and full overlay smoke passed, and a screenshot was reviewed.
- No dependencies or external assets were added. Tests and Electron runtime checks have not been run; this is not a completed roadmap phase.

## 2026-11-25 Downloader and Calendar artwork behavior

- Radarr, Sonarr, and Lidarr now render a service-filtered mini month calendar with previous/next month controls. `loadArr()` passes the requested date range to the Arr calendar API, and range-specific response caching prevents one month from reusing another month's results.
- The main Calendar places up to two text-only event chips plus a `+N` count inside date cells. Date cells are keyboard/click selectable and show details for the selected day below the month; the duplicate full-month agenda was removed. Upcoming event cards do not use speculative poster art.
- Downloader widgets and the main Calendar now use recent Arr history for a dense poster-and-title grid of imported/completed media only. Grabbed and failed records are excluded, and recent cards show only artwork and name. Jellyfin provides recent art by matching Radarr movie title/year and Sonarr parent series title/year; Lidarr searches for an exact MusicAlbum before falling back to MusicArtist. If Jellyfin has no match, Afterglow uses the validated Arr cover, then the UI placeholder. Requests reuse bounded image reads, caches, and in-flight deduplication; Jellyfin credentials stay in the main process.
- Focused service/artwork/calendar/resilience/IPC tests pass 26/26, including mocked Jellyfin-first recent artwork for downloader cards and Calendar `recentMedia`. Syntax and diff checks passed. Browser widget smoke could not launch because standalone Chromium is unavailable (`spawn chromium ENOENT`); live Arr/Jellyfin services and Electron rendering remain unverified. No build was made.

## 2026-11-24 Jellyfin widget layout follow-up

- Removed the fixed 270px cap from Jellyfin's Recently Added grid. The Jellyfin widget content, service info, and library section now flex to available widget height; poster cards use responsive columns and the grid scrolls internally only when its rows overflow. Small widget sizes keep a minimum row height and scroll rather than clip.
- Updated widget smoke fixtures to include 12 mixed-media items and assert the grid grows beyond its old cap, has no fixed maximum height, and uses internal overflow. Focused QA passed 13/13 adjacent tests plus syntax/diff checks. Browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`); in-app visual sizing remains unverified. No build was made.

## 2026-11-24 Steam player counts and News status

- Steam now includes a Most Played view parsed from Valve's official Top 100 chart page; bounded HTML parsing is subject to Valve page-markup changes. Every displayed card shows current Steam-connected player counts, fetched initially and refreshed every five minutes while the widget is visible. The official `ISteamUserStats/GetNumberOfCurrentPlayers` response caches for two minutes, deduplicates in-flight calls, and runs at most four concurrent requests. A small graph shows locally sampled hourly history, persisted in atomic settings with 50-AppID, 720-sample/30-day, and 1 MiB bounds; it starts with the first local sample and links to SteamCharts for retroactive history. The parser reads current-player and peak columns after the chart's Price column and has fixtures for explicit class markers and positional fallbacks. Steam does not provide a documented historical API; SteamDB remains link-only and is not scraped.
- Main-process JSON errors now include HTTP status codes, allowing Steam News 403/429/5xx responses to be distinguished from network failures.
- Focused Steam data/UI tests pass 21/21, including hourly cadence, restart persistence, expiry, serialized-size limits, and concurrent-call bounds. `tests/main-smoke.mjs`, syntax checks, and scoped diff checks pass. Browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`); live Steam API responses and Electron rendering remain unverified. No build was made.

## 2026-11-24 Jellyfin and downloader artwork grids

- Added a bounded Jellyfin Recently Added grid for movies, series, and music albums, capped at 12 items. Metadata and primary artwork requests stay in the main process; credentials are never sent to the renderer. Image size, request time, and concurrent image work remain bounded.
- Coalesced in-flight Jellyfin search/image and Arr MediaCover requests so repeated Sonarr episodes share the same series artwork instead of racing duplicate lookups. Lidarr now prefers an exact Jellyfin MusicAlbum title/year match and only then falls back to artist artwork.
- Independent QA passed 22/22 focused service/artwork/calendar/IPC tests. Calendar and main-process smokes and syntax checks passed. Browser widget smoke could not run because standalone Chromium is unavailable (`spawn chromium ENOENT`); live Jellyfin/Arr services and Electron rendering remain unverified. No build was made.

## 2026-11-23 Steam and Deals.gg widgets

- Expanded Steam while preserving its News tab. New Releases, Popular (Valve's top sellers), Sales, and Big Discounts use Valve's public featured categories; the discount list is explicitly limited to featured specials. SteamDB is linked from game cards only because it offers no API and prohibits automated scraping.
- Added standalone Deals.gg price and bundle lookups for selected Steam AppIDs using the documented API. The widget attributes and links to GG.deals, preserves provider URLs, and stores its user-provided key with safe storage when available or only in session otherwise. Requests are capped at 20 AppIDs and use cache/in-flight deduplication plus 100-record/minute and 1,000/hour rolling limits. Known-expired bundles are filtered; unknown end dates are labeled.
- QA passed 14/14 focused Steam data/UI tests, main smoke, syntax checks, and scoped diff checks. Browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`); live Steam/GG.deals APIs and Electron rendering remain unverified. No build was made.

## 2026-11-23 Downloader release calendars and artwork

- Added month-scoped Radarr, Sonarr, and Lidarr release data to each downloader widget and merged those records into the main Calendar independently of Google Calendar connectivity. Calendar rendering requests the visible month; stable source IDs support deduplication, while source failures remain independent.
- Downloader release grids resolve cover art from matching Jellyfin metadata first, then validated Arr artwork, then a labeled placeholder. Credentials stay in the main process. Service event counts, image response sizes, concurrency, and per-month cache size are bounded. Sonarr queries include a one-day boundary pad and filter UTC timestamps by local display day, while true date-only values retain their calendar date.
- QA passed 19/19 focused service/artwork/calendar/IPC tests. Calendar and main-process smoke checks, syntax checks, and diff checks passed. Widget browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`). Live Arr/Jellyfin service behavior and Electron runtime were not verified. No build was made.
- Follow-up media-art review found Sonarr's calendar endpoint omits nested series metadata unless `includeSeries=true` is requested. Added that parameter so episode records carry the series title/art metadata used by Jellyfin matching and Arr-art fallback. The focused media-art suite passed 12/12, including an assertion that nested Sonarr series data drives title/art matching. Live Jellyfin matching remains unverified.

## 2026-11-22 Electron 45 safe-storage result handling

- Diagnosed why saved local-service credentials failed after restart: Electron 45 `safeStorage.decryptStringAsync` returns `{ result, shouldReEncrypt }`, while the consumers treated the whole object as the decrypted string. Normalized the string for local services, Home Assistant, and Calendar; refreshed encryption is persisted when requested, without logging or exposing secret values.
- Updated test doubles to return Electron's object shape. `tests/safe-storage-smoke.mjs` verifies Arr API-key and NZBGet Basic-auth headers after restart, local credential re-encryption, and Home Assistant token use. `tests/calendar-smoke.mjs` verifies Calendar loading and re-encryption. Both smoke checks and syntax checks passed. No build or live service credentials were used.

## 2026-11-22 Reddit sign-in session

- Added a user-invoked Reddit sign-in window in the slideshow widget. It shares the dedicated persistent `persist:afterglow-reddit` Electron session with the hidden rendered-page loader; sign-in navigation and popups are restricted to HTTPS Reddit-owned hosts. Third-party identity-provider redirects are unsupported.
- Added **Disconnect** to close the sign-in window and Reddit-owned popup windows, then clear storage/cache only from that dedicated session. Afterglow does not read or import cookies from Firefox, Chrome, or other browser profiles.
- Added unit coverage for host restrictions, shared-session main-process wiring, sign-in reuse, popup cleanup, disconnect scope, and safe errors. Six focused Reddit suites passed 69/69; main smoke, syntax checks, and `git diff --check` passed. No app build or Electron launch was performed. Live Reddit behavior remains unverified.

## 2026-11-22 Reddit response diagnostics and loader lifecycle

- The latest user report still had zero selector roots, recognized posts, and media candidates after a 30-node scan and a 1,200-character body sample; the user also reported an Electron native application crash. This points to a sparse shell/access/runtime failure rather than traversal budget exhaustion, but does not establish the root cause.
- Added main-frame HTTP status/error and sanitized final path capture, plus bounded ready-state, root/body tag-shape, script-count, and Reddit custom-element diagnostics. The error output excludes query strings and body content. Identical subreddit/cursor requests coalesce; other page loads serialize, deadlines start when requests arrive, queued expired work creates no window, and renderer failure/timeout paths stop and destroy the isolated window.
- Independent QA passed 63/63 focused Reddit checks; syntax and diff checks passed. The fixtures cover response classification, bounded diagnostics, request coalescing and expiration, and cleanup. Live Reddit/Electron remains unverified; this confirms fixtures, not the end-to-end runtime, and no live fix is claimed.

## 2026-11-21 Reddit open-shadow discovery and traversal bounds

- The latest user-run version still reported zero selector matches. The prior extractor searched document light DOM for post roots and comments links, while open-shadow traversal started only after a root had already been found. Changed discovery to iteratively walk child nodes and open shadow roots for post cards, comments links, and pagination anchors; composed-tree parent checks retain and deduplicate wrappers across shadow boundaries.
- Traversal is hard-bounded to 15,880 document nodes + 24,000 card/ancestor nodes + 120 diagnostic text nodes (40,000 total); composed-ancestor walks stop at 128 hops. Diagnostics sample at most 1,200 text characters and report a body signal, sanitized Reddit path/title, and bounded counts without query strings or raw body text.
- Independent QA passed 52/52 focused Reddit checks; syntax and diff checks passed. Fixtures confirm bounded traversal and extraction behavior, not the live runtime. Live Reddit/Electron remains unverified, and the latest user-run report predates this patch; no live fix is claimed.

## 2026-11-21 Reddit historical-path and fallback follow-up

- Disabled background throttling only on the isolated, short-lived Reddit BrowserWindow so its timers can run during the hydration wait. QA verifies the BrowserWindow option; whether it makes Reddit expose post roots live remains unverified.
- Independent QA passed 44/44 focused Reddit checks; syntax and diff checks are clean. Live local runtime verification is blocked: Node fetch hit `EACCES`, and Electron's isolated Edge process hit breakpoint `0x80000003` before Reddit navigation. These checks confirm parser fixtures, not the end-to-end runtime; no live fix is claimed and no build was made.

## 2026-11-21 Reddit nested-container extraction correction

- Traced the remaining no-media failure to opposing selector filters: a specific wrapper containing `shreddit-post` was dropped for having a specific descendant, while its child was dropped for having a specific ancestor. Switched to parent-first selection so `article[data-testid="post-container"]` retains its subtree and the nested duplicate is ignored; generic article cards remain filtered.
- QA passed all five focused Reddit suites, syntax checks, and `git diff --check` at that stage. Live Reddit/Electron was not verified; this describes parser fixtures, not the end-to-end runtime.

## 2026-11-21 Reddit Slideshow extraction follow-up

- Traced the no-media path to incomplete rendered-page extraction: canonical media URLs on post elements and media nested in open shadow roots were missed, especially before player hydration. Added fixture coverage for both; combined `r/a+b` source handling and ten-slide batches remain intact, with anonymous access and no login flow.
- QA passed all five Reddit suites, syntax checks, and `git diff --check` at that stage. Live Reddit/Electron was not verified; this confirms parser fixtures, not the end-to-end runtime.

## Current navigation update

- Layout focus centers actual widget cards at 100%, shrinking only when they exceed the viewport. Ctrl/Alt+middle-click selects that frame. Ctrl+right-click exits widget focus to the layout, then returns to the all-layout overview. Earlier saved-view restoration and reset-widget gesture entries below are superseded.
- Earlier RSS/JSON slideshow experiments below are historical and superseded by the current source. Current feed documentation omits the obsolete r/gaming and r/technology RSS presets.
- Removed the two stale Reddit RSS presets from the widget picker after Reddit's November 13, 2026 RSS shutdown. Saved legacy Reddit RSS widgets remain visible with a clear retirement notice; other RSS presets and Reddit Slideshow remain separate.
- Added a manual **Neon** card to LIFX Lights through an isolated ChromaLink service. Color previews are serialized and coalesced; failed Chroma connections back off for five seconds and return structured widget errors without Electron IPC log spam. Room Studio/screen sync remain disconnected from Monster commands. Hardware response still needs a live check with Monster Smart Desktop and Razer Synapse/Chroma.
- Restored Reddit Slideshow's original anonymous rendered-page route after main-process `net.fetch` returned HTTP 403 before parsing. It now uses a sandboxed BrowserWindow with a non-persistent session, no login/default-browser cookies, safe Reddit-only redirects, bounded loading, ten-media batches, and up to three sparse-page requests. Electron cannot start in the current validation environment, so the live Reddit request remains unverified.
- Restored the 500 ms hold for sub-threshold screen pixel noise after the shorter hold caused stutter. Decisive color changes still send on the next captured frame. The custom Screen Sync fade remains 16 ms; Default remains instant and Concert keeps its adaptive timing. Capture targets 30 fps, and per-light pending-send guards keep a slow command to one light from throttling the others.

## Widget and feed follow-up

Older JSON-listing and metadata entries in this section are retained as history; the current implementation is the HTML-only path recorded in the latest source-status entry below.

- Independent QA verified actual box/circle drawing, manual mapping, global sampling scale and Default geometry, engine start-payload equality, view flipping/swapping without physical-position changes, and persisted Chase/Pastels/Glacial settings. Legacy Aurora settings migrate correctly. Thirteen engine/geometry tests, syntax checks, and existing canvas/slideshow smoke checks pass.

- Added a locked 70-inch 16:9 sampling canvas alongside physical placement. A selected light gets one box or circle drawn directly on the TV map, independent manual positioning, and visible global sampling scaling. UI-started fixtures always use explicit regions with no hidden secondary sampling. Legacy engine callers without a region keep their prior behavior.
- Added TV/front and rear orientation labels, a physical camera flip, panel swapping, and multi-color complementary, opposing, and pastel palettes independent of effect and speed. Thirteen engine/geometry tests and syntax checks pass. Native light appearance remains unverified.
- Capture lifecycle now releases stream/video/canvas resources idempotently with generation guards against late media callbacks. Capture, overlay, and GPU failures write bounded diagnostics to `capture-errors.json` under user data. GPU failure stops Room Studio capture. Four capture tests and independent QA passed. MPC-HC/SVP crash causation remains unproven.

- Queued the 70-inch 16:9 TV sampling view, per-light region and manual dead-zone controls, front/back mapping correction, MPC-HC 32-bit/SVP GPU crash diagnosis, and complementary/pastel/opposing palettes. No login feature is being added for the current slideshow request.


- Treat public-listing HTTP 403 as access refused. Pause scheduled retries until explicit Refresh or source submission, retain loaded slides, and avoid a misleading retry countdown or deleted-source claim.

- Applied common dominant-color tie handling and tiny last-sent color-noise rejection to Default and custom Screen Sync, retaining immediate larger changes, accumulated ramps, and the 500 ms refresh. Default keeps frame-driven capture, 100% sampling, and zero added fade.
- Added a stable installation-path-derived Windows tray GUID and early normal-shutdown cleanup. Coder checks passed ten engine tests and the main smoke test. Live bulb behavior and forced-termination icon cleanup remain unverified.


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


- Start Reddit Slideshow automatically when the widget opens. A manual pause applies while that widget is open.

- When an active Reddit slide has only a thumbnail, check the post metadata for a playable URL. Keep the thumbnail if Reddit does not expose the clip.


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

## Pre-November 22 source status snapshot (historical)

- Superseded navigation behavior recorded for history: layout canvas zoom and pan were stored per layout, and returning to a layout restored its saved view. The current independently verified navigation centers widget-card content at up to 100%, hides the active outline in layout focus, and uses Ctrl+right-click to move from layout focus to the all-layout overview.
- Replaced the audio-file visualizer path with live Windows system-output loopback and three frequency bands. Automated capture/analyzer coverage is present; native Windows output capture remains unverified.

- Added Backquote+wheel opacity controls for widgets and the overlay background; hidden title bars briefly peek after a two-second hover over the reveal strip.
- Local service HTTP 401/403 responses now surface as remote credential/permission rejections with repeat-load backoff and manual Refresh. This is an error-handling change, not evidence that service credentials or permissions were fixed.

## 2026-11-22 local follow-up

- File Browser now defaults to Desktop when no saved folder exists and restores the last canonical folder on later launches; it validates the path, falls back to Desktop when unavailable, and keeps its access key ephemeral. QA passed 2/2 focused tests, the main smoke test, syntax checks, and diff check. Electron runtime was not launched.
- The shared-world canvas renders owner-aware widget cards in overview, moves widgets with their layout footprint, supports cross-layout transfers and Ctrl+middle widget dragging, and saves/restores layout camera views. The empty-square zoom-out regression was corrected and source-level QA passed with syntax/diff checks. Browser smoke remains unverified because Chromium is unavailable.

## 2026-11-22 finance widgets initial account-backed version (superseded)

- Added a **Stocks** widget styled after Crypto Markets. It uses Alpha Vantage's daily time-series endpoint, supports an editable watchlist of up to eight symbols, shows daily closes and 60 points of history, caches each symbol for 24 hours, and enforces a persistent 20-request daily budget below the provider's documented free-tier ceiling. Real-time and delayed U.S. quotes are not claimed. The optional API key is encrypted through Electron safe storage when available; otherwise it stays in memory for the current session. See [Alpha Vantage API documentation](https://www.alphavantage.co/documentation/) and [market-data usage notes](https://www.alphavantage.co/support/).
- Added **Treasury Yields** using the official current-year daily nominal par-yield curve XML feed. It shows maturity rates, previous-trading-day changes in basis points, and a yield-curve view. These are daily interpolated par yields, not transaction prices. The feed is keyless and cached for six hours. See the [Treasury XML feed guide](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed).
- Added **QuiverQuant** with optional encrypted API credentials and fixed routes for Congressional trading, government contracts, lobbying, and daily equity prices. An active paid API plan is required; the widget does not scrape the public website. Dataset availability is determined by the configured account. See [QuiverQuant API setup](https://www.quiverquant.com/api-setup/) and [API pricing](https://api.quiverquant.com/pricing/).
- Dedicated finance QA passed 8/8 mocked data and UI-registration tests. Syntax and scoped diff checks passed. `tests/overlay-smoke.mjs` now covers finance card registration/rendering, but browser smoke could not start because standalone Chromium is unavailable (`spawn chromium ENOENT`). Live Alpha Vantage, Treasury, and QuiverQuant requests and Electron runtime were not verified. Data is informational, not investment advice. No build was made.

## 2026-11-22 finance widget account-removal follow-up

- Removed the Alpha Vantage and QuiverQuant widgets, key forms, safe-storage key IPC, and stored finance-provider credentials. Existing encrypted stock/Quiver keys and obsolete provider caches are discarded during settings migration; Treasury cache is preserved.
- Replaced the keyed stock watchlist with public Nasdaq quote data using the fixed `api.nasdaq.com` host and validated ticker path. It supports up to eight symbols, caches for one hour, marks quotes delayed, and shows the last cached quote if refresh fails. Nasdaq's quote endpoint is undocumented and may change; live responses are unverified. See [Nasdaq market activity](https://www.nasdaq.com/market-activity) and [display policy](https://www.nasdaq.com/content/AdministrationSupport/Policy/DisplayRequirementsPolicy).
- Treasury Yields remains a no-account widget using the official keyless daily par-yield feed; it reports interpolated Treasury yields, not individual bond or ETF prices.
- Focused finance data/UI tests passed 8/8; syntax and scoped diff checks passed. The overlay smoke contains public Stocks and Treasury fixtures but could not launch because standalone Chromium is unavailable (`spawn chromium ENOENT`). No live Nasdaq/Treasury or Electron runtime was verified. No build was made.

## 2026-11-23 Nasdaq Chromium referrer follow-up

- Removed the manually supplied `Origin` and full-page `Referer` headers from the main-process Nasdaq `net.fetch` request. Architect review traced the `net::ERR_BLOCKED_BY_CLIENT` cancellation to Chromium rejecting the cross-origin full-path referrer under its default referrer policy; those browser headers are unnecessary for this main-process request. The request now sends only `Accept` plus the fixed public URL.
- Added a regression assertion that stock quote fetch options contain neither `Origin` nor `Referer`. Dedicated QA confirmed request options contain no `Origin`, `Referer`, authorization, or cookies; focused finance tests pass 8/8 and syntax/diff checks pass.
- A no-build headless Electron smoke attempt remained silent for over 50 seconds and was stopped without a usable response. Nasdaq live behavior therefore remains unverified; no build was made.

## 2026-11-23 Stocks watchlist layout follow-up

- Expanded Stocks from an eight-symbol cap to 20 symbols to match Crypto Markets' visible-list capacity. New/default-only old watchlists start with 20 common tickers in stable alphabetical symbol order; customized lists are preserved and capped at 20. Data requests run with at most four concurrent Nasdaq calls and retain the one-hour per-symbol cache/stale fallback.
- Reduced top-half clutter by collapsing ticker entry behind a toolbar `+`, keeping one status line that disappears while empty, and using compact Crypto-style responsive rows. The widget is clearly a watchlist, not a market-wide ranking.
- Focused finance data/UI tests pass 9/9, including twenty-symbol handling, the 20-item UI cap, concurrency ceiling, default list and compact controls. Syntax and scoped diff checks pass. Browser smoke still cannot launch without Chromium; no live provider/Electron run or build was made.

## 2026-11-23 Room Studio apartment placement and effect membership

- Added stable room IDs and normalized room-local coordinates for apartment fixtures. Existing saved fixture positions migrate to the living room with their previous coordinates preserved. In the apartment view, dragging a light marker across a room assigns it to that room; the selected fixture's Apartment room dropdown provides an accessible alternative. Room-local positions transform to apartment-wide effect coordinates, including locations outside the living room.
- Added a persisted per-light Effect checkbox. It applies on effect start and is disabled while an effect is running. Excluded LIFX lights do not enter the effect's powered-light refresh/send set, while the manual LIFX controls remain available. The engine requires at least one included LIFX bulb.
- Focused apartment-geometry and room-engine tests pass 21/21, including migration, bedroom mapping, perspective drag inversion, and excluded-light send behavior. Syntax and scoped diff checks pass. `tests/lifx-room-smoke.mjs` now covers dragging a marker into a bedroom, effect inclusion, and persistence, but couldn't execute here because standalone Chromium is unavailable (`spawn chromium ENOENT`). No build was made.

## 2026-11-24 Screen Sync short retargetable fades

- Preserved the existing capture cadence, deadband/noise handling, per-light pending-send guards, and independent fire-and-forget command dispatch. Screen Sync still sends the exact sampled color on the captured frame; first color is immediate, while later targets use a short bulb-side fade based on the captured frame interval (about 50 ms at 30 fps, capped at 75 ms for slower snapshots). Each new frame retargets the bulb without waiting for its prior fade, avoiding software-blended or stale intermediate colors. The Default profile retains frame-driven capture and 100% sampling while using the same short fade.
- Added engine coverage for rapid exact-target retargeting at 30 fps and 120 ms snapshots, transition completion timing, and unchanged per-light cadence. `node --test tests/lifx-room-engine.test.cjs` passes 18/18; syntax and scoped diff checks pass. No build was made; live bulb appearance remains unverified.

## 2026-11-27 Govee LAN light support

- Added Govee LAN discovery to the existing LIFX Lights device list and routed the same controls through the widget: power, brightness, color wheel and white temperature. Govee devices can also be placed in the shared Light Room Studio, enabled/excluded from effects, and receive the existing spatial and screen-derived solid-color commands. Existing LIFX IDs and behavior remain supported.
- Used the documented LAN protocol only: multicast scan to `239.255.255.250:4001`, replies on port `4002`, and direct control to each device on port `4003`. No Govee account credentials or cloud API calls are needed. The user's device must support LAN Control, have it enabled in Govee Home, and share the local network with Afterglow.
- Govee's basic LAN API commands one solid RGB or white color per fixture and has no transition or command acknowledgement; multizone scenes are not included. Per-model handling and live lamp cadence have not been physically verified.
- Focused Govee protocol, LIFX preview, and Room Engine tests pass; syntax and diff checks pass. No build was made.

## 2026-11-27 Screen Sync 60 fps capture options

- Added frame-driven and continuous-stream capture choices with a 60 fps target alongside the original 30 fps choices. Both request a 60 fps display stream; frame-driven capture throttles decoded-frame callbacks to the selected target, while continuous capture polls at the selected target interval. Room Studio schedules 60 fps modes at about 16.7 ms with an 8 ms timer floor; 30 fps and snapshot pacing are unchanged. The Default profile remains frame-driven 30 fps.
- Added capture and engine regression coverage for 60 fps stream constraints, frame cadence, and engine scheduling. The target is best-effort: display capture, JavaScript scheduling, per-fixture pending-send behavior, network transport, and device hardware can reduce actual updates. No build or physical light test was performed.

## 2026-11-28 Govee H6076 tall-lamp screen profile

- Added an opt-in H6076-only Room Studio profile that preserves the fixture's current horizontal screen mapping, centers its sample vertically, and starts with a 32%-wide by 92%-tall editable sampling region. The existing dominant-color winner and tie-breaker remain unchanged.
- The profile uses short software easing for Govee LAN color changes. Each fixture sends at most one UDP color command at a time; new screen targets replace the pending transition target, and intermediate sends progress toward the newest color without queueing stale frames. Other Govee models and LIFX retain their existing transition behavior.
- H6076 is 53.7 inches tall and the Govee app exposes 14 DIY color segments, but the documented LAN protocol accepts only one color for the entire lamp. Independent segment colors aren't sent. Added tests verify preset geometry, Govee-only routing, progressive command steps, final-target arrival, and no overlapping/queued sends. Focused Govee/Room Sampling/Room Engine tests pass 28/28; hardware appearance remains unverified. No build was made.

## 2026-11-28 H6076 experimental segmented screen sync

- Added a separate, explicit opt-in Room Studio profile for H6076. It divides the selected editable screen region into up to 54 vertical bands (14 default), uses the existing dominant-color winner/tiebreaker per band, and proportionally expands sampled bands into the 84 color entries required by the candidate packet. Effective band count is further limited by the number of analysis-image rows inside the selected region, preventing empty black bands at narrower sample sizes. Packet index zero maps to the bottom sample band by default; the UI can reverse the order. The visible TV sampling map draws the requested band boundaries.
- The implementation derives the packet layout from the [community H6076 SignalRGB reference](https://github.com/ahmedexa1/govee-h6076-signalrgb): `BB 00 FA B0 00 54`, 84 RGB tuples, XOR checksum, then base64 inside a Govee LAN `razer` command to UDP 4003. The decoded payload is 259 bytes. The reference README says MIT but has no separate LICENSE file, one commit, and no published test vectors or packet captures; another community implementation disagrees on H6076 Razer support. This remains experimental and has not been verified against the user's physical lamp or firmware.
- Experimental mode requires a frame-driven or continuous 30/60 fps capture option. Each frame carries one 84-LED datagram; new frames coalesce to the latest while a local UDP send is pending. Per-band dominant targets ease over a short interval and settle at the latest stable target. Stop and manual color changes send the Razer mode-off command before returning to documented solid-color LAN control. Standard Govee and all LIFX paths are unchanged.
- Added packet-length/checksum, 1–54 analysis zone expansion to 84 LED slots, vertical mapping/orientation, sampled-region clipping/row caps, easing, coalescing, and fallback coverage. Focused Govee/Room Sampling/Room Engine tests pass 36/36; syntax checks pass. The Room Studio browser smoke could not start because standalone Chromium is unavailable. No build or hardware test was made.
## 2026-11-28 Steam News fallback and Jellyfin artwork rails

- Steam News now tries Valve's JSON endpoint first, then falls back to per-app Steam Store RSS and Community RSS on HTTP 403 or empty/unusable results. The RSS parser is size-bounded, decodes XML safely, filters duplicate/unsafe/cross-app links, caps at eight items, and uses the existing five-minute main-process cache. API failure still surfaces if both public feeds fail.
- Jellyfin keeps its 12-item total recent limit, now rendered as compact Movies, Shows, and Music poster rails plus compact media-count tiles. Artwork requests include ImageTags and BackdropImageTags; missing or oversized Primary images retry at lower width and fall back to tagged Thumb/Backdrop images. Metadata and credentials remain main-process only.
- Focused Steam/Jellyfin data tests pass 42/42, syntax checks and `tests/main-smoke.mjs` pass, including API-403→RSS fallback and image-tag/size fallback coverage. Browser `tests/widgets-smoke.mjs` cannot run because standalone Chromium is unavailable (`spawn chromium ENOENT`). Live Steam/Jellyfin responses and Electron rendering remain unverified. No build was made.

## 2026-11-29 Jellyfin artwork diagnostics, playback, and Comics reader

- Jellyfin's recent rail stays capped at 12 mixed items. Placeholder cards now carry safe item-specific artwork status (missing tags, no image, server denial/unavailability, timeout, unsupported MIME, or size limit); the section tooltip explains that an item absent from the newest 12 has no card to inspect. This does not diagnose Dandadan unless Jellyfin actually returns it in that recent response.
- Movie cards now include a 0.6-second hold-to-play action. Renderer IPC sends only the Jellyfin item ID. Main-process service code checks that the item is Movie/Episode/Audio, the returned path is a Windows drive or UNC path with an allowed media extension, and the file exists locally before `shell.openPath`; unmounted server paths fail with a useful message. The actual user's Windows player association was not available for live validation.
- Added the Comics widget to the Jellyfin Book library and an in-widget CBZ/ZIP reader. ZIP pages are naturally sorted, image MIME types are restricted, CRCs are checked, and archive/page/entry counts and decompressed bytes are bounded. Comic data is fetched by ID with Jellyfin credentials kept in main process; the renderer receives only bounded page data. The existing explicit pop-out control can move the widget; comic content is never opened externally. PDF, RAR/CBR, 7z, encrypted pages, and ZIP64 are not supported.
- Focused tests: Jellyfin comic parser, feature, artwork, and service resilience suites pass 23/23. `node --check` passes for main, preload, local services, and local widgets. No build. Live Jellyfin artwork, archive formats on the user's server, native Windows path association, and Electron widget rendering remain unverified.

## 2026-11-29 Private Mode

- Triple-clicking the version number toggles a session-only Private Mode with its own widget visibility settings. Disabled types are persisted and omitted from normal layout rendering, catalog, refresh, and pop-outs; they can be restored through the private-only menu.
- Private-mode Edge smoke QA passed. Native Electron/Windows behavior remains unverified; no build was made.


## 2026-11-29 RPG campaign expansion

- Added the five-chapter, fifteen-floor Cinder Concord campaign with five Exandria regions, sequential unlocks, campaign envoys, regional sites, named bosses, mythic chapter rewards, and three ending choices. Added ten recruitable Critical Role heroes with an active party limit of three, follow-formation sprites, automatic combat assistance, and persistent personal quest progress/rewards. Critical Role dialogue and sprites are original; the fan campaign is unofficial and non-canonical.
- Added campaign save version 6 and migration from the previous content version. The older requested gold emphasis, locked-door response, and keyboard focus routing are included. Updated RPG README, campaign UI and implementation state.
- No RPG tests or live Electron checks were run for this change. Balance, save migration, regional navigation and visual behavior still need verification. No external assets or dependencies were added.

## 2026-11-29 RPG exploration pass

- Dungeon rooms now have optional cross-links and a gated loop that opens as a shortcut. A faintly marked hidden wall reveals a small cache with equipment; its item stays hidden until the wall opens. Three one-time inscription discoveries per floor add environmental story and XP. These map changes persist in saves, and content version 7 migrates previous RPG saves.
- Each Exandrian region has a quiet loop trail to a landmark. Discovering it once grants a region relic, gold, XP and a lore passage; discovery state survives travel between regions.
- No automated tests or live Electron visual verification were run. Secret generation, save migration, and route readability still need a playthrough. No external assets or dependencies were added.

## 2026-11-29 Steam News and Jellyfin interaction fixes

- Replaced Steam's per-game News UI and `GetNewsForApp` request with public global news: the unauthenticated Official News collection RSS is tried first, followed by Steam's global news RSS. The widget labels this as public, non-personalized Steam Official News, removes the AppID/Load field, displays dates and links, and returns a friendly retry-later message if both feeds fail. No login or personalized-feed access is claimed.
- Jellyfin accepts compact 32-hex GUIDs as well as dashed GUIDs for media opening. Series Primary artwork retries once without the cached tag after a tagged image miss, allowing Jellyfin to serve its current cover. Scroll offsets are retained across refreshes; the library uses one vertical scroller with overscroll containment. Hold to play now shows a fill animation across its 600 ms threshold and cancels on release, leave, pointer cancellation, or key release.
- Focused Steam data/UI and Jellyfin feature tests pass 28/28. `tests/main-smoke.mjs`, `npm run check`, and `git diff --check` pass. Browser widget smoke remains blocked because standalone Chromium is unavailable (`spawn chromium ENOENT`). Live Steam feed behavior and Electron/Windows playback/rendering remain unverified. No build was made.

## 2026-11-29 Steam Featured News presentation

- Updated the News tab to load the global Featured feed first (`/feeds/news/collection/featured/`); Official News is the fallback. The broad `news.xml` feed is removed, and empty results are not retained in the long-lived data cache (the main IPC cache is 60 seconds).
- RSS cards now include source/author, a 360-character plain-text summary, published date, and an optional image extracted from media tags, enclosure, or description HTML. Images require HTTPS and an allowlisted Steam/news image host; story links remain restricted to Steam news pages. The widget renders compact thumbnail-and-summary cards.
- Featured parser fixtures cover source, summaries, image extraction, unsafe URL rejection, duplicate filtering, output/body limits, fallback ordering, empty-result retry, and the case where Featured is empty but Official News fails. The focused Steam data/UI tests pass 26/26; main smoke, `npm run check`, and `git diff --check` pass. Browser rendering remains unverified because Chromium is unavailable; live Steam feed contents also remain unverified. No build was made.

## 2026-11-29 Psycho-Pass artwork follow-up

- The previous Psycho-Pass Series fixture only covered a stale Primary tag followed by a successful untagged image and did not reproduce the user's still-missing cover. Jellyfin artwork requests now retain a concise, token-free attempt trail (image type, tagged/untagged, requested width, and status/format/timeout reason) for the card tooltip.
- Series image lookup now also tries Jellyfin-provided `SeriesPrimaryImageTag` and `ParentPrimaryImageItemId`/`ParentPrimaryImageTag` routes when present, including untagged lower-width candidates. AVIF is accepted for current Chromium/Electron. The renderer payload continues to omit all parent/series image metadata and credentials.
- Every Jellyfin media item's first artwork request now follows Jellyfin's fill-size metadata route: `GET /Items/{Id}/Images/Primary?fillHeight=720&fillWidth=480&quality=96&tag={ImageTags.Primary}`. If it fails, bounded `maxWidth` Primary, Thumb/Backdrop, then metadata-provided Series ID/tag and parent Primary ID/tag routes are tried. Placeholder diagnostics retain the ordered candidate results (including HTTP statuses) without exposing request URLs, tags, or credentials. Fixtures cover exact metadata-to-URL construction for Movie, Series, and MusicAlbum, mixed 403/404 results through the final parent attempt, parent fallback, and AVIF.
- The user's new screenshot shows the exact route alone was not enough. The earlier 384 KB cap could reject a detailed 480×720, quality-96 poster; Jellyfin artwork now has a separate 1 MB bounded limit and retries oversized tagged Primary responses at 360×540/quality 82, then 240×360/quality 70 before the max-width and alternate-image fallbacks. Tests prove a 700 KB response (previously rejected) now loads, and a 1.2 MB response falls back to a 700 KB smaller tagged image. Jellyfin now has its own FIFO artwork cache capped at 24 entries and 24 MiB estimated string memory; the existing other-provider cache cap is unchanged.
- Focused Jellyfin feature/artwork/resilience suites pass 30/30, including count and byte-budget eviction; `node --check local-services.cjs` passes. The user's live Psycho-Pass result remains unverified because this environment cannot query their Jellyfin server; hover the placeholder for exact safe attempt statuses if it persists. No build was made.
- 2026-11-29: Network now displays observed and pinned endpoints as square nodes grouped by measured ICMP RTT from this PC. Probes only target private addresses, are capped at 16 targets with eight concurrent shell-free ping processes and a 700 ms timeout, and use the existing 30-second network-data cache. Devices without replies remain in an RTT-unavailable band, with a note that the map represents response time rather than physical distance. Focused latency and payload tests pass; browser verification remains dependent on Chromium availability. No build was made.

- Shared canvas follow-up: footprint headers now stay above overview widget cards and counter-scale with camera zoom so they remain usable at small overview scales. New layouts search for an unoccupied footprint slot based on each layout's bounds; manual dragging can still create overlaps. Added canvas-smoke assertions for multiple new layouts and header layering/scale. Browser smoke was not run; no build was made.

## 2026-11-29 Layout controls and Room Studio recovery

- The widget library now captures the selected layout ID when opened, activates that exact layout when adding, verifies the widget was inserted before closing, and shows a visible failure reason if it was not. Empty/missing regions are repaired before placement. Existing widget types offer **Show existing** or **Return to canvas** instead of an inactive duplicate entry.
- Layout camera saves now carry an explicit `mode: "layout"` marker. Legacy unmarked views are treated as ambiguous and fit once; moving a footprint invalidates stale framing. A right-hold in overview saves a computed fit for that layout, while a right-hold inside a layout saves the current camera. This prevents overview scale from being restored as the layout view.
- Clicking the canvas zoom percentage opens a numeric value and slider. Right-click resets the canvas to exactly 100% while anchoring the viewport center and persisting the view.
- Holding right-click on a layout tab shows cancellable circular one-second progress while saving. Room Studio's persistent content now validates that an open pop-out actually contains its shared panel, reattaches detached content, and restores stale pop-outs before mounting the visible card.
- QA: widget catalog focused tests pass 9/9; renderer/canvas syntax and diff checks pass. Canvas browser smoke could not run because Chromium is unavailable (`spawn chromium ENOENT`). No Electron runtime or build verification was performed, so the reported live layout-9, topology, and blank Room Studio symptoms are not yet confirmed resolved.

## 2026-11-29 Layout view restore and Room Studio follow-up

- Source trace found the single-click centering cause: any saved `entry.view` was restored on first activation, including unmarked views that could have been saved from overview. New saves are tagged as layout views. Legacy ambiguous views fit once; a hold from overview stores a computed target-layout fit instead of the overview camera.
- Room Studio's card is blank when the single shared `roomContent` panel is detached while its pop-out still appears open. The renderer now verifies the popup's actual content host and restores/remounts when ownership is stale.
- The user's latest screenshot still shows the Room Studio card blank after prior changes. Static QA confirms the active canvas path calls the mount helper when no healthy pop-out owns the panel, but this environment has no live Electron or Chromium session. Focused catalog tests and syntax/diff checks pass; live centering and Room Studio recovery remain unverified. No build was made.

## 2026-11-29 Overview widget visibility

- Overview rendering now includes all assigned widget records in each layout footprint regardless of regular-mode hidden-type or inactive-group filters. Focused layout rendering continues to honor those filters; popped-out widgets remain separate from the overview canvas. Room Studio remains a single shared panel on the selected Room Studio card, with a shared-view placeholder in other overview footprints.
- The focused widget-catalog suite passes 10/10, with syntax and diff checks passing. No live Electron/browser runtime or build was available, so the user's screenshot with several blank overview footprints and the blank Room Studio panel remains unresolved pending runtime verification.

## 2026-11-29 Duplicate layout ID repair

- Layout activation resolves a layout by saved ID; duplicate IDs can make a later numbered tab activate the earlier matching layout. Loading now retains the first occurrence of each ID and assigns new UUIDs to later duplicates, preserving their widget lists, regions, groups, views, and settings. Standard layout creation and named Adventure creation also check for ID collisions.
- Added regression coverage for nine layouts with a duplicate ID at positions 7 and 9 and a renamed Adventure before the final layout. The test verifies all IDs are unique, contents remain preserved, and selection by the new ID resolves to the later layout. The saved active ID remains deterministic: when duplicated, the first matching layout remains active until the user selects the later repaired layout.
- Focused widget-catalog tests pass 12/12; renderer syntax and diff checks pass. No live Electron runtime or build was available, so the user's reported layout-9 selection remains unverified.

## 2026-11-29 Duplicate widget instances

- Changed widget-library selection to always create a fresh instance, even when the same widget type is already on the layout. Apartment Topology can now be added repeatedly. New instances get unique IDs; persisted duplicate layout IDs are repaired during load while retaining their contents, and layout creation checks for collisions.
- The overview continues to show assigned widgets through regular-mode hidden-type and inactive-group filters. Multiple Room Studio instances can be created, but the room view and running effect are global shared state: the selected instance hosts the interactive panel and other overview cards display a shared-view placeholder.
- Focused widget-catalog tests pass 11/11. Chromium is unavailable, so browser and live Electron behavior were not verified. No build was made.

## 2026-11-29 Overview layout activation follow-up

- A layout tab click from overview now enters that layout even if the tab was already marked active; the selection is refreshed so the top bar and canvas agree. The focused-layout “Build this layout” prompt is hidden in overview, where footprints represent the contents of every saved camera view.
- Duplicate saved layout IDs are repaired on load while preserving their contents. Widget-library entries always create fresh instances, including repeated Apartment Topology widgets; Room Studio remains a singleton shared content view across instances.
- Focused widget-catalog QA passes 13/13; renderer/catalog/test syntax checks and `git diff --check` pass. Browser smoke, live Electron behavior, and a build were not run. In particular, the user still reports Room Studio blank, so its runtime recovery remains unconfirmed.

## 2026-11-29 Room Studio mount repair

- Renderer mount selection now chooses a connected host deterministically, prefers a healthy popup owner, falls back to the canvas for stale popup ownership, and rerenders empty/uninitialized shared content. Non-owner cards render an explicit placeholder; the shared Room Studio engine remains a singleton.
- Preserved 30 fps and 60 fps options. The 60 fps work remains local/uncommitted; no broad rollback was done.
- QA: focused catalog suite 15/15; syntax and diff checks pass. No live Electron/Chromium session or build was available, so the visible Room Studio fix is not yet confirmed.
