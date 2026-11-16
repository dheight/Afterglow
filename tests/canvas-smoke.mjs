import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = `globalThis.overlayAPI = {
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
  view = await box();
  await mouse('mouseMoved', view.x + 20, view.y + 20 * scale);
  await waitFor(`getComputedStyle(document.querySelector('${title}')).display !== 'none'`, 6200);
  await click('#canvas-reset');
  await waitFor(`Math.abs(${rect(clock)}.width - ${initial.width}) < 1`);
  assert.deepEqual(await worldGeometry(), dragged);
  assert.deepEqual(await evaluate(rect('.overlay-bar')), bar);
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

  assert.deepEqual(errors, []);
  console.log('Left Alt anchored zoom, right Alt isolation, both pan gestures, zoomed widget drag, zoomed title recovery, camera reset, stationary native-pointer fallback, and manual restoration passed.');
});
