import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const require = createRequire(new URL('../main.cjs', import.meta.url));
const root = dirname(fileURLToPath(new URL('../main.cjs', import.meta.url)));
const settingsDir = await mkdtemp(join(tmpdir(), 'overlay-main-qa-'));
const mediaPath = join(settingsDir, 'test video.mp4');
const channels = new Map();
const shortcuts = new Map();
const openedStories = [];
const requestedUrls = [];
let clockOffset = 0;
let weatherTemperature = 73;
let chromiumOnline = true;
let directOnline = true;
let localServiceStatus = 401;
let localServiceNetworkFailure = false;
let chromaUnavailable = false;
let steamNewsHttpStatus = 200;
const browserFetch = async (url, options) => {
  requestedUrls.push({ url: String(url), transport: 'Chromium', options });
  if (String(url).startsWith('https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/')) {
    return Response.json({ response: { result: 1, player_count: 4321 } });
  }
  if (String(url).startsWith('https://store.steampowered.com/feeds/news/collection/featured/')) {
    if (steamNewsHttpStatus !== 200) return new Response(null, { status: steamNewsHttpStatus });
    return new Response('<rss><item><guid>qa</guid><title>QA Steam headline</title><link>https://store.steampowered.com/news/externalpost/steamdb/qa/</link>' +
      '<source>SteamDB</source><description>Featured Steam update</description><pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate></item></rss>',
      { headers: { 'content-type': 'application/rss+xml' } });
  }
  if (String(url).startsWith('https://store.steampowered.com/feeds/news/collection/steam/')) {
    return new Response('<rss><item><guid>rss</guid><title>QA official Steam headline</title><link>https://store.steampowered.com/news/collection/steam/view/qa/</link></item></rss>',
      { headers: { 'content-type': 'application/rss+xml' } });
  }
  if (String(url).startsWith('https://store.steampowered.com/charts/mostplayed/')) {
    return new Response('<table><tr><td>1</td><td><a href="/app/440/">QA Most Played</a></td><td>12,345</td><td>15,000</td></tr></table>', { headers: { 'content-type': 'text/html' } });
  }
  if (String(url).startsWith('https://store.steampowered.com/api/featuredcategories/')) {
    const item = (id, name, discount) => ({ id, name, discount_percent: discount, final_price: 1000, original_price: 2000,
      currency: 'USD', header_image: 'https://shared.akamai.steamstatic.com/apps/' + id + '.jpg' });
    return Response.json({ new_releases: { items: [item(100, 'QA New Release', 0)] },
      top_sellers: { items: [item(200, 'QA Popular Game', 10)] },
      specials: { items: [item(300, 'QA Featured Deal', 65)] } });
  }
  if (String(url).startsWith('https://api.gg.deals/v1/prices/by-steam-app-id/')) {
    return Response.json({ success: true, data: { '440': { title: 'QA Steam Game', url: 'https://gg.deals/game/qa-steam-game/?ref=qa',
      prices: { currentRetail: '4.99', currentKeyshops: '2.99', historicalRetail: '1.99', historicalKeyshops: '1.49', currency: 'USD' } } } });
  }
  if (String(url).startsWith('https://api.gg.deals/v1/bundles/by-steam-app-id/')) {
    return Response.json({ success: true, data: { '440': { title: 'QA Steam Game', url: 'https://gg.deals/game/qa-steam-game/', bundles: [] } } });
  }
  if (!chromiumOnline) throw new TypeError('fetch failed');
  return forecast();
};
const directFetch = async (url, options) => {
  requestedUrls.push({ url: String(url), transport: 'direct', options });
  if (String(url) === 'http://localhost:54235/razer/chromasdk') {
    if (chromaUnavailable) throw new TypeError('connection refused');
    return Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' });
  }
  if (String(url).startsWith('http://localhost:54235/razer/chromasdk/session/qa')) {
    if (chromaUnavailable) throw new TypeError('connection refused');
    return Response.json({ result: 0 });
  }
  if (String(url).startsWith('http://192.168.1.20:8096/')) {
    if (localServiceNetworkFailure) throw new TypeError('connection refused');
    return new Response(null, { status: localServiceStatus });
  }
  const localUrl = new URL(String(url));
  if (localUrl.hostname === '10.0.0.231' && localUrl.pathname.endsWith('/api/v3/calendar')) {
    if (localUrl.port === '7878') return Response.json([
      { id: 501, title: 'QA upcoming movie', year: 2026, digitalRelease: '2026-11-28' },
    ]);
    return Response.json([]);
  }
  if (!directOnline) throw new TypeError('fetch failed');
  return forecast();
};
const forecast = () => Response.json({
  current: { temperature_2m: weatherTemperature },
  current_units: { temperature_2m: '°F' },
  daily: { temperature_2m_max: [78], temperature_2m_min: [50] },
});
class FakeDate extends Date {
  static now() { return Date.now() + clockOffset; }
}
let window;
let mediaHandler;
let registeredSchemes;
let exit;
let fileBrowserDialogOptions;
const apiOrigin = 'https://api.open-meteo.com/v1/forecast';
const desktop = { x: 1440, y: -10, width: 1600, height: 900 };
let cursor = { x: 1500, y: 700 };
let cpuIdle = 1000;
let cpuUser = 500;
const os = {
  cpus: () => [{ times: { user: cpuUser, nice: 0, sys: 0, idle: cpuIdle, irq: 0 } }],
  freemem: () => 750,
  totalmem: () => 1000,
  uptime: () => 7380,
};

