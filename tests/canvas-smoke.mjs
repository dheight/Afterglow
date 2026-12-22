import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = `globalThis.qaStoppedRooms = [];
globalThis.qaRoomSession = null;
globalThis.qaPopups = [];
globalThis.overlayAPI = {
  prepareWidgetPopout: async () => 'qa-widget-popout',
  getLifxRoomDisplays: async () => [{ id: 'qa-display', name: 'QA display', width: 1440, height: 900 }],
  getLifxRoomStatus: async () => qaRoomSession ?? {},
  startLifxRoom: async ({ roomId, mode }) => { qaRoomSession = { roomId, mode, updating: 1 }; },
  stopLifxRoom: async (id) => {
    qaStoppedRooms.push(id);
    if (qaRoomSession?.roomId === id) qaRoomSession = null;
  },
  getHotkey: async () => 'Shift+Tab',
  fetchWidget: async () => ({ current: { temperature_2m: 64, weather_code: 0 } }),
};
window.open = () => {
  const popupDocument = document.implementation.createHTMLDocument('Widget popout');
  const popup = { document: popupDocument, closed: false, addEventListener() {}, close() { this.closed = true; } };
  qaPopups.push(popup);
  return popup;
};`;
const clock = '[data-widget-type="clock"]';
const content = clock + ' .widget-content';
const title = clock + ' .widget-titlebar';
const rect = selector => `(() => {
  const {x, y, width, height} = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return {x, y, width, height};
})()`;
const cameraView = `(() => {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform);
  return { x: matrix.m41, y: matrix.m42, scale: matrix.a };
})()`;
const layoutFrame = `(() => {
  const workspace = document.querySelector('#workspace').getBoundingClientRect();
  const cards = [...document.querySelectorAll('#canvas-scene > .widget')].filter(card =>
    getComputedStyle(card).display !== 'none' && !card.hidden && !card.inert);
  const rects = cards.map(card => card.getBoundingClientRect());
  return { workspace: {left:workspace.left,top:workspace.top,right:workspace.right,bottom:workspace.bottom,
      centerX:workspace.left+workspace.width/2,centerY:workspace.top+workspace.height/2},
    cards: rects.map(({left,top,right,bottom})=>({left,top,right,bottom})),
    bounds: rects.length ? {left:Math.min(...rects.map(r=>r.left)),top:Math.min(...rects.map(r=>r.top)),
      right:Math.max(...rects.map(r=>r.right)),bottom:Math.max(...rects.map(r=>r.bottom))} : null };
})()`;
const near = (measured, expected, message) => assert.ok(
  Math.abs(measured - expected) < 1.5, `${message}: expected ${expected}, observed ${measured}`,
);

