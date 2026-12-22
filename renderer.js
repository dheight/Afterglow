'use strict';

const $ = (id) => document.getElementById(id);
const api = window.overlayAPI;
const extras = window.AfterglowExtras;
const groups = window.AfterglowGroups;
const effects = window.AfterglowEffects;
const widgetCatalog = window.AfterglowWidgetCatalog;
const storageKey = 'glass-overlay.v1';
const workspace = $('workspace');
const scene = $('canvas-scene');
const themes = {
  spectrum: 'Spectrum', nord: 'Nord', dracula: 'Dracula', cyberpunk: 'Cyberpunk', everforest: 'Everforest',
  aqua: 'Aqua', synthwave: 'Synthwave', forest: 'Forest', mountain: 'Mountain',
  desert: 'Desert', cyber: 'Cyber', music: 'Music', holiday: 'Holiday',
  'sleep-token': 'Sleep Token', 'rise-against': 'Rise Against', slipknot: 'Slipknot',
  'poison-the-well': 'Poison the Well', 'alice-in-chains': 'Alice in Chains',
  'nothing-more': 'Nothing More', cky: 'CKY', metallica: 'Metallica', 'iron-maiden': 'Iron Maiden',
  korn: 'Korn', deftones: 'Deftones', tool: 'Tool', gojira: 'Gojira', mastodon: 'Mastodon',
  'foo-fighters': 'Foo Fighters', muse: 'Muse', radiohead: 'Radiohead', nirvana: 'Nirvana',
  soundgarden: 'Soundgarden', 'pearl-jam': 'Pearl Jam',
  'avatar-fire': 'Fire Nation', 'avatar-water': 'Water Tribe',
  'avatar-earth': 'Earth Kingdom', 'avatar-air': 'Air Nomads',
};
const themeGroups = {
  Classic: ['spectrum', 'nord', 'dracula', 'cyberpunk', 'everforest', 'aqua', 'synthwave', 'forest', 'mountain', 'desert', 'cyber', 'music', 'holiday'],
  'Music & bands': ['sleep-token', 'rise-against', 'slipknot', 'poison-the-well', 'alice-in-chains', 'nothing-more', 'cky',
    'metallica', 'iron-maiden', 'korn', 'deftones', 'tool', 'gojira', 'mastodon', 'foo-fighters', 'muse', 'radiohead',
    'nirvana', 'soundgarden', 'pearl-jam'],
  'Avatar: The Last Airbender': ['avatar-fire', 'avatar-water', 'avatar-earth', 'avatar-air'],
};
const registry = {
  weather: { title: 'Weather', icon: '☀', caption: 'Local conditions and daylight', width: 300, height: 372 },
  clock: { title: 'Clock', icon: '◷', caption: 'Local time and date', width: 290, height: 167 },
  notes: { title: 'Notes', icon: '▤', caption: 'Save a note on this layout', width: 290, height: 200 },
  news: { title: 'Hacker News', icon: '≡', caption: 'Top community stories', width: 320, height: 290 },
  crypto: { title: 'Crypto Markets', icon: '◇', caption: 'Market ranks, movers and price charts', width: 355, height: 345 },
  ...extras?.registry,
};
const boardman = { name: 'Boardman, OR', latitude: 45.8399, longitude: -119.7006 };
const cards = new Map();
const poppedWidgets = new Map();
let overlayVisible = !api?.onOverlayVisibility && !document.hidden;
const uid = () => crypto.randomUUID();
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
const titleHeight = 40;
const revealDelay = 2000;
const widgetGridSize = 16;
const minWidgetWidth = 112;
const minWidgetHeight = 72;
const regionGap = 220;
const minRegionWidth = 960;
const minRegionHeight = 640;
const refreshInterval = 5 * 60 * 1000;
let gesture;
let layer = 10;
let layoutAction = 'add';
let layoutToRename;
let shortcut = 'Shift+Tab';
let backdropKey = '';
let pointerPosition;
let cameraSaveTimer;
let canvasFocus = 'layout';
let backquoteHeld = false;
let privateMode = false;
let focusedWidgetId;
let roomContent;
let roomParking;
let roomContentReady = false;
const camera = window.createAfterglowCanvas(workspace, scene, $('canvas-reset'), () => {
  if (!gesture) return;
  if (gesture.mode !== 'tab') {
    Object.assign(gesture.widget, gesture.saved);
    applyGeometry(gesture.card, gesture.widget);
  }
  gesture.changed = false;
  finishGesture();
}, persistCamera);

function createWidget(type, index) {
  const definition = registry[type];
  return {
    id: uid(), type, x: 24 + index * 30, y: 24 + index * 28,
    width: definition.width, height: definition.height,
    titleHidden: false, locked: false, minimized: false, zoom: 1, opacity: 100, note: '', location: { ...boardman },
  };
}

function createRpgAdventureLayout(saveId, { projected = false } = {}) {
  const name = projected ? 'Adventure 3D' : 'Adventure';
  if (projected) {
    const view = workspace.getBoundingClientRect();
    const width = Math.max(1180, Math.round(view.width - 32));
    const height = Math.max(740, Math.round(view.height - 32));
    const gap = Math.max(14, Math.round(width * .017));
    const left = Math.round(width * .244), right = Math.round(width * .198), center = width - left - right - gap * 2;
    const quests = Math.round(height * .46), character = Math.round(height * .58);
    const positions = {
      'descend-quests': [0, 0, left, quests],
      'descend-log': [0, quests + gap, left, height - quests - gap],
      'descend-world': [left + gap, 0, center, height],
      'descend-character': [left + gap * 2 + center, 0, right, character],
      'descend-inventory': [left + gap * 2 + center, character + gap, right, height - character - gap],
    };
    let tabName = name;
    const names = new Set(state.layouts.map(layout => layout.name.toLowerCase()));
    for (let suffix = 2; names.has(tabName.toLowerCase()); suffix += 1) tabName = `${name} ${suffix}`;
    const entry = { id: widgetCatalog.freshLayoutId(state.layouts, uid), name: tabName, widgets: [] };
    entry.region = availableLayoutRegion(entry);
    for (const [index, [type, [x, y, width, height]]] of Object.entries(positions).entries()) {
      const widget = createWidget(type, index);
      Object.assign(widget, { x, y, width, height, titleHidden: true, extra: { saveId, projected: true } });
      entry.widgets.push(widget);
    }
    refreshRegionBounds(entry);
    state.layouts.push(entry);
    activateLayout(entry.id);
    return;
  }
  let entry = state.layouts.find((layout) => layout.name.toLowerCase() === name.toLowerCase());
  if (!entry) {
    const view = workspace.getBoundingClientRect();
    const viewTopLeft = camera.toWorld(view.left + 12, view.top + 12), viewBottomRight = camera.toWorld(view.right - 12, view.bottom - 12);
    const viewWidth = Math.max(1180, viewBottomRight.x - viewTopLeft.x), viewHeight = Math.max(760, viewBottomRight.y - viewTopLeft.y);
    const gap = 12, worldWidth = Math.round(viewWidth * .57), characterWidth = Math.round(viewWidth * .19), inventoryWidth = Math.round(viewWidth * .19);
    const sideX = worldWidth + gap, inventoryX = sideX + characterWidth + gap, upperHeight = Math.round(viewHeight * .69);
    const positions = {
      'descend-world': [0, 0, worldWidth, upperHeight],
      'descend-character': [sideX, 0, characterWidth, Math.round(upperHeight * .56)],
      'descend-quests': [sideX, Math.round(upperHeight * .56) + gap, characterWidth, upperHeight - Math.round(upperHeight * .56) - gap],
      'descend-inventory': [inventoryX, 0, inventoryWidth, upperHeight],
      'descend-log': [0, upperHeight + gap, Math.round(viewWidth * .77), Math.max(150, viewHeight - upperHeight - gap)],
    };
    entry = { id: widgetCatalog.freshLayoutId(state.layouts, uid), name, widgets: [] };
    entry.region = availableLayoutRegion(entry);
    for (const [index, [type, [x, y, width, height]]] of Object.entries(positions).entries()) {
      const widget = createWidget(type, index);
      widget.x = x; widget.y = y; widget.width = width; widget.height = height;
      widget.extra = { saveId };
      entry.widgets.push(widget);
    }
    refreshRegionBounds(entry);
    state.layouts.push(entry);
  } else {
    for (const widget of entry.widgets) {
      if (!['descend-world', 'descend-character', 'descend-quests', 'descend-inventory', 'descend-log'].includes(widget.type)) continue;
      const preferences = widget.extra ??= {};
      preferences.saveId = saveId;
    }
  }
  save();
  activateLayout(entry.id);
  report(`${name} layout ready`);
}

function defaultState() {
  const initial = { id: 'default', name: 'Main', region: { x: 0, y: 0 }, widgets: ['weather', 'clock', 'notes'].map(createWidget) };
  initial.widgets[1].x = 342;
  initial.widgets[1].y = 24;
  initial.widgets[2].x = 342;
  initial.widgets[2].y = 207;
  refreshRegionBounds(initial);
  return {
    layouts: [initial], active: initial.id, canvasView: { x: 0, y: 0, scale: 1 }, theme: 'spectrum',
    themeFavorites: [],
    themeRotation: { enabled: false, mode: 'ordered', intervalMinutes: 30, fadeSeconds: 6, selected: [] },
    hiddenWidgetTypes: [],
    lifxRoom: { id: uid(), type: 'lifx-room', extra: {} },
    background: { type: 'theme', color: '#111825', opacity: 72, media: null },
    widgetAppearance: { padding: 6, glow: 15, material: 'tinted', motion: 'full', effectsEnabled: true, snapToGrid: true },
  };
}

function savedView(view) {
  return {
    x: Number.isFinite(view?.x) ? view.x : 0,
    y: Number.isFinite(view?.y) ? view.y : 0,
    scale: Number.isFinite(view?.scale) ? clamp(view.scale, .015625, 64) : 1,
  };
}

function layoutLocalBounds(entry) {
  return widgetCatalog.layoutLocalBounds(entry?.widgets, { minWidth: minRegionWidth, minHeight: minRegionHeight,
    minWidgetWidth, minWidgetHeight });
}

function regionBounds(entry) {
  if (!entry) return undefined;
  const origin = entry.region ?? { x: 0, y: 0 };
  const saved = origin.bounds;
  const local = saved && Number.isFinite(saved.left) && Number.isFinite(saved.top) && Number.isFinite(saved.right) && Number.isFinite(saved.bottom)
    ? { ...saved, width: saved.right - saved.left, height: saved.bottom - saved.top } : layoutLocalBounds(entry);
  return { x: origin.x + local.left, y: origin.y + local.top, width: local.width, height: local.height,
    right: origin.x + local.right, bottom: origin.y + local.bottom };
}

function refreshRegionBounds(entry) {
  if (!entry) return;
  entry.region ??= { x: 0, y: 0 };
  const { left, top, right, bottom } = layoutLocalBounds(entry);
  entry.region.bounds = { left, top, right, bottom };
}

function assignLayoutRegions(layouts, activeId) {
  const ordered = [layouts.find((entry) => entry.id === activeId), ...layouts.filter((entry) => entry.id !== activeId)].filter(Boolean);
  const missing = ordered.filter((entry) => !entry.region);
  if (!missing.length) {
    for (const entry of ordered) if (!entry.region.bounds) refreshRegionBounds(entry);
    return;
  }
  if (missing.length === ordered.length) {
    const width = Math.max(...ordered.map((entry) => layoutLocalBounds(entry).width));
    const height = Math.max(...ordered.map((entry) => layoutLocalBounds(entry).height));
    ordered.forEach((entry, index) => {
      if (index === 0) entry.region = { x: 0, y: 0 };
      else {
        const column = index % 2;
        const row = Math.floor(index / 2);
        const bounds = layoutLocalBounds(entry);
        entry.region = { x: column * (width + regionGap) - bounds.left,
          y: row * (height + regionGap) - bounds.top };
      }
      refreshRegionBounds(entry);
    });
    return;
  }
  let right = Math.max(0, ...ordered.filter((entry) => entry.region).map((entry) => regionBounds(entry).right));
  for (const entry of missing) {
    const local = layoutLocalBounds(entry);
    entry.region = { x: right + regionGap - local.left, y: -local.top };
    refreshRegionBounds(entry);
    right = regionBounds(entry).right;
  }
}

function ensureLayoutRegion(entry) {
  if (!entry) return undefined;
  if (!Number.isFinite(entry.region?.x) || !Number.isFinite(entry.region?.y)) entry.region = undefined;
  assignLayoutRegions(state.layouts, entry.id);
  if (!Number.isFinite(entry.region?.x) || !Number.isFinite(entry.region?.y)) {
    entry.region = { x: 0, y: 0 };
    refreshRegionBounds(entry);
  }
  return entry.region;
}