class FakeWindow extends EventEmitter {
  constructor(options) {
    super();
    window = this;
    this.options = options;
    this.visible = false;
    this.webContents = Object.assign(new EventEmitter(), {
      session: { setPermissionRequestHandler: () => {}, setPermissionCheckHandler: () => {} },
      setWindowOpenHandler: (handler) => { this.windowOpenHandler = handler; },
    });
  }

  isDestroyed() { return false; }
  isVisible() { return this.visible; }
  isFocused() { return this.focused; }
  getContentBounds() { return this.bounds; }
  setAlwaysOnTop() {}
  setBounds(bounds) { this.bounds = bounds; }
  hide() { this.visible = false; }
  show() { this.visible = true; }
  focus() { this.focused = true; }
  async loadFile(file) {
    this.file = file;
    this.emit('ready-to-show');
  }
}

const trays = [];
let appPath = root;
class FakeTray extends EventEmitter {
  constructor(image, guid) {
    super();
    this.guid = guid;
    this.destroyed = false;
    this.destroyCalls = 0;
    trays.push(this);
  }
  isDestroyed() { return this.destroyed; }
  destroy() { this.destroyed = true; this.destroyCalls++; }
  setToolTip() {}
  setContextMenu() {}
}

const electron = {
  app: Object.assign(new EventEmitter(), {
    commandLine: { appendSwitch: () => {} },
    getPath: () => settingsDir,
    getAppPath: () => appPath,
    setName: () => {},
    setAppUserModelId: () => {},
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    quit: () => {},
    exit: status => { exit = status; },
  }),
  BrowserWindow: FakeWindow,
  session: { fromPartition: () => ({}) },
  safeStorage: { isAsyncEncryptionAvailable: async () => false },
  net: { fetch: browserFetch },
  Tray: FakeTray,
  nativeImage: { createFromBitmap: () => ({}) },
  Menu: { buildFromTemplate: items => items },
  globalShortcut: {
    register: (key, callback) => {
      if (key === 'Alt+Blocked' || shortcuts.has(key)) return false;
      shortcuts.set(key, callback);
      return true;
    },
    unregister: key => shortcuts.delete(key),
    unregisterAll: () => shortcuts.clear(),
  },
  screen: Object.assign(new EventEmitter(), {
    getCursorScreenPoint: () => cursor,
    getDisplayNearestPoint: () => ({ bounds: desktop }),
  }),
  ipcMain: { handle: (name, handler) => channels.set(name, handler) },
  protocol: {
    registerSchemesAsPrivileged: schemes => { registeredSchemes = schemes; },
    handle: (_scheme, handler) => { mediaHandler = handler; },
  },
  dialog: { showOpenDialog: async (_owner, options) => {
    fileBrowserDialogOptions = options;
    return { canceled: false, filePaths: [options?.properties?.includes('openDirectory') ? settingsDir : mediaPath] };
  } },
  shell: { openExternal: url => openedStories.push(url) },
};

