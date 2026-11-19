# Afterglow Overlay

Version 1.4.0 is a portable Windows x64 overlay using Electron 45.3.3. The npm source build pins Electron 45.3.2. Quit any running Afterglow from its notification-area icon. Extract the complete new archive and run `Afterglow-1.4.0.exe`. The top bar displays 1.3.0. Keep its files together. For the source build, use Node.js 24 or later and run `npm ci` followed by `npm start`, or double-click `Start-Overlay.cmd`.

Press **Shift+Tab** to toggle the overlay. Use borderless windowed or windowed game mode. If the shortcut is already in use, open Afterglow from its Windows notification-area icon and change the binding in Settings. Right-click that icon to quit.

## Widgets and layouts

- Reddit Slideshow uses anonymous Reddit JSON Listing requests from the main process. It requests ten posts per batch, follows the source's `after` cursor, and prefetches at the ninth media item. Sparse listings can use up to three bounded page requests to fill a batch. It supports images, galleries, Reddit video fallback URLs, and RedGIFs embeds, with no 25-slide cap. It does not use a hidden BrowserWindow or reuse default-browser sign-in.

- RSS and Reddit Slideshow fetch data only while the widget is actually in view. Hidden overlays, layouts, minimized widgets, and offscreen widgets wait until viewed. Reddit listing errors are shown in the widget, and loaded slides are retained when a later page fails. Live Reddit access through the local Electron app remains unverified: Electron startup hit an AppContainer ACL fatal even after the scoped ACL grant.

MPC-HC/SVP crash diagnosis remains pending. Progress and verification are tracked in `state.md`.

- Screen Sync's **Default** toggle uses the reconstructed initial frame-driven profile with 100% sampling and no added transition. Turning it off restores your saved capture and sampling controls.
- Room Studio shows a locked 70-inch, 16:9 TV sampling map beside the physical room. Select a light, choose Box or Circle, click **Draw region**, and drag around its sampling area. Use **Move region** to reposition it. Drawing changes that light's manual screen mapping independently of its physical placement. Sampling-area scaling is reflected in the displayed region.
- **Flip room view** reverses the camera, and **Swap views** swaps the two panels. Room depth is measured away from the TV/front wall. Complementary, opposing, and pastel palettes can be combined with spatial effects and speed. Screen Sync and Concert use screen colors.
- Both Screen Sync profiles hold nearly tied dominant colors steady and ignore tiny changes relative to the last color sent. Clear new colors and accumulated changes still send immediately. Default keeps frame-driven capture, 100% sampling, and zero added fade.
- Afterglow uses a stable Windows tray identity for each installation path and removes the icon early during normal shutdown. Windows can retain old ghost icons after forced termination until the notification area refreshes.

- Room Studio has separate effect, color theme, and speed controls. Combine a spatial effect with any theme. Screen Sync and Concert use the screen's colors. Saved theme-only selections open as Breathing Room with their existing color theme.

- Room Studio adds Rolling Tide, Breathing Room, Rainbow Pinwheel, and Fireflies. Color themes include Forest, Rose, Glacier, Candlelight, Sunset, and Candy Pastels. Slow runs at 0.1×, Very slow at 0.05×, and Glacial at 0.02×.

- Add **Volume Mixer** for knobs that control Windows master volume and app sessions on the default output. Drag a knob up or down, or focus it and use the arrow keys. Use **Refresh** after opening or closing an audio app.

- Add **Spotify Desktop** or **MusicBee** for previous, play/pause, and next. Open the player first. For Spotify, start a track so Windows can detect its media session.
- MusicBee reads song, artist, album, and cover from the local MBXHub plugin on its default port (8080), or from a Windows media integration such as MBXHub's SMTC bridge. The playback buttons work with MusicBee directly.

