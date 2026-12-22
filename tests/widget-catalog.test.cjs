'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../widget-catalog.js');

test('catalog entries always add a new widget instance', () => {
  assert.equal(catalog.entryAction('apartment-topology', false), 'add');
  assert.equal(catalog.entryAction('apartment-topology', true, true), 'add');
  assert.equal(catalog.entryAction('weather', true, false), 'add');
});

test('overview layout-tab click activates layout focus even on the selected tab', () => {
  assert.equal(catalog.layoutTabAction('overview', 'layout-3', 'layout-3'), 'activate');
  assert.equal(catalog.layoutTabAction('overview', 'layout-3', 'layout-1'), 'activate');
  assert.equal(catalog.layoutTabAction('layout', 'layout-3', 'layout-3'), 'refit');
  assert.equal(catalog.layoutTabAction('layout', 'layout-3', 'layout-1'), 'activate');
});

test('overview never shows the empty-layout prompt', () => {
  assert.equal(catalog.showEmptyLayoutPrompt('overview', 0), false);
  assert.equal(catalog.showEmptyLayoutPrompt('overview', 2), false);
  assert.equal(catalog.showEmptyLayoutPrompt('layout', 0), true);
  assert.equal(catalog.showEmptyLayoutPrompt('layout', 2), false);
});

test('Room Studio mount selects the active visible card and ignores a stale popup host', () => {
  const activeHost = { isConnected: true };
  const otherHost = { isConnected: true };
  const staleHost = { isConnected: false };
  const cards = [
    { layoutId: 'layout-1', visible: true, host: otherHost },
    { layoutId: 'layout-2', visible: true, host: activeHost },
  ];
  assert.equal(catalog.roomStudioMountTarget(cards, 'layout-2'), activeHost);
  assert.equal(catalog.roomStudioMountTarget(cards, 'layout-2', { live: true, host: staleHost }), activeHost);
  const livePopupHost = { isConnected: true };
  assert.equal(catalog.roomStudioMountTarget(cards, 'layout-2', { live: true, host: livePopupHost }), livePopupHost);
  assert.equal(catalog.roomStudioMountTarget([
    { layoutId: 'layout-1', visible: false, host: otherHost },
  ], 'layout-2'), otherHost, 'A connected hidden card is a fallback if no card is visible');
  assert.equal(catalog.roomStudioMountTarget([], 'layout-2'), null, 'No host lets the renderer keep content in its parking node');
});

test('Room Studio rerenders when its singleton content is empty or not initialized', () => {
  assert.equal(catalog.roomStudioNeedsRender(false, 3), true);
  assert.equal(catalog.roomStudioNeedsRender(true, 0), true);
  assert.equal(catalog.roomStudioNeedsRender(true, 2), false);
});

test('live popup ownership is checked without changing the popup or singleton', () => {
  const content = {};
  const popup = { closed: false, document: { body: { contains: (value) => value === content } } };
  assert.equal(catalog.roomStudioPopupOwnsContent(popup, content), true);
  assert.equal(catalog.roomStudioPopupOwnsContent({ ...popup, closed: true }, content), false);
  assert.equal(catalog.roomStudioPopupOwnsContent({ closed: false, document: {} }, content), false);
});

test('fullscreen topology geometry expands computed layout bounds past stale persisted bounds', () => {
  const topology = {
    id: 'topology-layout', region: { x: 0, y: 0, bounds: { left: -32, top: -42, right: 992, bottom: 640 } },
    widgets: [{ id: 'topology', type: 'apartment-topology', x: 0, y: 0, width: 3000, height: 900 }],
  };
  const neighbor = { id: 'neighbor', region: { x: 2500, y: 0, bounds: { left: -32, top: -42, right: 928, bottom: 640 } }, widgets: [] };
  const live = catalog.layoutRegionBounds(topology, { minWidth: 960, minHeight: 640 });
  const next = catalog.layoutRegionBounds(neighbor, { minWidth: 960, minHeight: 640 });
  assert.ok(live.right > 2500, 'Live topology bounds include its expanded widget geometry');
  assert.ok(live.x < next.right && live.right > next.x && live.y < next.bottom && live.bottom > next.y,
    'Expanded layout region intersects its neighbor and can trigger overview detection');
  assert.deepEqual(topology.region.bounds, { left: -32, top: -42, right: 992, bottom: 640 },
    'Computing live bounds does not mutate persisted layout state');
});

test('an empty layout uses its full region as its fit bounds', () => {
  assert.deepEqual(catalog.emptyLayoutBounds({ x: 4000, y: 1200, width: 992, height: 682 }),
    { x: 4000, y: 1200, width: 992, height: 682 });
});

test('the first widget in a high-numbered layout is placed inside that layout region', () => {
  const bounds = { x: 4000, y: 1200, right: 4992, bottom: 1882, width: 992, height: 682 };
  const position = catalog.firstWidgetPosition(bounds, { width: 360, height: 300 });
  assert.deepEqual(position, { x: 4032, y: 1232 });
  assert.ok(position.x >= bounds.x && position.y >= bounds.y);
  assert.ok(position.x + 360 <= bounds.right && position.y + 300 <= bounds.bottom);
});

