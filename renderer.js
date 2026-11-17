'use strict';

const $ = (id) => document.getElementById(id);
const api = window.overlayAPI;
const extras = window.AfterglowExtras;
const groups = window.AfterglowGroups;
const effects = window.AfterglowEffects;
const storageKey = 'glass-overlay.v1';
const workspace = $('workspace');
const scene = $('canvas-scene');
const themes = {
  spectrum: 'Spectrum', nord: 'Nord', dracula: 'Dracula', cyberpunk: 'Cyberpunk', everforest: 'Everforest',
  aqua: 'Aqua', synthwave: 'Synthwave', forest: 'Forest', mountain: 'Mountain',
  desert: 'Desert', cyber: 'Cyber', music: 'Music', holiday: 'Holiday',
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
const uid = () => crypto.randomUUID();
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
const titleHeight = 40;
const revealDelay = 2000;
const refreshInterval = 5 * 60 * 1000;
let gesture;
let layer = 10;
let layoutAction = 'add';
let shortcut = 'Shift+Tab';
let backdropKey = '';
let pointerPosition;
let cameraSaveTimer;
let roomContent;
let roomParking;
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
    titleHidden: false, locked: false, minimized: false, zoom: 1, note: '', location: { ...boardman },
  };
}

function defaultState() {
  const initial = { id: 'default', name: 'Main', widgets: ['weather', 'clock', 'notes'].map(createWidget) };
  initial.widgets[1].x = 342;
  initial.widgets[1].y = 24;
  initial.widgets[2].x = 342;
  initial.widgets[2].y = 207;
  return {
    layouts: [initial], active: initial.id, theme: 'spectrum',
    lifxRoom: { id: uid(), type: 'lifx-room', extra: {} },
    background: { type: 'theme', color: '#111825', opacity: 72, media: null },
    widgetAppearance: { padding: 6, glow: 15, material: 'tinted', motion: 'full' },
  };
}

function savedView(view) {
  return {
    x: Number.isFinite(view?.x) ? view.x : 0,
    y: Number.isFinite(view?.y) ? view.y : 0,
    scale: Number.isFinite(view?.scale) ? clamp(view.scale, .015625, 64) : 1,
  };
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
    const layouts = saved.layouts
      .filter((layout) => typeof layout.id === 'string' && typeof layout.name === 'string' && Array.isArray(layout.widgets))
      .map((layout) => ({
        id: layout.id,
        name: layout.name,
        groups: layout.groups,
        view: savedView(layout.view),
        closedWidgets: savedClosedWidgets(layout),
        widgets: layout.widgets.filter((widget) => Object.hasOwn(registry, widget.type) && typeof widget.id === 'string')
          .map((widget) => ({ ...createWidget(widget.type, 0), ...widget })),
      }));
    if (layouts.length === 0) return defaults;
    const active = layouts.find((layout) => layout.id === saved.active) || layouts[0];
    const rooms = [active, ...layouts.filter((layout) => layout !== active)].flatMap((layout) =>
      [...layout.widgets.filter((widget) => widget.type === 'lifx-room'), layout.closedWidgets['lifx-room']]);
    const room = saved.lifxRoom ?? rooms.find((widget) => widget?.extra) ?? rooms.find(Boolean);
    return {
      layouts,
      active: active.id,
      lifxRoom: {
        id: typeof room?.id === 'string' ? room.id : defaults.lifxRoom.id,
        type: 'lifx-room',
        extra: room?.extra && typeof room.extra === 'object' ? room.extra : {},
      },
      theme: Object.hasOwn(themes, saved.theme) ? saved.theme : 'nord',
      background: { ...defaults.background, ...saved.background },
      widgetAppearance: { ...defaults.widgetAppearance, ...saved.widgetAppearance },
    };
  } catch {
    return defaults;
  }
}

const state = load();

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    report('Changes could not be saved.');
  }
}

function persistCamera() {
  const current = layout();
  if (!current) return;
  current.view = camera.getView();
  clearTimeout(cameraSaveTimer);
  cameraSaveTimer = setTimeout(save, 180);
}