function layoutsBounds(entries = state.layouts) {
  const bounds = entries.map(regionBounds).filter(Boolean);
  if (!bounds.length) return undefined;
  const left = Math.min(...bounds.map((value) => value.x));
  const top = Math.min(...bounds.map((value) => value.y));
  const right = Math.max(...bounds.map((value) => value.right));
  const bottom = Math.max(...bounds.map((value) => value.bottom));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function availableLayoutRegion(entry) {
  const local = layoutLocalBounds(entry);
  const occupied = state.layouts.map(regionBounds).filter(Boolean);
  const right = Math.max(0, ...occupied.map((bounds) => bounds.right));
  const top = Math.min(0, ...occupied.map((bounds) => bounds.y));
  const stepX = local.width + regionGap;
  const stepY = local.height + regionGap;
  for (let row = 0; row <= occupied.length; row += 1) {
    for (let column = 0; column <= occupied.length; column += 1) {
      const x = right + regionGap + column * stepX - local.left;
      const y = top + row * stepY - local.top;
      const candidate = { x: x + local.left, y: y + local.top, right: x + local.right, bottom: y + local.bottom };
      if (!occupied.some((bounds) => candidate.x < bounds.right && candidate.right > bounds.x &&
        candidate.y < bounds.bottom && candidate.bottom > bounds.y)) return { x, y };
    }
  }
  return { x: right + regionGap - local.left, y: -local.top };
}

function layoutAtWorldPoint(point) {
  if (!point) return undefined;
  const contains = (entry) => {
    const bounds = regionBounds(entry);
    return bounds && point.x >= bounds.x && point.x <= bounds.right && point.y >= bounds.y && point.y <= bounds.bottom;
  };
  const active = layout();
  if (contains(active)) return active;
  return [...state.layouts].reverse().find(contains);
}

function ownerLayout(widget) {
  return state.layouts.find((entry) => entry.widgets.includes(widget)) ?? layout();
}

function worldGeometry(widget, current = layout()) {
  const origin = current?.region ?? { x: 0, y: 0 };
  return { x: origin.x + widget.x, y: origin.y + widget.y,
    width: Math.max(minWidgetWidth, widget.width),
    height: widget.minimized ? titleHeight : Math.max(minWidgetHeight, widget.height) };
}

function setWidgetWorldPosition(widget, worldX, worldY, current = layout()) {
  const origin = current?.region ?? { x: 0, y: 0 };
  widget.x = worldX - origin.x;
  widget.y = worldY - origin.y;
}

function savedClosedWidgets(layout) {
  const legacy = Object.entries(layout.widgetConfigs ?? {})
    .filter(([type, extra]) => Object.hasOwn(registry, type) && extra && typeof extra === 'object')
    .map(([type, extra]) => [type, { type, extra }]);
  const current = Object.entries(layout.closedWidgets ?? {})
    .filter(([type, settings]) => Object.hasOwn(registry, type) && settings?.type === type);
  return Object.fromEntries([...legacy, ...current]);
}

function load() {
  const defaults = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!Array.isArray(saved?.layouts) || saved.layouts.length === 0) return defaults;
    const layouts = widgetCatalog.uniqueWidgetIds(widgetCatalog.uniqueLayoutIds(saved.layouts
      .filter((layout) => typeof layout.id === 'string' && typeof layout.name === 'string' && Array.isArray(layout.widgets))
      .map((layout) => ({
        id: layout.id,
        name: layout.name,
        groups: layout.groups,
        // Older saves do not identify whether the view was captured from the
        // overview or from this layout. Discard those ambiguous frames once;
        // otherwise an overview zoom can be restored as a tiny layout view.
        view: layout.view?.mode === 'layout' && typeof layout.view === 'object'
          ? { ...savedView(layout.view), relative: layout.view.relative === true, mode: 'layout' } : undefined,
        region: layout.region && Number.isFinite(layout.region.x) && Number.isFinite(layout.region.y)
          ? { x: layout.region.x, y: layout.region.y,
            bounds: layout.region.bounds && ['left','top','right','bottom'].every((key) => Number.isFinite(layout.region.bounds[key]))
              ? { ...layout.region.bounds } : undefined } : undefined,
        closedWidgets: savedClosedWidgets(layout),
        widgets: layout.widgets.filter((widget) => Object.hasOwn(registry, widget.type) && typeof widget.id === 'string')
          .map((widget) => ({ ...createWidget(widget.type, 0), ...widget })),
      })), uid), uid);
    if (layouts.length === 0) return defaults;
    const active = layouts.find((layout) => layout.id === saved.active) || layouts[0];
    assignLayoutRegions(layouts, active.id);
    const rooms = [active, ...layouts.filter((layout) => layout !== active)].flatMap((layout) =>
      [...layout.widgets.filter((widget) => widget.type === 'lifx-room'), layout.closedWidgets['lifx-room']]);
    const room = saved.lifxRoom ?? rooms.find((widget) => widget?.extra) ?? rooms.find(Boolean);
    return {
      layouts,
      active: active.id,
      canvasView: saved.canvasView ? savedView(saved.canvasView) : { x: 0, y: 0, scale: 1 },
      lifxRoom: {
        id: typeof room?.id === 'string' ? room.id : defaults.lifxRoom.id,
        type: 'lifx-room',
        extra: room?.extra && typeof room.extra === 'object' ? room.extra : {},
      },
      theme: Object.hasOwn(themes, saved.theme) ? saved.theme : 'nord',
      themeFavorites: Array.isArray(saved.themeFavorites)
        ? [...new Set(saved.themeFavorites.filter((id) => Object.hasOwn(themes, id)))] : [],
      themeRotation: {
        enabled: saved.themeRotation?.enabled === true,
        mode: saved.themeRotation?.mode === 'shuffle' ? 'shuffle' : 'ordered',
        intervalMinutes: clamp(Number(saved.themeRotation?.intervalMinutes) || 30, 1, 180),
        fadeSeconds: clamp(Number(saved.themeRotation?.fadeSeconds) || 6, 2, 12),
        selected: Array.isArray(saved.themeRotation?.selected)
          ? [...new Set(saved.themeRotation.selected.filter((id) => Object.hasOwn(themes, id)))] : [],
      },
      hiddenWidgetTypes: Array.isArray(saved.hiddenWidgetTypes)
        ? [...new Set(saved.hiddenWidgetTypes.filter((type) => Object.hasOwn(registry, type)))] : [],
      background: { ...defaults.background, ...saved.background },
      widgetAppearance: { ...defaults.widgetAppearance, ...saved.widgetAppearance,
        effectsEnabled: saved.widgetAppearance?.effectsEnabled ?? (saved.widgetAppearance?.motion !== 'off'),
        motion: saved.widgetAppearance?.motion === 'soft' ? 'soft' : 'full' },
    };
  } catch {
    return defaults;
  }
}

const state = load();
let canvasMouseIgnored = false;
let canvasMouseRoutingReady = false;
let canvasPointer = null;
const themeColorProperties = ['--accent', '--ink', '--muted', '--ground', '--surface', '--shade', '--line', '--tint'];
const themeTransitionTimers = new Set();
const themeArtworkCache = new Map();
const themeBandArtists = {
  'sleep-token': 'Sleep Token', 'rise-against': 'Rise Against', slipknot: 'Slipknot',
  'poison-the-well': 'Poison the Well', 'alice-in-chains': 'Alice in Chains',
  'nothing-more': 'Nothing More', cky: 'CKY', metallica: 'Metallica', 'iron-maiden': 'Iron Maiden',
  korn: 'Korn', deftones: 'Deftones', tool: 'Tool', gojira: 'Gojira', mastodon: 'Mastodon',
  'foo-fighters': 'Foo Fighters', muse: 'Muse', radiohead: 'Radiohead', nirvana: 'Nirvana',
  soundgarden: 'Soundgarden', 'pearl-jam': 'Pearl Jam',
};
let lastThemeAppliedAt = Date.now();

function isInteractiveCanvasTarget(target) {
  return Boolean(target?.closest?.('.overlay-bar,.widget,.layout-region,#widget-menu,.popout,dialog[open],#empty button,button,input,select,textarea,a,[role="button"],[tabindex]:not([tabindex="-1"])'));
}

function syncCanvasMouseRouting() {
  const transparent = Number(state.background.opacity) <= 0;
  const element = canvasPointer
    ? document.elementFromPoint(canvasPointer.x, canvasPointer.y)
    : document.activeElement;
  const shouldIgnore = transparent && !canvasPointer?.buttons && !isInteractiveCanvasTarget(element);
  if (canvasMouseRoutingReady && shouldIgnore === canvasMouseIgnored) return;
  canvasMouseRoutingReady = true;
  canvasMouseIgnored = shouldIgnore;
  const result = api?.setCanvasClickThrough?.(shouldIgnore);
  result?.catch?.(() => {
    if (canvasMouseIgnored === shouldIgnore) canvasMouseRoutingReady = false;
  });
}

function trackCanvasPointer(event) {
  canvasPointer = { x: event.clientX, y: event.clientY, buttons: event.buttons || 0 };
  syncCanvasMouseRouting();
}

window.addEventListener('mousemove', trackCanvasPointer, true);
window.addEventListener('mousedown', trackCanvasPointer, true);
window.addEventListener('mouseup', trackCanvasPointer, true);
window.addEventListener('mouseleave', () => {
  if (Number(state.background.opacity) <= 0 && !canvasPointer?.buttons) {
    canvasPointer = null;
    syncCanvasMouseRouting();
  }
}, true);
window.addEventListener('focus', syncCanvasMouseRouting);
api?.getPointerPosition?.().then((point) => {
  if (point) canvasPointer = { ...point, buttons: 0 };
  syncCanvasMouseRouting();
}).catch(() => syncCanvasMouseRouting());

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    report('Changes could not be saved.');
  }
}

function widgetEnabledInMode(type) {
  return privateMode || !state.hiddenWidgetTypes.includes(type);
}

function drawPrivateWidgetSettings() {
  const section = $('private-widget-settings');
  const target = $('private-widget-options');
  section.hidden = !privateMode;
  target.replaceChildren();
  if (!privateMode) return;
  for (const [type, definition] of Object.entries(registry).sort((a, b) =>
    String(a[1].title || a[0]).localeCompare(String(b[1].title || b[0]), undefined, { sensitivity: 'base' }))) {
    if (definition.legacy) continue;
    const label = node('label', 'setting-row private-widget-setting');
    const name = node('span', '', definition.title);
    const enabled = node('input');
    enabled.type = 'checkbox';
    enabled.checked = !state.hiddenWidgetTypes.includes(type);
    enabled.dataset.regularWidget = type;
    enabled.setAttribute('aria-label', `${definition.title} in regular mode`);
    enabled.addEventListener('change', () => {
      const hidden = new Set(state.hiddenWidgetTypes);
      if (enabled.checked) hidden.delete(type);
      else hidden.add(type);
      state.hiddenWidgetTypes = [...hidden];
      save();
      drawWidgets();
      if (!$('widget-menu').hidden) drawWidgetMenu();
    });
    label.append(name, enabled);
    target.append(label);
  }
}

function setPrivateMode(enabled) {
  enabled = Boolean(enabled);
  if (privateMode === enabled) return;
  privateMode = enabled;
  document.body.dataset.privateMode = String(privateMode);
  $('private-mode-indicator').hidden = !privateMode;
  drawPrivateWidgetSettings();
  if (!privateMode) {
    for (const { widget, popup } of poppedWidgets.values()) {
      if (!widgetEnabledInMode(widget.type) && !popup.closed) popup.close();
    }
  }
  if (!$('widget-menu').hidden) drawWidgetMenu();
  drawWidgets();
  report(privateMode ? 'Private mode enabled' : 'Private mode disabled');
}

document.querySelector('.build-version')?.addEventListener('click', (event) => {
  if (event.detail !== 3) return;
  event.preventDefault();
  event.stopPropagation();
  setPrivateMode(!privateMode);
});

function syncCanvasFocusToCamera() {
  const current = layout();
  if (!current || canvasFocus === 'overview' && state.layouts.length < 2) return;
  const viewport = workspace.getBoundingClientRect();
  const topLeft = camera.toWorld(viewport.left, viewport.top);
  const bottomRight = camera.toWorld(viewport.right, viewport.bottom);
  const view = { left: Math.min(topLeft.x, bottomRight.x), top: Math.min(topLeft.y, bottomRight.y),
    right: Math.max(topLeft.x, bottomRight.x), bottom: Math.max(topLeft.y, bottomRight.y) };
  const overlaps = (bounds) => bounds && bounds.right > view.left && bounds.x < view.right &&
    bounds.bottom > view.top && bounds.y < view.bottom;
  const otherLayoutsInView = state.layouts.some((entry) => entry.id !== current.id && overlaps(regionBounds(entry)));
  let nextFocus = canvasFocus;
  if (canvasFocus !== 'overview' && otherLayoutsInView) nextFocus = 'overview';
  else if (canvasFocus === 'overview' && !otherLayoutsInView) {
    const center = camera.toWorld((viewport.left + viewport.right) / 2, (viewport.top + viewport.bottom) / 2);
    const bounds = regionBounds(current);
    if (bounds && center.x >= bounds.x && center.x <= bounds.right && center.y >= bounds.y && center.y <= bounds.bottom) {
      nextFocus = 'layout';
    }
  }
  if (nextFocus === canvasFocus) return;
  canvasFocus = nextFocus;
  scene.dataset.focus = canvasFocus;
  drawWidgets();
}

function persistCamera(source) {
  // Manual pan/zoom reveals the shared canvas automatically. Programmatic fits
  // keep their explicitly selected layout/overview mode.
  if (source === 'gesture') syncCanvasFocusToCamera();
  updateRegionHeaderScale();
  const current = layout();
  if (!current) return;
  state.canvasView = camera.getView();
  clearTimeout(cameraSaveTimer);
  cameraSaveTimer = setTimeout(save, 180);
}

function restoreLayoutCamera(entry) {
  const view = entry?.view;
  if (!view || view.mode !== 'layout') return undefined;
  if (view.relative) return { x: view.x - entry.region.x * view.scale, y: view.y - entry.region.y * view.scale, scale: view.scale };
  return view;
}

camera.setView(restoreLayoutCamera(layout()) ?? state.canvasView, false);
scene.dataset.focus = canvasFocus;

function fitLayoutContents() {
  canvasFocus = 'layout';
  scene.dataset.focus = canvasFocus;
  const current = layout();
  const cards = visibleWidgets(current).map((widget) => geometry(widget, current));
  const bounds = cards.length
    ? {
      x: Math.min(...cards.map(card => card.x)),
      y: Math.min(...cards.map(card => card.y)),
      width: Math.max(...cards.map(card => card.x + card.width)) - Math.min(...cards.map(card => card.x)),
      height: Math.max(...cards.map(card => card.y + card.height)) - Math.min(...cards.map(card => card.y)),
    }
    : widgetCatalog.emptyLayoutBounds(regionBounds(current));
  camera.fitBounds(bounds, 1);
  drawWidgets();
}