- Right-click a layout tab, or focus it and press **F2**, to rename that layout.
- Weather Map has Local, Metro, Regional, and Wide zoom levels. Each level samples weather across its own area. The map shows model estimates for wind, temperature, and precipitation.
- Jellyfin shows library counts and active playback sessions. Add it from the widget menu, then enter the server's private IPv4 address, HTTP port, and a Jellyfin API key in **Settings → Connections**.
- Use **Background effects** in Settings to turn off overlay motion. Reddit Slideshow fits images inside the widget, accepts combined sources such as `r/news+games`, and pauses when it is out of view.

- Add widgets from the top bar, drag by their title bars, and resize from any edge or corner.
- Widgets move and resize freely under the pointer, then snap to a 16-pixel grid on release. Hold **Shift** as you release to bypass snapping, or turn it off in **Settings → Widgets**.
- Drop one title bar onto another to make a tabbed group. Drag a tab away from its group to pull it out. Layouts store groups, widget settings, sizes, positions, and widget zoom independently. LIFX Room Studio shares its room and lighting settings across layouts.
- Hold the pointer over the original title-bar strip for two seconds to reveal it. Resizing suppresses the hover timer. To recover every title bar in a layout manually, use **Settings → Widgets → Restore all title bars in this layout**. Hold **Ctrl** while scrolling over widget content to zoom it.
- Hold **Backquote** and scroll over a widget to adjust its opacity; scroll over empty canvas to adjust the overlay background opacity. Hidden title bars briefly peek after a two-second hover over their reveal strip.
- **Ctrl+middle-click** or **Alt+middle-click** on a widget or empty canvas centers the layout's widget cards at 100%, shrinking only when needed to fit every card. **Ctrl+left-click** fits a widget. **Ctrl+right-click** returns from widget focus to the layout, then opens the all-layout overview on the next use. **Fit All** opens that overview directly. The active layout outline is hidden while focusing its cards.
- Hold **Left Alt** and scroll to zoom the entire canvas around the cursor. Hold the middle mouse button or both primary mouse buttons and drag to pan. The current camera framing is saved, while selecting a layout tab centers that layout's cards. Click the zoom percentage to reset the canvas view.
- Use the top bar's **+** and **−** to add or delete layouts. A widget type present in both layouts moves to its new layout position. Closing and re-adding a widget restores its saved settings for that layout.
- Choose tinted, clear, or frosted widget glass in Settings. Each theme has distinct background-only effects. Use Background motion to select Full, Soft, or Off.
- Set a theme, solid color, image, animated image, or muted looping video in Settings. Keep selected media files in their original locations. Playback depends on the file's codec.
- Text in widgets can be selected and copied. External links open in the default browser.

## Widgets and integrations

| Widget | Features |
| --- | --- |
| Weather | Open-Meteo conditions in Fahrenheit, city search, and a last-good snapshot when a previously loaded location goes offline. Defaults to Boardman, Oregon. |
| Clock, Notes, Stopwatch, To-do | Local widgets. The clock fits its content to the available widget space. Stopwatch tracks laps. |
| Briefing | Today’s date, weather, open tasks, and the next Google Calendar event when connected. |
| Focus Timer | Persistent 25-minute focus and 5-minute break countdowns. |
| System Monitor | Live CPU and memory usage, uptime, and Windows GPU utilization per adapter. Short history charts show recent samples. GPU utilization reports each adapter’s busiest engine. |
| Calendar | Local month grid. Optionally show the next 14 days of events from the Google account's primary calendar. |
| Crypto Prices, Hacker News | CoinGecko USD prices and Hacker News top stories. |
| Steam | Public Steam news for a store app ID, with a link to the game's store page. |
Previously added Media Player, Spotify, YouTube, and PlayStation widgets are still available in saved layouts. Spotify previews embedded content.

### Google Calendar sign-in

Create a Desktop OAuth client in a Google Cloud project with the Calendar API enabled. While your OAuth consent app is in testing, add your account as a test user. Enter that Desktop client's ID and secret in **Calendar → Connect Google Calendar** and finish sign-in in your browser. The widget reads upcoming events. It stores credentials through Electron's OS-backed safe storage when available. Use **Disconnect Google Calendar** to clear the local connection.

## Development

The portable archive includes the source under `resources/app`. See `state.md` for ownership and queues, `log.md` for the work history, and `QA.md` for test commands and coverage.

