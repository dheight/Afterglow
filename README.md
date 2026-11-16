# Afterglow Overlay

A portable Windows x64 overlay using Electron 45.3.3. The npm source build pins Electron 45.3.2. Extract the complete archive and run `Afterglow.exe`. Keep its files together. For the source build, use Node.js 24 or later and run `npm ci` followed by `npm start`, or double-click `Start-Overlay.cmd`.

Press **Shift+Tab** to toggle the overlay. Use borderless windowed or windowed game mode. If the shortcut is already in use, open Afterglow from its Windows notification-area icon and change the binding in Settings. Right-click that icon to quit.

## Widgets and layouts

- Add widgets from the top bar, drag by their title bars, and resize from the lower-right corner.
- Drop one title bar onto another to make a tabbed group. Drag a tab away from its group to pull it out. Layouts store groups, widget settings, sizes and positions independently.
- Hold the pointer over a hidden title bar's original position for five seconds. Resizing suppresses the hover timer. To recover every title bar in a layout manually, use **Settings → Widgets → Restore all title bars in this layout**. Hold **Ctrl** while scrolling over widget content to zoom it, or use **Ctrl+middle-click** to reset that widget.
- Hold **Left Alt** and scroll to zoom the entire canvas around the cursor. Hold the middle mouse button or both primary mouse buttons and drag to pan. Click the zoom percentage to reset the canvas view.
- Use the top bar's **+** and **−** to add or delete layouts. A widget type present in both layouts moves to its new layout position.
- Choose tinted, clear, or frosted widget glass in Settings. Each theme has distinct widget interaction effects.
- Set a theme, solid color, image, animated image, or muted looping video in Settings. Keep selected media files in their original locations. Playback depends on the file's codec.
- Text in widgets can be selected and copied. External links open in the default browser.

## Widgets and integrations

| Widget | Features |
| --- | --- |
| Weather | Open-Meteo conditions in Fahrenheit, city search, and a last-good snapshot when a previously loaded location goes offline. Defaults to Boardman, Oregon. |
| Clock, Notes, Stopwatch, To-do | Local widgets. The clock fits its content to the available widget space. Stopwatch tracks laps. |
| Briefing | Today’s date, weather, open tasks, and the next Google Calendar event when connected. |
| Focus Timer | Persistent 25-minute focus and 5-minute break countdowns. |
| System Monitor | Local CPU usage, memory usage, and uptime. |
| Calendar | Local month grid. Optionally show the next 14 days of events from the Google account's primary calendar. |
| Crypto Prices, Hacker News | CoinGecko USD prices and Hacker News top stories. |
| Steam | Public Steam news for a store app ID, with a link to the game's store page. |
Previously added Media Player, Spotify, YouTube, and PlayStation widgets are still available in saved layouts.

### Google Calendar sign-in

Create a Desktop OAuth client in a Google Cloud project with the Calendar API enabled. While your OAuth consent app is in testing, add your account as a test user. Enter that Desktop client's ID and secret in **Calendar → Connect Google Calendar** and finish sign-in in your browser. The widget reads upcoming events. It stores credentials through Electron's OS-backed safe storage when available. Use **Disconnect Google Calendar** to clear the local connection.

## Development

The portable archive includes the source under `resources/app`. See `state.md` for ownership and queues, `log.md` for the work history, and `QA.md` for test commands and coverage.