test('overview placement tolerates a missing layout region origin', () => {
  const bounds = { x: -32, y: -42, width: 992, height: 682 };
  const position = catalog.overviewWidgetPosition(bounds, undefined, { width: 360, height: 300 });
  assert.deepEqual(position, { x: 284, y: 149 });
  assert.ok(Number.isFinite(position.x) && Number.isFinite(position.y));
});

test('catalog actions resolve the captured ninth layout by ID, not by an assumed index limit', () => {
  const layouts = Array.from({ length: 9 }, (_, index) => ({ id: `layout-${index + 1}`, widgets: [] }));
  assert.equal(catalog.targetLayout(layouts, 'layout-9'), layouts[8]);
  assert.equal(catalog.targetLayout(layouts, 'missing-layout'), undefined);
});

test('adding the same widget type twice preserves independent IDs in the selected layout', () => {
  const first = { id: 'weather-1', type: 'weather', x: 10, y: 20, width: 300, height: 372 };
  const second = { id: 'weather-2', type: 'weather', x: 330, y: 20, width: 300, height: 372 };
  const widgets = catalog.withWidgetInstance([], first);
  const twice = catalog.withWidgetInstance(widgets, second);
  assert.deepEqual(twice.map((widget) => widget.type), ['weather', 'weather']);
  assert.equal(new Set(twice.map((widget) => widget.id)).size, 2);
  assert.deepEqual(twice[0], first);
  assert.deepEqual(twice[1], second);
});

test('a duplicate widget type is appended to the captured layout 9 target only', () => {
  const layouts = Array.from({ length: 9 }, (_, index) => ({ id: `layout-${index + 1}`, widgets: [] }));
  layouts[8].widgets = [{ id: 'topology-1', type: 'apartment-topology' }];
  const destination = catalog.targetLayout(layouts, 'layout-9');
  destination.widgets = catalog.withWidgetInstance(destination.widgets,
    { id: 'topology-2', type: 'apartment-topology' });
  assert.equal(layouts[6].widgets.length, 0);
  assert.deepEqual(layouts[8].widgets.map((widget) => widget.id), ['topology-1', 'topology-2']);
});

test('a catalog add succeeds only when the target layout gains exactly one widget', () => {
  assert.equal(catalog.additionSucceeded(0, 1, true), true);
  assert.equal(catalog.additionSucceeded(0, 0, false), false);
  assert.equal(catalog.additionSucceeded(0, 2, true), false);
});

test('overview previews include hidden and inactive widgets but never duplicate popouts', () => {
  const widgets = [
    { id: 'hidden', type: 'notes', groupId: 'tabs' },
    { id: 'active', type: 'clock', groupId: 'tabs' },
    { id: 'popup', type: 'weather' },
    { id: 'plain', type: 'calendar' },
  ];
  const options = {
    isEnabled: (type) => type !== 'notes',
    isPoppedOut: (widget) => widget.id === 'popup',
    isActiveGroupMember: (widget) => widget.id === 'active' || !widget.groupId,
  };
  assert.deepEqual(catalog.canvasWidgets(widgets, { ...options, overview: true }).map((widget) => widget.id),
    ['hidden', 'active', 'plain']);
  assert.deepEqual(catalog.canvasWidgets(widgets, options).map((widget) => widget.id), ['active', 'plain']);
});

test('duplicate layout IDs migrate the later entry without changing its contents', () => {
  const layouts = Array.from({ length: 9 }, (_, index) => ({
    id: index === 8 ? 'layout-7-id' : `layout-${index + 1}-id`,
    name: index === 7 ? 'Adventure renamed' : `Layout ${index + 1}`,
    region: { x: index * 1000, y: 0 },
    widgets: [{ id: `widget-${index + 1}`, type: 'notes', x: index, y: 2 }],
  }));
  layouts[6].id = 'layout-7-id';
  const savedActive = 'layout-7-id';
  const originalFirst = layouts[6];
  const originalFinal = structuredClone(layouts[8]);
  const ids = ['fresh-layout-9'];
  const migrated = catalog.uniqueLayoutIds(layouts, () => ids.shift() || 'fresh-layout-10');

  assert.equal(migrated.length, 9);
  assert.equal(migrated[6].id, savedActive);
  assert.equal(migrated[8].id, 'fresh-layout-9');
  assert.equal(migrated[7].name, 'Adventure renamed');
  assert.deepEqual(migrated[8], { ...originalFinal, id: 'fresh-layout-9' });
  assert.deepEqual(migrated.map((layout) => layout.id).filter((id, index, all) => all.indexOf(id) === index).length, 9);
  assert.equal(catalog.targetLayout(migrated, savedActive), originalFirst);
});


test('fresh layout IDs avoid existing IDs created by a cloned layout path', () => {
  const layouts = [{ id: 'collision' }, { id: 'also-used' }];
  const candidates = ['collision', 'new-layout'];
  assert.equal(catalog.freshLayoutId(layouts, () => candidates.shift()), 'new-layout');
});
