const { createFileBrowser } = require('./file-browser-data.cjs')
const { createAirTraffic } = require('./air-traffic-data.cjs')
const { fetchSpace } = require('./space-data.cjs')
const { fetchMapFeed } = require('./map-feed-data.cjs')
const { controlDesktopPlayback, musicBeeNowPlaying } = require('./desktop-playback.cjs')
const { readVolumeMixer } = require('./volume-mixer.cjs')
const { createOverlayFocus } = require('./overlay-focus.cjs')
const { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, protocol, safeStorage, screen, shell, Tray } = require('electron')
const { createReadStream, readFileSync, renameSync, writeFileSync } = require('node:fs')
const { hydrateSettings, writeSettingsFile, isTrustedOverlayEvent } = require('./overlay-settings.cjs')
const { open, stat } = require('node:fs/promises')
const { basename, extname, join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { Readable } = require('node:stream')
const { pathToFileURL } = require('node:url')
const { setTimeout: delay } = require('node:timers/promises')
const { createCalendar } = require('./calendar.cjs')
const { cpus, freemem, totalmem, uptime } = require('node:os')
const { createGpuTelemetry } = require('./gpu-telemetry.cjs')
const { createLocalServices, MAX_NZB_BYTES, MAX_IMMICH_BYTES, immichTypes } = require('./local-services.cjs')
const { createHomeAssistant } = require('./home-assistant.cjs')
const { createLifx } = require('./lifx.cjs')
const { createGovee } = require('./govee-lan.cjs')
const { createLifxRoomEngine } = require('./lifx-room-engine.cjs')
const { createMonsterChroma } = require('./monster-chroma.cjs')
const { createRoomScreenCapture } = require('./room-screen-capture.cjs')
const { createLiveStemMixer } = require('./live-stem-mixer.cjs')
const liveStemMixer = createLiveStemMixer()
const { createLanControls } = require('./lan-controls.cjs')
const { readNeighbors } = require('./network-neighbors.cjs')
const { createZwave } = require('./zwave.cjs')
const { publicWidgetTypes, fetchPublicWidget } = require('./public-widget-data.cjs')
const { createRpgSaveStore } = require('./rpg/saves.cjs')
const { createReolink } = require('./reolink.cjs')

const DEFAULT_HOTKEY = 'Shift+Tab'
const APP_NAME = 'Afterglow Overlay'
const ENTRY_FILE = join(__dirname, 'index.html')
const ENTRY_URL = pathToFileURL(ENTRY_FILE).href
const MEDIA_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', apng: 'image/apng', avif: 'image/avif', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav',
  m4a: 'audio/mp4', flac: 'audio/flac',
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'overlay-media', privileges: { standard: true, secure: true, stream: true } },
])
app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal')
app.setName(APP_NAME)
if (process.platform === 'win32') app.setAppUserModelId('app.afterglow.overlay')