camera.setView(layout().view, false);

function report(message) { $('status').textContent = message; }

function friendlyError(error, fallback) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const detail = message.replace(/^Error invoking remote method .*?:\s*/u, '').replace(/^(?:TypeError|Error):\s*/u, '').trim();
  return detail && !/^fetch failed$/iu.test(detail) ? detail : fallback;
}
function layout() { return state.layouts.find((entry) => entry.id === state.active); }

workspace.addEventListener('afterglow-canvas-shortcut', (event) => {
  const { action, widgetId } = event.detail || {};
  if (action === 'reset-canvas') {
    camera.resetView();
    return;
  }
  if (action === 'reset-widget') {
    const widget = layout().widgets.find((entry) => entry.id === widgetId);
    if (!widget) return;
    widget.zoom = 1;
    const card = cards.get(widget.id);
    if (card) syncZoom(card, widget);
    save();
    return;
  }
  if (action === 'fit-widget') {
    const widget = layout().widgets.find((entry) => entry.id === widgetId);
    if (widget) camera.fitBounds(geometry(widget));
    return;
  }
  if (action === 'fit-layout') {
    const widgets = visibleWidgets(layout()).map(geometry);
    if (!widgets.length) return;
    const left = Math.min(...widgets.map(({ x }) => x));
    const top = Math.min(...widgets.map(({ y }) => y));
    const right = Math.max(...widgets.map(({ x, width }) => x + width));
    const bottom = Math.max(...widgets.map(({ y, height }) => y + height));
    camera.fitBounds({ x: left, y: top, width: right - left, height: bottom - top });
  }
});