function layoutFitView(entry) {
  const cards = visibleWidgets(entry).map((widget) => geometry(widget, entry));
  const bounds = cards.length
    ? {
      x: Math.min(...cards.map((card) => card.x)),
      y: Math.min(...cards.map((card) => card.y)),
      width: Math.max(...cards.map((card) => card.x + card.width)) - Math.min(...cards.map((card) => card.x)),
      height: Math.max(...cards.map((card) => card.y + card.height)) - Math.min(...cards.map((card) => card.y)),
    }
    : widgetCatalog.emptyLayoutBounds(regionBounds(entry));
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return undefined;
  const availableWidth = Math.max(1, workspace.clientWidth - 48);
  const availableHeight = Math.max(1, workspace.clientHeight - 48);
  const scale = Math.max(.015625, Math.min(1, availableWidth / bounds.width, availableHeight / bounds.height));
  return {
    x: (workspace.clientWidth - bounds.width * scale) / 2 - bounds.x * scale,
    y: (workspace.clientHeight - bounds.height * scale) / 2 - bounds.y * scale,
    scale,
  };
}

function fitAllLayouts() {
  canvasFocus = 'overview';
  scene.dataset.focus = canvasFocus;
  camera.fitBounds(layoutsBounds());
  drawWidgets();
}

function report(message) { $('status').textContent = message; }

function friendlyError(error, fallback) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const detail = message.replace(/^Error invoking remote method .*?:\s*/u, '').replace(/^(?:TypeError|Error):\s*/u, '').trim();
  return detail && !/^fetch failed$/iu.test(detail) ? detail : fallback;
}
function layout() { return state.layouts.find((entry) => entry.id === state.active); }

workspace.addEventListener('afterglow-canvas-shortcut', (event) => {
  const { action, widgetId } = event.detail || {};
  if (action === 'focus-layout') {
    const target = state.layouts.find(entry => entry.id === event.detail.layoutId);
    if (target) activateLayout(target.id);
    return;
  }
  if (action === 'reset-view') {
    const target = layout().widgets.find(entry => entry.id === focusedWidgetId);
    if (canvasFocus === 'overview') fitAllLayouts();
    else if (canvasFocus === 'widget' && target) camera.fitBounds(geometry(target));
    else fitLayoutContents();
    return;
  }
  if (action === 'reset-canvas') {
    fitLayoutContents();
    return;
  }
  if (action === 'reset-widget') {
    const widget = state.layouts.flatMap(entry => entry.widgets).find((entry) => entry.id === widgetId);
    if (!widget) return;
    widget.zoom = 1;
    const card = cards.get(widget.id);
    if (card) syncZoom(card, widget);
    save();
    return;
  }
  if (action === 'fit-widget') {
    const widget = state.layouts.flatMap(entry => entry.widgets).find((entry) => entry.id === widgetId);
    if (widget) {
      const current = ownerLayout(widget);
      state.active = current.id;
      canvasFocus = 'widget';
      focusedWidgetId = widget.id;
      scene.dataset.focus = canvasFocus;
      drawLayouts();
      drawWidgets();
      camera.fitBounds(geometry(widget, current));
    }
    return;
  }
  if (action === 'fit-layout') {
    if (canvasFocus === 'layout') fitAllLayouts();
    else fitLayoutContents();
  }
});

$('canvas-fit-all')?.addEventListener('click', fitAllLayouts);

function triggerEffect(type, event, previousTheme, card) {
  if (!overlayVisible || !state.widgetAppearance.effectsEnabled) return;
  effects?.trigger?.(state.theme, type, {
    x: event?.clientX, y: event?.clientY, previousTheme, frame: card?.getBoundingClientRect(),
    backdrop: $('backdrop'), workspace, intensity: state.widgetAppearance.motion,
  });
}

function themePalette(theme) {
  const current = document.body.dataset.theme;
  document.body.dataset.theme = theme;
  const style = getComputedStyle(document.body);
  const result = Object.fromEntries(themeColorProperties.map(property => [property, style.getPropertyValue(property).trim()]));
  document.body.dataset.theme = current;
  return result;
}

function syncThemeArtwork(theme) {
  const backdrop = $('backdrop');
  backdrop.querySelector('.theme-art-layer')?.remove();
  const artist = themeBandArtists[theme];
  if (!artist || !api?.fetchWidget) return;
  const cached = themeArtworkCache.get(theme);
  const display = (art) => {
    if (state.theme !== theme || !art || (!art.logo && !art.album)) return;
    const layer = node('div', 'theme-art-layer');
    if (art.album) {
      const cover = node('img', 'theme-album-art');
      cover.src = art.album; cover.alt = ''; cover.decoding = 'async';
      layer.append(cover);
    }
    if (art.logo) {
      const logo = node('img', 'theme-band-logo');
      logo.src = art.logo; logo.alt = `${artist} logo`; logo.decoding = 'async';
      layer.append(logo);
    }
    backdrop.append(layer);
  };
  if (cached && !(cached instanceof Promise)) { display(cached); return; }
  if (cached) { cached.then(display).catch(() => {}); return; }
  const pending = api.fetchWidget('jellyfinThemeArtwork', { artist }).then(result => {
    themeArtworkCache.set(theme, result || {});
    return result;
  }).catch(() => { themeArtworkCache.set(theme, {}); return null; });
  themeArtworkCache.set(theme, pending);
  pending.then(display).catch(() => {});
}

function applyTheme(theme, animate = true) {
  if (!Object.hasOwn(themes, theme) || theme === state.theme) return;
  const cardsToFade = [...workspace.querySelectorAll('.widget:not([hidden])')];
  const old = new Map(cardsToFade.map(card => [card,
    Object.fromEntries(themeColorProperties.map(property => [property, getComputedStyle(card).getPropertyValue(property).trim()]))]));
  for (const timer of themeTransitionTimers) clearTimeout(timer);
  themeTransitionTimers.clear();
  for (const card of cardsToFade) {
    card.querySelector('.theme-bleed')?.remove();
    card.style.transition = 'none';
    for (const property of themeColorProperties) card.style.setProperty(property, old.get(card)[property]);
  }
  const palette = themePalette(theme);
  state.theme = theme;
  syncSettings();
  syncThemeArtwork(theme);
  triggerEffect('select', undefined);
  lastThemeAppliedAt = Date.now();
  save();
  if (!animate || !cardsToFade.length) return;
  const total = state.themeRotation.fadeSeconds * 1000;
  const duration = Math.max(700, Math.round(total * .55));
  const shuffled = cardsToFade.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const slots = Math.ceil(shuffled.length / 2);
  shuffled.forEach((card, index) => {
    const slot = Math.floor(index / 2);
    const delay = slots > 1 ? Math.round((total - duration) * slot / (slots - 1)) : 0;
    const bleed = node('div', 'theme-bleed');
    bleed.dataset.direction = ['down', 'right', 'corner'][index % 3];
    bleed.style.setProperty('--bleed-color', palette['--accent']);
    card.prepend(bleed);
    const begin = () => {
      if (!card.isConnected) return;
      card.style.transition = themeColorProperties.map(property => `${property} ${duration}ms cubic-bezier(.22,.68,.18,1)`).join(',');
      for (const property of themeColorProperties) card.style.setProperty(property, palette[property]);
      bleed.style.animationDuration = `${duration}ms`;
      bleed.classList.add('is-running');
      const cleanup = setTimeout(() => {
        themeTransitionTimers.delete(cleanup);
        if (!card.isConnected) return;
        card.style.transition = '';
        for (const property of themeColorProperties) card.style.removeProperty(property);
        bleed.remove();
      }, duration + 80);
      themeTransitionTimers.add(cleanup);
    };
    if (delay) {
      const timer = setTimeout(() => { themeTransitionTimers.delete(timer); begin(); }, delay);
      themeTransitionTimers.add(timer);
    } else begin();
  });
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value != null) element.textContent = value;
  return element;
}
function button(value, className) {
  const element = node('button', className, value);
  element.type = 'button';
  return element;
}
function labelButton(element, value) {
  element.title = value;
  element.setAttribute('aria-label', value);
}

function drawLayouts() {
  const tabs = $('layout-tabs');
  tabs.replaceChildren();
  for (const entry of state.layouts) {
    const tab = button(entry.name);
    tab.classList.toggle('layout-number-tab', /^\d+$/.test(entry.name));
    const label = node('span', 'layout-tab-label', entry.name);
    const saveRing = node('span', 'layout-save-ring');
    saveRing.setAttribute('aria-hidden', 'true');
    tab.replaceChildren(label, saveRing);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'workspace');
    tab.setAttribute('aria-selected', String(entry.id === state.active));
    tab.addEventListener('click', () => {
      const action = widgetCatalog.layoutTabAction(canvasFocus, entry.id, state.active);
      if (action === 'refit') fitLayoutContents();
      else activateLayout(entry.id);
    });
    tab.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (performance.now() < (tab.savedViewOnHoldUntil ?? 0)) return;
      openLayoutDialog('rename', entry);
    });
    tab.addEventListener('pointerdown', (event) => {
      if (event.button !== 2) return;
      cancelViewHold();
      const startedAt = performance.now();
      tab.classList.add('saving-layout-view');
      const updateProgress = () => {
        const progress = Math.min(1, (performance.now() - startedAt) / 1000);
        tab.style.setProperty('--hold-progress', `${progress * 360}deg`);
        if (progress < 1 && tab.isConnected) tab.viewHoldFrame = requestAnimationFrame(updateProgress);
      };
      tab.viewHoldFrame = requestAnimationFrame(updateProgress);
      tab.viewHoldTimer = setTimeout(() => {
        tab.savedViewOnHoldUntil = performance.now() + 700;
        const view = canvasFocus === 'layout' && entry.id === state.active
          ? camera.getView() : layoutFitView(entry);
        if (!view) {
          report('Could not calculate a view for this layout');
          return;
        }
        entry.view = { x: view.x + entry.region.x * view.scale,
          y: view.y + entry.region.y * view.scale, scale: view.scale, relative: true, mode: 'layout' };
        if (canvasFocus === 'layout' && entry.id === state.active) state.canvasView = view;
        tab.classList.add('layout-view-saved');
        save();
        report(`${entry.name} view saved`);
        window.setTimeout(() => tab.classList.remove('layout-view-saved'), 450);
      }, 1000);
    });
    const cancelViewHold = () => {
      clearTimeout(tab.viewHoldTimer);
      if (tab.viewHoldFrame !== undefined) cancelAnimationFrame(tab.viewHoldFrame);
      tab.viewHoldFrame = undefined;
      tab.classList.remove('saving-layout-view');
      tab.style.removeProperty('--hold-progress');
    };
    tab.addEventListener('pointerup', cancelViewHold);
    tab.addEventListener('pointercancel', cancelViewHold);
    tab.addEventListener('pointerleave', cancelViewHold);
    tab.addEventListener('lostpointercapture', cancelViewHold);
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'F2') return;
      event.preventDefault();
      openLayoutDialog('rename', entry);
    });
    tabs.append(tab);
  }
  $('layout-remove').disabled = state.layouts.length === 1;
  const activeTab = tabs.querySelector('[aria-selected=true]');
  activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  drawRegions();
}

function activateLayout(id) {
  const target = state.layouts.find((entry) => entry.id === id);
  if (!target) return;
  if (id === state.active) {
    const targetView = canvasFocus === 'overview' ? restoreLayoutCamera(target) : undefined;
    if (targetView) {
      canvasFocus = 'layout';
      scene.dataset.focus = canvasFocus;
      camera.setView(targetView);
      drawWidgets();
    } else fitLayoutContents();
    return;
  }
  finishGesture();
  const from = new Map();
  for (const card of cards.values()) {
    if (card.ownerDocument === document && !card.hidden && !card.inert) from.set(card.dataset.widgetType, card.getBoundingClientRect());
  }
  state.active = id;
  const targetView = restoreLayoutCamera(target);
  if (targetView) {
    canvasFocus = 'layout';
    scene.dataset.focus = canvasFocus;
    camera.setView(targetView);
  } else fitLayoutContents();
  save();
  drawLayouts();
  drawWidgets(from);
  report(`${layout().name} layout`);
}

function openLayoutDialog(action, entry) {
  layoutAction = action;
  layoutToRename = entry;
  const naming = action !== 'remove';
  $('layout-dialog-title').textContent = {add:'New layout', rename:'Rename layout', remove:'Delete layout'}[action];
  $('layout-name-field').hidden = !naming;
  $('layout-name').required = naming;
  $('layout-name').value = layoutToRename?.name || '';
  $('layout-confirm-text').hidden = naming;
  $('layout-confirm-text').textContent = `Delete “${layout().name}” and its widget settings?`;
  $('layout-submit').textContent = {add:'Create layout', rename:'Save name', remove:'Delete layout'}[action];
  $('layout-dialog').showModal();
  if (naming) $('layout-name').select();
}

function submitLayout(event) {
  event.preventDefault();
  if (layoutAction === 'add') {
    const name = $('layout-name').value.trim();
    if (!name) return;
    const entry = { id: widgetCatalog.freshLayoutId(state.layouts, uid), name, widgets: [] };
    entry.region = availableLayoutRegion(entry);
    refreshRegionBounds(entry);
    state.layouts.push(entry);
    activateLayout(entry.id);
  } else if (layoutAction === 'rename') {
    const name = $('layout-name').value.trim();
    if (!name) return;
    layoutToRename.name = name;
    save();
    drawLayouts();
  } else if (state.layouts.length > 1) {
    const index = state.layouts.findIndex((entry) => entry.id === state.active);
    const [removed] = state.layouts.splice(index, 1);
    for (const widget of removed.widgets) poppedWidgets.get(widget.id)?.popup.close();
    activateLayout(state.layouts[Math.max(0, index - 1)].id);
  }
  $('layout-dialog').close();
}

function toggleMenu(force) {
  const open = force ?? $('widget-menu').hidden;
  $('widget-menu').hidden = !open;
  $('widget-add').setAttribute('aria-expanded', String(open));
  if (open) {
    $('widget-search').value = '';
    drawWidgetMenu();
    $('widget-search').focus();
  }
}