await withBrowser(root, fixture, async ({ command, evaluate, waitFor, mouse, click, drag, center, errors }) => {
  const box = () => evaluate(rect(clock));
  const resetZoom = () => evaluate(`document.querySelector('#canvas-reset').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,cancelable:true,button:2}))`);
  await waitFor(`document.querySelector('${clock}') && !document.querySelector('${clock}').classList.contains('entering')`);
  await delay(400);
  const bar = await evaluate(rect('.overlay-bar'));
  const initial = await box();
  const worldGeometry = () => evaluate(`(() => {
    const {left, top, width, height} = document.querySelector('${clock}').style;
    return {left, top, width, height};
  })()`);
  const stored = () => evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1'))`);
  const initialWorld = await worldGeometry();
  const initialZoomView = await evaluate(cameraView);
  await click('#canvas-reset');
  assert.equal(await evaluate(`document.querySelector('#canvas-zoom-popover').hidden`), false,
    'Clicking the zoom percent opens its editor');
  assert.equal(await evaluate(`document.querySelector('#canvas-reset').getAttribute('aria-expanded')`), 'true');
  const centerWorldBeforeZoom = await evaluate(`(() => {
    const workspace = document.querySelector('#workspace').getBoundingClientRect();
    const view = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform);
    return { x:(workspace.width/2-view.m41)/view.a, y:(workspace.height/2-view.m42)/view.a };
  })()`);
  await evaluate(`(() => { const input=document.querySelector('#canvas-zoom-number'); input.value='150'; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  assert.ok(Math.abs((await evaluate(cameraView)).scale - 1.5) < .001, 'Numeric zoom sets the requested scale');
  const centerWorldAfterZoom = await evaluate(`(() => {
    const workspace = document.querySelector('#workspace').getBoundingClientRect();
    const view = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform);
    return { x:(workspace.width/2-view.m41)/view.a, y:(workspace.height/2-view.m42)/view.a };
  })()`);
  near(centerWorldAfterZoom.x, centerWorldBeforeZoom.x, 'Zoom editor anchors world center x');
  near(centerWorldAfterZoom.y, centerWorldBeforeZoom.y, 'Zoom editor anchors world center y');
  await evaluate(`(() => { const slider=document.querySelector('#canvas-zoom-slider'); slider.value='600'; slider.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  const sliderZoomScale = .015625 * Math.pow(64 / .015625, .6);
  assert.ok(Math.abs((await evaluate(cameraView)).scale - sliderZoomScale) < .002, 'Zoom slider changes canvas scale');
  await resetZoom();
  assert.ok(Math.abs((await evaluate(cameraView)).scale - 1) < .001, 'Right-click resets canvas zoom to exactly 100%');
  assert.ok(initialZoomView.scale > 0, 'Initial canvas view is valid');
  const [x, y] = await center(clock);
  const sendMouse = (type, x, y, button, buttons, modifiers = 0) => command('Input.dispatchMouseEvent', {
    type, x, y, button, buttons, modifiers, clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  const backquote = type => command('Input.dispatchKeyEvent', {
    type, key: '`', code: 'Backquote', windowsVirtualKeyCode: 192,
  });
  const wheelAt = (x, y, deltaY, modifiers = 0) => command('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers,
  });
  const key = (type, code) => command('Input.dispatchKeyEvent', {
    type, key: 'Alt', code, location: code === 'AltLeft' ? 1 : 2,
    windowsVirtualKeyCode: 18, modifiers: type === 'keyUp' ? 0 : 1,
  });
  const wheel = (deltaY, modifiers) => command('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers,
  });

  await key('rawKeyDown', 'AltRight');
  await wheel(-115, 1);
  await key('keyUp', 'AltRight');
  assert.deepEqual(await box(), initial);
  await key('rawKeyDown', 'AltLeft');
  await wheel(-115, 1);
  await key('keyUp', 'AltLeft');
  await waitFor(`${rect(clock)}.width > ${initial.width + 1}`);
  let view = await box();
  const scale = view.width / initial.width;
  near(view.x + view.width / 2, x, 'Cursor anchor x');
  near(view.y + view.height / 2, y, 'Cursor anchor y');
  assert.deepEqual(await evaluate(rect('.overlay-bar')), bar);
  assert.deepEqual(await worldGeometry(), initialWorld);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${content}')).getPropertyValue('--widget-zoom').trim()`), '1');

  await sendMouse('mousePressed', x, y, 'middle', 4);
  await sendMouse('mouseMoved', x + 74, y + 44, 'none', 4);
  await sendMouse('mouseReleased', x + 74, y + 44, 'middle', 0);
  near((await box()).x, view.x + 74, 'Middle pan x');
  near((await box()).y, view.y + 44, 'Middle pan y');
  assert.deepEqual(await worldGeometry(), initialWorld);
  view = await box();

  const startX = 1150;
  const startY = 730;
  await sendMouse('mousePressed', startX, startY, 'left', 1);
  await sendMouse('mousePressed', startX, startY, 'right', 3);
  await sendMouse('mouseMoved', startX - 80, startY + 20, 'none', 3);
  await sendMouse('mouseReleased', startX - 80, startY + 20, 'right', 1);
  await sendMouse('mouseReleased', startX - 80, startY + 20, 'left', 0);
  near((await box()).x, view.x - 80, 'Dual-button pan x');
  near((await box()).y, view.y + 20, 'Dual-button pan y');
  assert.deepEqual(await worldGeometry(), initialWorld);
  view = await box();

  const titleY = view.y + 15 * scale;
  const titleX = view.x + 40 * scale;
  await drag(titleX, titleY, titleX + 60, titleY + 30);
  await delay(300);
  const snappedX = Math.round((parseFloat(initialWorld.left) + 60 / scale) / 16) * 16;
  const snappedY = Math.round((parseFloat(initialWorld.top) + 30 / scale) / 16) * 16;
  near((await box()).x, view.x + (snappedX - parseFloat(initialWorld.left)) * scale, 'Zoomed widget drag x');
  near((await box()).y, view.y + (snappedY - parseFloat(initialWorld.top)) * scale, 'Zoomed widget drag y');
  const dragged = await worldGeometry();
  assert.equal(parseFloat(dragged.left), snappedX);
  assert.equal(parseFloat(dragged.top), snappedY);

  await click(clock + ' [data-widget-action="hide-title"]');
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display === 'none'`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${clock}'), '::after').content`), 'none');
  view = await box();
  await mouse('mouseMoved', view.x + 20, view.y + 20 * scale);
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display !== 'none'`, 6200);
  await resetZoom();
  await waitFor(`Math.abs(${rect(clock)}.width - ${initial.width}) < 1`);
  assert.deepEqual(await worldGeometry(), dragged);
  assert.deepEqual(await evaluate(rect('.overlay-bar')), bar);
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display === 'none'`);
  const unzoomed = await box();
  const titleAt = {x: unzoomed.x + unzoomed.width - 22, y: unzoomed.y + 15};
  await evaluate(`overlayAPI.getPointerPosition = async () => (${JSON.stringify(titleAt)})`);
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display !== 'none'`, 6200);
  await delay(300);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${title}')).display`), 'flex');
  await evaluate('overlayAPI.getPointerPosition = async () => null');
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display === 'none'`);
  await click('#settings-open');
  await click('#restore-titles');
  await click('#settings-close');
  await waitFor(`!document.querySelector('${clock}').classList.contains('title-hidden')`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${clock}'), '::after').content`), 'none');

  const closeClock = clock + ' [data-widget-action="close"]';
  await evaluate(`document.querySelector('${content}').style.setProperty('--widget-zoom', '1.5')`);
  const geometryBeforeLayoutFit = await worldGeometry();
  const [altX, altY] = await center(clock);
  await command('Input.dispatchMouseEvent', {type:'mousePressed', x:altX, y:altY, button:'middle', buttons:4, modifiers:1});
  await command('Input.dispatchMouseEvent', {type:'mouseReleased', x:altX, y:altY, button:'middle', buttons:0, modifiers:1});
  assert.equal(await evaluate(`document.querySelector('${content}').style.getPropertyValue('--widget-zoom')`), '1.5');
  assert.deepEqual(await worldGeometry(), geometryBeforeLayoutFit, 'Alt+middle layout fit must not alter widget geometry');
  assert.ok((await evaluate(cameraView)).scale <= 1, 'Alt+middle layout fit must cap canvas scale at 1');
  let fittedLayout = await evaluate(layoutFrame);
  assert.ok(fittedLayout.cards.length && fittedLayout.cards.every(card => card.left >= fittedLayout.workspace.left &&
    card.top >= fittedLayout.workspace.top && card.right <= fittedLayout.workspace.right && card.bottom <= fittedLayout.workspace.bottom),
    'Alt+middle must keep every active widget card inside the viewport');
  near((fittedLayout.bounds.left + fittedLayout.bounds.right) / 2, fittedLayout.workspace.centerX,
    'Alt+middle layout fit centers visible cards horizontally');
  near((fittedLayout.bounds.top + fittedLayout.bounds.bottom) / 2, fittedLayout.workspace.centerY,
    'Alt+middle layout fit centers visible cards vertically');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'hidden',
    'Active outline is hidden while focused on layout contents');
  const ctrlClick = async (x, y, button, buttons) => {
    const input = {x, y, button, clickCount: 1, modifiers: 2};
    await command('Input.dispatchMouseEvent', { ...input, type: 'mousePressed', buttons });
    await command('Input.dispatchMouseEvent', { ...input, type: 'mouseReleased', buttons: 0 });
  };
  const workspace = await evaluate(rect('#workspace'));
  const blankCanvasPoint = [workspace.x + workspace.width - 20, workspace.y + workspace.height - 20];
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  const noSnapshotRegion = await evaluate(rect('.layout-region.active'));
  near(noSnapshotRegion.x + noSnapshotRegion.width / 2, workspace.x + workspace.width / 2, 'No-snapshot Ctrl-right fit center x');
  near(noSnapshotRegion.y + noSnapshotRegion.height / 2, workspace.y + workspace.height / 2, 'No-snapshot Ctrl-right fit center y');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'visible',
    'Active outline is visible in the all-layout overview');
  const overviewView = await evaluate(cameraView);
  fittedLayout = await evaluate(layoutFrame);
  assert.ok(fittedLayout.cards.every(card => card.left >= fittedLayout.workspace.left && card.top >= fittedLayout.workspace.top &&
    card.right <= fittedLayout.workspace.right && card.bottom <= fittedLayout.workspace.bottom),
    'All-layout overview must keep active content in the viewport');
  await ctrlClick(...await center(closeClock), 'left', 1);
  const fitted = await box();
  near(fitted.x + fitted.width / 2, workspace.x + workspace.width / 2, 'Widget fit center x');
  near(fitted.y + fitted.height / 2, workspace.y + workspace.height / 2, 'Widget fit center y');
  const focusedMainView = await evaluate(cameraView);
  assert.notDeepEqual(focusedMainView, overviewView, 'Fitting the widget should change the camera view');
  assert.deepEqual(await worldGeometry(), geometryBeforeLayoutFit, 'Widget focus must not move or resize the widget');
  assert.equal(await evaluate(`document.querySelector('${content}').style.getPropertyValue('--widget-zoom')`), '1.5',
    'Widget focus must preserve its independent content zoom');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'hidden');
  await sendMouse('mousePressed', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 4);
  await sendMouse('mouseMoved', blankCanvasPoint[0] - 55, blankCanvasPoint[1] - 25, 'none', 4);
  await sendMouse('mouseReleased', blankCanvasPoint[0] - 55, blankCanvasPoint[1] - 25, 'middle', 0);
  await resetZoom();
  assert.deepEqual(await evaluate(cameraView), focusedMainView, 'Titlebar percentage recenters widget focus');
  assert.deepEqual(await worldGeometry(), geometryBeforeLayoutFit);
  assert.equal(await evaluate(`document.querySelector('${content}').style.getPropertyValue('--widget-zoom')`), '1.5');
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  assert.ok((await evaluate(cameraView)).scale <= 1, 'Ctrl-right from widget focus must fit layout contents at scale <= 1');
  fittedLayout = await evaluate(layoutFrame);
  assert.ok(fittedLayout.cards.every(card => card.left >= fittedLayout.workspace.left && card.top >= fittedLayout.workspace.top &&
    card.right <= fittedLayout.workspace.right && card.bottom <= fittedLayout.workspace.bottom));
  near((fittedLayout.bounds.left + fittedLayout.bounds.right) / 2, fittedLayout.workspace.centerX,
    'Ctrl-right layout fit centers visible cards horizontally');
  near((fittedLayout.bounds.top + fittedLayout.bounds.bottom) / 2, fittedLayout.workspace.centerY,
    'Ctrl-right layout fit centers visible cards vertically');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'hidden');
  const layoutFitView = await evaluate(cameraView);
  await sendMouse('mousePressed', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 4);
  await sendMouse('mouseMoved', blankCanvasPoint[0] + 47, blankCanvasPoint[1] - 31, 'none', 4);
  await sendMouse('mouseReleased', blankCanvasPoint[0] + 47, blankCanvasPoint[1] - 31, 'middle', 0);
  await resetZoom();
  assert.deepEqual(await evaluate(cameraView), layoutFitView, 'Titlebar percentage recenters layout focus');
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'overview'`);
  const overviewRegionRects = await evaluate(`Array.from(document.querySelectorAll('.layout-region'), region => region.getBoundingClientRect().toJSON())`);
  assert.ok(overviewRegionRects.every(region => region.left >= workspace.x && region.top >= workspace.y &&
    region.right <= workspace.x + workspace.width && region.bottom <= workspace.y + workspace.height),
    'Ctrl-right from layout focus must show every layout region in the overview');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'visible');
  await sendMouse('mousePressed', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 4);
  await sendMouse('mouseMoved', blankCanvasPoint[0] - 38, blankCanvasPoint[1] + 41, 'none', 4);
  await sendMouse('mouseReleased', blankCanvasPoint[0] - 38, blankCanvasPoint[1] + 41, 'middle', 0);
  await resetZoom();
  assert.deepEqual(await evaluate(cameraView), overviewView, 'Titlebar percentage recenters the all-layout overview');
  await click('#canvas-fit-all');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'overview'`);
  assert.deepEqual(await evaluate(cameraView), overviewView, 'Fit All retains its all-layout overview framing');
  const overviewCards = await evaluate(`(() => {
    const state = JSON.parse(localStorage.getItem('glass-overlay.v1'));
    const expected = state.layouts.flatMap(entry => entry.widgets.map(widget => [widget.id, entry.id]));
    const actual = [...document.querySelectorAll('#canvas-scene > .widget')]
      .filter(card => !card.hidden && !card.inert).map(card => [card.dataset.widgetId, card.dataset.layoutId]);
    return { expected, actual };
  })()`);
  assert.deepEqual(overviewCards.actual.sort(), overviewCards.expected.sort(),
    'Overview displays full widget cards from every layout with correct ownership');
  const movable = '[data-widget-type="clock"]';
  const movableBefore = await evaluate(`parseFloat(document.querySelector('${movable}').style.left)`);
  const [moveX, moveY] = await center(movable + ' .clock-content');
  const viewBeforeMiddleDrag = await evaluate(cameraView);
  await sendMouse('mousePressed', moveX, moveY, 'middle', 4, 2);
  await sendMouse('mouseMoved', moveX + 52, moveY + 36, 'middle', 4, 2);
  await sendMouse('mouseReleased', moveX + 52, moveY + 36, 'middle', 0, 2);
  await waitFor(`parseFloat(document.querySelector('${movable}').style.left) !== ${movableBefore}`);
  assert.deepEqual(await evaluate(cameraView), viewBeforeMiddleDrag, 'Ctrl+middle widget drag moves the card without panning the camera');
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  const blankFit = await evaluate(cameraView);
  await sendMouse('mousePressed', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 4);
  await sendMouse('mouseMoved', blankCanvasPoint[0] - 34, blankCanvasPoint[1] + 22, 'middle', 4);
  await sendMouse('mouseReleased', blankCanvasPoint[0] - 34, blankCanvasPoint[1] + 22, 'middle', 0);
  assert.notDeepEqual(await evaluate(cameraView), blankFit, 'Middle drag pans the active layout view');
  await sendMouse('mousePressed', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 4, 2);
  await sendMouse('mouseReleased', blankCanvasPoint[0], blankCanvasPoint[1], 'middle', 0, 2);
  assert.deepEqual(await evaluate(cameraView), blankFit, 'Ctrl+middle on blank canvas resets the active layout view');
  await evaluate(`(() => {
    const tab = document.querySelector('#layout-tabs button:first-of-type');
    tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, button:2 }));
  })()`);
  await delay(1050);
  const heldView = await evaluate(cameraView);
  await evaluate(`(() => {
    const tab = document.querySelector('#layout-tabs button:first-of-type');
    tab.dispatchEvent(new PointerEvent('pointerup', { bubbles:true, button:2 }));
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true, button:2 }));
  })()`);
  assert.equal((await stored()).layouts[0].view.relative, true, 'One-second right hold saves a layout-relative camera view');
  assert.equal((await stored()).layouts[0].view.mode, 'layout', 'Saved views are marked as layout-specific');
  const savedLayoutView = (await stored()).layouts[0].view;
  await click('#canvas-fit-all');
  const overviewHoldCamera = await evaluate(cameraView);
  await evaluate(`(() => document.querySelector('#layout-tabs button:first-of-type')
    .dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, button:2 })))()`);
  await delay(1050);
  await evaluate(`(() => document.querySelector('#layout-tabs button:first-of-type')
    .dispatchEvent(new PointerEvent('pointerup', { bubbles:true, button:2 })))()`);
  const overviewSavedView = (await stored()).layouts[0].view;
  assert.equal(overviewSavedView.mode, 'layout', 'Overview hold saves a layout-specific view');
  assert.ok(overviewSavedView.scale <= 1, 'Overview hold stores a fitted layout view capped at 100%');
  assert.notDeepEqual(overviewSavedView, { ...overviewHoldCamera, relative: true, mode: 'layout' },
    'Overview hold must not persist the overview camera as the layout view');
  assert.deepEqual(await evaluate(cameraView), overviewHoldCamera,
    'Saving a fitted layout view from overview does not change the active overview camera');
  assert.ok(savedLayoutView.scale <= 1, 'The original saved layout view remains layout-sized');
  await click('#layout-tabs button:last-of-type');
  await click('#layout-tabs button:first-of-type');
  assert.deepEqual(await evaluate(cameraView), heldView, 'Selecting a layout restores its explicitly saved camera view');
  await evaluate(`document.querySelector('#layout-tabs button:first-of-type').dispatchEvent(
    new MouseEvent('contextmenu', { bubbles:true, cancelable:true, button:2 }))`);
  assert.equal(await evaluate(`document.querySelector('#layout-dialog-title').textContent`), 'Rename layout',
    'Short right-click continues to open layout rename');
  await click('#layout-cancel');
  await waitFor(`document.querySelector('#layout-tabs button:first-of-type').getAttribute('aria-selected') === 'true'`);
  await ctrlClick(...await center(title), 'right', 2);
  const cards = await evaluate('Array.from(document.querySelectorAll(".widget"), card => card.getBoundingClientRect().toJSON())');
  assert.ok(cards.length > 1);
  assert.ok(cards.every(card => card.left > workspace.x && card.right < workspace.x + workspace.width &&
    card.top > workspace.y && card.bottom < workspace.y + workspace.height));

  await click('#widget-add');
  await evaluate(`document.querySelector('[data-add-widget="rss-twiv"]')?.scrollIntoView({block:'center'})`);
  await click('[data-add-widget="rss-twiv"]');
  const twiv = '[data-widget-type="rss-twiv"]';
  await waitFor(`document.querySelector('${twiv}')`);
  await waitFor(`!document.querySelector('${twiv}').classList.contains('entering')`);
  await ctrlClick(...await center(twiv + ' .widget-titlebar'), 'right', 2);
  const twivFit = await evaluate(`Array.from(document.querySelectorAll('.widget'), card => card.getBoundingClientRect().toJSON())`);
  assert.ok(twivFit.length > 1 && twivFit.every(card => card.left > workspace.x && card.right < workspace.x + workspace.width &&
    card.top > workspace.y && card.bottom < workspace.y + workspace.height));
  const resizeGrip = twiv + ' .resize-grip[data-edge="se"]';
  let [gripX, gripY] = await center(resizeGrip);
  const shrinkDelta = await evaluate(`(() => {
    const card=document.querySelector('${twiv}');
    const scale=card.getBoundingClientRect().width/parseFloat(card.style.width);
    const x=parseFloat(card.style.left),y=parseFloat(card.style.top),width=parseFloat(card.style.width),height=parseFloat(card.style.height);
    return {x:(Math.round((x+112)/16)*16-(x+width))*scale,y:(Math.round((y+72)/16)*16-(y+height))*scale};
  })()`);
  await drag(gripX, gripY, gripX + shrinkDelta.x, gripY + shrinkDelta.y);
  let twivSize = await evaluate(`(() => { const card=document.querySelector('${twiv}'); return {width:parseFloat(card.style.width),height:parseFloat(card.style.height)}; })()`);
  assert.ok(twivSize.width >= 112 && twivSize.width <= 128);
  assert.ok(twivSize.height >= 72 && twivSize.height <= 88);
  [gripX, gripY] = await center(resizeGrip);
  const growDelta = await evaluate(`(() => {
    const card=document.querySelector('${twiv}');
    const scale=card.getBoundingClientRect().width/parseFloat(card.style.width);
    const x=parseFloat(card.style.left),y=parseFloat(card.style.top),width=parseFloat(card.style.width),height=parseFloat(card.style.height);
    return {x:(x+650-(x+width))*scale,y:(y+320-(y+height))*scale};
  })()`);
  await drag(gripX, gripY, gripX + growDelta.x, gripY + growDelta.y);
  twivSize = await evaluate(`(() => { const card=document.querySelector('${twiv}'); return {width:parseFloat(card.style.width),height:parseFloat(card.style.height)}; })()`);
  assert.ok(twivSize.width >= 640 && twivSize.height >= 304);

  await resetZoom();
  const notes = '[data-widget-type="notes"]';
  await evaluate(`(() => {
    const input = document.querySelector('${notes} textarea');
    input.value = 'Keep this after closing';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const backgroundBefore = (await stored()).background.opacity;
  const noteOpacityBefore = (await stored()).layouts.find(entry => entry.id === 'default').widgets
    .find(widget => widget.type === 'notes').opacity;
  const [noteX, noteY] = await center(notes);
  await click(notes + ' textarea');
  await backquote('rawKeyDown');
  assert.equal(await evaluate(`document.body.classList.contains('adjusting-opacity')`), false,
    'Editable fields must ignore the Backquote opacity modifier');
  await wheelAt(noteX, noteY, -100);
  assert.equal((await stored()).layouts.find(entry => entry.id === 'default').widgets
    .find(widget => widget.type === 'notes').opacity, noteOpacityBefore,
    'Wheel over an editable field must not change widget opacity');
  assert.equal((await stored()).background.opacity, backgroundBefore,
    'Wheel over an editable field must not change background opacity');
  await backquote('keyUp');

  await evaluate('document.activeElement.blur()');
  const [noteTitleX, noteTitleY] = await center(notes + ' .widget-titlebar');
  await backquote('rawKeyDown');
  await waitFor(`document.body.classList.contains('adjusting-opacity')`);
  await wheelAt(noteTitleX, noteTitleY, 1900);
  await waitFor(`document.querySelector('${notes}').style.getPropertyValue('--widget-opacity') === '0.05'`);
  assert.equal((await stored()).layouts.find(entry => entry.id === 'default').widgets
    .find(widget => widget.type === 'notes').opacity, 5, 'Widget opacity uses 5% steps and persists in layout state');
  await delay(220);
  assert.ok(Math.abs(Number(await evaluate(`getComputedStyle(document.querySelector('${notes}')).opacity`)) - 0.05) < .01,
    'Hover must not force 100% opacity while Backquote is held');
  await backquote('keyUp');
  await delay(220);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${notes}')).opacity`), '1',
    'Hover temporarily raises widget opacity when Backquote is released');
  const workspaceBeforeOpacityMove = await evaluate(rect('#workspace'));
  await mouse('mouseMoved', workspaceBeforeOpacityMove.x + workspaceBeforeOpacityMove.width - 3,
    workspaceBeforeOpacityMove.y + workspaceBeforeOpacityMove.height - 3);
  await delay(220);
  assert.ok(Math.abs(Number(await evaluate(`getComputedStyle(document.querySelector('${notes}')).opacity`)) - 0.05) < .01,
    'Leaving the widget restores its saved opacity');

  const backgroundPoint = await evaluate(`(() => { const ws=document.querySelector('#workspace').getBoundingClientRect(); return [ws.right-8,ws.bottom-8]; })()`);
  await backquote('rawKeyDown');
  await wheelAt(...backgroundPoint, -100);
  await waitFor(`JSON.parse(localStorage.getItem('glass-overlay.v1')).background.opacity === ${backgroundBefore + 5}`);
  await wheelAt(...backgroundPoint, -10000);
  await waitFor(`JSON.parse(localStorage.getItem('glass-overlay.v1')).background.opacity === 100`);
  await wheelAt(...backgroundPoint, 10000);
  await waitFor(`JSON.parse(localStorage.getItem('glass-overlay.v1')).background.opacity === 0`);
  await backquote('keyUp');
  await click('#settings-open');
  await evaluate(`(() => { const input=document.querySelector('#background-opacity'); input.value=${backgroundBefore + 5}; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await click('#settings-close');

  await click(notes + ' [data-widget-action="close"]');
  await waitFor(`!document.querySelector('${notes}')`);
  await command('Page.reload');
  await waitFor(`document.querySelector('${clock}') && !document.querySelector('${notes}')`);
  assert.equal((await stored()).background.opacity, backgroundBefore + 5,
    'Background opacity survives app reload');
  await click('#widget-add');
  await click('[data-add-widget="notes"]');
  await waitFor(`document.querySelector('${notes} textarea')?.value === 'Keep this after closing'`);
  assert.equal(await evaluate(`document.querySelector('${notes}').style.getPropertyValue('--widget-opacity')`), '0.05',
    'Closing and re-adding a widget must preserve its selected opacity');
  console.log('Ctrl-click on a title-bar control fit the widget, Ctrl-right-click fit the layout, and closed Notes settings survived reload and re-add.');

  await click('#layout-add');
  await evaluate('document.querySelector("#layout-name").value = "Room QA"');
  await click('#layout-submit');
  await waitFor('document.querySelectorAll(".layout-region").length === 2');
  const fitAll = async () => {
    await click('#canvas-fit-all');
    await waitFor(`(() => { const ws=document.querySelector('#workspace').getBoundingClientRect(); return [...document.querySelectorAll('.layout-region')].every(r => { const b=r.getBoundingClientRect(); return b.left >= ws.left && b.top >= ws.top && b.right <= ws.right && b.bottom <= ws.bottom; }); })()`);
  };
  await fitAll();
  await click('#layout-add');
  await evaluate('document.querySelector("#layout-name").value = "Third QA"');
  await click('#layout-submit');
  await waitFor('document.querySelectorAll(".layout-region").length === 3');
  assert.equal(await evaluate(`(() => {
    const regions=[...document.querySelectorAll('.layout-region')].map(r=>r.getBoundingClientRect());
    return regions.every((a,i)=>regions.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));
  })()`), true, 'Newly created layout footprints occupy available non-overlapping space');
  await click('#layout-remove');
  await click('#layout-submit');
  await waitFor('document.querySelectorAll(".layout-region").length === 2');
  await fitAll();
  const mainRegion = '.layout-region[data-layout-id="default"]';
  const mainBefore = await evaluate(`document.querySelector('${mainRegion}').style.left`);
  const carriedId = await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts
    .find(entry => entry.id === 'default').widgets[0].id`);
  const carriedBefore = await evaluate(`parseFloat(document.querySelector('.widget[data-widget-id="${carriedId}"]').style.left)`);
  const regionScale = (await evaluate(cameraView)).scale;
  assert.ok(await evaluate(`(() => {
    const header=document.querySelector('.layout-region-header[data-layout-id="default"]');
    const scale=new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform).a;
    return getComputedStyle(header).zIndex === '10000' && Math.abs(new DOMMatrixReadOnly(getComputedStyle(header).transform).a - 1/scale) < .01;
  })()`), 'Footprint header stays above cards and retains its screen-space size at overview zoom');
  const [regionX, regionY] = await center('.layout-region-header[data-layout-id="default"]');
  await drag(regionX, regionY, regionX + 35, regionY + 15);
  await waitFor(`document.querySelector('${mainRegion}').style.left !== ${JSON.stringify(mainBefore)}`);
  const carriedAfter = await evaluate(`parseFloat(document.querySelector('.widget[data-widget-id="${carriedId}"]').style.left)`);
  near(carriedAfter - carriedBefore, 35 / regionScale, 'Moving a layout footprint carries its widget in world space');
  await fitAll();
  await click('#layout-tabs button:last-of-type');
  await click('#widget-add');
  await evaluate(`document.querySelector('[data-add-widget="stopwatch"]')?.scrollIntoView({block:'center'})`);
  await click('[data-add-widget="stopwatch"]');
  const stopwatch = '[data-widget-type="stopwatch"]';
  await waitFor(`document.querySelector('${stopwatch}')`);
  await waitFor(`!document.querySelector('${stopwatch}').classList.contains('entering')`);
  const stopwatchId = await evaluate(`document.querySelector('${stopwatch}').dataset.widgetId`);
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'`);
  const qaRegionView = await evaluate(cameraView);
  const inactiveWidgetId = await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts
    .find(entry => entry.id === 'default').widgets[0].id`);
  assert.equal(await evaluate(`document.querySelector('.widget[data-widget-id="${inactiveWidgetId}"]')`), null,
    'A focused layout initially keeps other layouts out of the rendered card set');
  const autoOverviewAnchor = await center(stopwatch + ' .widget-titlebar');
  await key('rawKeyDown', 'AltLeft');
  await wheelAt(autoOverviewAnchor[0], autoOverviewAnchor[1], 180, 1);
  await key('keyUp', 'AltLeft');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'overview'`);
  assert.equal(await evaluate(`(() => { const card=document.querySelector('.widget[data-widget-id="${inactiveWidgetId}"]');
    return Boolean(card && !card.hidden && !card.inert); })()`), true,
    'Manual zooming out to reveal another footprint renders its widgets without Ctrl-right-click');
  await key('rawKeyDown', 'AltLeft');
  await wheelAt(autoOverviewAnchor[0], autoOverviewAnchor[1], -600, 1);
  await key('keyUp', 'AltLeft');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  assert.equal(await evaluate(`document.querySelector('.widget[data-widget-id="${inactiveWidgetId}"]')`), null,
    'Zooming back into the active footprint returns to the focused layout card set');
  const panStart = await center(stopwatch);
  await sendMouse('mousePressed', panStart[0], panStart[1], 'middle', 4);
  await sendMouse('mouseMoved', panStart[0] - 41, panStart[1] + 27, 'none', 4);
  await sendMouse('mouseReleased', panStart[0] - 41, panStart[1] + 27, 'middle', 0);
  const customQaView = await evaluate(cameraView);
  assert.notDeepEqual(customQaView, qaRegionView, 'Pan should make the saved focus view distinct from layout framing');
  await ctrlClick(...await center(stopwatch + ' .widget-titlebar'), 'left', 1);
  assert.notDeepEqual(await evaluate(cameraView), customQaView, 'Widget focus should save the custom layout view');
  await click('#layout-tabs button:first-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:first-of-type').getAttribute('aria-selected') === 'true'`);
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'`);
  assert.deepEqual(await evaluate(cameraView), qaRegionView, 'Returning to a layout should frame its region');
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'overview'`);
  const switchedOverview = await evaluate(cameraView);
  const switchedRegions = await evaluate(`Array.from(document.querySelectorAll('.layout-region'), region => region.getBoundingClientRect().toJSON())`);
  assert.ok(switchedRegions.every(region => region.left >= workspace.x && region.top >= workspace.y &&
    region.right <= workspace.x + workspace.width && region.bottom <= workspace.y + workspace.height),
    'Ctrl-right after layout selection should fit every region, without a stale widget-focus camera');
  await ctrlClick(...blankCanvasPoint, 'right', 2);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  assert.deepEqual(await evaluate(cameraView), qaRegionView,
    'Ctrl-right from overview should return to the selected layout region, not stale widget focus');
  assert.notDeepEqual(switchedOverview, qaRegionView);
  console.log('Layout framing round-tripped through widget focus; tab selection cleared stale camera state and Ctrl-right toggled overview/layout.');
  await fitAll();
  const inactiveBlank = await evaluate(`(() => {
    const region=document.querySelector('.layout-region:not(.active)');
    const bounds=region.getBoundingClientRect();
    for(let y=bounds.top+12;y<bounds.bottom-12;y+=12) for(let x=bounds.left+12;x<bounds.right-12;x+=12) {
      if(document.elementFromPoint(x,y)===region) return {x,y,id:region.dataset.layoutId};
    }
    return null;
  })()`);
  assert.ok(inactiveBlank, 'Overview exposes clickable blank space in an inactive layout region');
  await ctrlClick(inactiveBlank.x, inactiveBlank.y, 'left', 1);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout' &&
    document.querySelector('.layout-region.active').dataset.layoutId === ${JSON.stringify(inactiveBlank.id)}`);
  assert.equal((await stored()).active, inactiveBlank.id, 'Ctrl-clicking an inactive region activates that layout');
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'`);
  await fitAll();
  assert.equal(await evaluate(`document.querySelector('.widget[data-widget-id="${stopwatchId}"]').dataset.layoutId`),
    await evaluate(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'
      ? JSON.parse(localStorage.getItem('glass-overlay.v1')).active : ''`),
    'Overview exposes the stopwatch as a full card owned by its source layout');
  const [stopwatchX, stopwatchY] = await center(stopwatch + ' .widget-titlebar .title');
  const [mainX, mainY] = await center(mainRegion);
  await drag(stopwatchX, stopwatchY, mainX, mainY);
  await waitFor(`document.querySelector('.widget[data-widget-id="${stopwatchId}"]')?.dataset.layoutId === 'default'`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts
    .find(entry => entry.id === 'default').widgets.some(widget => widget.id === '${stopwatchId}')`), true,
    'Dragging a full widget card into a footprint transfers its owning widget data');
  await click('#layout-tabs button:first-of-type');
  await waitFor(`document.querySelector('.widget[data-widget-id="${stopwatchId}"]')`);
  await waitFor(`!document.querySelector('.widget[data-widget-id="${stopwatchId}"]').classList.contains('entering')`);
  await delay(450);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'hidden');
  assert.ok((await evaluate(cameraView)).scale <= 1, 'Selecting a layout should cap the visible-card fit at scale 1');
  fittedLayout = await evaluate(layoutFrame);
  assert.ok(fittedLayout.cards.length && fittedLayout.cards.every(card => card.left >= fittedLayout.workspace.left &&
    card.top >= fittedLayout.workspace.top && card.right <= fittedLayout.workspace.right && card.bottom <= fittedLayout.workspace.bottom),
    'Selecting a moved layout should keep all visible widget cards in the viewport');
  assert.ok(Math.abs((fittedLayout.bounds.left + fittedLayout.bounds.right) / 2 - fittedLayout.workspace.centerX) < 3,
    'Selecting a moved layout centers visible cards horizontally');
  assert.ok(Math.abs((fittedLayout.bounds.top + fittedLayout.bounds.bottom) / 2 - fittedLayout.workspace.centerY) < 3,
    'Selecting a moved layout centers visible cards vertically');
  await fitAll();
  const overlapMove = await evaluate(`(() => {
    const active = document.querySelector('.layout-region.active').getBoundingClientRect();
    const other = document.querySelector('.layout-region:not(.active)');
    const bounds = other.getBoundingClientRect();
    const header = [...document.querySelectorAll('.layout-region-header')]
      .find(item => item.dataset.layoutId === other.dataset.layoutId).getBoundingClientRect();
    return { x:header.left+header.width/2, y:header.top+header.height/2,
      dx:active.left-bounds.left, dy:active.top-bounds.top };
  })()`);
  await drag(overlapMove.x, overlapMove.y, overlapMove.x + overlapMove.dx, overlapMove.y + overlapMove.dy);
  const overlapOwner = await evaluate(`(() => {
    const regions = [...document.querySelectorAll('.layout-region')].map(region => region.getBoundingClientRect());
    const left = Math.max(...regions.map(bounds => bounds.left));
    const right = Math.min(...regions.map(bounds => bounds.right));
    const top = Math.max(...regions.map(bounds => bounds.top));
    const bottom = Math.min(...regions.map(bounds => bounds.bottom));
    const workspace = document.querySelector('#workspace').getBoundingClientRect();
    const matrix = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform);
    const screenX = (left + right) / 2, screenY = (top + bottom) / 2;
    const world = { x:(screenX-workspace.left-matrix.m41)/matrix.a, y:(screenY-workspace.top-matrix.m42)/matrix.a };
    return { active:JSON.parse(localStorage.getItem('glass-overlay.v1')).active,
      hit:layoutAtWorldPoint(world)?.id };
  })()`);
  assert.ok(overlapOwner.hit, 'Layout footprints can overlap on the shared canvas');
  assert.equal(overlapOwner.hit, overlapOwner.active, 'The active footprint wins overlapping membership/drop resolution');
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('.widget[data-widget-type="lifx-room"]') === null`);
  const room = '[data-widget-type="lifx-room"]';
  const addRoom = async () => {
    await click('#widget-add');
    await evaluate('document.querySelector("[data-add-widget=lifx-room]").click()');
    await waitFor(`document.querySelector('${room}') && !document.querySelector('${room}').classList.contains('entering')`);
    return evaluate(`document.querySelector('${room}').dataset.widgetId`);
  };
  await evaluate(`(() => {
    const fetchWidget = overlayAPI.fetchWidget;
    overlayAPI.fetchWidget = (type, options) => type === 'lifx'
      ? Promise.resolve({ lights: [{ id: '000000000001', label: 'QA bulb', power: true }] })
      : fetchWidget(type, options);
  })()`);
  const firstRoom = await addRoom();
  const roomControl = (label) => `document.querySelector('${room} [aria-label="${label}"]')`;
  const roomButton = (label) => `Array.from(document.querySelectorAll('${room} button')).find(button => button.textContent === '${label}')`;
  await evaluate(`globalThis.qaRoomView = document.querySelector('${room} .lifx-room')`);
  await waitFor(`Boolean(${roomButton('Place QA bulb')})`);
  await evaluate(`${roomButton('Place QA bulb')}.click()`);
  await waitFor(`${roomControl('Screen sync display')}.querySelector('[value="qa-display"]')`);
  await evaluate(`(() => {
    for (const [input, value] of [[${roomControl('Room effect')}, 'screen'],
      [${roomControl('Screen sync display')}, 'qa-display'], [${roomControl('Room view height')}, '252']]) {
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  await evaluate(`${roomButton('Start effect')}.click()`);
  await waitFor('qaRoomSession?.mode === "screen"');
  await evaluate(`(() => {
    overlayAPI.setLifxRoomSamplingArea = async (options) => { globalThis.qaSamplingArea = options.percent; };
    const slider = ${roomControl('Sampling area')};
    slider.value = 125;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor('globalThis.qaSamplingArea === 125');

  await click('#layout-tabs button:first-of-type');
  await waitFor(`!document.querySelector('${room}')`);
  assert.equal(await evaluate('qaRoomView.isConnected && qaRoomView.getClientRects().length === 0'), true);
  assert.equal(await evaluate('qaRoomSession.mode'), 'screen');

  const secondRoom = await addRoom();
  assert.notEqual(secondRoom, firstRoom);
  assert.equal(await evaluate(`qaRoomView === document.querySelector('${room} .lifx-room')`), true);
  assert.equal(await evaluate(`${roomControl('Room view height')}.value`), '252');
  await click('#layout-tabs button:last-of-type');
  assert.equal(await evaluate(`qaRoomView === document.querySelector('${room} .lifx-room')`), true);
  await click(`${room} [data-widget-action="pop-out"]`);
  await waitFor(`qaPopups.length === 1 && qaPopups[0].document.querySelector('${room} .widget-content .lifx-room')`);
  await evaluate(`qaPopups[0].document.querySelector('${room} .widget-content').firstElementChild.remove()`);
  await click('#layout-tabs button:last-of-type');
  await waitFor(`qaPopups[0].document.querySelector('${room} .widget-content .lifx-room')`);
  assert.equal(await evaluate(`qaPopups[0].document.body.contains(qaPopups[0].document.querySelector('${room} .widget-content .lifx-room'))`), true,
    'Room Studio content detached from an open popout is remounted into its live host');
  await evaluate('qaPopups[0].close()');
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('${room} .widget-content .lifx-room')`);
  assert.equal(await evaluate(`document.querySelector('${room} .widget-content .lifx-room') === qaRoomView`), true,
    'Closing the popout restores the singleton Room Studio view to the canvas');
  await click(room + ' [data-widget-action="close"]');
  await waitFor(`!document.querySelector('${room}')`);
  assert.equal(await evaluate('qaRoomSession.mode'), 'screen');

  await click('#layout-tabs button:first-of-type');
  await waitFor(`Boolean(${roomButton('Stop')}) && !${roomButton('Stop')}.disabled`);
  await evaluate(`${roomButton('Stop')}.click()`);
  await waitFor('qaRoomSession === null && qaStoppedRooms.length === 1');
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('${room} label')).find(label =>
    label.textContent === 'TV lower edge above floor (ft)').querySelector('input').value`), '2.00');
  assert.equal(await evaluate(`document.querySelector('${room}').textContent.includes('70-inch TV')`), true);

  const roomMap = room + ' .lifx-room-map';
  const inlineRoomMap = await evaluate(rect(roomMap));
  await evaluate(`${roomButton('Expand room view')}.click()`);
  const enlargedRoomMap = await evaluate(rect(roomMap));
  assert.ok(enlargedRoomMap.width > inlineRoomMap.width);
  assert.ok(enlargedRoomMap.height > inlineRoomMap.height);
  await evaluate(`${roomButton('Close expanded view')}.click()`);
  await waitFor(`document.querySelector('${roomMap}').closest('dialog') === null`);

  await command('Page.reload');
  await waitFor(`${roomControl('Room view height')}?.value === '252'`);
  assert.equal(await evaluate(`${roomControl('Sampling area')}.value`), '125');
  assert.equal(await evaluate(`${roomControl('Room effect')}.value`), 'screen');
  const regionsBeforeReload = await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts.map(entry => ({id:entry.id, region:entry.region}))`);
  console.log('Room Studio shared controls and the screen sync session across layouts, continued without a visible widget, and saved shared settings through reload.');
  assert.equal(await evaluate('document.querySelectorAll(".layout-region").length'), 2);
  assert.ok(await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).canvasView`));
  assert.ok(regionsBeforeReload.every(entry => Number.isFinite(entry.region?.x) && Number.isFinite(entry.region?.y)));
  console.log('Shared canvas fit-all, region repositioning, cross-layout widget transfer, region refocus, variable widget sizing, and persisted regions passed.');

  await evaluate(`localStorage.setItem('glass-overlay.v1', JSON.stringify({
    active: 'legacy', layouts: [
      { id: 'legacy', name: 'Legacy', view: { x: -120, y: 40, scale: 1.2 }, widgets: [
        { id: 'legacy-clock', type: 'clock', x: 48, y: 32, width: 290, height: 167 }
      ], widgetConfigs: { 'lifx-room': { floorZoom: 2.5 } } },
      { id: 'legacy-two', name: 'Legacy Two', view: { x: -210, y: 18, scale: 0.8 }, widgets: [
        { id: 'legacy-notes', type: 'notes', x: 96, y: 72, width: 260, height: 200, note: 'Keep coordinates' }
      ] }
    ]
  }))`);
  await command('Page.reload');
  await waitFor('document.querySelector("#layout-tabs button")?.textContent === "Legacy"');
  assert.equal(await evaluate('document.querySelectorAll(".layout-region").length'), 2);
  assert.equal(await evaluate('document.querySelector("[data-widget-id=legacy-clock]").style.left'), '48px');
  assert.equal(await evaluate(`document.querySelector('.layout-region.active')?.dataset.layoutId`), 'legacy');
  assert.ok((await evaluate(cameraView)).scale <= 1,
    'Legacy unmarked layout cameras are discarded in favor of fitting the current layout');
  fittedLayout = await evaluate(layoutFrame);
  near((fittedLayout.bounds.left + fittedLayout.bounds.right) / 2, fittedLayout.workspace.centerX,
    'Legacy layout view migration centers the active widgets on first load');
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'`);
  fittedLayout = await evaluate(layoutFrame);
  near((fittedLayout.bounds.left + fittedLayout.bounds.right) / 2, fittedLayout.workspace.centerX,
    'A single layout click fits a legacy layout with an ambiguous saved camera');
  near((fittedLayout.bounds.top + fittedLayout.bounds.bottom) / 2, fittedLayout.workspace.centerY,
    'A single layout click centers legacy layout vertically');
  await addRoom();
  assert.equal(await evaluate(`${roomControl('Floor plan zoom')}.value`), '250');
  assert.notDeepEqual(await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).canvasView`), { x: -120, y: 40, scale: 1.2 },
    'Ambiguous legacy view must not be reused as the initial canvas camera');
  const migratedRegions = await evaluate(`JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts.map(entry=>entry.region)`);
  assert.ok(migratedRegions.every(region => Number.isFinite(region?.x) && Number.isFinite(region?.y) &&
    Number.isFinite(region?.bounds?.left) && region.bounds.right > region.bounds.left));

  assert.deepEqual(errors, []);
  console.log('Left Alt anchored zoom, right Alt isolation, both pan gestures, zoomed widget drag, zoomed title recovery, camera reset, stationary native-pointer fallback, and manual restoration passed.');
});
