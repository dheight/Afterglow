import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = `globalThis.qaStoppedRooms = [];
globalThis.qaRoomSession = null;
globalThis.overlayAPI = {
  getLifxRoomDisplays: async () => [{ id: 'qa-display', name: 'QA display', width: 1440, height: 900 }],
  getLifxRoomStatus: async () => qaRoomSession ?? {},
  startLifxRoom: async ({ roomId, mode }) => { qaRoomSession = { roomId, mode, updating: 1 }; },
  stopLifxRoom: async (id) => {
    qaStoppedRooms.push(id);
    if (qaRoomSession?.roomId === id) qaRoomSession = null;
  },
  getHotkey: async () => 'Shift+Tab',
  fetchWidget: async () => ({ current: { temperature_2m: 64, weather_code: 0 } }),
};`;
const clock = '[data-widget-type="clock"]';
const content = clock + ' .widget-content';
const title = clock + ' .widget-titlebar';
const rect = selector => `(() => {
  const {x, y, width, height} = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return {x, y, width, height};
})()`;
const near = (measured, expected, message) => assert.ok(
  Math.abs(measured - expected) < 1.5, `${message}: expected ${expected}, observed ${measured}`,
);

await withBrowser(root, fixture, async ({ command, evaluate, waitFor, mouse, click, drag, center, errors }) => {
  const box = () => evaluate(rect(clock));
  await waitFor(`document.querySelector('${clock}') && !document.querySelector('${clock}').classList.contains('entering')`);
  await delay(400);
  const bar = await evaluate(rect('.overlay-bar'));
  const initial = await box();
  const worldGeometry = () => evaluate(`(() => {
    const {left, top, width, height} = document.querySelector('${clock}').style;
    return {left, top, width, height};
  })()`);
  const initialWorld = await worldGeometry();
  const [x, y] = await center(clock);
  const sendMouse = (type, x, y, button, buttons) => command('Input.dispatchMouseEvent', {
    type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1,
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
  near((await box()).x, view.x + 60, 'Zoomed widget drag x');
  near((await box()).y, view.y + 30, 'Zoomed widget drag y');
  const dragged = await worldGeometry();
  near(parseFloat(dragged.left), parseFloat(initialWorld.left) + 60 / scale, 'Dragged world x');
  near(parseFloat(dragged.top), parseFloat(initialWorld.top) + 30 / scale, 'Dragged world y');

  await click(clock + ' [data-widget-action="hide-title"]');
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display === 'none'`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('${clock}'), '::after').content`), 'none');
  view = await box();
  await mouse('mouseMoved', view.x + 20, view.y + 20 * scale);
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display !== 'none'`, 6200);
  await click('#canvas-reset');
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

  const closeClock = clock + ' [data-widget-action="close"]';
  const ctrlClick = async (x, y, button, buttons) => {
    const input = {x, y, button, clickCount: 1, modifiers: 2};
    await command('Input.dispatchMouseEvent', { ...input, type: 'mousePressed', buttons });
    await command('Input.dispatchMouseEvent', { ...input, type: 'mouseReleased', buttons: 0 });
  };
  await ctrlClick(...await center(closeClock), 'left', 1);
  const fitted = await box();
  const workspace = await evaluate(rect('#workspace'));
  near(fitted.x + fitted.width / 2, workspace.x + workspace.width / 2, 'Widget fit center x');
  near(fitted.y + fitted.height / 2, workspace.y + workspace.height / 2, 'Widget fit center y');
  await ctrlClick(...await center(title), 'right', 2);
  const cards = await evaluate('Array.from(document.querySelectorAll(".widget"), card => card.getBoundingClientRect().toJSON())');
  assert.ok(cards.length > 1);
  assert.ok(cards.every(card => card.left > workspace.x && card.right < workspace.x + workspace.width &&
    card.top > workspace.y && card.bottom < workspace.y + workspace.height));

  await click('#canvas-reset');
  const notes = '[data-widget-type="notes"]';
  await evaluate(`(() => {
    const input = document.querySelector('${notes} textarea');
    input.value = 'Keep this after closing';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await click(notes + ' [data-widget-action="close"]');
  await waitFor(`!document.querySelector('${notes}')`);
  await command('Page.reload');
  await waitFor(`document.querySelector('${clock}') && !document.querySelector('${notes}')`);
  await click('#widget-add');
  await click('[data-add-widget="notes"]');
  await waitFor(`document.querySelector('${notes} textarea')?.value === 'Keep this after closing'`);
  console.log('Ctrl-click on a title-bar control fit the widget, Ctrl-right-click fit the layout, and closed Notes settings survived reload and re-add.');

  await click('#layout-add');
  await evaluate('document.querySelector("#layout-name").value = "Room QA"');
  await click('#layout-submit');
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
  assert.equal(await evaluate(`${roomControl('Room effect')}.value`), 'screen');
  console.log('Room Studio shared controls and the screen sync session across layouts, continued without a visible widget, and saved shared settings through reload.');

  await evaluate(`localStorage.setItem('glass-overlay.v1', JSON.stringify({
    active: 'legacy', layouts: [{ id: 'legacy', name: 'Legacy', widgets: [], widgetConfigs: { 'lifx-room': { floorZoom: 2.5 } } }]
  }))`);
  await command('Page.reload');
  await waitFor('document.querySelector("#layout-tabs button")?.textContent === "Legacy"');
  await addRoom();
  assert.equal(await evaluate(`${roomControl('Floor plan zoom')}.value`), '250');

  assert.deepEqual(errors, []);
  console.log('Left Alt anchored zoom, right Alt isolation, both pan gestures, zoomed widget drag, zoomed title recovery, camera reset, stationary native-pointer fallback, and manual restoration passed.');
});