function drawWidgetMenu() {
  const target = $('widget-options');
  target.replaceChildren();
  const targetLayoutId = layout()?.id;
  const term = $('widget-search').value.toLowerCase().trim();
  const groups = new Map();
  for (const [type, definition] of Object.entries(registry)) {
    if (definition.legacy || !widgetEnabledInMode(type) || ![definition.title, definition.caption, definition.category].some((value) => value?.toLowerCase().includes(term))) continue;
    const category = definition.category || (type === 'system' ? 'System' : 'Everyday');
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push([type, definition]);
  }
  for (const [category, items] of groups) {
    const section = node('section', 'widget-catalog-section');
    section.append(node('h3', '', category));
    const grid = node('div', 'widget-catalog-grid');
    for (const [type, definition] of items) {
      const option = button('');
      option.dataset.addWidget = type;
      const targetLayout = widgetCatalog?.targetLayout(state.layouts, targetLayoutId) ?? layout();
      option.append(node('span', '', definition.icon), node('strong', '', definition.title),
        node('small', '', definition.caption));
      option.addEventListener('click', (event) => {
        const destination = widgetCatalog?.targetLayout(state.layouts, targetLayoutId);
        if (!destination) {
          report('The selected layout is no longer available. Choose a layout and try again.');
          return;
        }
        if (destination.id !== state.active) activateLayout(destination.id);
        const beforeCount = destination.widgets.length;
        const added = addWidget(type, event, destination, { closeMenu: false });
        if (!widgetCatalog?.additionSucceeded(beforeCount, destination.widgets.length, added)) {
          report(`${definition.title} could not be added to ${destination.name}. The Add menu is still open.`);
          drawWidgetMenu();
          return;
        }
        toggleMenu(false);
      });
      grid.append(option);
    }
    section.append(grid);
    target.append(section);
  }
  if (!groups.size) target.append(node('p', 'widget-caption', 'No matching widgets.'));
}

function showExistingWidget(widget, event) {
  const current = ownerLayout(widget);
  if (!current) return;
  const popped = poppedWidgets.get(widget.id);
  if (popped) {
    try { if (!popped.popup.closed) popped.popup.close(); } catch { /* The window may already be closing. */ }
    popped.restore?.();
    if (poppedWidgets.has(widget.id)) {
      if (!popped.popup.closed) {
        try { popped.popup.focus(); } catch { /* The popup may no longer be focusable. */ }
        toggleMenu(false);
        report(`${registry[widget.type].title} window is still open`);
        return;
      }
      window.setTimeout(() => showExistingWidget(widget, event), 350);
      return;
    }
    report(`${registry[widget.type].title} returned to the layout`);
  }
  if (widget.groupId) groups?.activate(current, widget);
  if (widget.minimized) widget.minimized = false;
  if (Number(widget.opacity) === 0) widget.opacity = 100;
  state.active = current.id;
  canvasFocus = 'widget';
  focusedWidgetId = widget.id;
  scene.dataset.focus = canvasFocus;
  save();
  drawLayouts();
  drawWidgets();
  const card = cards.get(widget.id);
  if (card) {
    card.hidden = false;
    card.inert = false;
    bringForward(card);
  }
  camera.fitBounds(geometry(widget, current));
  toggleMenu(false);
  triggerEffect('open', event, undefined, card);
  report(`${registry[widget.type].title} is already on this layout; showing it`);
}

$('widget-search').addEventListener('input', drawWidgetMenu);

function addWidget(type, event, current = layout(), options = {}) {
  if (!current || !Array.isArray(current.widgets) || !widgetEnabledInMode(type)) return false;
  const closeMenu = options.closeMenu !== false;
  ensureLayoutRegion(current);
  const definition = registry[type];
  const widgets = current.widgets;
  const defaults = createWidget(type, widgets.length);
  const widget = { ...defaults, ...current.closedWidgets?.[type], id: defaults.id, minimized: false };
  if (definition.fullscreenOnAdd && !current.closedWidgets?.[type]) {
    const viewport = workspace.getBoundingClientRect();
    const inset = 16;
    const topLeft = camera.toWorld(viewport.left + inset, viewport.top + inset);
    const bottomRight = camera.toWorld(viewport.right - inset, viewport.bottom - inset);
    const origin = current.region ?? { x: 0, y: 0 };
    widget.x = topLeft.x - origin.x; widget.y = topLeft.y - origin.y;
    widget.width = Math.max(minWidgetWidth, bottomRight.x - topLeft.x);
    widget.height = Math.max(minWidgetHeight, bottomRight.y - topLeft.y);
    widget.zoom = 1;
  }
  if (canvasFocus === 'overview') {
    const bounds = regionBounds(current);
    const position = widgetCatalog.overviewWidgetPosition(bounds, current.region, widget);
    widget.x = position.x;
    widget.y = position.y;
    current.widgets = widgetCatalog.withWidgetInstance(current.widgets, widget);
    refreshRegionBounds(current);
    if (current.closedWidgets) delete current.closedWidgets[type];
    save();
    if (closeMenu) toggleMenu(false);
    drawWidgets();
    triggerEffect('open', event);
    report(`${registry[type].title} added`);
    return true;
  }
  const viewport = workspace.getBoundingClientRect();
  const left = camera.toWorld(viewport.left + 24, viewport.top + 24);
  const right = camera.toWorld(viewport.right - 24, viewport.bottom - 24);
  const visible = visibleWidgets(current).map((entry) => geometry(entry, current));
  if (!visible.length) {
    const bounds = regionBounds(current);
    const position = widgetCatalog.firstWidgetPosition(bounds, widget);
    const origin = current.region ?? { x: 0, y: 0 };
    widget.x = position.x - origin.x;
    widget.y = position.y - origin.y;
    current.widgets = widgetCatalog.withWidgetInstance(widgets, widget);
    refreshRegionBounds(current);
    if (current.closedWidgets) delete current.closedWidgets[type];
    save();
    if (closeMenu) toggleMenu(false);
    camera.fitBounds(geometry(widget, current), 1);
    drawWidgets();
    triggerEffect('open', event);
    report(`${registry[type].title} added`);
    return true;
  }
  const gap = 16;
  const xs = [left.x, ...visible.map((card) => card.x + card.width + gap)].sort((a, b) => a - b);
  const ys = [left.y, ...visible.map((card) => card.y + card.height + gap)].sort((a, b) => a - b);
  const fits = (x, y) => x >= left.x && y >= left.y && x + widget.width <= right.x && y + widget.height <= right.y &&
    visible.every((card) => x + widget.width + gap <= card.x || x >= card.x + card.width + gap ||
      y + widget.height + gap <= card.y || y >= card.y + card.height + gap);
  const y = ys.find((top) => xs.some((x) => fits(x, top)));
  const stagger = (widgets.length % 7) * 12 / camera.scale;
  const origin = current.region ?? { x: 0, y: 0 };
  widget.x = (y === undefined ? left.x + stagger : xs.find((x) => fits(x, y))) - origin.x;
  widget.y = (y ?? left.y + stagger) - origin.y;
  current.widgets = widgetCatalog.withWidgetInstance(widgets, widget);
  refreshRegionBounds(current);
  if (current.closedWidgets) delete current.closedWidgets[type];
  save();
  if (closeMenu) toggleMenu(false);
  drawWidgets();
  triggerEffect('open', event);
  report(`${registry[type].title} added`);
  return true;
}

function geometry(widget, current = ownerLayout(widget)) {
  return worldGeometry(widget, current);
}

function applyGeometry(card, widget, current = ownerLayout(widget)) {
  card.style.setProperty('--widget-opacity', String(clamp(Number.isFinite(widget.opacity) ? widget.opacity : 100, 0, 100) / 100));
  const { x, y, width, height } = geometry(widget, current);
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
  card.style.width = `${width}px`;
  card.style.height = `${height}px`;
}