const settingsFile = join(app.getPath('userData'), 'overlay-settings.json')
let settings = { shortcut: DEFAULT_HOTKEY, media: {}, weather: {}, finance: {}, ggDeals: {}, reolink: {}, lightNames: {}, steamPlayerHistory: { version: 1, games: {} }, rpgSaves: { version: 1, revision: 0, saves: [] } }
const rpgSaves = createRpgSaveStore({ read: () => settings.rpgSaves, write: (rpgSaves) => saveSettings({ ...settings, rpgSaves }) })
let activeHotkey
let overlayWindow
const overlayFocus = createOverlayFocus()
let previousWindow = null
let focusTransition = null
const pendingWidgetPopouts = new Map()
let tray
let pickingLanFile = false
const apiCache = new Map()
let previousCpu
const gpuTelemetry = createGpuTelemetry()
const lifx = createLifx()
const govee = createGovee()
const lightDevices = {
  async lights(options) {
    const [lifxResult, goveeResult] = await Promise.allSettled([lifx.lights(options), govee.lights(options)])
    const lights = [lifxResult, goveeResult].flatMap((result) => result.status === 'fulfilled' ? result.value.lights : [])
      .map((light) => settings.lightNames?.[light.id] ? { ...light, label: settings.lightNames[light.id] } : light)
    const providerErrors = [lifxResult, goveeResult].flatMap((result, index) => result.status === 'rejected'
      ? [{ provider: index ? 'Govee' : 'LIFX', message: String(result.reason?.message || 'Discovery failed.') }] : [])
    return { lights, providerErrors, targetStatus: goveeResult.status === 'fulfilled' ? goveeResult.value.targetStatus : undefined }
  },
  setLight(update) { return String(update?.id || '').startsWith('govee:') ? govee.setLight(update) : lifx.setLight(update) },
  previewColor(update) { return String(update?.id || '').startsWith('govee:') ? govee.previewColor(update) : lifx.previewColor(update) },
  sendScreenColor(update, transitionMs, options) {
    return String(update?.id || '').startsWith('govee:') ? govee.sendScreenColor(update, transitionMs, options) : lifx.sendScreenColor(update, transitionMs)
  },
  sendScreenSegments(update) {
    if (!String(update?.id || '').startsWith('govee:')) throw new Error('Experimental segmented output is only available for Govee H6076.')
    return govee.sendScreenSegments(update)
  },
  stopScreenSegments(update) {
    if (!String(update?.id || '').startsWith('govee:')) return Promise.resolve(false)
    return govee.stopScreenSegments(update)
  },
}
const monsterNeon = createMonsterChroma({ fetch: (...args) => globalThis.fetch(...args) })
function reportProcessFailure(type, details = {}) {
  const event = { timestamp: new Date().toISOString(), type, reason: String(details.reason || 'unknown').slice(0, 120),
    exitCode: Number.isFinite(details.exitCode) ? details.exitCode : null,
    captureMode: details.captureMode }
  console.error('Afterglow process failure', event)
  try {
    const path = join(app.getPath('userData'), 'capture-errors.json')
    let previous = []
    try { previous = JSON.parse(readFileSync(path, 'utf8')) } catch {}
    writeFileSync(path, JSON.stringify([...(Array.isArray(previous) ? previous.slice(-49) : []), event]))
  } catch {}
}
const screenCapture = createRoomScreenCapture({ BrowserWindow, desktopCapturer, ipcMain, reportFailure: reportProcessFailure })
const lifxRoom = createLifxRoomEngine({ desktopCapturer, screenCapture, screen, lifx: lightDevices })
const isRoutedRoomAudio = mode => ['audio', 'visualizer', 'instruments', 'stem-lights'].includes(mode)
let activeRoomFixtureIds = new Set()
function roomLightingStatus() {
  const status = lifxRoom.status()
  if (!status.roomId) {
    activeRoomFixtureIds.clear()
  }
  return { ...status, fixtureIds: [...activeRoomFixtureIds],
    stemLighting: isRoutedRoomAudio(status.mode) ? liveStemMixer.lightingStatus() : undefined }
}
async function startRoomLighting(options) {
  lifxRoom.start({ ...options, routedAudio: isRoutedRoomAudio(options?.mode) })
  activeRoomFixtureIds = new Set((options?.fixtures || []).map(({ id }) => id)
    .filter((id) => typeof id === 'string' && /^(?:[a-f0-9]{12}|govee:(?:[a-f0-9]{12}|[a-f0-9]{16}))$/.test(id)))
  if (isRoutedRoomAudio(options.mode)) {
    try {
      await liveStemMixer.startLighting(
        (signals, bands) => ['audio', 'visualizer'].includes(options.mode)
          ? bands && lifxRoom.pushAudio({ roomId: options.roomId, bands })
          : lifxRoom.pushInstruments({ roomId: options.roomId, source: options.mode, signals }),
        'room-lights:' + options.roomId, options.lightLeadMs)
    } catch (error) {
      await stopRoomLighting(options.roomId)
      throw error
    }
  } else {
    await liveStemMixer.stopLighting()
  }
  return roomLightingStatus()
}
async function stopRoomLighting(roomId) {
  const status = lifxRoom.stop(roomId)
  if (!status.roomId) {
    activeRoomFixtureIds.clear()
    await liveStemMixer.stopLighting()
  }
  return roomLightingStatus()
}
function previewLifxColor(update) {
  if (roomLightingStatus().fixtureIds.includes(update?.id)) {
    return { blocked: true, message: 'Room Studio is controlling this light. Stop its active effect to use the color wheel.' }
  }
  return lightDevices.previewColor(update)
}
async function setMonsterNeon(update) {
  try { return await monsterNeon.setLight(update) }
  catch (error) { return { error: String(error?.message || 'Could not control Monster Neon.') } }
}
const lanControls = createLanControls({
  fetch: (...args) => globalThis.fetch(...args),
  readConfig: () => settings.lanControls,
  writeConfig: (lanControls) => saveSettings({ ...settings, lanControls }),
})
const zwave = createZwave({
  readConfig: () => settings.zwave,
  writeConfig: (value) => saveSettings({ ...settings, zwave: value }),
})
const local = createLocalServices({
  safeStorage,
  fetch: (...args) => globalThis.fetch(...args),
  readConfig: () => settings.localServices,
  writeConfig: (localServices) => saveSettings({ ...settings, localServices }),
  neighbors: readNeighbors,
})
const reolink = createReolink({ safeStorage, fetch: (...args) => globalThis.fetch(...args),
  readConfig: () => settings.reolink, writeConfig: (reolink) => saveSettings({ ...settings, reolink }) })
const ha = createHomeAssistant({
  safeStorage,
  fetch: (...args) => net.fetch(...args),
  readConfig: () => settings.homeAssistant,
  writeConfig: (homeAssistant) => saveSettings({ ...settings, homeAssistant }),
})
const calendar = createCalendar({
  safeStorage,
  storagePath: join(app.getPath('userData'), 'calendar-session.bin'),
  fetch: (...args) => net.fetch(...args),
  openBrowser: async (url) => {
    await shell.openExternal(url)
    overlayWindow?.hide()
  },
})

let settingsReadFailed = false
function loadSettings() {
  try {
    const stored = JSON.parse(readFileSync(settingsFile, 'utf8'))
    const hydrated = hydrateSettings(stored, settings)
    settings = hydrated.settings
    // Persist migrations only after every settings section has been loaded.
    if (hydrated.migrated) {
      try { saveSettings(settings) } catch (error) { console.warn('Could not save settings migration:', error.message) }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      settingsReadFailed = true
      console.warn('Could not read overlay settings:', error.message)
    }
  }
}

function saveSettings(next) {
  writeSettingsFile(settingsFile, next, settingsReadFailed)
  settingsReadFailed = false
  settings = next
}

function setLifxName({ id, name } = {}) {
  if (typeof id !== 'string' || !/^(?:[a-f0-9]{12}|govee:(?:[a-f0-9]{12}|[a-f0-9]{16}))$/i.test(id)) {
    throw new Error('Choose a valid LIFX or Govee light.')
  }
  if (typeof name !== 'string') throw new Error('Enter a light name.')
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48)
  if (!clean) throw new Error('Enter a light name.')
  saveSettings({ ...settings, lightNames: { ...(settings.lightNames || {}), [id]: clean } })
  return { id, name: clean }
}