function triggerEffect(type, event, previousTheme, card) {
  effects?.trigger?.(state.theme, type, {
    x: event?.clientX, y: event?.clientY, previousTheme, frame: card?.getBoundingClientRect(),
    backdrop: $('backdrop'), workspace, intensity: state.widgetAppearance.motion,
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
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'workspace');
    tab.setAttribute('aria-selected', String(entry.id === state.active));
    tab.addEventListener('click', () => activateLayout(entry.id));
    tabs.append(tab);
  }
  $('layout-remove').disabled = state.layouts.length === 1;
  const activeTab = tabs.querySelector('[aria-selected=true]');
  activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function activateLayout(id) {
  if (id === state.active) return;
  finishGesture();
  const from = new Map();
  for (const card of cards.values()) {
    if (!card.hidden && !card.inert) from.set(card.dataset.widgetType, card.getBoundingClientRect());
  }
  const previousLayout = layout();
  if (previousLayout) previousLayout.view = camera.getView();
  state.active = id;
  camera.setView(layout().view, false);
  save();
  drawLayouts();
  drawWidgets(from);
  report(`${layout().name} layout`);
}

function openLayoutDialog(action) {
  layoutAction = action;
  const adding = action === 'add';
  $('layout-dialog-title').textContent = adding ? 'New layout' : 'Delete layout';
  $('layout-name-field').hidden = !adding;
  $('layout-name').required = adding;
  $('layout-name').value = '';
  $('layout-confirm-text').hidden = adding;
  $('layout-confirm-text').textContent = `Delete “${layout().name}” and its widget settings?`;
  $('layout-submit').textContent = adding ? 'Create layout' : 'Delete layout';
  $('layout-dialog').showModal();
  if (adding) $('layout-name').focus();
}

function submitLayout(event) {
  event.preventDefault();
  if (layoutAction === 'add') {
    const name = $('layout-name').value.trim();
    if (!name) return;
    const entry = { id: uid(), name, widgets: [] };
    state.layouts.push(entry);
    activateLayout(entry.id);
  } else if (state.layouts.length > 1) {
    const index = state.layouts.findIndex((entry) => entry.id === state.active);
    state.layouts.splice(index, 1);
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
  const term = $('widget-search').value.toLowerCase().trim();
  const groups = new Map();
  for (const [type, definition] of Object.entries(registry)) {
    if (definition.legacy || ![definition.title, definition.caption, definition.category].some((value) => value?.toLowerCase().includes(term))) continue;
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
      option.disabled = layout().widgets.some((widget) => widget.type === type);
      option.append(node('span', '', definition.icon), node('strong', '', definition.title),
        node('small', '', option.disabled ? 'Already on this layout' : definition.caption));
      option.addEventListener('click', (event) => addWidget(type, event));
      grid.append(option);
    }
    section.append(grid);
    target.append(section);
  }
  if (!groups.size) target.append(node('p', 'widget-caption', 'No matching widgets.'));
}

$('widget-search').addEventListener('input', drawWidgetMenu);

function addWidget(type, event) {
  const widgets = layout().widgets;
  if (widgets.some((widget) => widget.type === type)) return;
  const defaults = createWidget(type, widgets.length);
  const widget = { ...defaults, ...layout().closedWidgets?.[type], id: defaults.id, minimized: false };
  const viewport = workspace.getBoundingClientRect();
  const left = camera.toWorld(viewport.left + 24, viewport.top + 24);
  const right = camera.toWorld(viewport.right - 24, viewport.bottom - 24);
  const visible = visibleWidgets(layout()).map(geometry);
  const gap = 16;
  const xs = [left.x, ...visible.map((card) => card.x + card.width + gap)].sort((a, b) => a - b);
  const ys = [left.y, ...visible.map((card) => card.y + card.height + gap)].sort((a, b) => a - b);
  const fits = (x, y) => x >= left.x && y >= left.y && x + widget.width <= right.x && y + widget.height <= right.y &&
    visible.every((card) => x + widget.width + gap <= card.x || x >= card.x + card.width + gap ||
      y + widget.height + gap <= card.y || y >= card.y + card.height + gap);
  const y = ys.find((top) => xs.some((x) => fits(x, top)));
  const stagger = (widgets.length % 7) * 12 / camera.scale;
  widget.x = y === undefined ? left.x + stagger : xs.find((x) => fits(x, y));
  widget.y = y ?? left.y + stagger;
  widgets.push(widget);
  if (layout().closedWidgets) delete layout().closedWidgets[type];
  save();
  toggleMenu(false);
  drawWidgets();
  triggerEffect('open', event);
  report(`${registry[type].title} added`);
}

function geometry(widget) {
  return {
    x: widget.x, y: widget.y,
    width: Math.max(172, widget.width),
    height: widget.minimized ? titleHeight : Math.max(116, widget.height),
  };
}

function applyGeometry(card, widget) {
  const { x, y, width, height } = geometry(widget);
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
  card.style.width = `${width}px`;
  card.style.height = `${height}px`;
}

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
  for (const widget of layout().widgets) {
    const card = cards.get(widget.id);
    if (!widget.titleHidden || widget.minimized || !card || card.inert) continue;
    const interacting = pressedPointers.size > 0 || now - lastInteraction < 400 ||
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
    card.titleEnteredAt ??= now;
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
  applyGeometry(card, widget);
}

let copySource;
function openWidgetCopy(widget) {
  copySource = widget;
  const select = $('widget-copy-layout');
  select.replaceChildren();
  for (const entry of state.layouts) {
    if (entry.id === state.active || entry.widgets.some((item) => item.type === widget.type)) continue;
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
  save();
  $('widget-copy-dialog').close();
  report(registry[copy.type].title + ' copied to ' + target.name);
});
$('widget-copy-cancel').addEventListener('click', () => $('widget-copy-dialog').close());

function widgetAction(action, card, widget, event) {
  if (action === 'copy-layout') return openWidgetCopy(widget);
  if (action === 'hide-title') {
    widget.titleHidden = !widget.titleHidden;
    clearPeek(card);
  }
  if (action === 'lock') {
    const locked = !widget.locked;
    for (const member of groups?.items(layout(), widget) ?? [widget]) member.locked = locked;
  }
  if (action === 'minimize') widget.minimized = !widget.minimized;
  if (action === 'reset-zoom') widget.zoom = 1;
  if (action === 'close') {
    groups?.remove(layout(), widget);
    layout().closedWidgets ??= {};
    layout().closedWidgets[widget.type] = structuredClone(widget);
    layout().widgets = layout().widgets.filter((entry) => entry.id !== widget.id);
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
  for (const [action, symbol] of [['reset-zoom', '100%'], ['hide-title', '◌'], ['lock', '🔓︎'], ['minimize', '−'], ['copy-layout', '⧉'], ['close', '×']]) {
    const control = button(symbol, 'icon-button');
    control.dataset.widgetAction = action;
    if (action === 'close') labelButton(control, 'Close widget');
    if (action === 'copy-layout') labelButton(control, 'Copy widget to another layout');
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
  content.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    widget.zoom = clamp(Math.round((widget.zoom + (event.deltaY < 0 ? .1 : -.1)) * 10) / 10, .5, 2);
    syncZoom(card, widget);
    save();
  }, { passive: false });
  card.addEventListener('pointerenter', (event) => {
    if (!gesture && !camera.panning && event.pointerType !== 'touch') triggerEffect('hover', event);
  });
  titlebar.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('button')) startGesture(event, card, widget, 'drag');
  });
  titlebar.addEventListener('lostpointercapture', finishGesture);
  if (widget.type !== 'lifx-room') renderContent(content, widget);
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