function setBackquoteHeld(held) {
  backquoteHeld = held;
  document.body.classList.toggle('adjusting-opacity', held);
}
window.addEventListener('keydown', event => {
  if (event.code === 'Backquote' && !event.target.closest('input,select,textarea,[contenteditable="true"]')) setBackquoteHeld(true);
});
window.addEventListener('keyup', event => { if (event.code === 'Backquote') setBackquoteHeld(false); });
window.addEventListener('blur', () => setBackquoteHeld(false));
workspace.addEventListener('wheel', event => {
  if (!backquoteHeld || !event.deltaY || event.target.closest('input,select,textarea,[contenteditable="true"]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const divisor = event.deltaMode === 1 ? 3 : event.deltaMode === 2 ? 1 : 100;
  const change = (event.deltaY < 0 ? 5 : -5) * Math.max(1, Math.round(Math.abs(event.deltaY) / divisor));
  const card = event.target.closest('.widget');
  const widget = card && !card.hidden && !card.inert && state.layouts.flatMap(entry => entry.widgets).find(entry => entry.id === card.dataset.widgetId);
  if (widget) {
    widget.opacity = clamp((Number.isFinite(widget.opacity) ? widget.opacity : 100) + change, 0, 100);
    card.style.setProperty('--widget-opacity', String(widget.opacity / 100));
    save();
  } else updateBackground({ opacity: clamp(state.background.opacity + change, 0, 100) });
}, { capture: true, passive: false });

function clearPeek(card) {
  card.titleEnteredAt = undefined;
  card.titleExitedAt = undefined;
  card.titlePeekUntil = undefined;
  card.classList.remove('title-peek');
}

function containsPoint(bounds, point) {
  return point && point.x >= bounds.left && point.x < bounds.right &&
    point.y >= bounds.top && point.y < bounds.bottom;
}

function overTitleArea(card, point) {
  if (card.inert || card.hidden || camera.panning ||
      !containsPoint(card.querySelector('.title-reveal').getBoundingClientRect(), point)) return false;
  return document.elementFromPoint(point.x, point.y)?.closest('.widget') === card;
}

function hoveredWidget(point) {
  return point && document.elementFromPoint(point.x, point.y)?.closest('.widget');
}

function showTitlePeek(card) {
  clearPeek(card);
  card.classList.add('title-peek');
  card.titlePeekUntil = performance.now() + 4500;
  if (pointerPosition) triggerEffect('hover', { clientX: pointerPosition.x, clientY: pointerPosition.y });
}

let litWidget;
const pressedPointers = new Set();
let lastInteraction = -Infinity;
function updateTitleHover(point) {
  if (gesture || camera.panning || document.hidden) return;
  const now = performance.now();
  const hovered = hoveredWidget(point);
  if (hovered !== litWidget) {
    litWidget?.classList.remove('pointer-hover');
    hovered?.classList.add('pointer-hover');
    litWidget = hovered;
  }
  const widgetById = new Map(state.layouts.flatMap(entry => entry.widgets).map(widget => [widget.id, widget]));
  for (const card of cards.values()) {
    const widget = widgetById.get(card.dataset.widgetId);
    if (!widget) continue;
    if (!widget.titleHidden || widget.minimized || !card || card.inert) continue;
    const interacting = pressedPointers.size > 0 ||
      Boolean(document.querySelector('dialog[open]')) || !$('widget-menu').hidden;
    if (interacting) {
      if (!pressedPointers.size || !card.querySelector('.widget-titlebar').contains(document.activeElement)) clearPeek(card);
      card.titleEnteredAt = undefined;
      continue;
    }
    if (card.classList.contains('title-peek')) {
      if (now >= card.titlePeekUntil) {
        clearPeek(card);
        card.revealBlocked = overTitleArea(card, point);
        continue;
      }
      if (hovered === card) {
        card.titleExitedAt = undefined;
      } else {
        card.titleExitedAt ??= now;
        const focusedControl = card.querySelector('.widget-titlebar').contains(document.activeElement) && document.activeElement.matches(':focus-visible');
        if (!focusedControl && now - card.titleExitedAt >= 220) clearPeek(card);
      }
      continue;
    }
    if (hovered !== card || !overTitleArea(card, point)) {
      clearPeek(card);
      card.revealBlocked = false;
      continue;
    }
    if (card.revealBlocked) continue;
    card.titleEnteredAt = Math.max(card.titleEnteredAt ?? now, lastInteraction);
    const elapsed = now - card.titleEnteredAt;
    if (elapsed >= revealDelay) showTitlePeek(card);
  }
}

function syncZoom(card, widget) {
  card.querySelector('.widget-content').style.setProperty('--widget-zoom', String(widget.zoom));
  const reset = card.querySelector('[data-widget-action="reset-zoom"]');
  reset.textContent = `${Math.round(widget.zoom * 100)}%`;
  reset.hidden = widget.zoom === 1;
  labelButton(reset, 'Reset widget zoom');
}

function syncWidget(card, widget) {
  card.classList.toggle('locked', widget.locked);
  card.classList.toggle('minimized', widget.minimized);
  card.classList.toggle('title-hidden', widget.titleHidden && !widget.minimized);
  if (!widget.titleHidden || widget.minimized) clearPeek(card);
  const hide = card.querySelector('[data-widget-action="hide-title"]');
  hide.textContent = widget.titleHidden ? '◉' : '◌';
  hide.disabled = widget.minimized;
  hide.setAttribute('aria-pressed', String(widget.titleHidden));
  labelButton(hide, widget.titleHidden ? 'Keep title bar visible' : 'Hide title bar');
  const lock = card.querySelector('[data-widget-action="lock"]');
  lock.textContent = widget.locked ? '🔒︎' : '🔓︎';
  lock.setAttribute('aria-pressed', String(widget.locked));
  labelButton(lock, widget.locked ? 'Unlock widget' : 'Lock widget');
  const minimize = card.querySelector('[data-widget-action="minimize"]');
  minimize.textContent = widget.minimized ? '□' : '−';
  labelButton(minimize, widget.minimized ? 'Restore widget' : 'Minimize widget');
  syncZoom(card, widget);
  applyGeometry(card, widget, ownerLayout(widget));
}

let copySource;
function openWidgetCopy(widget) {
  copySource = widget;
  const source = ownerLayout(widget);
  const select = $('widget-copy-layout');
  select.replaceChildren();
  for (const entry of state.layouts) {
    if (entry.id === source.id || entry.widgets.some((item) => item.type === widget.type)) continue;
    const option = node('option', '', entry.name);
    option.value = entry.id;
    select.append(option);
  }
  $('widget-copy-label').textContent = select.options.length ? 'Choose a layout for ' + registry[widget.type].title + '.' : 'Create a layout without this widget to copy it there.';
  select.hidden = !select.options.length;
  $('widget-copy-submit').disabled = !select.options.length;
  $('widget-copy-dialog').showModal();
}
$('widget-copy-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const target = state.layouts.find((entry) => entry.id === $('widget-copy-layout').value);
  if (!target || !copySource || target.widgets.some((entry) => entry.type === copySource.type)) return;
  const copy = structuredClone(copySource);
  copy.id = uid();
  delete copy.groupId;
  target.widgets.push(copy);
  refreshRegionBounds(target);
  drawRegions();
  save();
  $('widget-copy-dialog').close();
  report(registry[copy.type].title + ' copied to ' + target.name);
});
$('widget-copy-cancel').addEventListener('click', () => $('widget-copy-dialog').close());

function applyPopoutAppearance(body) {
  body.dataset.theme = state.theme;
  body.dataset.material = state.widgetAppearance.material;
  body.style.setProperty('--widget-padding', `${state.widgetAppearance.padding}px`);
}

async function popOutWidget(card, widget, control) {
  if (!api?.prepareWidgetPopout || poppedWidgets.has(widget.id)) return;
  control.disabled = true;
  let popup;
  try {
    const title = registry[widget.type].title;
    const name = await api.prepareWidgetPopout({ title, width: widget.width, height: widget.height });
    if (!card.isConnected || card.inert || poppedWidgets.has(widget.id)) return;
    popup = window.open('about:blank', name, 'popup');
    if (!popup?.document?.body) throw new Error('Could not open the widget window.');
    const child = popup.document;
    child.title = title;
    for (const stylesheet of document.querySelectorAll('link[rel="stylesheet"]')) {
      const link = child.createElement('link');
      link.rel = 'stylesheet';
      link.href = stylesheet.href;
      child.head.append(link);
    }
    child.body.classList.add('widget-popout');
    applyPopoutAppearance(child.body);
    clearPeek(card);
    card.getAnimations().forEach((animation) => animation.cancel());
    card.classList.remove('entering', 'leaving', 'minimized', 'pointer-hover');
    const record = { widget, popup, name, visible: true, restore: null };
    poppedWidgets.set(widget.id, record);
    child.body.append(card);
    const restore = ({ redraw = true } = {}) => {
      if (poppedWidgets.get(widget.id)?.popup !== popup) return;
      clearInterval(checkClosed);
      poppedWidgets.delete(widget.id);
      if (state.layouts.some((entry) => entry.widgets.includes(widget))) scene.append(card);
      else {
        card.querySelector('.widget-content')?.disposeRace?.();
        card.remove();
        cards.delete(widget.id);
      }
      if (redraw) drawWidgets();
    };
    record.restore = restore;
    const checkClosed = setInterval(() => { if (popup.closed) restore(); }, 300);
    popup.addEventListener('pagehide', restore, { once: true });
    drawWidgets();
  } catch (reason) {
    popup?.close();
    report(friendlyError(reason, 'Could not open the widget window.'));
  } finally {
    control.disabled = false;
  }
}

function widgetAction(action, card, widget, event) {
  const current = ownerLayout(widget);
  if (action === 'copy-layout') return openWidgetCopy(widget);
  if (action === 'pop-out') return void popOutWidget(card, widget, event.currentTarget);
  if (action === 'hide-title') {
    widget.titleHidden = !widget.titleHidden;
    clearPeek(card);
  }
  if (action === 'lock') {
    const locked = !widget.locked;
    for (const member of groups?.items(current, widget) ?? [widget]) member.locked = locked;
  }
  if (action === 'minimize') widget.minimized = !widget.minimized;
  if (action === 'reset-zoom') widget.zoom = 1;
  if (action === 'close') {
    groups?.remove(current, widget);
    current.closedWidgets ??= {};
    current.closedWidgets[widget.type] = structuredClone(widget);
    current.widgets = current.widgets.filter((entry) => entry.id !== widget.id);
    refreshRegionBounds(current);
    drawWidgets();
    triggerEffect('close', event);
    report(`${registry[widget.type].title} closed`);
  } else {
    syncWidget(card, widget);
    if (action === 'hide-title' && widget.titleHidden && event.detail) {
      pointerPosition = { x: event.clientX, y: event.clientY };
      updateTitleHover(pointerPosition);
    }
    if (!widget.minimized) refreshVisibleFeeds();
  }
  save();
}

function createCard(widget) {
  const definition = registry[widget.type];
  const card = node('article', 'widget entering');
  card.dataset.widgetId = widget.id;
  card.dataset.widgetType = widget.type;
  card.setAttribute('aria-label', definition.title);
  const titlebar = node('header', 'widget-titlebar');
  const title = node('div', 'title');
  const icon = node('span', '', definition.icon);
  icon.setAttribute('aria-hidden', 'true');
  title.append(icon, node('span', '', definition.title));
  const controls = node('div', 'widget-controls');
  for (const [action, symbol] of [['reset-zoom', '100%'], ['hide-title', '◌'], ['lock', '🔓︎'], ['minimize', '−'], ['copy-layout', '⧉'], ['pop-out', '↗'], ['close', '×']]) {
    const control = button(symbol, 'icon-button');
    control.dataset.widgetAction = action;
    if (action === 'close') labelButton(control, 'Close widget');
    if (action === 'copy-layout') labelButton(control, 'Copy widget to another layout');
    if (action === 'pop-out') {
      labelButton(control, 'Pop out widget');
      control.hidden = !api?.prepareWidgetPopout;
    }
    control.addEventListener('click', (event) => widgetAction(action, card, widget, event));
    controls.append(control);
  }
  const groupGrip = node('span', 'group-grip', '⠿');
  groupGrip.title = 'Move widget group';
  groupGrip.setAttribute('aria-hidden', 'true');
  groupGrip.hidden = true;
  const tabs = node('div', 'widget-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Grouped widgets');
  tabs.hidden = true;
  titlebar.append(title, groupGrip, tabs, controls);
  tabs.addEventListener('lostpointercapture', finishGesture);
  const reveal = node('div', 'title-reveal');
  reveal.setAttribute('aria-hidden', 'true');
  const content = node('div', 'widget-content');
  const grips = ['n','ne','e','se','s','sw','w','nw'].map((edge) => {
    const grip = node('div', 'resize-grip');
    grip.dataset.edge = edge;
    grip.setAttribute('aria-hidden', 'true');
    grip.addEventListener('pointerdown', (event) => startGesture(event, card, widget, 'resize'));
    grip.addEventListener('lostpointercapture', finishGesture);
    return grip;
  });
  card.append(content, reveal, ...grips);
  card.prepend(titlebar);
  card.addEventListener('pointerdown', () => bringForward(card));
  card.addEventListener('pointerdown', (event) => {
    if (event.button === 1 && event.ctrlKey) startGesture(event, card, widget, 'drag');
  });
  content.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    widget.zoom = clamp(Math.round((widget.zoom + (event.deltaY < 0 ? .1 : -.1)) * 10) / 10, .5, 2);
    syncZoom(card, widget);
    save();
    window.dispatchEvent(new CustomEvent('afterglow-widget-zoom', { detail: { widgetId: widget.id, zoom: widget.zoom } }));
  }, { passive: false });
  card.addEventListener('pointerenter', (event) => {
    if (!gesture && !camera.panning && event.pointerType !== 'touch') triggerEffect('hover', event);
  });
  titlebar.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('button')) startGesture(event, card, widget, 'drag');
  });
  titlebar.addEventListener('lostpointercapture', finishGesture);
  if (widget.type !== 'lifx-room') {
    try {
      renderContent(content, widget);
    } catch (error) {
      // A broken widget renderer should not prevent this card (or later
      // widgets in drawWidgets) from being registered on the canvas.
      const detail = friendlyError(error, 'This widget could not be displayed.');
      content.replaceChildren(node('p', 'widget-error', `${definition.title} could not render: ${detail}`));
      content.querySelector('.widget-error')?.setAttribute('role', 'alert');
      report(`${definition.title} (${widget.type}) render failed: ${detail}`);
    }
  }
  syncWidget(card, widget);
  return card;
}

function bringForward(card) {
  if (layer >= 9000) {
    const ordered = [...cards.values()].sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
    layer = 10;
    ordered.forEach((entry) => { entry.style.zIndex = String(++layer); });
  }
  card.style.zIndex = String(++layer);
}

function roomStudioPoppedOut() {
  for (const record of [...poppedWidgets.values()]) {
    let closed = false;
    try { closed = Boolean(record.popup.closed); } catch { closed = true; }
    if (closed) record.restore?.({ redraw: false });
  }
  const record = [...poppedWidgets.values()].find(({ widget }) => widget.type === 'lifx-room');
  if (!record) return false;
  const { popup, widget } = record;
  try {
    if (popup.closed) {
      record.restore?.({ redraw: false });
      return false;
    }
    const card = [...popup.document.querySelectorAll('.widget')]
      .find((candidate) => candidate.dataset.widgetId === widget.id);
    const host = card?.querySelector('.widget-content');
    if (!host) {
      record.restore?.({ redraw: false });
      popup.close();
      return false;
    }
    // A live popup record is only authoritative if it owns the singleton
    // content. Reattach/render it when the popup survived but lost its child.
    mountRoomStudio(host);
    return popup.document.body.contains(roomContent);
  } catch {
    record.restore?.({ redraw: false });
    try { popup.close(); } catch { /* the popup may already be unavailable */ }
    return false;
  }
}

function widgetPoppedOut(widget) {
  return Boolean(widget && poppedWidgets.has(widget.id));
}

function visibleWidgets(current = layout(), overview = false) {
  return widgetCatalog.canvasWidgets(current.widgets, {
    overview,
    isEnabled: widgetEnabledInMode,
    isPoppedOut: widgetPoppedOut,
    isActiveGroupMember: (widget) => {
      if (!groups || !widget.groupId) return true;
      const members = groups.items(current, widget).filter((member) =>
        widgetEnabledInMode(member.type) && !widgetPoppedOut(member));
      if (!members.length) return false;
      const selected = groups.active(current, widget);
      return (members.includes(selected) ? selected : members[0]) === widget;
    },
  });
}

function updateRegionHeaderScale() {
  const scale = camera.getView().scale;
  scene.querySelectorAll('.layout-region-header').forEach((header) => {
    header.style.transform = 'scale(' + (1 / scale) + ')';
    header.style.transformOrigin = 'top left';
  });
}

function drawRegions() {
  scene.querySelectorAll('.layout-region').forEach((region) => region.remove());
  scene.querySelectorAll('.layout-region-header').forEach((header) => header.remove());
  const fragment = document.createDocumentFragment();
  const headerFragment = document.createDocumentFragment();
  for (const entry of state.layouts) {
    const bounds = regionBounds(entry);
    const frame = node('section', `layout-region${entry.id === state.active ? ' active' : ''}`);
    frame.dataset.layoutId = entry.id;
    Object.assign(frame.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
    const header = node('div', 'layout-region-header', entry.name);
    header.dataset.layoutId = entry.id;
    header.setAttribute('role', 'button');
    header.tabIndex = 0;
    header.setAttribute('aria-label', `Layout ${entry.name}. Drag to move this layout; click to open it.`);
    header.addEventListener('pointerdown', (event) => startRegionGesture(event, entry, frame));
    header.addEventListener('lostpointercapture', finishGesture);
    header.addEventListener('click', () => {
      if (performance.now() < (header.suppressClickUntil ?? 0)) return;
      activateLayout(entry.id);
    });
    header.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activateLayout(entry.id);
      }
    });
    Object.assign(header.style, { left: (bounds.x + 8) + 'px', top: (bounds.y - 38) + 'px' });
    frame.regionHeader = header;
    headerFragment.append(header);
    frame.addEventListener('click', (event) => {
      if (event.target === frame && scene.dataset.focus === 'overview') activateLayout(entry.id);
    });
    fragment.append(frame);
  }
  scene.prepend(fragment);
  scene.prepend(headerFragment);
  updateRegionHeaderScale();
}

function startRegionGesture(event, entry, frame) {
  if (event.button !== 0 || event.buttons !== 1 || camera.panning || gesture) return;
  event.stopPropagation();
  gesture = { mode: 'region', layout: entry, frame, handle: event.currentTarget, pointer: event.pointerId,
    startX: event.clientX, startY: event.clientY, originalRegion: { ...entry.region }, changed: false };
  gesture.handle.setPointerCapture(event.pointerId);
}

function drawGroupTabs(card, widget, current) {
  const title = card.querySelector('.title');
  const tabs = card.querySelector('.widget-tabs');
  const members = (groups?.items(current, widget) ?? [widget]).filter((member) =>
    widgetEnabledInMode(member.type) && !widgetPoppedOut(member));
  title.hidden = members.length > 1;
  card.querySelector('.group-grip').hidden = members.length < 2;
  tabs.hidden = members.length < 2;
  const signature = members.map((member) => member.id).join('|');
  if (tabs.memberIds === signature) return;
  tabs.memberIds = signature;
  tabs.replaceChildren();
  if (members.length < 2) return;
  for (const member of members) {
    const definition = registry[member.type];
    const tab = button(definition.title, 'widget-tab');
    tab.dataset.tabWidgetId = member.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(widget === member));
    labelButton(tab, definition.title);
    tab.addEventListener('pointerdown', (event) => startGesture(event, card, member, 'tab', widget));
    tab.addEventListener('click', () => {
      if (member === widget) return;
      groups.activate(current, member);
      drawWidgets();
      cards.get(member.id)?.querySelector('[aria-selected="true"]')?.focus();
      save();
    });
    tabs.append(tab);
  }
}