## Home Assistant and local services

In **Settings → Connections**, enter your Home Assistant server URL and a long-lived access token from your Home Assistant profile. Add the **Home Assistant** widget from **+ Widget**. It can search entities and pin favorites per layout. Lights support power, brightness, RGB color, and effects where available. Switches, fans, helper toggles, and scenes have direct actions. Sensors, thermostats, media players, and other entities show their current state. LIFX bulbs paired with Home Assistant appear as light entities.

| Widget | Default address | Features |
| --- | --- | --- |
| Radarr | `10.0.0.231:7878` | Queue, history, health, and movie catalog search/add |
| Sonarr | `10.0.0.231:8989` | Queue, history, health, and TV series catalog search/add |
| Lidarr | `10.0.0.231:8686` | Queue, history, health, and artist catalog search/add |
| Immich | `10.0.0.231:2283` | Library statistics and local photo/video upload up to 32 MiB |
| Pi-hole | `10.0.0.202:80` | DNS statistics and Pi-hole v6 exact allow/block rule additions |
| NZBGet | `10.0.0.231:6789` | Queue, progress, recent downloads, and local NZB file submission up to 8 MiB |
| Network | This PC | Devices observed by this PC and TCP reachability for pinned services |

Open **Settings → Connections** to change service ports or enter credentials. The Connection settings button on a widget jumps to its setup. Arr additions use an existing quality profile and root folder. Lidarr also supports selecting a metadata profile. If the OS secure store is unavailable, credentials last for the current app session. Local services on the specified hosts use HTTP. A service HTTP 401/403 means the remote service rejected its configured credential or permissions; Afterglow backs off repeat loads and the widget's **Refresh** action requests a fresh attempt. This reports the remote response and does not repair or change credentials. For Immich, use a key with `asset.upload` for uploads and an admin key with `server.statistics` for library totals.

## Direct smart-home controls and live feeds