function visibleWidgets(current = layout()) {
  return current.widgets.filter((widget) => !groups || groups.active(current, widget) === widget);
}

function drawGroupTabs(card, widget, current) {
  const title = card.querySelector('.title');
  const tabs = card.querySelector('.widget-tabs');
  const members = groups?.items(current, widget) ?? [widget];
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
  const requested = new Set(current.widgets.map((widget) => widget.id));
  const visible = new Set(visibleWidgets(current).map((widget) => widget.id));
  const continuing = new Set(current.widgets.filter((widget) => visible.has(widget.id) && previousPositions.has(widget.type)).map((widget) => widget.type));
  for (const [id, card] of cards) {
    if (requested.has(id)) continue;
    clearPeek(card);
    card.inert = true;
    if (card.hidden || continuing.has(card.dataset.widgetType)) {
      card.remove();
      cards.delete(id);
      continue;
    }
    card.classList.add('leaving');
    setTimeout(() => {
      if (!card.classList.contains('leaving')) return;
      card.remove();
      if (cards.get(id) === card) cards.delete(id);
    }, 230);
  }
  for (const widget of current.widgets) {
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
    const wasHidden = card.hidden;
    card.hidden = !shown;
    card.inert = !shown;
    card.classList.remove('leaving');
    if (!shown) clearPeek(card);
    syncWidget(card, widget);
    drawGroupTabs(card, widget, current);
    if (prior) {
      card.classList.remove('entering');
      animateFrom(card, prior);
    } else if (shown && wasHidden) {
      bringForward(card);
    }
  }
  const room = current.widgets.find((widget) => widget.type === 'lifx-room' && visible.has(widget.id));
  mountRoomStudio(room && cards.get(room.id).querySelector('.widget-content'));
  refreshVisibleFeeds();
  $('empty').hidden = requested.size > 0;
  if (!$('widget-menu').hidden) drawWidgetMenu();
}