function getDisplay() {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}

function resizeOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  const next = getDisplay().bounds
  const current = overlayWindow.getBounds?.() ?? overlayWindow.getContentBounds?.()
  if (!current || ['x', 'y', 'width', 'height'].some((key) => current[key] !== next[key])) overlayWindow.setBounds(next)
}

function overlayHandle(window) {
  if (process.platform !== 'win32') return
  const buffer = window.getNativeWindowHandle?.()
  return buffer?.readUInt32LE().toString()
}

function showOverlay() {
  const window = overlayWindow
  if (!window || window.isDestroyed() || focusTransition) return
  const show = (target) => {
    if (window.isDestroyed()) return
    if (!window.isVisible()) {
      previousWindow = target
      lifxRoom.deferScreenCapture()
    }
    resizeOverlay()
    window.show()
    window.focus()
  }
  const handle = overlayHandle(window)
  const capture = handle && !window.isVisible() && overlayFocus.capture(handle)
  if (!capture) return show(null)
  focusTransition = capture.then(show, () => show(null)).finally(() => { focusTransition = null })
  return focusTransition
}

function hideOverlay() {
  const window = overlayWindow
  if (!window || window.isDestroyed() || focusTransition) return
  const target = previousWindow
  previousWindow = null
  const handle = overlayHandle(window)
  // Hand focus back while the overlay is still foreground. Hiding can activate a different window.
  const restore = target && handle && window.isFocused() && overlayFocus.restore(handle, target)
  const hide = () => { if (!window.isDestroyed()) window.hide() }
  if (!restore) return hide()
  focusTransition = restore.then(hide, hide).finally(() => { focusTransition = null })
  return focusTransition
}

function toggleOverlay() {
  if (focusTransition) return focusTransition.then(toggleOverlay)
  if (overlayWindow?.isVisible()) return hideOverlay()
  return showOverlay()
}

function registerHotkey(candidate) {
  try {
    return globalShortcut.register(candidate, toggleOverlay)
  } catch {
    return false
  }
}

function setHotkey(input) {
  const candidate = typeof input === 'string' ? input.trim() : ''
  const prior = activeHotkey || settings.shortcut
  if (!candidate || candidate.length > 80 || !candidate.includes('+')) {
    return { ok: false, shortcut: prior, error: 'Enter a modifier and key, such as Shift+Tab.' }
  }
  if (activeHotkey && candidate.toLowerCase() === activeHotkey.toLowerCase()) {
    return { ok: true, shortcut: activeHotkey }
  }
  if (!registerHotkey(candidate)) {
    return { ok: false, shortcut: prior, error: 'This shortcut is unavailable or invalid. Try a different combination.' }
  }
  try {
    saveSettings({ ...settings, shortcut: candidate })
  } catch (error) {
    globalShortcut.unregister(candidate)
    console.error('Could not save shortcut:', error.message)
    return { ok: false, shortcut: prior, error: 'Could not save the shortcut.' }
  }
  if (activeHotkey) globalShortcut.unregister(activeHotkey)
  activeHotkey = candidate
  return { ok: true, shortcut: candidate }
}

function trayGuid() {
  const identity = createHash('sha256').update(process.execPath + '\n' + app.getAppPath()).digest()
  identity[6] = (identity[6] & 15) | 80
  identity[8] = (identity[8] & 63) | 128
  const hex = identity.subarray(0, 16).toString('hex')
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' +
    hex.slice(16, 20) + '-' + hex.slice(20)
}

function destroyTray() {
  if (tray && !tray.isDestroyed()) tray.destroy()
}

function createTray() {
  if (tray && !tray.isDestroyed()) return
  const size = 32
  const bitmap = Buffer.alloc(size * size * 4)
  for (let y = 4; y < 28; y++) {
    for (let x = 4; x < 28; x++) {
      const outline = x < 7 || x > 24 || y < 7 || y > 24 || y === 10
      const section = (x === 12 || x === 19) && y >= 14 && y <= 22
      if (outline || section) bitmap.set([235, 177, 111, 255], (y * size + x) * 4)
    }
  }
  tray = new Tray(nativeImage.createFromBitmap(bitmap, { width: size, height: size }),
    process.platform === 'win32' ? trayGuid() : undefined)
  tray.setToolTip(APP_NAME + ' ' + require('./package.json').version)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show overlay', click: showOverlay },
    { label: 'Hide overlay', click: hideOverlay },
    { type: 'separator' },
    { label: 'Stop room lighting effects', click: () => stopRoomLighting() },
    { label: 'Quit ' + APP_NAME, click: () => app.quit() },
  ]))
  tray.on('click', toggleOverlay)
}