- Add **LIFX Lights** to discover and control bulbs on your LAN. Power, brightness, hue, saturation, and white temperature are available through the local LIFX protocol.
- Add **WLED** or **Shelly Switch** and set the device's private IPv4 address in **Settings → Connections**. WLED exposes power, brightness, and color. Shelly Gen2 / Plus exposes relay 0 and available power data. These widgets use local APIs without device authentication. Home Assistant can still be connected separately.
- **Network** groups IPv4 and IPv6 neighbor observations by device. The list depends on what the PC has seen and can contain cached entries. The router's client list can include more devices.
- **Air Quality**, **Weather Alerts**, **Earthquakes**, **GitHub Status**, and **Release Watch** are available under **Live feeds** in the searchable widget library. Air quality and U.S. weather alerts use the layout's Weather location, with Boardman as the default. AQI is modeled by Open-Meteo and CAMS.
- Add separate RSS widgets for Ars Technica, BBC World, The Verge, and This Week in Videogames from **RSS feeds** in the widget picker. Articles show thumbnails where their feeds provide supported images.
- **Reddit Slideshow** reads public listings from `r/subreddit`, combined sources such as `r/news+games`, or `u/username`, with adjustable timing, ten-post batches, cursor pagination, and keyboard navigation. The anonymous request cannot use your default-browser sign-in, so sign-in-only and age-restricted feeds may fail. **Open in Presentation Mode** separately opens Reddit in your default browser, where the installed extension can use that browser's session. Local Electron/Reddit access remains unverified because this environment's Electron startup hit an AppContainer ACL fatal. [Presentation Mode for Reddit](https://addons.mozilla.org/en-US/firefox/addon/presentation-mode-for-reddit/)

## Version 1.3.0

- Synthwave has three alternating neon ripple patterns with color shifts and reflected arcs at widget edges. The waves are clipped to the background.
- LIFX Lights reflows into columns as the widget widens. Drag on the color wheel to set hue and saturation. Arrow keys change hue and Shift + arrows change saturation.
- LIFX Room lets you position lamps in 3D and run spatial themes and effects, a live computer-output visualizer, or display-based color sync. The Windows loopback capture path and three frequency bands are implemented; native capture behavior has not been verified. Choose a mode and start it explicitly. Set independent minimum and maximum brightness limits for effects.
- Network attempts local reverse-DNS names and highlights newly observed devices. Some devices supply no name.
- Z-Wave requires a compatible Z-Wave JS server and a paired controller. Enter its address under Connections.
- Earthquakes has a draggable world globe. Weather has a regional map with model wind, temperature, and precipitation layers. RSS Reader offers Ars Technica, BBC World, The Verge, and This Week in Videogames. The former Reddit-derived technology and gaming presets have been removed.
- The copy icon on widget title bars copies widget configuration to another layout.
- Crypto ranks 24-hour gainers and losers within the 50 largest tracked coins and opens USD price charts for selectable ranges. CoinGecko is primary, with CoinPaprika fallback where available.
- Clock remembers a time zone per layout. Notes shows a word count. To-do filters open or completed tasks, and Stopwatch reports split times and highlights the fastest lap.
- Space has a rotating ISS globe, timed position samples, upcoming orbital launches, and CelesTrak catalog entries for Hubble and Tiangong. The catalog shows orbital elements and their epoch.

**Air Traffic (1.3.1)** shows aircraft reported by adsb.lol, with Airplanes.live as a fallback. It starts at the layout's Weather location or Boardman, Oregon. Pan the map, choose a 50–250 NM radius, or select an aircraft to inspect its altitude, speed and heading. It refreshes about every 20 seconds when visible and retains the last snapshot during a feed outage.

### Unpackaged changes

LIFX Room Studio defaults to an approximate 3D trace of the supplied apartment plan. You can adjust the room dimensions and save the floorplan zoom. Room settings and the active lighting session are shared across layouts. A running session continues when you switch to a layout without Room Studio. Each layout keeps its own Room Studio widget size and position. LIFX Lights cards can be reordered from their handles. Widgets can be resized from all edges and corners. Hidden title bars reveal only while idle and their temporary reveal expires unless made permanent.

The floor plan zoom ranges from 50% to 300% independently of room view height. **Expand room view** opens the larger editor. Room dimensions and TV mounting height are in feet, and the TV diagonal is fixed at 70 inches.

**Screen sync** extends the prominent colors beside each fixture’s mapped screen position. The bulbs apply a short fade between targets while Afterglow continues sampling. You can override a fixture’s sampling position from its placement controls. **Sampling area** adjusts the region width from 50% to 300% and can be changed while sync runs. **Concert** draws from the full screen palette and uses it in position-aware patterns. **Auto**, **Smooth**, and **Energetic** vary the show’s pacing and intensity.

**Frame-driven stream** targets 30 fps, with the measured sample interval shown in Room Studio. If you need to switch capture methods, stop the effect and select **Continuous stream** or **Snapshots**. Capture performance depends on the display and the host.

Space keeps one globe with independent ISS, Launches and Catalog toggles. Maps resize with their widgets and use distinct land/water fills. U.S. state outlines and local Oregon/Washington county outlines in closer Air Traffic views use U.S. Census boundaries distributed by us-atlas.

Earthquakes gives the map most of the widget. Select a marker to see its location, magnitude, depth, coordinates, local time, and USGS link over the map. Press Enter on the globe to cycle through events.

Background effects now randomly select a scene from the active theme and prevent immediate repeats. Forest includes falling leaves, scurrying animals, swaying branches and rockfall. Mountain includes clouds, grass, rockfall and snow. Music adds stage lighting, equalizers and mirror-ball glints. Cyber adds code rain, rotating gears and scanner sweeps. Synthwave retains its masked seismic ripples.


**File Browser (1.4.0)** browses a folder chosen through the Windows file picker. Select a folder or file, then use Enter, double-click, or the open buttons. Text, images, and supported audio/video formats can open in the widget. Other formats open in the default Windows app. Visible listings and file previews check for changes every second. Choose a folder again after an app restart.


These are source-only changes. No Windows build was produced.