function animateFrom(card, previous) {
  const current = card.getBoundingClientRect();
  if (!current.width || !current.height || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = (previous.left - current.left) / camera.scale;
  const dy = (previous.top - current.top) / camera.scale;
  const sx = previous.width / current.width;
  const sy = previous.height / current.height;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < .01 && Math.abs(sy - 1) < .01) return;
  card.getAnimations().forEach((animation) => animation.cancel());
  card.animate([
    { transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
    { transformOrigin: 'top left', transform: 'none' },
  ], { duration: 260, easing: 'cubic-bezier(.2,.75,.25,1)' });
}

function drawWidgets(previousPositions = new Map()) {
  const current = layout();
  drawRegions();
  const overview = scene.dataset.focus === 'overview';
  const owners = overview ? state.layouts : [current];
  const requested = new Set(owners.flatMap((entry) => entry.widgets.map((widget) => widget.id)));
  for (const [id, card] of cards) {
    if (requested.has(id) || poppedWidgets.has(id)) continue;
    clearPeek(card);
    card.inert = true;
    card.querySelector('.widget-content')?.disposeRace?.();
    card.remove();
    cards.delete(id);
  }
  for (const owner of owners) {
    const visible = new Set(visibleWidgets(owner, overview).map((widget) => widget.id));
    for (const widget of owner.widgets) {
      if (poppedWidgets.has(widget.id)) continue;
      let card = cards.get(widget.id);
      const shown = visible.has(widget.id);
      const prior = shown ? previousPositions.get(widget.type) : undefined;
      if (!card && !shown) continue;
      if (!card) {
        card = createCard(widget);
        cards.set(widget.id, card);
        scene.append(card);
        bringForward(card);
        requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove('entering')));
      }
      card.dataset.layoutId = owner.id;
      const wasHidden = card.hidden;
      card.hidden = !shown;
      card.inert = !shown;
      card.classList.remove('leaving');
      if (!shown) clearPeek(card);
      syncWidget(card, widget);
      drawGroupTabs(card, widget, owner);
      if (prior) {
        card.classList.remove('entering');
        animateFrom(card, prior);
      } else if (shown && wasHidden) bringForward(card);
    }
  }
  const roomIsPoppedOut = roomStudioPoppedOut();
  const roomWidgets = owners.flatMap((entry) => entry.widgets.filter((widget) =>
    widget.type === 'lifx-room' && !poppedWidgets.has(widget.id)));
  const roomHosts = roomWidgets.map((widget) => {
    const card = cards.get(widget.id);
    return { widget, card, layoutId: ownerLayout(widget).id,
      visible: Boolean(card && !card.hidden && !card.inert), host: card?.querySelector('.widget-content') };
  });
  const popupOwner = roomIsPoppedOut ? { live: true, host: roomContent?.parentElement } : null;
  const roomHost = widgetCatalog.roomStudioMountTarget(roomHosts, current.id, popupOwner);
  if (roomWidgets.length || roomContent) mountRoomStudio(roomHost);
  for (const { widget, card, host: content } of roomHosts) {
    if (!content) continue;
    const hint = content.querySelector('.lifx-room-shared-hint');
    if (content === roomHost) hint?.remove();
    else if (!hint) content.append(node('p', 'widget-caption lifx-room-shared-hint',
      roomIsPoppedOut ? 'Room Studio is open in its pop-out. Return it to the canvas to use its controls here.'
        : 'Room Studio is shared across layouts. Its controls appear on the active Room Studio card.'));
    if (card && !card.hidden && content === roomHost && (!roomContent || !content.contains(roomContent))) {
      content.append(node('p', 'widget-error', 'Room Studio could not mount here. Use the refresh control or reopen this widget.'));
    }
  }
  refreshVisibleFeeds();
  $('empty').hidden = !widgetCatalog.showEmptyLayoutPrompt(canvasFocus, requested.size);
  if (!$('widget-menu').hidden) drawWidgetMenu();
}

function startGesture(event, card, widget, mode, activeWidget = widget, current = ownerLayout(widget)) {
  const middleDrag = event.button === 1 && event.ctrlKey && !event.target?.closest?.('button,input,select,textarea,a,[contenteditable="true"],.widget-tabs,.resize-grip');
  if ((!middleDrag && (event.button !== 0 || event.buttons !== 1)) || camera.panning || gesture || widget.locked || activeWidget.locked || (mode === 'resize' && widget.minimized)) return;
  if (mode !== 'tab') event.preventDefault();
  const handle = event.currentTarget;
  gesture = {
    card, widget, activeWidget, layout: current, mode, handle, edge: handle.dataset.edge, pointer: event.pointerId,
    startX: event.clientX, startY: event.clientY, original: geometry(activeWidget, current), saved: { x: widget.x, y: widget.y, width: widget.width, height: widget.height }, changed: false,
  };
  handle.setPointerCapture(event.pointerId);
  bringForward(card);
  if (mode === 'resize') {
    clearPeek(card);
    card.revealBlocked = true;
    card.classList.add('resizing');
  } else if (mode === 'drag') {
    card.classList.add('dragging');
    triggerEffect('drag-start', event, undefined, card);
  }
}

function groupTarget(current, point) {
  if (!groups) return undefined;
  const cardsAtPointer = new Set(document.elementsFromPoint(point.x, point.y)
    .map((element) => element.closest('.widget')).filter(Boolean));
  for (const card of cardsAtPointer) {
    if (card.inert) continue;
    if (card === current.card) {
      if (current.mode === 'tab') return undefined;
      continue;
    }
    const widget = current.layout.widgets.find((entry) => entry.id === card.dataset.widgetId);
    const title = card.querySelector(card.classList.contains('title-hidden') ? '.title-reveal' : '.widget-titlebar');
    if (!widget || widget.locked || !title.getClientRects().length || (widget.groupId && widget.groupId === current.widget.groupId)) return undefined;
    const bounds = title.getBoundingClientRect();
    if (point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom) return { card, widget };
    return undefined;
  }
}

function highlightGroupTarget(current, point) {
  const target = groupTarget(current, point);
  if (current.target?.card !== target?.card) {
    current.target?.card.classList.remove('group-target');
    target?.card.classList.add('group-target');
  }
  current.target = target;
}

function copyGroupGeometry(widget, dimensions = widget, current = ownerLayout(widget)) {
  if (!groups || !widget.groupId) return;
  const { x, y, width, height } = dimensions;
  for (const member of groups.items(current, widget)) Object.assign(member, { x, y, width, height });
}

function positionRegionFrame(frame, entry) {
  const bounds = regionBounds(entry);
  if (frame.regionHeader) Object.assign(frame.regionHeader.style, { left: (bounds.x + 8) + 'px', top: (bounds.y - 38) + 'px' });
  Object.assign(frame.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
  for (const widget of entry.widgets) {
    const card = cards.get(widget.id);
    if (card) applyGeometry(card, widget, entry);
  }
}

function transferWidget(source, destination, widget, worldX, worldY) {
  const moving = groups?.items(source, widget) ?? [widget];
  if (moving.some((member) => destination.widgets.some((existing) => existing.type === member.type))) return false;
  const groupId = widget.groupId;
  const groupState = groupId ? source.groups?.[groupId] : undefined;
  source.widgets = source.widgets.filter((member) => !moving.includes(member));
  destination.widgets.push(...moving);
  if (groupId && groupState) {
    destination.groups ??= {};
    destination.groups[groupId] = groupState;
    if (source.groups) delete source.groups[groupId];
  }
  for (const member of moving) setWidgetWorldPosition(member, worldX, worldY, destination);
  return true;
}

function snapWidgetCoordinate(value, event) {
  return state.widgetAppearance.snapToGrid && !event.shiftKey ? Math.round(value / widgetGridSize) * widgetGridSize : value;
}

function moveGesture(event, dropping = false) {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  if (gesture.mode === 'region') {
    const current = gesture;
    const dx = (event.clientX - current.startX) / camera.scale;
    const dy = (event.clientY - current.startY) / camera.scale;
    if (Math.hypot(dx, dy) * camera.scale < 3 && !current.changed) return;
    current.changed = true;
    current.layout.region.x = current.originalRegion.x + dx;
    current.layout.region.y = current.originalRegion.y + dy;
    current.handle.suppressClickUntil = performance.now() + 500;
    positionRegionFrame(current.frame, current.layout);
    return;
  }
  const { card, widget, mode, original, layout: current } = gesture;
  const dx = (event.clientX - gesture.startX) / camera.scale;
  const dy = (event.clientY - gesture.startY) / camera.scale;
  if (Math.hypot(dx, dy) * camera.scale < (mode === 'tab' ? 7 : 2) && !gesture.changed) return;
  gesture.changed = true;
  if (mode === 'tab') {
    if (!gesture.ghost) {
      gesture.ghost = node('div', 'tab-drag-ghost', registry[widget.type].title);
      scene.append(gesture.ghost);
    }
    const point = camera.toWorld(event.clientX + 10, event.clientY + 10);
    gesture.ghost.style.left = `${point.x}px`;
    gesture.ghost.style.top = `${point.y}px`;
    highlightGroupTarget(gesture, pointerPosition);
    return;
  }
  const snap = (value) => dropping ? snapWidgetCoordinate(value, event) : value;
  if (mode === 'drag') {
    setWidgetWorldPosition(widget, snap(original.x + dx), snap(original.y + dy), current);
    highlightGroupTarget(gesture, pointerPosition);
  } else {
    const edge = gesture.edge || 'se';
    const left = edge.includes('w') ? Math.min(snap(original.x + dx) - original.x, original.width - minWidgetWidth) : 0;
    const top = edge.includes('n') ? Math.min(snap(original.y + dy) - original.y, original.height - minWidgetHeight) : 0;
    setWidgetWorldPosition(widget, original.x + left, original.y + top, current);
    widget.width = edge.includes('e') ? Math.max(minWidgetWidth, snap(original.x + original.width + dx) - original.x) : original.width - left;
    widget.height = edge.includes('s') ? Math.max(minWidgetHeight, snap(original.y + original.height + dy) - original.y) : original.height - top;
  }
  applyGeometry(card, widget, current);
}

function finishGesture(event) {
  if (!gesture || (event && event.pointerId !== gesture.pointer)) return;
  const current = gesture;
  if (current.moveFrame !== undefined) cancelAnimationFrame(current.moveFrame);
  const { card, widget, handle, pointer, changed, mode } = current;
  const dropped = event?.type === 'pointerup' && changed;
  if (mode === 'region') {
    gesture = undefined;
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
    if (!changed && event?.type === 'pointerup') activateLayout(current.layout.id);
    else if (changed) {
      // A moved footprint invalidates its previously saved framing; the next
      // single click fits the layout at its new canvas location.
      current.layout.view = undefined;
      drawWidgets();
      save();
    }
    return;
  }
  const target = dropped && mode !== 'resize' ? groupTarget(current, pointerPosition) : undefined;
  gesture = undefined;
  if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
  current.target?.card.classList.remove('group-target');
  current.ghost?.remove();
  card.classList.remove('dragging', 'resizing');
  if (mode === 'drag' && event?.type === 'pointerup') triggerEffect('drag-end', event, undefined, card);
  clearPeek(card);
  if (mode === 'resize') card.revealBlocked = overTitleArea(card, pointerPosition);
  if (!changed) return;
  if (mode === 'drag' && dropped) {
    const source = current.layout;
    const point = pointerPosition && camera.toWorld(pointerPosition.x, pointerPosition.y);
    const destination = layoutAtWorldPoint(point);
    if (destination && destination.id !== source.id) {
      const sourceRegion = source.region ?? { x: 0, y: 0 };
      const worldX = sourceRegion.x + widget.x;
      const worldY = sourceRegion.y + widget.y;
      if (!transferWidget(source, destination, widget, worldX, worldY)) {
        Object.assign(widget, current.saved);
        report('That layout already contains this widget type.');
      } else {
        refreshRegionBounds(source);
        refreshRegionBounds(destination);
        report(`${registry[widget.type]?.title || widget.type} moved to ${destination.name}`);
      }
      drawLayouts();
      drawWidgets();
      save();
      return;
    }
  }
  if (mode === 'tab' && dropped) {
    const source = current.layout;
    const destination = layoutAtWorldPoint(pointerPosition && camera.toWorld(pointerPosition.x, pointerPosition.y));
    if (destination && destination.id !== source.id) {
      Object.assign(widget, current.saved);
      drawWidgets();
    report('Drag the grouped widget title bar to move the group together.');
      return;
    }
  }
  if (target) {
    if (mode === 'tab') groups.detach(current.layout, widget);
    groups.merge(current.layout, widget, target.widget);
    copyGroupGeometry(widget, target.widget, current.layout);
    drawWidgets();
    bringForward(cards.get(widget.id));
    report('Widgets grouped');
  } else if (mode === 'tab') {
    if (!dropped || overTitleArea(card, pointerPosition)) return;
    const point = camera.toWorld(pointerPosition.x - 16, pointerPosition.y - 18);
    groups.detach(current.layout, widget);
    setWidgetWorldPosition(widget, snapWidgetCoordinate(point.x, event), snapWidgetCoordinate(point.y, event), current.layout);
    drawWidgets();
    bringForward(cards.get(widget.id));
    report(`${registry[widget.type].title} detached`);
  } else {
    copyGroupGeometry(widget, widget, current.layout);
  }
  refreshRegionBounds(current.layout);
  drawRegions();
  save();
}

const weatherCode = new Map([
  [0, 'Clear sky'], [1, 'Mainly clear'], [2, 'Partly cloudy'], [3, 'Overcast'], [45, 'Fog'], [48, 'Rime fog'],
  [51, 'Light drizzle'], [53, 'Drizzle'], [55, 'Heavy drizzle'], [56, 'Freezing drizzle'], [57, 'Freezing drizzle'],
  [61, 'Light rain'], [63, 'Rain'], [65, 'Heavy rain'], [66, 'Freezing rain'], [67, 'Freezing rain'],
  [71, 'Light snow'], [73, 'Snow'], [75, 'Heavy snow'], [77, 'Snow grains'], [80, 'Light showers'], [81, 'Showers'],
  [82, 'Heavy showers'], [85, 'Snow showers'], [86, 'Snow showers'], [95, 'Thunderstorm'], [96, 'Thunderstorm with hail'], [99, 'Thunderstorm with hail'],
]);
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const clockTime = new Intl.DateTimeFormat('en-US', { hour:'numeric', minute:'2-digit', second:'2-digit' });
const clockDate = new Intl.DateTimeFormat('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric' });
function formatClock(now) {
  return { time:clockTime.format(now), date:clockDate.format(now) };
}
function updateClock() {
  const now = new Date();
  const values = formatClock(now);
  for (const card of cards.values()) {
    const content = card.querySelector('.clock-content');
    if (!content) continue;
    const selection = content.ownerDocument.getSelection();
    for (const kind of ['time','date']) {
      const element = content.querySelector('.clock-' + kind);
      if (selection && !selection.isCollapsed && selection.containsNode(element, true)) continue;
      if (element.textContent !== values[kind]) element.textContent = values[kind];
    }
  }
}
const available = (value, suffix = '') => Number.isFinite(value) ? `${Math.round(value)}${suffix}` : '—';
const daylight = (value) => typeof value === 'string' && value.includes('T') ? value.split('T')[1].slice(0, 5) : '—';