function createWindow() {
  overlayWindow = new BrowserWindow({
    ...getDisplay().bounds,
    title: APP_NAME,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    roundedCorners: false,
    webPreferences: {
      backgroundThrottling: false,
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      navigateOnDragDrop: false,
    },
  })
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  if (overlayHandle(overlayWindow)) overlayFocus.start()
  overlayWindow.on('show', () => overlayWindow.webContents.send?.('overlay:visibility', true))
  overlayWindow.on('hide', () => overlayWindow.webContents.send?.('overlay:visibility', false))
  const overlayContents = overlayWindow.webContents
  const allowsPointerLock = (contents, permission, details) =>
    permission === 'pointerLock' && contents === overlayContents && details?.isMainFrame === true &&
    (details.requestingUrl ?? contents.getURL()) === ENTRY_URL
  overlayContents.session.setPermissionRequestHandler((contents, permission, callback, details) =>
    callback(allowsPointerLock(contents, permission, details)))
  overlayContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
    allowsPointerLock(contents, permission, details))
  let rendererFailures = []
  overlayWindow.webContents.on('render-process-gone', (_event, details) => {
    reportProcessFailure('overlay-renderer', details)
    stopRoomLighting()
    liveStemMixer.stop()
    const now = Date.now()
    rendererFailures = rendererFailures.filter(time => now - time < 60000)
    if (details.reason === 'clean-exit' || rendererFailures.length >= 2) return
    rendererFailures.push(now)
    const failedWindow = overlayWindow
    setTimeout(() => {
      if (failedWindow.isDestroyed()) return
      failedWindow.loadFile(ENTRY_FILE).catch(console.error)
    }, 750)
  })
  overlayWindow.webContents.on('destroyed', () => {
    stopRoomLighting()
    liveStemMixer.stop()
  })
  overlayWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  overlayWindow.webContents.on('context-menu', (_event, details) => showContextMenu(details))
  overlayWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    const options = pendingWidgetPopouts.get(frameName)
    if (url !== 'about:blank' || !options) return { action: 'deny' }
    pendingWidgetPopouts.delete(frameName)
    return { action: 'allow', overrideBrowserWindowOptions: {
      ...options, frame: true, transparent: false, skipTaskbar: false, alwaysOnTop: true,
      minimizable: true, resizable: true, autoHideMenuBar: true,
      minWidth: 112, minHeight: 72, backgroundColor: '#101521',
    } }
  })
  overlayWindow.webContents.on('did-create-window', (window, { frameName }) => {
    window.setAlwaysOnTop(true, 'screen-saver')
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const notifyVisibility = (visible) => overlayWindow.webContents.send?.('overlay:widget-popout-visibility', frameName, visible)
    window.on('minimize', () => notifyVisibility(false))
    window.on('restore', () => notifyVisibility(true))
  })
  overlayWindow.once('ready-to-show', showOverlay)
  overlayWindow.loadFile(ENTRY_FILE).catch(console.error)
}

function openStory(id) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid Hacker News story ID')
  return openLink('https://news.ycombinator.com/item?id=' + id)
}

async function openLink(value) {
  const target = validatedLink(value)
  if (!target) throw new Error('Enter a valid HTTPS link.')
  await shell.openExternal(target)
  overlayWindow?.hide()
}

function validatedLink(value) {
  let target
  try {
    if (typeof value !== 'string' || value.length > 2048) return null
    target = new URL(value)
    if (target.protocol !== 'https:' || target.username || target.password) return null
  } catch {
    return null
  }
  return target.href
}

function showContextMenu({ selectionText, editFlags, isEditable, linkURL }) {
  const items = []
  const link = validatedLink(linkURL)
  if (isEditable) items.push(
    { role: 'cut', enabled: editFlags.canCut },
    { role: 'copy', enabled: editFlags.canCopy },
    { role: 'paste', enabled: editFlags.canPaste },
    { role: 'selectAll', enabled: editFlags.canSelectAll },
  )
  else if (selectionText && editFlags.canCopy) items.push({ role: 'copy' })
  if (link) {
    if (items.length) items.push({ type: 'separator' })
    items.push({ label: 'Copy link', click: () => clipboard.writeText(link) })
  }
  if (items.length) Menu.buildFromTemplate(items).popup({ window: overlayWindow })
}

async function connectCalendar(credentials) {
  const wasVisible = overlayWindow?.isVisible()
  try {
    return await calendar.connect(credentials)
  } finally {
    if (wasVisible && !overlayWindow?.isVisible()) showOverlay()
  }
}

async function pickLocalServiceFile({ title, name, extensions, limit, invalid, send }) {
  if (pickingLanFile) throw new Error('A file picker or upload is already open.')
  pickingLanFile = true
  try {
    const result = await dialog.showOpenDialog(overlayWindow, {
      title,
      properties: ['openFile'],
      filters: [{ name, extensions }],
    })
    const path = result.filePaths?.[0]
    if (result.canceled || !path) return { added: false }
    if (!extensions.includes(extname(path).slice(1).toLowerCase())) throw new Error(invalid)
    let file
    let bytes
    let info
    try {
      file = await open(path, 'r')
      info = await file.stat()
      if (!info.isFile() || !info.size || info.size > limit) throw new Error()
      const chunks = []
      for await (const chunk of file.createReadStream({ autoClose: false, end: limit })) chunks.push(chunk)
      bytes = Buffer.concat(chunks)
      if (!bytes.length || bytes.length > limit) throw new Error()
    } catch {
      throw new Error(invalid)
    } finally {
      await file?.close()
    }
    return await send(basename(path), bytes, info)
  } finally {
    pickingLanFile = false
  }
}

function mediaType(file) {
  return MEDIA_TYPES[extname(file).slice(1).toLowerCase()]
}

async function pickMedia(playback = false) {
  const types = playback ? ['audio', 'video'] : ['image', 'video']
  const result = await dialog.showOpenDialog(overlayWindow, {
    title: playback ? 'Choose a media file' : 'Choose an overlay background',
    properties: ['openFile'],
    filters: [{
      name: playback ? 'Audio and video' : 'Images and video',
      extensions: Object.keys(MEDIA_TYPES).filter((extension) => types.includes(MEDIA_TYPES[extension].split('/')[0])),
    }],
  })
  if (result.canceled || !result.filePaths.length) return null
  const file = result.filePaths[0]
  const type = mediaType(file)
  const kind = type?.split('/')[0]
  if (!types.includes(kind) || !(await stat(file)).isFile()) return null
  const key = Object.keys(settings.media).find((id) => settings.media[id] === file) || randomUUID()
  saveSettings({ ...settings, media: { ...settings.media, [key]: file } })
  return {
    url: 'overlay-media://background/' + key + '/' + encodeURIComponent(basename(file)),
    kind,
    name: basename(file),
  }
}