try {
  await writeFile(mediaPath, '0123456789');
  const source = await readFile(join(root, 'main.cjs'), 'utf8');
  const context = vm.createContext({
    require: name => name === 'electron' ? electron : name === 'node:os' ? os : require(name),
    __dirname: root, process, console, Buffer, URL, URLSearchParams, AbortSignal, Response,
    Date: FakeDate, setTimeout, clearTimeout,
    fetch: directFetch,
  });
  vm.runInContext(source, context, { filename: 'main.cjs' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(exit, undefined);
  assert.equal(trays.length, 1);
  const firstGuid = vm.runInContext('trayGuid()', context);
  assert.match(firstGuid, /^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(vm.runInContext('trayGuid()', context), firstGuid);
  if (process.platform === 'win32') assert.equal(trays[0].guid, firstGuid);
  appPath = join(root, 'other-source');
  assert.notEqual(vm.runInContext('trayGuid()', context), firstGuid);
  appPath = root;
  vm.runInContext('createTray()', context);
  assert.equal(trays.length, 1);
  assert.equal(window.visible, true);
  assert.equal(window.focused, true);
  assert.equal(window.options.transparent, true);
  assert.equal(window.options.alwaysOnTop, true);
  assert.equal(window.options.webPreferences.sandbox, true);
  assert.equal(window.options.webPreferences.contextIsolation, true);
  assert.equal(window.options.webPreferences.nodeIntegration, false);
  assert.deepEqual(window.bounds, desktop);
  assert.equal(registeredSchemes[0].scheme, 'overlay-media');
  shortcuts.get('Shift+Tab')();
  assert.equal(window.visible, false);
  shortcuts.get('Shift+Tab')();
  assert.equal(window.visible, true);

  const toggle = shortcuts.get('Shift+Tab');
  toggle();
  const focusCalls = [];
  let finishCapture, failRestore;
  context.testFocus = {
    capture(handle) {
      focusCalls.push(['capture', handle]);
      return new Promise(resolve => { finishCapture = resolve; });
    },
    restore(handle, target) {
      focusCalls.push(['restore', handle, target]);
      return new Promise((_resolve, reject) => { failRestore = reject; });
    },
  };
  vm.runInContext(`
    globalThis.originalFocus = { handle: overlayHandle, ...overlayFocus };
    overlayHandle = () => '100';
    Object.assign(overlayFocus, testFocus);
  `, context);
  const open = toggle();
  const close = toggle();
  assert.equal(window.visible, false);
  finishCapture('200:300');
  await open;
  assert.equal(window.visible, true);
  assert.deepEqual(focusCalls, [['capture', '100'], ['restore', '100', '200:300']]);
  const reopen = toggle();
  failRestore(new Error('Focus helper disconnected'));
  await close;
  assert.equal(window.visible, false);
  assert.deepEqual(focusCalls.at(-1), ['capture', '100']);
  finishCapture(null);
  await reopen;
  assert.equal(window.visible, true);
  vm.runInContext(`
    overlayHandle = originalFocus.handle;
    overlayFocus.capture = originalFocus.capture;
    overlayFocus.restore = originalFocus.restore;
    delete globalThis.originalFocus;
    delete globalThis.testFocus;
  `, context);

  window.webContents.mainFrame = { url: pathToFileURL(window.file).href };
  const event = { sender: window.webContents, senderFrame: window.webContents.mainFrame };
  const invoke = (name, ...args) => channels.get('overlay:' + name)(event, ...args);
  const rpgMap = { width: 8, height: 8, cells: Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => x === 0 || y === 0 || x === 7 || y === 7 ? '#' : '.')),
    start: { x: 1, y: 1 }, exit: { x: 6, y: 6 } };
  rpgMap.cells[6][6] = '>';
  const rpgFloor = { id: 'floor-1', seed: 42, map: rpgMap, enemies: [], items: [], discovered: [] };
  const rpgSession = { schemaVersion: 1, contentVersion: 1, sessionId: 'descend-test', seed: 42, rngState: 42, itemCounter: 0, turn: 0, activeFloor: 0,
    floors: [rpgFloor, structuredClone(rpgFloor), structuredClone(rpgFloor)], town: { id: 'town', seed: 42, map: rpgMap, actors: [], enemies: [], items: [], discovered: [] },
    location: 'town', lastRunResult: null, commandLog: [], player: { x: 1, y: 1, hp: 100, maxHp: 100, mana: 40, maxMana: 40,
      level: 1, xp: 0, attributes: { str: 10, dex: 10, int: 10, vit: 10 }, gold: 10, inventory: [], equipment: {}, cooldowns: {}, effects: [], recoverable: [],
      perkPoints: 0, attributePoints: 0, perks: {} }, quest: { id: 'test-quest', active: false, completed: false }, status: 'town', log: ['test'] };
  const rpgSaveId = '9ca8403f-e475-4d0c-95fb-60b6daea8c9b';
  assert.deepEqual(await invoke('rpg-save-put', { id: rpgSaveId, label: 'IPC smoke', session: rpgSession }, 0), { ok: true, revision: 1 });
  assert.equal((await invoke('rpg-save-get', rpgSaveId)).save.session.seed, 42);
  assert.equal((await invoke('rpg-saves-list')).saves[0].label, 'IPC smoke');
  assert.deepEqual(await invoke('rpg-save-put', { id: rpgSaveId, label: 'Stale', session: rpgSession }, 0), { ok: false, conflict: true, revision: 1 });
  const storedRpgSaves = JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).rpgSaves;
  assert.equal(storedRpgSaves.version, 1, 'RPG saves persist separately from widget layout settings');
  assert.throws(() => channels.get('overlay:rpg-save-get')({ sender: {}, senderFrame: { url: 'https://example.com' } }, rpgSaveId), /Untrusted overlay request/);
  assert.deepEqual(await invoke('rpg-save-remove', rpgSaveId, 1), { ok: true, revision: 2 });
  console.log('RPG save IPC validates sessions, writes atomically into its settings record, rejects stale revisions, and refuses untrusted frames.');
  const initialFolder = await invoke('files-initial');
  assert.equal(initialFolder.name, settingsDir.split(/[\\/]/).at(-1));
  assert.equal((await invoke('files-list', initialFolder.key, [])).some(row => row.name === 'test video.mp4'), true);
  const fileBrowserSettings = JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).fileBrowser;
  assert.equal(fileBrowserSettings.lastFolderPath, settingsDir);
  assert.equal(JSON.stringify(fileBrowserSettings).includes(initialFolder.key), false, 'ephemeral access key is not persisted');
  const chosenFolder = await invoke('files-choose');
  assert.equal(fileBrowserDialogOptions.defaultPath, settingsDir);
  assert.equal(fileBrowserDialogOptions.properties.includes('openDirectory'), true);
  assert.notEqual(chosenFolder.key, initialFolder.key, 'each granted root gets a fresh key');
  console.log('File Browser restores its canonical folder and persists no access key.');
  const neonControl = await invoke('monster-neon-set', { power: true, color: { hue: 30, saturation: 90 } });
  assert.equal(neonControl.accepted, true);
  assert.deepEqual(requestedUrls.filter(({ url }) => url.includes('/razer/chromasdk')).map(({ url }) => url), [
    'http://localhost:54235/razer/chromasdk',
    'http://localhost:54235/razer/chromasdk/session/qa/chromalink',
  ]);
  console.log('Monster Neon IPC reaches only its isolated ChromaLink bridge.');
  chromaUnavailable = true;
  const neonRequestCount = requestedUrls.filter(({ url }) => url.includes('/razer/chromasdk')).length;
  const neonOffline = await invoke('monster-neon-set', { color: { hue: 50, saturation: 70 } });
  assert.match(neonOffline.error, /Could not reach Razer Chroma/);
  const requestCountAfterFailure = requestedUrls.filter(({ url }) => url.includes('/razer/chromasdk')).length;
  const neonOfflineBackoff = await invoke('monster-neon-set', { color: { hue: 100, saturation: 85 } });
  assert.match(neonOfflineBackoff.error, /Could not reach Razer Chroma/);
  assert.equal(requestedUrls.filter(({ url }) => url.includes('/razer/chromasdk')).length, requestCountAfterFailure);
  assert.equal(requestCountAfterFailure, neonRequestCount + 1, 'Chroma failure resolves as structured IPC data and subsequent drag previews use backoff');
  console.log('Unavailable Chroma returns structured widget errors without Electron IPC rejection spam or retry storms.');
  requestedUrls.length = 0;
  const windowName = invoke('prepare-widget-popout', { title: 'Notes', width: 360, height: 280 });
  assert.equal(window.windowOpenHandler({ url: 'https://example.com', frameName: windowName }).action, 'deny');
  const popout = window.windowOpenHandler({ url: 'about:blank', frameName: windowName });
  assert.equal(popout.action, 'allow');
  assert.equal(popout.overrideBrowserWindowOptions.alwaysOnTop, true);
  assert.equal(popout.overrideBrowserWindowOptions.minimizable, true);
  assert.equal(popout.overrideBrowserWindowOptions.title, 'Notes');
  assert.equal(popout.overrideBrowserWindowOptions.minWidth, 112);
  assert.equal(popout.overrideBrowserWindowOptions.minHeight, 72);
  assert.equal('maxWidth' in popout.overrideBrowserWindowOptions, false);
  assert.equal('maxHeight' in popout.overrideBrowserWindowOptions, false);
  assert.equal(window.windowOpenHandler({ url: 'about:blank', frameName: windowName }).action, 'deny');
  const tinyPopoutName = invoke('prepare-widget-popout', { title: 'Tiny', width: 50, height: 30 });
  const tinyPopout = window.windowOpenHandler({ url: 'about:blank', frameName: tinyPopoutName });
  assert.equal(tinyPopout.overrideBrowserWindowOptions.width, 112);
  assert.equal(tinyPopout.overrideBrowserWindowOptions.height, 72);
  const largePopoutName = invoke('prepare-widget-popout', { title: 'Large', width: 1800, height: 1200 });
  const largePopout = window.windowOpenHandler({ url: 'about:blank', frameName: largePopoutName });
  assert.equal(largePopout.overrideBrowserWindowOptions.width, 1800);
  assert.equal(largePopout.overrideBrowserWindowOptions.height, 1200);
  assert.throws(() => channels.get('overlay:get-hotkey')({
    sender: window.webContents,
    senderFrame: { url: new URL('https://example.com').href },
  }), /Untrusted/);
  const point = invoke('pointer-position');
  assert.equal(point.x, 60);
  assert.equal(point.y, 710);
  cursor = { x: 1439, y: 700 };
  assert.equal(invoke('pointer-position'), null);
  cursor = { x: 1500, y: 700 };
  window.focused = false;
  const unfocusedPoint = invoke('pointer-position');
  assert.equal(unfocusedPoint.x, 60);
  assert.equal(unfocusedPoint.y, 710);
  invoke('hide');
  assert.equal(invoke('pointer-position'), null);
  shortcuts.get('Shift+Tab')();
  const firstVitals = await invoke('widget-data', 'systemVitals');
  assert.equal(firstVitals.cpu, null);
  assert.equal(firstVitals.memory, 25);
  assert.equal(firstVitals.uptime, 7380);
  clockOffset = 1100;
  cpuIdle += 70;
  cpuUser += 30;
  const sampledVitals = await invoke('widget-data', 'systemVitals');
  assert.equal(sampledVitals.cpu, 30);
  clockOffset = 0;
  console.log('Main process mapped and scoped native mouse coordinates and sampled host CPU, memory, and uptime.');
  assert.equal(invoke('get-hotkey'), 'Shift+Tab');
  assert.equal(invoke('set-hotkey', 'Alt+Blocked').ok, false);
  assert.equal(invoke('get-hotkey'), 'Shift+Tab');
  assert.equal(invoke('set-hotkey', 'Control+F8').ok, true);
  assert.equal(shortcuts.has('Shift+Tab'), false);
  assert.equal(shortcuts.has('Control+F8'), true);
  assert.equal(JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).shortcut, 'Control+F8');
  console.log('Main process registered, toggled, and persisted shortcuts with failed-change recovery.');

  const picked = await invoke('pick-media');
  assert.equal(picked.name, 'test video.mp4');
  assert.equal(picked.kind, 'video');
  const video = await mediaHandler(new Request(picked.url, { headers: { Range: 'bytes=2-5' } }));
  assert.equal(video.status, 206);
  assert.equal(video.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await video.text(), '2345');
  const beyondEof = await mediaHandler(new Request(picked.url, { headers: { Range: 'bytes=100-200' } }));
  assert.equal(beyondEof.status, 416);
  const unknown = await mediaHandler(new Request('overlay-media://background/00000000-0000-0000-0000-000000000000/test.mp4'));
  assert.equal(unknown.status, 404);
  console.log('Selected video streamed over the scoped protocol with correct byte ranges.');

  await assert.rejects(invoke('widget-data', 'weather', { latitude: 123, longitude: 0 }), /Invalid weather coordinates/);
  const [first, second] = await Promise.all([
    invoke('widget-data', 'weather', { latitude: 45.84, longitude: -119.7 }),
    invoke('widget-data', 'weather', { latitude: 45.84, longitude: -119.7 }),
  ]);
  assert.equal(requestedUrls.length, 1);
  assert.ok(requestedUrls[0].url.startsWith(apiOrigin + '?'));
  assert.equal(new URL(requestedUrls[0].url).searchParams.get('temperature_unit'), 'fahrenheit');
  assert.equal(first.current.temperature_2m, 73);
  assert.equal(first, second);
  clockOffset = 120001;
  chromiumOnline = false;
  directOnline = false;
  const offline = await invoke('widget-data', 'weather', { latitude: 45.84, longitude: -119.7 });
  assert.equal(offline.current.temperature_2m, 73);
  assert.equal(offline._stale, true);
  assert.ok(Number.isFinite(offline._fetchedAt));
  assert.deepEqual(requestedUrls.slice(1).map(call => call.transport), ['Chromium', 'Chromium', 'direct']);

  directOnline = true;
  weatherTemperature = 75;
  const recovered = await invoke('widget-data', 'weather', { latitude: 45.84, longitude: -119.7 });
  assert.equal(recovered.current.temperature_2m, 75);
  assert.equal(recovered._stale, undefined);
  assert.equal(requestedUrls.at(-1).transport, 'direct');
  directOnline = false;
  await assert.rejects(invoke('widget-data', 'weather', { latitude: 50, longitude: -120 }), /Could not reach Open-Meteo/);
  const weatherCache = JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).weather;
  assert.equal(weatherCache['45.84,-119.7'].data.current.temperature_2m, 75);

  const steam = await invoke('widget-data', 'steamNews');
  assert.equal(steam[0].title, 'QA Steam headline');
  assert.equal(steam[0].source, 'SteamDB');
  assert.equal(steam[0].summary, 'Featured Steam update');
  assert.equal(steam[0].url, 'https://store.steampowered.com/news/externalpost/steamdb/qa/');
  assert.ok(requestedUrls.some(({ url }) => String(url).includes('/feeds/news/collection/featured/')));
  const steamMostPlayed = await invoke('widget-data', 'steamMostPlayed');
  assert.equal(steamMostPlayed.games[0].playerCount, 12345);
  const steamPlayerCount = await invoke('widget-data', 'steamPlayerCount', { appId: 440 });
  assert.equal(steamPlayerCount.playerCount, 4321);
  assert.equal(steamPlayerCount.history.length, 1);
  assert.deepEqual((await invoke('widget-data', 'steamPlayerHistory', { appId: 440 })).history, steamPlayerCount.history);
  const savedPlayerHistory = JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).steamPlayerHistory;
  assert.equal(savedPlayerHistory.games['440'][0][1], 4321, 'only the local hourly player sample is persisted');
  const steamStore = await invoke('widget-data', 'steamStore');
  assert.equal(steamStore.releases[0].name, 'QA New Release');
  assert.equal(steamStore.popular[0].name, 'QA Popular Game');
  assert.equal(steamStore.discounts[0].discount, 65);
  assert.equal(steamStore.discounts[0].steamDbUrl, 'https://steamdb.info/app/300/');
  await assert.rejects(invoke('widget-data', 'ggDealsPrices', { appIds: ['440'] }), /GG\.deals API key/);
  await invoke('gg-deals-key-set', 'qa-session-key');
  assert.deepEqual(await invoke('gg-deals-config'), { configured: true, persistent: false });
  const prices = await invoke('widget-data', 'ggDealsPrices', { appIds: ['440'], region: 'us' });
  assert.equal(prices[0].currentRetail, 4.99);
  assert.equal(prices[0].url, 'https://gg.deals/game/qa-steam-game/?ref=qa');
  const pricesRequest = new URL(requestedUrls.at(-1).url);
  assert.equal(pricesRequest.origin, 'https://api.gg.deals');
  assert.equal(pricesRequest.searchParams.get('key'), 'qa-session-key');
  const bundles = await invoke('widget-data', 'ggDealsBundles', { appIds: ['440'], region: 'us' });
  assert.deepEqual(bundles, []);
  const savedDeals = JSON.parse(await readFile(join(settingsDir, 'overlay-settings.json'), 'utf8')).ggDeals;
  assert.equal(JSON.stringify(savedDeals || {}).includes('qa-session-key'), false);

  await invoke('local-services-set', { id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' });
  const rejectedCredential = await invoke('widget-data', 'jellyfin');
  assert.equal(rejectedCredential.localServiceError, 'Jellyfin rejected the credential or its permissions.',
    'local authentication failures return structured IPC data instead of rejecting the handler');
  assert.deepEqual(Object.keys(rejectedCredential), ['localServiceError']);
  localServiceNetworkFailure = true;
  const unavailableService = await invoke('widget-data', 'jellyfin', { refresh: true });
  assert.match(unavailableService.localServiceError, /Jellyfin did not respond at 192\.168\.1\.20:8096/,
    'network failures preserve their distinct actionable message in structured IPC data');
  assert.equal(typeof unavailableService.localServiceError, 'string');
  console.log('Local-service HTTP authentication and network failures returned structured IPC errors without handler rejection.');

  await invoke('local-services-set', { id: 'radarr', port: 7878, secret: 'radarr-key' });
  const mergedCalendar = await invoke('widget-data', 'calendar', { range: { start: '2026-11-01', end: '2026-12-01' } });
  assert.equal(mergedCalendar.sources.google, 'not-configured');
  assert.equal(mergedCalendar.sources.radarr, 'ready');
  assert.equal(mergedCalendar.events.some(event => event.source === 'radarr' && event.title === 'QA upcoming movie'), true,
    'Radarr events appear in the main Calendar even when Google Calendar is disconnected');
  assert.ok(requestedUrls.some(({ url }) => String(url).includes('/api/v3/calendar?start=2026-11-01&end=2026-12-01')),
    'the main Calendar requests the displayed month from Radarr');

  assert.throws(() => invoke('open-story', 'javascript:alert(1)'), /Invalid Hacker News story ID/);
  invoke('open-story', 123);
  assert.deepEqual(openedStories, ['https://news.ycombinator.com/item?id=123']);
  await assert.rejects(invoke('open-link', 'javascript:alert(1)'), /valid HTTPS link/);
  await invoke('open-link', 'https://example.com/');
  assert.equal(openedStories.at(-1), 'https://example.com/');
  assert.equal(window.visible, false);
  const previousRoomStatus = vm.runInContext('lifxRoom.status', context);
  context.qaPreviousRoomStatus = previousRoomStatus;
  vm.runInContext(`
    activeRoomFixtureIds = new Set(['000000000001']);
    lifxRoom.status = () => ({ roomId: 'qa-room', mode: 'breathe' });
  `, context);
  const roomStatus = await invoke('lifx-room-status');
  assert.deepEqual(Array.from(roomStatus.fixtureIds), ['000000000001']);
  const roomLock = await invoke('lifx-preview-color', { id: '000000000001', color: { hue: 210, saturation: 80 } });
  assert.equal(roomLock.blocked, true);
  assert.match(roomLock.message, /Room Studio is controlling this light/);
  vm.runInContext('lifxRoom.status = qaPreviousRoomStatus; activeRoomFixtureIds.clear()', context);
  await assert.rejects(invoke('lifx-preview-color', { id: 'bad', color: { hue: 210, saturation: 80 } }),
    /Select a discovered LIFX light/);
  console.log('LIFX preview IPC blocks Room-owned fixtures and rejects invalid device IDs.');
  vm.runInContext(`
    globalThis.qaGpuRoomStops = 0;
    globalThis.qaGpuCaptureStops = 0;
    lifxRoom.stop = () => qaGpuRoomStops++;
    screenCapture.stop = () => qaGpuCaptureStops++;
  `, context);
  context.console = { ...console, error() {} };
  electron.app.emit('child-process-gone', {}, { type: 'Utility', reason: 'clean-exit', exitCode: 0 });
  assert.equal(vm.runInContext('qaGpuRoomStops + qaGpuCaptureStops', context), 0);
  for (let index = 0; index < 51; index++) {
    electron.app.emit('child-process-gone', {}, { type: 'GPU', reason: 'qa-gpu-' + index, exitCode: index });
  }
  assert.equal(vm.runInContext('qaGpuRoomStops', context), 51);
  assert.equal(vm.runInContext('qaGpuCaptureStops', context), 51);
  const captureFailures = JSON.parse(await readFile(join(settingsDir, 'capture-errors.json'), 'utf8'));
  assert.equal(captureFailures.length, 50);
  assert.equal(captureFailures[0].reason, 'qa-gpu-1');
  assert.equal(captureFailures.at(-1).reason, 'qa-gpu-50');
  assert.equal(captureFailures.at(-1).type, 'gpu-process');
  electron.app.emit('before-quit');
  assert.equal(trays[0].destroyCalls, 1);
  electron.app.emit('will-quit');
  assert.equal(trays[0].destroyCalls, 1);
  console.log('Main process checked Fahrenheit, cached weather, offline fallback, recovery, Steam news, and HTTPS links.');
} finally {
  await rm(settingsDir, { recursive: true, force: true });
}