function metrics(values) {
  const grid = node('div', 'metrics');
  for (const [title, value] of values) {
    const metric = node('div', 'metric', title);
    metric.append(node('strong', '', value));
    grid.append(metric);
  }
  return grid;
}

function showWeather(target, data) {
  const current = data?.current;
  if (!current) throw new Error('Weather data unavailable');
  const daily = data.daily || {};
  const code = current.weather_code;
  const symbol = code <= 1 ? '☀' : code <= 48 ? '☁' : code >= 95 ? 'ϟ' : code >= 71 && code <= 77 || code >= 85 && code <= 86 ? '❄' : '☂';
  const hero = node('div', 'weather-hero');
  hero.dataset.condition = code <= 1 ? 'clear' : code >= 95 ? 'storm' : 'cloud';
  const summary = node('div', 'weather-reading');
  summary.append(node('div', 'temp', available(current.temperature_2m, '°F')),
    node('div', 'weather-summary', weatherCode.get(code) || 'Current conditions'));
  const condition = node('span', 'weather-symbol', symbol);
  condition.setAttribute('aria-hidden', 'true');
  hero.append(summary, condition);
  target.replaceChildren(hero,
    metrics([
      ['Feels like', available(current.apparent_temperature, '°F')],
      ['Humidity', available(current.relative_humidity_2m, '%')],
      ['Wind', available(current.wind_speed_10m, ' km/h')],
      ['Low / high', `${available(daily.temperature_2m_min?.[0], '°')} / ${available(daily.temperature_2m_max?.[0], '°')}`],
      ['Sunrise', daylight(daily.sunrise?.[0])],
      ['Sunset', daylight(daily.sunset?.[0])],
    ]),
  );
  if (data._stale) target.append(node('p', 'widget-caption', 'Last saved weather reading'));
}

function showPrices(target, data) {
  const list = node('ul', 'data-list');
  for (const [code, name, ticker] of [['bitcoin', 'Bitcoin', 'BTC'], ['ethereum', 'Ethereum', 'ETH'], ['solana', 'Solana', 'SOL']]) {
    const asset = data?.[code];
    const item = node('li', 'asset-row');
    const label = node('div');
    label.append(node('strong', '', name), node('small', '', ticker));
    const value = node('div', 'asset-price');
    value.append(node('strong', '', Number.isFinite(asset?.usd) ? money.format(asset.usd) : '—'));
    const change = asset?.usd_24h_change;
    value.append(node('small', change < 0 ? 'negative' : 'positive', Number.isFinite(change) ? `${change >= 0 ? '+' : ''}${change.toFixed(2)}%` : '—'));
    item.append(label, value);
    list.append(item);
  }
  target.replaceChildren(list);
}

function showNews(target, data) {
  if (!Array.isArray(data) || !data.length) throw new Error('No stories available');
  const list = node('ul', 'data-list');
  for (const story of data) {
    if (!story?.title) continue;
    const item = node('li');
    const title = button(story.title, 'news-title');
    const caption = node('div', 'widget-caption', `${story.score ?? 0} points · ${story.by || 'Hacker News'}`);
    title.disabled = !Number.isSafeInteger(story.id) || !api?.openStory;
    title.addEventListener('click', async () => {
      try {
        await api.openStory(story.id);
      } catch {
        report('The story could not be opened.');
      }
    });
    item.append(title, caption);
    list.append(item);
  }
  target.replaceChildren(list);
}

function weatherSearch(content, widget, locationLabel, refresh) {
  const form = node('form', 'weather-form');
  const input = node('input');
  input.placeholder = 'Find a city';
  input.setAttribute('aria-label', 'Find a weather location');
  input.required = true;
  input.minLength = 2;
  input.maxLength = 100;
  const submit = node('button', '', 'Search');
  submit.type = 'submit';
  const candidates = node('select', 'weather-results');
  candidates.hidden = true;
  candidates.setAttribute('aria-label', 'Matching locations');
  const message = node('div', 'widget-caption');
  let results = [];
  form.append(input, submit);
  content.append(form, candidates, message);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (name.length < 2) return;
    submit.disabled = true;
    candidates.hidden = true;
    message.textContent = '';
    try {
      const response = await api?.fetchWidget('weatherSearch', { name });
      results = (response?.results || []).filter((entry) => Number.isFinite(entry.latitude) && Number.isFinite(entry.longitude));
      if (!results.length) throw new Error('No matching locations');
      const selectLabel = node('option', '', 'Select a location');
      selectLabel.value = '';
      candidates.replaceChildren(selectLabel);
      for (const [index, entry] of results.entries()) {
        const option = node('option', '', [entry.name, entry.admin1, entry.country].filter(Boolean).join(', '));
        option.value = String(index);
        candidates.append(option);
      }
      candidates.hidden = false;
      candidates.focus();
    } catch (error) {
      message.textContent = friendlyError(error, 'Location search unavailable');
    } finally {
      submit.disabled = false;
    }
  });
  candidates.addEventListener('change', () => {
    if (!candidates.value) return;
    const entry = results[Number(candidates.value)];
    widget.location = { name: [entry.name, entry.admin1 || entry.country].filter(Boolean).join(', '), latitude: entry.latitude, longitude: entry.longitude };
    locationLabel.textContent = widget.location.name;
    candidates.hidden = true;
    input.value = '';
    save();
    refresh();
    window.dispatchEvent(new Event('afterglow-weather-location'));
  });
}

function mountRoomStudio(target) {
  if (!roomParking) {
    roomParking = node('div');
    roomParking.hidden = true;
    document.body.append(roomParking);
  }
  if (!roomContent) {
    // Keep the room view connected so switching layouts preserves active effects and audio.
    roomContent = node('div');
    roomParking.append(roomContent);
  }
  if (roomContent && widgetCatalog.roomStudioNeedsRender(roomContentReady, roomContent.childNodes.length)) {
    roomContentReady = false;
    try {
      roomContent.replaceChildren();
      renderContent(roomContent, state.lifxRoom);
      roomContentReady = true;
    } catch (error) {
      roomContent.replaceChildren(node('p', 'widget-error', friendlyError(error, 'Room Studio could not render.')));
      report(friendlyError(error, 'Room Studio could not render.'));
    }
  }
  const parent = target?.isConnected ? target : roomParking;
  if (roomContent && roomContent.parentElement !== parent) parent.append(roomContent);
}

function renderContent(content, widget) {
  if (widget.type === 'crypto' && window.AfterglowCrypto) {
    window.AfterglowCrypto.render(content, widget, { node, button, labelButton, api, friendlyError, save });
    return;
  }
  if (Object.hasOwn(extras?.registry ?? {}, widget.type)) {
    extras.render(content, widget, { save, report, node, button, labelButton, api, lifxRoom: state.lifxRoom,
      addRoomConcert: () => addWidget('room-concert', null, ownerLayout(widget)), openConnections: openSettings,
      createAdventureLayout: createRpgAdventureLayout,
      getProjectedSaveId: () => state.layouts.flatMap(entry => entry.widgets)
        .find(entry => entry.type === 'descend-3d' && entry.extra?.campaign3dSaveId)?.extra.campaign3dSaveId,
      getLayoutWidgets: () => ownerLayout(widget).widgets, isCanvasInteracting: () => Boolean(gesture || camera.panning), isWidgetViewed });
    return;
  }
  if (widget.type === 'notes') {
    const notes = node('textarea', 'notes');
    notes.value = widget.note;
    notes.placeholder = 'Write a note…';
    notes.setAttribute('aria-label', 'Layout note');
    const count = node('output', 'note-count');
    const refreshCount = () => {
      const words = notes.value.trim().match(/\S+/g)?.length || 0;
      count.textContent = words + (words === 1 ? ' word' : ' words');
    };
    notes.addEventListener('input', () => {
      widget.note = notes.value;
      refreshCount();
      save();
    });
    refreshCount();
    content.classList.add('notes-content');
    content.append(notes, count);
    return;
  }
  if (widget.type === 'clock') {
    content.classList.add('clock-content');
    const initial = formatClock(new Date());
    content.append(node('div', 'clock-time', initial.time), node('div', 'clock-date', initial.date));
    return;
  }
  const weather = widget.type === 'weather';
  const source = weather ? widget.location.name : widget.type === 'crypto' ? 'CoinGecko · USD' : 'Hacker News';
  const heading = node('div', 'widget-heading');
  const locationLabel = node('span', '', source);
  const refreshButton = button('↻', 'icon-button');
  labelButton(refreshButton, 'Refresh widget data');
  heading.append(locationLabel, refreshButton);
  if (weather) {
    const openMap = button('Map');
    openMap.addEventListener('click', (event) => {
      const current = ownerLayout(widget);
      const map = current.widgets.find((entry) => entry.type === 'weathermap');
      if (!map) addWidget('weathermap', event, current);
      else {
        map.minimized = false;
        if (map.groupId) groups?.activate(current, map);
        drawWidgets();
        bringForward(cards.get(map.id));
        save();
      }
    });
    heading.append(openMap);
  }
  const result = node('div');
  const error = node('p', 'widget-error');
  error.hidden = true;
  error.setAttribute('role', 'status');
  content.append(heading, error, result);
  let request = 0;
  let lastAttempt = 0;
  const refresh = async () => {
    const current = ++request;
    lastAttempt = Date.now();
    refreshButton.disabled = true;
    error.hidden = false;
    error.textContent = 'Loading…';
    try {
      if (!api?.fetchWidget) throw new Error('Desktop data service unavailable');
      const payload = await api.fetchWidget(widget.type, weather ? widget.location : undefined);
      if (current !== request) return;
      if (weather) showWeather(result, payload);
      else if (widget.type === 'crypto') showPrices(result, payload);
      else showNews(result, payload);
      error.hidden = true;
    } catch (issue) {
      if (current !== request) return;
      error.textContent = friendlyError(issue, 'Data unavailable. Check your connection and retry.');
    } finally {
      if (current === request) refreshButton.disabled = false;
    }
  };
  content.refreshIfStale = () => {
    if (!refreshButton.disabled && Date.now() - lastAttempt >= refreshInterval) refresh();
  };
  refreshButton.addEventListener('click', refresh);
  if (weather) weatherSearch(content, widget, locationLabel, refresh);
  refresh();
}

function isWidgetViewed(element) {
  const doc = element.ownerDocument;
  const card = element.closest('.widget');
  if (!doc.defaultView || doc.hidden || card?.hidden || card?.inert || card?.classList.contains('minimized')) return false;
  if (doc === document && !overlayVisible) return false;
  if (doc !== document && ![...poppedWidgets.values()].some(({ popup, visible }) => visible && !popup.closed && popup.document === doc)) return false;
  const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && right > 0 && bottom > 0 && left < doc.defaultView.innerWidth && top < doc.defaultView.innerHeight;
}

function refreshVisibleFeeds() {
  if (overlayVisible) {
    const owners = canvasFocus === 'overview' ? state.layouts : [layout()];
    for (const widget of owners.flatMap((entry) => visibleWidgets(entry))) {
      if (!widget.minimized) cards.get(widget.id)?.querySelector('.widget-content')?.refreshIfStale?.();
    }
  }
  for (const { widget, popup, visible } of poppedWidgets.values()) {
    if (widgetEnabledInMode(widget.type) && visible && !popup.closed && !popup.document.hidden) {
      cards.get(widget.id)?.querySelector('.widget-content')?.refreshIfStale?.();
    }
  }
}

function syncBackground() {
  const background = state.background;
  const backdrop = $('backdrop');
  backdrop.style.opacity = String(clamp(background.opacity, 0, 100) / 100);
  const key = [background.type, background.color, background.media?.url].join('|');
  if (key === backdropKey) return;
  backdropKey = key;
  backdrop.replaceChildren();
  backdrop.style.background = '';
  if (background.type === 'color') backdrop.style.background = background.color;
  if (background.type !== 'media' || !background.media) return;
  const media = background.media;
  const element = node(media.kind === 'video' ? 'video' : 'img');
  if (media.kind === 'video') {
    element.autoplay = true;
    element.muted = true;
    element.loop = true;
    element.playsInline = true;
  } else {
    element.alt = '';
  }
  element.addEventListener('error', () => report('Background media could not be loaded.'));
  element.src = media.url;
  backdrop.append(element);
}

function syncThemeRotationControls() {
  $('theme-rotation-enabled').checked = state.themeRotation.enabled;
  $('theme-rotation-mode').value = state.themeRotation.mode;
  $('theme-rotation-interval').value = state.themeRotation.intervalMinutes;
  $('theme-rotation-interval-value').value = `${state.themeRotation.intervalMinutes} min`;
  $('theme-rotation-fade').value = state.themeRotation.fadeSeconds;
  $('theme-rotation-fade-value').value = `${state.themeRotation.fadeSeconds} sec`;
  $('theme-rotation-mode').disabled = !state.themeRotation.enabled;
  $('theme-rotation-interval').disabled = !state.themeRotation.enabled;
  $('theme-rotation-fade').disabled = !state.themeRotation.enabled;
}

