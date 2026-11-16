# Afterglow Overlay architecture

## Window and shortcut

`main.cjs` owns the transparent, frameless Electron window. The overlay fills the monitor under the cursor when opened and sits above regular windows. While visible, it receives input so the user can interact with widgets. Hiding the window returns input to the underlying desktop. This uses the operating system's window manager and works best with windowed or borderless game modes.

Electron registers Shift+Tab globally on first launch. Changing the shortcut first registers the replacement, saves it, and releases the previous shortcut. If registration or saving fails, the previous shortcut remains active. The tray menu provides Show, Hide, and Quit actions. A second launch brings the existing overlay to the foreground.

The app leaves Electron's hardware acceleration enabled. Chromium chooses the available GPU compositing and video decoding features based on the operating system and driver.

## Renderer and persistence

The sandboxed renderer owns layouts, widgets, and interaction. Each layout persists its widget membership, geometry, settings, and display state in localStorage. Main-process settings store the hotkey and selected background file paths in the user data directory.

`preload.cjs` exposes individual operations through `window.overlayAPI`. The main process checks the sender window and the file URL of the requesting frame. It denies renderer navigation, popup windows, and permission requests. Link actions open validated HTTPS URLs in the system browser. The native context menu supports copying text or HTTPS links and editing operations on text fields.

## Widget data and backgrounds

The main process fetches Fahrenheit weather forecasts and place searches from Open-Meteo, prices from CoinGecko, top-story metadata from Hacker News Firebase, and game news from Steam. Provider endpoints are fixed and arguments validated. Public requests use Chromium networking, including the operating system's proxy settings, and retry temporary failures. Weather can also attempt the same HTTPS endpoint over Node.js networking after a Chromium transport failure. Up to 12 last-successful forecast snapshots are saved locally for temporary outage recovery. The renderer identifies a saved snapshot as stale, and a subsequent request checks the provider again.

To choose a background or media for playback, the renderer requests the corresponding native file picker. The main process stores the selected path and gives the renderer an opaque `overlay-media:` URL. This protocol serves only listed paths and supports byte ranges for playback. The selected file stays in its original location and must remain accessible for subsequent launches.

## Optional Google Calendar sync

The main process opens a Google authorization page in the system browser using a user-provided Desktop OAuth client. The temporary callback listens on an ephemeral IPv4 loopback port and verifies a random state value. The token exchange uses PKCE with SHA-256. The OAuth scope is read-only and synchronization reads upcoming events from the primary calendar.

The renderer receives calendar events and connection status. Electron safeStorage encrypts the OAuth client credentials and refresh token at rest when an operating-system-backed key store is available. Otherwise the account session expires when the app closes. Disconnect removes the local encrypted session. Google account permissions can be revoked from the Google account.
