# Afterglow Overlay project log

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
