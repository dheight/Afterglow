const { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, protocol, safeStorage, screen, shell, Tray } = require('electron')
const { createReadStream, readFileSync, renameSync, writeFileSync } = require('node:fs')
const { stat } = require('node:fs/promises')
const { basename, extname, join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { Readable } = require('node:stream')
const { pathToFileURL } = require('node:url')
const { setTimeout: delay } = require('node:timers/promises')
const { createCalendar } = require('./calendar.cjs')
const { cpus, freemem, totalmem, uptime } = require('node:os')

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
let settings = { shortcut: DEFAULT_HOTKEY, media: {}, weather: {} }
let activeHotkey
let overlayWindow
let tray
const apiCache = new Map()
let previousCpu
const calendar = createCalendar({
  safeStorage,
  storagePath: join(app.getPath('userData'), 'calendar-session.bin'),
  fetch: (...args) => net.fetch(...args),
  openBrowser: async (url) => {
    await shell.openExternal(url)
    overlayWindow?.hide()
  },
})

function loadSettings() {
  try {
    const stored = JSON.parse(readFileSync(settingsFile, 'utf8'))
    if (typeof stored.shortcut === 'string') settings.shortcut = stored.shortcut
    if (stored.media && typeof stored.media === 'object') settings.media = stored.media
    if (stored.weather && typeof stored.weather === 'object') settings.weather = stored.weather
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not read overlay settings:', error.message)
  }
}

function saveSettings(next) {
  const pending = settingsFile + '.tmp'
  writeFileSync(pending, JSON.stringify(next, null, 2), { mode: 0o600 })
  renameSync(pending, settingsFile)
  settings = next
}

function getDisplay() {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}

function resizeOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) overlayWindow.setBounds(getDisplay().bounds)
}

function showOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  resizeOverlay()
  overlayWindow.show()
  overlayWindow.focus()
}

function toggleOverlay() {
  if (overlayWindow?.isVisible()) overlayWindow.hide()
  else showOverlay()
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

function createTray() {
  const size = 32
  const bitmap = Buffer.alloc(size * size * 4)
  for (let y = 4; y < 28; y++) {
    for (let x = 4; x < 28; x++) {
      const outline = x < 7 || x > 24 || y < 7 || y > 24 || y === 10
      const section = (x === 12 || x === 19) && y >= 14 && y <= 22
      if (outline || section) bitmap.set([235, 177, 111, 255], (y * size + x) * 4)
    }
  }
  tray = new Tray(nativeImage.createFromBitmap(bitmap, { width: size, height: size }))
  tray.setToolTip(APP_NAME)
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show overlay', click: showOverlay },
    { label: 'Hide overlay', click: () => overlayWindow?.hide() },
    { type: 'separator' },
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
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      navigateOnDragDrop: false,
    },
  })
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  overlayWindow.webContents.session.setPermissionCheckHandler(() => false)
  overlayWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  overlayWindow.webContents.on('context-menu', (_event, details) => showContextMenu(details))
  overlayWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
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

async function serveMedia(request) {
  const url = new URL(request.url)
  const [, key, encodedName] = url.pathname.split('/')
  if (url.hostname !== 'background' || !/^[\da-f-]{36}$/i.test(key || '') || !['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 404 })
  }
  const file = settings.media[key]
  const type = typeof file === 'string' && mediaType(file)
  if (!type || encodeURIComponent(basename(file)) !== encodedName) return new Response(null, { status: 404 })
  try {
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
      headers: { Accept: 'application/json', 'User-Agent': 'AfterglowOverlay/1.0' },
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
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
  if (retryable(result) || (result?.status === 429 && !result.retryAfter)) {
    await delay(350)
    result = await chromium()
    if (!result && options.directFallback) result = await request(globalThis.fetch).catch(() => null)
  }
  if (result && 'data' in result) return result.data
  if (result?.status === 429) throw new Error(provider + ' is busy. Try again in a minute.')
  if (result?.status >= 400) throw new Error(provider + ' could not return data right now.')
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

function fetchWidget(type, args) {
  if (type === 'calendar') return calendar.events()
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
    const appId = typeof args?.appId === 'string' || typeof args?.appId === 'number' ? String(args.appId) : ''
    if (!/^[1-9]\d{0,9}$/.test(appId) || Number(appId) > 0xffffffff) throw new Error('Enter a valid Steam App ID.')
    const query = new URLSearchParams({ appid: appId, count: '8', maxlength: '96', format: 'json' })
    return apiResult('steamNews:' + appId, 300000, async () => {
      const data = await jsonFetch('https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?' + query, 'Steam')
      return (data?.appnews?.newsitems || []).filter((item) => item?.title && typeof item.url === 'string')
        .map((item) => ({
          id: String(item.gid), title: String(item.title), date: Number(item.date),
          url: item.url.replace(/^http:\/\//i, 'https://'),
        }))
    })
  }
  throw new Error('Unknown widget data provider')
}

function handle(channel, listener) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== overlayWindow?.webContents || event.senderFrame?.url !== ENTRY_URL) {
      throw new Error('Untrusted overlay request')
    }
    return listener(...args)
  })
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showOverlay)
  app.on('activate', showOverlay)
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.whenReady().then(() => {
    loadSettings()
    calendar.load()
    protocol.handle('overlay-media', serveMedia)
    createTray()
    handle('overlay:get-hotkey', () => activeHotkey || settings.shortcut)
    handle('overlay:set-hotkey', setHotkey)
    handle('overlay:hide', () => overlayWindow.hide())
    handle('overlay:pointer-position', () => {
      if (!overlayWindow?.isVisible?.() || !overlayWindow.isFocused?.()) return null
      const point = screen.getCursorScreenPoint?.()
      const bounds = overlayWindow.getContentBounds?.()
      if (!point || !bounds) return null
      const x = point.x - bounds.x
      const y = point.y - bounds.y
      return x >= 0 && x < bounds.width && y >= 0 && y < bounds.height ? { x, y } : null
    })
    handle('overlay:quit', () => app.quit())
    handle('overlay:pick-media', () => pickMedia())
    handle('overlay:pick-playback-media', () => pickMedia(true))
    handle('overlay:widget-data', fetchWidget)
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
    app.exit(1)
  })
}