function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || !size || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end ? { start, end } : null
}

const fileBrowser = createFileBrowser({
  mediaType,
  external: file => shell.openPath(file),
  readLastFolder: () => settings.fileBrowser?.lastFolderPath,
  writeLastFolder: lastFolderPath => saveSettings({ ...settings, fileBrowser: { ...settings.fileBrowser, lastFolderPath } }),
})

async function serveMedia(request) {
  const url = new URL(request.url)
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status:404})
  try {
    let file
    if (url.hostname === 'files') file = await fileBrowser.media(url)
    else if (url.hostname === 'background') {
      const [, key, encodedName] = url.pathname.split('/')
      file = /^[\da-f-]{36}$/i.test(key || '') && settings.media[key]
      if (!file || encodeURIComponent(basename(file)) !== encodedName) return new Response(null, {status:404})
    }
    const type = typeof file === 'string' && mediaType(file)
    if (!type) return new Response(null, {status:404})
    const details = await stat(file)
    if (!details.isFile()) return new Response(null, { status: 404 })
    const requestedRange = request.headers.get('range')
    const range = requestedRange ? parseRange(requestedRange, details.size) : null
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' }
    if (requestedRange && !range) {
      headers['Content-Range'] = 'bytes */' + details.size
      return new Response(null, { status: 416, headers })
    }
    headers['Content-Length'] = String(range ? range.end - range.start + 1 : details.size)
    if (range) headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + details.size
    const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, range || {}))
    return new Response(body, { status: range ? 206 : 200, headers })
  } catch {
    return new Response(null, { status: 404 })
  }
}

async function jsonFetch(url, provider, options = {}) {
  const request = async (transport) => {
    const response = await transport(url, {
      credentials: 'omit',
      headers: { Accept: 'application/json', 'User-Agent': 'AfterglowOverlay/1.0', ...options.headers },
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs ?? 6500),
    })
    if (!response.ok) {
      if (response.body) await response.body.cancel().catch(() => {})
      return { status: response.status, retryAfter: response.headers.get('retry-after') }
    }
    return { data: await response.json() }
  }
  const retryable = (result) => !result || result.status === 408 || result.status >= 500
  const chromium = () => request((...args) => net.fetch(...args)).catch(() => null)
  let result = await chromium()
  if (options.retry !== false && (retryable(result) || (result?.status === 429 && !result.retryAfter))) {
    await delay(350)
    result = await chromium()
  }
  if (!result && options.directFallback) result = await request(globalThis.fetch).catch(() => null)
  if (result && 'data' in result) return result.data
  if (result?.status === 429) throw new Error(provider + ' is busy. Try again in a minute.')
  if (result?.status >= 400) throw new Error(provider + ' returned HTTP ' + result.status + '.')
  throw new Error('Could not reach ' + provider + '. Check your connection and try again.')
}

function apiResult(key, duration, loader) {
  const cached = apiCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.promise
  if (apiCache.size >= 128) apiCache.delete(apiCache.keys().next().value)
  const removeOwnEntry = () => {
    if (apiCache.get(key)?.promise === promise) apiCache.delete(key)
  }
  const promise = loader().then((data) => {
    if (data?._stale) removeOwnEntry()
    return data
  }, (error) => {
    removeOwnEntry()
    throw error
  })
  apiCache.set(key, { expires: Date.now() + duration, promise })
  return promise
}