function syncSettings() {
  drawPrivateWidgetSettings();
  document.body.dataset.theme = state.theme;
  document.body.dataset.themedScene = String(themeGroups['Music & bands'].includes(state.theme) ||
    themeGroups['Avatar: The Last Airbender'].includes(state.theme));
  $('theme-options').querySelectorAll('button').forEach((option) => {
    if (option.dataset.theme) option.setAttribute('aria-pressed', String(option.dataset.theme === state.theme));
  });
  syncThemeRotationControls();
  const background = state.background;
  $('background-type').value = background.type;
  $('background-color').value = background.color;
  $('background-opacity').value = background.opacity;
  $('opacity-value').value = `${background.opacity}%`;
  $('media-name').textContent = background.media?.name || 'No media selected';
  const appearance = state.widgetAppearance;
  $('widget-snap-grid').checked = appearance.snapToGrid;
  $('widget-material').value = appearance.material;
  document.body.dataset.material = appearance.material;
  $('widget-padding').value = appearance.padding;
  $('padding-value').value = `${appearance.padding} px`;
  $('widget-glow').value = appearance.glow;
  $('widget-motion').value = appearance.motion;
  $('background-effects').checked = appearance.effectsEnabled;
  $('widget-motion').disabled = !appearance.effectsEnabled;
  $('glow-value').value = `${appearance.glow}%`;
  document.body.style.setProperty('--widget-padding', `${appearance.padding}px`);
  document.body.style.setProperty('--widget-glow', `${appearance.glow * .45}px`);
  for (const { popup } of poppedWidgets.values()) if (!popup.closed) applyPopoutAppearance(popup.document.body);
  for (const card of cards.values()) card.querySelector('.widget-content')?.refreshRaceTheme?.();
  syncBackground();
}

function updateBackground(changes) {
  Object.assign(state.background, changes);
  syncSettings();
  syncThemeArtwork(state.theme);
  syncCanvasMouseRouting();
  save();
}

function syncShortcut() {
  $('shortcut-label').textContent = shortcut.split('+').join(' + ');
  $('shortcut-input').value = shortcut;
  $('shortcut-error').textContent = '';
}

async function initShortcut() {
  try {
    if (api?.getHotkey) shortcut = await api.getHotkey() || shortcut;
  } finally {
    syncShortcut();
  }
}

async function saveShortcut(event) {
  event.preventDefault();
  const value = $('shortcut-input').value.trim();
  try {
    if (!api?.setHotkey) throw new Error('Shortcut settings require the desktop app.');
    const result = await api.setHotkey(value);
    if (!result?.ok) throw new Error(result?.error || 'The shortcut could not be registered.');
    shortcut = result.shortcut || value;
    syncShortcut();
    report('Shortcut updated');
  } catch (error) {
    $('shortcut-error').textContent = friendlyError(error, 'Could not save the shortcut.');
  }
}

async function chooseMedia() {
  const control = $('media-pick');
  control.disabled = true;
  try {
    if (!api?.pickMedia) throw new Error('File selection requires the desktop app.');
    const media = await api.pickMedia();
    if (media) updateBackground({ type: 'media', media });
  } catch (error) {
    report(friendlyError(error, 'The background file could not be opened.'));
  } finally {
    control.disabled = false;
  }
}

function createThemeOption(id, grid) {
  const row = node('div', 'theme-option-row');
  const option = button('');
  option.dataset.theme = id;
  option.append(node('span', `theme-swatch ${id}`), document.createTextNode(themes[id]));
  option.addEventListener('click', () => applyTheme(id, true));
  const isFavorite = state.themeFavorites.includes(id);
  const favorite = button(isFavorite ? '★' : '☆', 'theme-favorite');
  favorite.title = isFavorite ? 'Remove from favorites' : 'Add to favorites';
  favorite.setAttribute('aria-label', `${favorite.title}: ${themes[id]}`);
  favorite.setAttribute('aria-pressed', String(isFavorite));
  favorite.addEventListener('click', () => {
    state.themeFavorites = state.themeFavorites.includes(id)
      ? state.themeFavorites.filter((value) => value !== id) : [...state.themeFavorites, id];
    save(); renderThemeOptions(); syncSettings();
  });
  const cycleLabel = node('label', 'theme-cycle-label');
  const cycle = node('input', 'theme-cycle-check');
  cycle.type = 'checkbox';
  cycle.checked = state.themeRotation.selected.includes(id);
  cycle.setAttribute('aria-label', `Include ${themes[id]} in theme rotation`);
  cycle.addEventListener('change', () => {
    state.themeRotation.selected = cycle.checked
      ? [...new Set([...state.themeRotation.selected, id])]
      : state.themeRotation.selected.filter((value) => value !== id);
    save();
  });
  cycleLabel.append(cycle, node('span', '', 'Cycle'));
  row.append(option, favorite, cycleLabel);
  grid.append(row);
}

function renderThemeOptions() {
  const root = $('theme-options');
  root.replaceChildren();
  const groups = [
    ...(state.themeFavorites.length ? [['★ Favorites', state.themeFavorites]] : []),
    ...Object.entries(themeGroups),
  ];
  for (const [group, values] of groups) {
    const section = node('section', 'theme-options-group');
    section.append(node('h3', '', group));
    const grid = node('div', 'theme-options-grid');
    for (const id of [...new Set(values)]) if (Object.hasOwn(themes, id)) createThemeOption(id, grid);
    section.append(grid);
    root.append(section);
  }
}
renderThemeOptions();

$('layout-add').addEventListener('click', () => openLayoutDialog('add'));
$('layout-remove').addEventListener('click', () => openLayoutDialog('remove'));
$('layout-cancel').addEventListener('click', () => $('layout-dialog').close());
$('layout-form').addEventListener('submit', submitLayout);
$('widget-add').addEventListener('click', () => toggleMenu());
$('empty-add').addEventListener('click', () => toggleMenu(true));
function openSettings(connection) {
  toggleMenu(false);
  syncShortcut();
  $('settings').showModal();
  drawPrivateWidgetSettings();
  if (privateMode) requestAnimationFrame(() => $('private-widget-settings').scrollIntoView({ block: 'nearest' }));
  window.AfterglowLocalWidgets.mountConnections($('local-connections'), { node, button, api }, connection);
  if (connection) {
    const section = [...$('local-connections').children].find((child) => child.dataset.service === connection);
    const summary = section?.querySelector('summary');
    summary?.focus({ preventScroll: true });
    (section || $('connections-section')).scrollIntoView({ block: 'start' });
  }
}
$('settings-open').addEventListener('click', () => openSettings());
$('settings-connections').addEventListener('click', () => $('connections-section').scrollIntoView({ block: 'start' }));
$('settings-close').addEventListener('click', () => $('settings').close());
$('background-type').addEventListener('change', (event) => updateBackground({ type: event.target.value }));
$('background-color').addEventListener('input', (event) => updateBackground({ type: 'color', color: event.target.value }));
$('background-opacity').addEventListener('input', (event) => updateBackground({ opacity: Number(event.target.value) }));
$('theme-rotation-enabled').addEventListener('change', (event) => {
  state.themeRotation.enabled = event.target.checked;
  lastThemeAppliedAt = Date.now();
  syncThemeRotationControls(); save();
});
$('theme-rotation-mode').addEventListener('change', (event) => {
  state.themeRotation.mode = event.target.value === 'shuffle' ? 'shuffle' : 'ordered';
  save();
});
$('theme-rotation-interval').addEventListener('input', (event) => {
  state.themeRotation.intervalMinutes = clamp(Number(event.target.value), 1, 180);
  syncThemeRotationControls(); save();
});
$('theme-rotation-fade').addEventListener('input', (event) => {
  state.themeRotation.fadeSeconds = clamp(Number(event.target.value), 2, 12);
  syncThemeRotationControls(); save();
});
for (const [input, property] of [['widget-padding', 'padding'], ['widget-glow', 'glow']]) {
  $(input).addEventListener('input', (event) => {
    state.widgetAppearance[property] = Number(event.target.value);
    syncSettings();
    save();
  });
}
$('widget-motion').addEventListener('change', (event) => {
  state.widgetAppearance.motion = event.target.value;
  save();
});
$('background-effects').addEventListener('change', (event) => {
  state.widgetAppearance.effectsEnabled = event.target.checked;
  $('widget-motion').disabled = !event.target.checked;
  if (event.target.checked) triggerEffect('open');
  else effects?.clear();
  save();
});
$('widget-material').addEventListener('change', (event) => {
  state.widgetAppearance.material = event.target.value;
  syncSettings();
  save();
});
$('widget-snap-grid').addEventListener('change', (event) => {
  state.widgetAppearance.snapToGrid = event.target.checked;
  save();
});
$('restore-titles').addEventListener('click', () => {
  for (const widget of layout().widgets) widget.titleHidden = false;
  drawWidgets();
  save();
  report('Title bars restored');
});
$('media-pick').addEventListener('click', chooseMedia);
$('shortcut-form').addEventListener('submit', saveShortcut);
$('overlay-hide').addEventListener('click', () => api?.hideOverlay());
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('widget-menu').hidden) {
    toggleMenu(false);
    $('widget-add').focus();
  }
});
window.addEventListener('pointerdown', (event) => { pressedPointers.add(event.pointerId); lastInteraction = performance.now(); }, true);
function endTitleInteraction(event) {
  pressedPointers.delete(event.pointerId);
  lastInteraction = performance.now();
}
window.addEventListener('pointerup', endTitleInteraction, true);
window.addEventListener('pointercancel', endTitleInteraction, true);
window.addEventListener('keydown', () => { lastInteraction = performance.now(); });
window.addEventListener('wheel', () => { lastInteraction = performance.now(); }, {passive:true});
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('#widget-menu,#widget-add,#empty-add')) toggleMenu(false);
});
window.addEventListener('pointermove', (event) => {
  trackMouse(event);
  if (gesture?.pointer !== event.pointerId) return;
  const current = gesture;
  current.pendingMove = event;
  if (current.moveFrame !== undefined) return;
  current.moveFrame = requestAnimationFrame(() => {
    current.moveFrame = undefined;
    if (gesture !== current) return;
    const move = current.pendingMove;
    current.pendingMove = undefined;
    moveGesture(move);
  });
});
window.addEventListener('pointerup', (event) => {
  pointerPosition = { x: event.clientX, y: event.clientY };
  if (gesture?.pointer === event.pointerId && (gesture.pendingMove || gesture.changed)) moveGesture(event, true);
  finishGesture(event);
});
window.addEventListener('pointercancel', finishGesture);
window.addEventListener('blur', () => {
  finishGesture();
  pressedPointers.clear();
  pointerPosition = undefined;
  for (const card of cards.values()) clearPeek(card);
});
let mouseUpdatedAt = -Infinity;
function trackMouse(event) {
  if (event.pointerType === 'touch') return;
  pointerPosition = { x: event.clientX, y: event.clientY };
  mouseUpdatedAt = performance.now();
  if (!gesture && !camera.panning) updateTitleHover(pointerPosition);
}
window.addEventListener('mousemove', trackMouse, true);
window.addEventListener('mouseout', (event) => {
  if (event.relatedTarget) return;
  pointerPosition = undefined;
  mouseUpdatedAt = performance.now();
  updateTitleHover(undefined);
});
let samplingPointer = false;
setInterval(async () => {
  if (samplingPointer || document.hidden || gesture || camera.panning || !cards.size) return;
  let point = pointerPosition;
  if (api?.getPointerPosition && !hoveredWidget(point) && performance.now() - mouseUpdatedAt > 180) {
    samplingPointer = true;
    const lastMouse = mouseUpdatedAt;
    try {
      const sampled = await api.getPointerPosition();
      point = lastMouse === mouseUpdatedAt ? sampled ?? pointerPosition : pointerPosition;
    } catch {
      // The direct reveal control and DOM input still work if native sampling fails.
    } finally {
      samplingPointer = false;
    }
  }
  updateTitleHover(point);
}, 60);

syncSettings();
syncThemeArtwork(state.theme);
drawLayouts();
drawWidgets();
if (!layout().view) fitLayoutContents();
triggerEffect('startup');
initShortcut().catch(() => report('Shortcut status unavailable'));
setInterval(updateClock, 1000);
setInterval(() => {
  const rotation = state.themeRotation;
  if (!rotation.enabled || Date.now() - lastThemeAppliedAt < rotation.intervalMinutes * 60000) return;
  const selected = Object.keys(themes).filter(id => rotation.selected.includes(id));
  if (selected.length < 2) return;
  let next;
  if (rotation.mode === 'shuffle') {
    const choices = selected.filter(id => id !== state.theme);
    next = choices[Math.floor(Math.random() * choices.length)];
  } else {
    const current = selected.indexOf(state.theme);
    next = selected[(current + 1 + selected.length) % selected.length];
  }
  applyTheme(next, true);
}, 1000);
setInterval(refreshVisibleFeeds, 30000);
let visibilityRefreshTimer;
function updateOverlayVisibility(visible) {
  if (overlayVisible === visible) return;
  overlayVisible = visible;
  clearTimeout(visibilityRefreshTimer);
  if (!visible) {
    pointerPosition = undefined;
    for (const card of cards.values()) clearPeek(card);
    effects?.clear();
  } else {
    triggerEffect('open');
    visibilityRefreshTimer = setTimeout(refreshVisibleFeeds, 250);
  }
}
if (api?.onOverlayVisibility) api.onOverlayVisibility(updateOverlayVisibility);
else document.addEventListener('visibilitychange', () => updateOverlayVisibility(!document.hidden));
api?.onWidgetPopoutVisibility?.((name, visible) => {
  for (const record of poppedWidgets.values()) if (record.name === name) record.visible = visible;
});