function startGesture(event, card, widget, mode, activeWidget = widget) {
  if (event.button !== 0 || event.buttons !== 1 || camera.panning || gesture || widget.locked || activeWidget.locked || (mode === 'resize' && widget.minimized)) return;
  if (mode !== 'tab') event.preventDefault();
  const handle = event.currentTarget;
  gesture = {
    card, widget, activeWidget, mode, handle, edge: handle.dataset.edge, pointer: event.pointerId,
    startX: event.clientX, startY: event.clientY, original: geometry(activeWidget), saved: { x: widget.x, y: widget.y, width: widget.width, height: widget.height }, changed: false,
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
    const widget = layout().widgets.find((entry) => entry.id === card.dataset.widgetId);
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

function copyGroupGeometry(widget, dimensions = widget) {
  if (!groups || !widget.groupId) return;
  const { x, y, width, height } = dimensions;
  for (const member of groups.items(layout(), widget)) Object.assign(member, { x, y, width, height });
}

function moveGesture(event) {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const { card, widget, mode, original } = gesture;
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
  if (mode === 'drag') {
    widget.x = original.x + dx;
    widget.y = original.y + dy;
    highlightGroupTarget(gesture, pointerPosition);
  } else {
    const edge = gesture.edge || 'se';
    const left = edge.includes('w') ? Math.min(dx, original.width - 172) : 0;
    const top = edge.includes('n') ? Math.min(dy, original.height - 116) : 0;
    widget.x = original.x + left;
    widget.y = original.y + top;
    widget.width = edge.includes('e') ? Math.max(172, original.width + dx) : original.width - left;
    widget.height = edge.includes('s') ? Math.max(116, original.height + dy) : original.height - top;
  }
  applyGeometry(card, widget);
}

function finishGesture(event) {
  if (!gesture || (event && event.pointerId !== gesture.pointer)) return;
  const current = gesture;
  if (current.moveFrame !== undefined) cancelAnimationFrame(current.moveFrame);
  const { card, widget, handle, pointer, changed, mode } = current;
  const dropped = event?.type === 'pointerup' && changed;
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
  if (target) {
    if (mode === 'tab') groups.detach(layout(), widget);
    groups.merge(layout(), widget, target.widget);
    copyGroupGeometry(widget, target.widget);
    drawWidgets();
    bringForward(cards.get(widget.id));
    report('Widgets grouped');
  } else if (mode === 'tab') {
    if (!dropped || overTitleArea(card, pointerPosition)) return;
    const point = camera.toWorld(pointerPosition.x - 16, pointerPosition.y - 18);
    groups.detach(layout(), widget);
    Object.assign(widget, point);
    drawWidgets();
    bringForward(cards.get(widget.id));
    report(`${registry[widget.type].title} detached`);
  } else {
    copyGroupGeometry(widget);
  }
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
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const clockZones = [...new Set([timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])];
const clockFormats = new Map();
function formatClock(zone, now) {
  if (!clockFormats.has(zone)) clockFormats.set(zone, {
    time: new Intl.DateTimeFormat('en-US', { timeZone:zone, hour:'numeric', minute:'2-digit', second:'2-digit' }),
    date: new Intl.DateTimeFormat('en-US', { timeZone:zone, weekday:'long', month:'long', day:'numeric', year:'numeric' }),
  });
  const pair = clockFormats.get(zone);
  return { time:pair.time.format(now), date:pair.date.format(now) };
}
function updateClock() {
  const now = new Date();
  const selection = window.getSelection();
  for (const content of workspace.querySelectorAll('.clock-content')) {
    const values = formatClock(content.dataset.timeZone || timeZone, now);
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
  if (!roomContent && target) {
    // Keep the room view connected so switching layouts preserves active effects and audio.
    roomParking = node('div');
    roomParking.hidden = true;
    document.body.append(roomParking);
    roomContent = node('div');
    roomParking.append(roomContent);
    renderContent(roomContent, state.lifxRoom);
  }
  const parent = target || roomParking;
  if (roomContent && roomContent.parentElement !== parent) parent.append(roomContent);
}

function renderContent(content, widget) {
  if (widget.type === 'crypto' && window.AfterglowCrypto) {
    window.AfterglowCrypto.render(content, widget, { node, button, labelButton, api, friendlyError, save });
    return;
  }
  if (Object.hasOwn(extras?.registry ?? {}, widget.type)) {
    extras.render(content, widget, { save, report, node, button, labelButton, api, openConnections: openSettings,
      getLayoutWidgets: () => layout().widgets, isCanvasInteracting: () => Boolean(gesture || camera.panning) });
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
    const zone = node('select', 'clock-zone');
    zone.setAttribute('aria-label', 'Clock time zone');
    for (const name of clockZones) {
      const option = node('option', '', name.replaceAll('_', ' '));
      option.value = name;
      zone.append(option);
    }
    zone.value = clockZones.includes(widget.clockZone) ? widget.clockZone : timeZone;
    content.dataset.timeZone = zone.value;
    zone.addEventListener('change', () => {
      content.dataset.timeZone = widget.clockZone = zone.value;
      updateClock();
      save();
    });
    const initial = formatClock(zone.value, new Date());
    content.append(zone, node('div', 'clock-time', initial.time), node('div', 'clock-date', initial.date));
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
      const map = layout().widgets.find((entry) => entry.type === 'weathermap');
      if (!map) addWidget('weathermap', event);
      else {
        map.minimized = false;
        if (map.groupId) groups?.activate(layout(), map);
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

function refreshVisibleFeeds() {
  if (document.hidden) return;
  for (const widget of visibleWidgets()) {
    if (!widget.minimized) cards.get(widget.id)?.querySelector('.widget-content')?.refreshIfStale?.();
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

function syncSettings() {
  document.body.dataset.theme = state.theme;
  $('theme-options').querySelectorAll('button').forEach((option) => {
    option.setAttribute('aria-pressed', String(option.dataset.theme === state.theme));
  });
  const background = state.background;
  $('background-type').value = background.type;
  $('background-color').value = background.color;
  $('background-opacity').value = background.opacity;
  $('opacity-value').value = `${background.opacity}%`;
  $('media-name').textContent = background.media?.name || 'No media selected';
  const appearance = state.widgetAppearance;
  $('widget-material').value = appearance.material;
  document.body.dataset.material = appearance.material;
  $('widget-padding').value = appearance.padding;
  $('padding-value').value = `${appearance.padding} px`;
  $('widget-glow').value = appearance.glow;
  $('widget-motion').value = appearance.motion;
  $('glow-value').value = `${appearance.glow}%`;
  document.body.style.setProperty('--widget-padding', `${appearance.padding}px`);
  document.body.style.setProperty('--widget-glow', `${appearance.glow * .45}px`);
  syncBackground();
}

function updateBackground(changes) {
  Object.assign(state.background, changes);
  syncSettings();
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

for (const [id, name] of Object.entries(themes)) {
  const option = button('');
  option.dataset.theme = id;
  option.append(node('span', `theme-swatch ${id}`), document.createTextNode(name));
  option.addEventListener('click', () => {
    const previousTheme = state.theme;
    state.theme = id;
    syncSettings();
    triggerEffect('select', undefined, previousTheme);
    save();
  });
  $('theme-options').append(option);
}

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
for (const [input, property] of [['widget-padding', 'padding'], ['widget-glow', 'glow']]) {
  $(input).addEventListener('input', (event) => {
    state.widgetAppearance[property] = Number(event.target.value);
    syncSettings();
    save();
  });
}
$('widget-motion').addEventListener('change', (event) => {
  state.widgetAppearance.motion = event.target.value;
  if (event.target.value === 'off') effects.clear();
  save();
});
$('widget-material').addEventListener('change', (event) => {
  state.widgetAppearance.material = event.target.value;
  syncSettings();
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
  if (gesture?.pointer === event.pointerId && gesture.pendingMove) moveGesture(event);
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
drawLayouts();
drawWidgets();
triggerEffect('startup');
initShortcut().catch(() => report('Shortcut status unavailable'));
setInterval(updateClock, 1000);
setInterval(refreshVisibleFeeds, 30000);
let visibilityRefreshTimer;
document.addEventListener('visibilitychange', () => {
  clearTimeout(visibilityRefreshTimer);
  if (document.hidden) {
    pointerPosition = undefined;
    for (const card of cards.values()) clearPeek(card);
    triggerEffect('close');
  } else {
    triggerEffect('open');
    visibilityRefreshTimer = setTimeout(refreshVisibleFeeds, 250);
  }
});