const loadResilientFeed = require('./feed-resilience.cjs').createFeedResilience()
const cryptoData = require('./crypto-widget-data.cjs').createCryptoData({ jsonFetch })
const financeData = require('./finance-widget-data.cjs').createFinanceData({
  fetch: (...params) => net.fetch(...params),
  readConfig: () => settings.finance,
  writeConfig: (finance) => saveSettings({ ...settings, finance }),
})
const steamWidgetData = require('./steam-widget-data.cjs').createSteamWidgetData({
  fetch: (...params) => net.fetch(...params), safeStorage,
  readConfig: () => settings.ggDeals,
  writeConfig: (ggDeals) => saveSettings({ ...settings, ggDeals }),
  readPlayerHistory: () => settings.steamPlayerHistory,
  writePlayerHistory: (steamPlayerHistory) => saveSettings({ ...settings, steamPlayerHistory }),
})
const fetchAirTraffic = createAirTraffic({ jsonFetch, apiResult })
async function fetchWidget(type, args) {
  if (type === 'airtraffic') return fetchAirTraffic(args)
  if (type === 'spaceIss' || type === 'spaceLaunches' || type === 'spaceCatalog') return fetchSpace(type, args, { jsonFetch, apiResult })
  if (type === 'rss' || type === 'weathermap') {
    try {
      return await fetchMapFeed(type, args, { fetch: (...params) => net.fetch(...params), jsonFetch, apiResult })
    } catch (error) {
      return { feedError: String(error?.message || 'Feed unavailable.') }
    }
  }
  if (type === 'cryptoMarkets') return cryptoData.markets()
  if (type === 'cryptoChart') return cryptoData.chart(args)
  if (type === 'financeStocks') return financeData.stocks(args)
  if (type === 'financeTreasury') return financeData.treasury()
  if (type === 'steamStore') return steamWidgetData.store()
  if (type === 'steamMostPlayed') return steamWidgetData.mostPlayed(args)
  if (type === 'steamPlayerCount') return steamWidgetData.playerCount(args?.appId)
  if (type === 'steamPlayerHistory') return { history: steamWidgetData.playerHistory(args?.appId) }
  if (type === 'ggDealsPrices') return steamWidgetData.dealsPrices(args)
  if (type === 'ggDealsBundles') return steamWidgetData.dealsBundles(args)
  if (type === 'calendar') {
    const [googleResult, localResult] = await Promise.allSettled([
      calendar.events(args?.range),
      local.calendarEvents(args?.range),
    ])
    const google = googleResult.status === 'fulfilled' ? googleResult.value : []
    const localCalendar = localResult.status === 'fulfilled' ? localResult.value : { events: [], sources: {} }
    const googleConnected = calendar.status().connected
    const events = [
      ...google.map((event) => ({ ...event, source: 'google', sourceLabel: 'Google Calendar' })),
      ...(Array.isArray(localCalendar.events) ? localCalendar.events : []),
    ]
    const unique = new Map()
    for (const event of events) {
      if (event?.id && event.start && !unique.has(event.id)) unique.set(event.id, event)
    }
    const sources = {
      google: googleResult.status === 'rejected' ? 'unavailable' : googleConnected ? 'ready' : 'not-configured',
      ...(localCalendar.sources || {}),
    }
    if (localResult.status === 'rejected') sources.downloaders = 'unavailable'
    return {
      events: [...unique.values()].sort((a, b) => String(a.start).localeCompare(String(b.start))),
      recentMedia: Array.isArray(localCalendar.recentMedia) ? localCalendar.recentMedia : [],
      sources,
    }
  }
  if (type === 'homeassistant') return ha.lights()
  if (type === 'zwave') return zwave.load()
  if (type === 'lifx') {
    const goveeMac = String(args?.goveeMac || '').replaceAll(':', '').replaceAll('-', '').toLowerCase()
    const validGoveeMac = /^(?:[a-f0-9]{12}|[a-f0-9]{16})$/.test(goveeMac)
    const targetedScan = args?.refresh === true && validGoveeMac
    const neighbors = targetedScan ? await readNeighbors().catch(() => []) : []
    const targetAddresses = neighbors.filter((entry) => String(entry.mac || '').replaceAll(':', '').replaceAll('-', '').toLowerCase() === goveeMac)
      .map((entry) => entry.address).filter((address) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address || '')).slice(0, 1)
    const result = await lightDevices.lights({ refresh: args?.refresh === true,
      ...(targetedScan ? { targetMac: goveeMac, targetAddresses } : {}) })
    if (targetedScan && !targetAddresses.length && !result.lights?.some((light) => light.id === `govee:${goveeMac}`)) {
      result.targetStatus = `Govee MAC ${goveeMac.toUpperCase()} was not in the network neighbor list and did not reply to local broadcast discovery. Check that it shares a subnet with this PC and that the network allows device-to-device UDP traffic.`
    }
    return { ...result, roomFixtureIds: roomLightingStatus().fixtureIds }
  }
  if (lanControls.has(type)) return lanControls.load(type)
  if (type === 'disasterEvents' || type === 'naturalEvents') {
    return loadResilientFeed(type, () => fetchPublicWidget(type, args, { jsonFetch, apiResult }))
  }
  if (publicWidgetTypes.includes(type)) return fetchPublicWidget(type, args, { jsonFetch, apiResult })
  if (local.has(type)) {
    try {
      return await local.load(type, { refresh: args?.refresh === true, range: args?.range })
    } catch (error) {
      return { localServiceError: String(error?.message || 'Local service unavailable.') }
    }
  }
  if (type === 'jellyfinMusicTrack') return local.jellyfinMusicTrack(args)
  if (type === 'jellyfinThemeArtwork') return local.jellyfinThemeArtwork(args)
  if (type === 'systemVitals') {
    return apiResult(type, 1000, async () => {
      const cores = cpus()
      const sample = { idle: 0, total: 0, cores: cores.length }
      for (const { times } of cores) {
        sample.idle += times.idle
        sample.total += times.user + times.nice + times.sys + times.idle + times.irq
      }
      const total = sample.total - (previousCpu?.total ?? sample.total)
      const idle = sample.idle - (previousCpu?.idle ?? sample.idle)
      const valid = previousCpu?.cores === sample.cores && total > 0 && idle >= 0 && idle <= total
      previousCpu = sample
      const memory = totalmem()
      return {
        cpu: valid ? Math.round(100 * (total - idle) / total) : null,
        memory: memory ? Math.round(100 * (1 - freemem() / memory)) : null,
        uptime: uptime(),
        gpu: overlayWindow?.isVisible()
          ? gpuTelemetry.read() : { status: 'sampling', adapters: [] },
      }
    })
  }
  if (type === 'weather') {
    const { latitude, longitude } = args ?? {}
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      throw new Error('Invalid weather coordinates')
    }
    const query = new URLSearchParams({
      latitude, longitude, timezone: 'auto', forecast_days: '3', temperature_unit: 'fahrenheit',
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
      daily: 'sunrise,sunset,temperature_2m_max,temperature_2m_min,weather_code',
    })
    const weatherKey = latitude + ',' + longitude
    return apiResult('weather:' + query, 120000, async () => {
      try {
        const data = await jsonFetch('https://api.open-meteo.com/v1/forecast?' + query, 'Open-Meteo', { directFallback: true })
        if (!data?.current || !data?.daily) throw new Error('Open-Meteo returned incomplete weather data.')
        const weather = Object.fromEntries(
          [...Object.entries(settings.weather).filter(([key]) => key !== weatherKey), [weatherKey, { data, fetchedAt: Date.now() }]].slice(-12),
        )
        try { saveSettings({ ...settings, weather }) } catch { settings.weather = weather }
        return data
      } catch (error) {
        const cached = settings.weather[weatherKey]
        if (cached?.data && Date.now() - cached.fetchedAt < 6 * 60 * 60 * 1000) {
          return { ...cached.data, _stale: true, _fetchedAt: cached.fetchedAt }
        }
        throw error
      }
    })
  }
  if (type === 'weatherSearch') {
    const name = typeof args?.name === 'string' ? args.name.trim() : ''
    if (name.length < 2 || name.length > 100) throw new Error('Enter a city name between 2 and 100 characters')
    const query = new URLSearchParams({ name, count: '6', language: 'en' })
    return apiResult('weatherSearch:' + query, 300000, () => jsonFetch('https://geocoding-api.open-meteo.com/v1/search?' + query, 'Open-Meteo', { directFallback: true }))
  }
  if (type === 'crypto') {
    return apiResult(type, 120000, () => jsonFetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin%2Cethereum%2Csolana&vs_currencies=usd&include_24hr_change=true', 'CoinGecko'))
  }
  if (type === 'news') {
    return apiResult(type, 120000, async () => {
      const root = 'https://hacker-news.firebaseio.com/v0/'
      const ids = (await jsonFetch(root + 'topstories.json', 'Hacker News')).filter(Number.isSafeInteger).slice(0, 8)
      const items = await Promise.allSettled(ids.map((id) => jsonFetch(root + 'item/' + id + '.json', 'Hacker News')))
      const stories = items.filter(({ status }) => status === 'fulfilled').map(({ value }) => value)
        .filter((item) => item?.title && !item.deleted && !item.dead)
        .map(({ id, title, score, by }) => ({ id, title, score, by, url: 'https://news.ycombinator.com/item?id=' + id }))
      if (!stories.length && ids.length) throw new Error('Could not load Hacker News stories')
      return stories
    })
  }
  if (type === 'steamNews') {
    return apiResult('steamNews:global-featured', 60000, () => steamWidgetData.news())
  }
  throw new Error('Unknown widget data provider')
}

function handle(channel, listener) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedOverlayEvent(event, overlayWindow?.webContents, ENTRY_URL)) {
      throw new Error('Untrusted overlay request')
    }
    return listener(...args)
  })
}

function prepareWidgetPopout({ title, width, height } = {}) {
  if (typeof title !== 'string' || !Number.isFinite(width) || !Number.isFinite(height)) throw new Error('Invalid widget window.')
  const name = 'afterglow-widget-' + randomUUID()
  pendingWidgetPopouts.set(name, { title: title.slice(0, 100), width: Math.max(112, Math.round(width)),
    height: Math.max(72, Math.round(height)) })
  const expiry = setTimeout(() => pendingWidgetPopouts.delete(name), 5000)
  expiry.unref?.()
  return name
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('child-process-gone', (_event, details) => {
    if (details.type !== 'GPU') return
    reportProcessFailure('gpu-process', details)
    stopRoomLighting()
    screenCapture.stop()
  })
  app.on('second-instance', showOverlay)
  app.on('activate', showOverlay)
  app.on('before-quit', destroyTray)
  app.on('will-quit', () => {
    overlayFocus.stop()
    destroyTray()
    gpuTelemetry.stop()
    stopRoomLighting()
    liveStemMixer.stop()
    void monsterNeon.stop()
    globalShortcut.unregisterAll()
  })
  app.whenReady().then(async () => {
    loadSettings()
    await calendar.load()
    protocol.handle('overlay-media', serveMedia)
    createTray()
    handle('overlay:get-hotkey', () => activeHotkey || settings.shortcut)
    handle('overlay:rpg-saves-list', () => rpgSaves.list())
    handle('overlay:rpg-save-get', (id) => rpgSaves.get(id))
    handle('overlay:rpg-save-put', (save, revision) => rpgSaves.put(save, revision))
    handle('overlay:rpg-save-remove', (id, revision) => rpgSaves.remove(id, revision))
    handle('overlay:prepare-widget-popout', prepareWidgetPopout)
    handle('overlay:set-hotkey', setHotkey)
    handle('overlay:hide', hideOverlay)
    handle('overlay:pointer-position', () => {
      if (!overlayWindow?.isVisible?.()) return null
      const point = screen.getCursorScreenPoint?.()
      const bounds = overlayWindow.getContentBounds?.()
      if (!point || !bounds) return null
      const x = point.x - bounds.x
      const y = point.y - bounds.y
      return x >= 0 && x < bounds.width && y >= 0 && y < bounds.height ? { x, y } : null
    })
    handle('overlay:canvas-click-through', (ignore) => {
      if (typeof ignore !== 'boolean' || !overlayWindow || overlayWindow.isDestroyed()) return false
      overlayWindow.setIgnoreMouseEvents(ignore, { forward: true })
      return true
    })
    handle('overlay:quit', () => app.quit())
    handle('overlay:pick-media', () => pickMedia())
    handle('overlay:pick-playback-media', () => pickMedia(true))
    handle('overlay:widget-data', fetchWidget)
    handle('overlay:gg-deals-config', () => steamWidgetData.dealsConfig())
    handle('overlay:gg-deals-key-set', (key) => steamWidgetData.setDealsKey(key))
    handle('overlay:desktop-playback', controlDesktopPlayback)
    handle('overlay:musicbee-now-playing', musicBeeNowPlaying)
    handle('overlay:volume-mixer', readVolumeMixer)
    handle('overlay:files-initial', () => fileBrowser.initial(app.getPath('desktop')))
    handle('overlay:files-choose', async () => {
      const defaultPath = await fileBrowser.preferredFolder(app.getPath('desktop'))
      const result = await dialog.showOpenDialog(overlayWindow, {title:'Choose a folder to browse',defaultPath,properties:['openDirectory']})
      return result.canceled || !result.filePaths[0] ? null : fileBrowser.choose(result.filePaths[0])
    })
    handle('overlay:files-list', fileBrowser.list)
    handle('overlay:files-preview', fileBrowser.preview)
    handle('overlay:files-open', fileBrowser.openExternal)
    handle('overlay:local-services-config', local.config)
    handle('overlay:reolink-config-list', reolink.list)
    handle('overlay:reolink-config-save', reolink.save)
    handle('overlay:reolink-password-set', reolink.setPassword)
    handle('overlay:reolink-config-remove', reolink.remove)
    handle('overlay:reolink-snapshot', reolink.snapshot)
    handle('overlay:local-services-set', local.setConfig)
    handle('overlay:jellyfin-open-media', async (itemId) => {
      const file = await local.jellyfinMediaPath(itemId)
      const error = await shell.openPath(file)
      if (error) throw new Error(error)
      return { opened: true }
    })
    handle('overlay:jellyfin-comic-page', local.jellyfinComicPage)
    handle('overlay:local-services-open', async (id) => {
      await shell.openExternal(await local.webUrl(id))
      overlayWindow?.hide()
    })
    handle('overlay:local-services-lookup', local.lookup)
    handle('overlay:local-services-add', local.add)
    handle('overlay:nzbget-add-file', () => pickLocalServiceFile({
      title: 'Add an NZB file to NZBGet', name: 'NZB files', extensions: ['nzb'], limit: MAX_NZB_BYTES,
      invalid: 'Choose a readable NZB file up to 8 MiB.', send: local.addNzbFile,
    }))
    handle('overlay:pihole-add-domain', local.addPiHoleDomain)
    handle('overlay:immich-add-file', () => pickLocalServiceFile({
      title: 'Upload a photo or video to Immich', name: 'Photos and videos', extensions: Object.keys(immichTypes),
      limit: MAX_IMMICH_BYTES, invalid: 'Choose a readable photo or video up to 32 MiB.',
      send: local.addImmichFile,
    }))
    handle('overlay:network-devices-set', local.setDevices)
    handle('overlay:ha-config', () => ha.config())
    handle('overlay:ha-set', (...args) => ha.setConfig(...args))
    handle('overlay:ha-light', (args) => ha.setLight(args))
    handle('overlay:ha-entity', (args) => ha.setEntity(args))
    handle('overlay:lifx-set', lightDevices.setLight)
    handle('overlay:govee-segments-set', async (update = {}) => {
      if (!String(update.id || '').startsWith('govee:')) throw new Error('Choose a Govee light.')
      if (activeRoomFixtureIds.has(update.id)) throw new Error('Stop Room Studio screen sync before applying manual colors.')
      return govee.setManualSegments(update)
    })
    handle('overlay:lifx-name-set', setLifxName)
    handle('overlay:monster-neon-set', setMonsterNeon)
    handle('overlay:lifx-room-displays', lifxRoom.displays)
    handle('overlay:lifx-room-status', roomLightingStatus)
    handle('overlay:lifx-room-preview', lifxRoom.preview)
    handle('overlay:lifx-room-response', lifxRoom.setLightResponse)
    handle('overlay:lifx-room-start', startRoomLighting)
    handle('overlay:lifx-room-timing', (roomId, leadMs) => {
      const { roomId: active, mode } = lifxRoom.status()
      if (active === roomId && isRoutedRoomAudio(mode)) liveStemMixer.setLightingTiming(leadMs)
    })
    handle('overlay:live-stems-devices', liveStemMixer.devices)
    handle('overlay:live-stems-start', liveStemMixer.start)
    handle('overlay:live-stems-status', liveStemMixer.status)
    handle('overlay:live-stems-mix', liveStemMixer.setMix)
    handle('overlay:live-stems-output', liveStemMixer.selectOutput)
    handle('overlay:live-stems-stop', liveStemMixer.stop)
    handle('overlay:lifx-room-sampling-area', lifxRoom.setSamplingArea)
    handle('overlay:lifx-room-stop', (roomId) => typeof roomId === 'string' && roomId ? stopRoomLighting(roomId) : roomLightingStatus())
    handle('overlay:lifx-preview-color', previewLifxColor)
    handle('overlay:lifx-room-audio', lifxRoom.pushAudio)
    handle('overlay:zwave-config', zwave.config)
    handle('overlay:zwave-config-set', zwave.setConfig)
    handle('overlay:zwave-set', zwave.change)
    handle('overlay:lan-control-config', lanControls.config)
    handle('overlay:lan-control-config-set', lanControls.setConfig)
    handle('overlay:lan-control-set', lanControls.change)
    handle('overlay:open-story', openStory)
    handle('overlay:open-link', openLink)
    handle('overlay:calendar-status', calendar.status)
    handle('overlay:calendar-connect', connectCalendar)
    handle('overlay:calendar-disconnect', calendar.disconnect)
    if (registerHotkey(settings.shortcut)) activeHotkey = settings.shortcut
    else if (settings.shortcut !== DEFAULT_HOTKEY && registerHotkey(DEFAULT_HOTKEY)) activeHotkey = DEFAULT_HOTKEY
    else console.warn('Global shortcut unavailable. Use the tray icon to show the overlay.')
    screen.on('display-removed', resizeOverlay)
    screen.on('display-metrics-changed', resizeOverlay)
    createWindow()
  }).catch((error) => {
    console.error('Could not start ' + APP_NAME + ':', error)
    destroyTray()
    app.quit()
  })
}
