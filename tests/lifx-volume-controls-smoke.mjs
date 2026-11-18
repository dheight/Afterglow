import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
  globalThis.qaPreviewColors = [];
  globalThis.qaPreviewTimes = [];
  globalThis.qaHoldNextPreview = false;
  globalThis.qaHeldPreviewResolve = null;
  globalThis.qaSetColors = [];
  globalThis.qaMixerUpdates = [];
  globalThis.qaRoomFixtureIds = [];
  globalThis.qaPointerDowns = 0;
  globalThis.qaMixerChannels = [{ id: 'master', name: 'Master', volume: 50 }];
  globalThis.overlayAPI = {
    getHotkey: async () => 'Shift+Tab',
    fetchWidget: async type => type === 'lifx' ? {
      lights: [{ id: '000000000001', label: 'QA bulb', power: true, brightness: 60, hue: 120, saturation: 80, kelvin: 3500 }],
      roomFixtureIds: qaRoomFixtureIds,
    } : {},
    previewLifxColor: async update => {
      qaPreviewColors.push(update);
      qaPreviewTimes.push(performance.now());
      if (qaHoldNextPreview) {
        qaHoldNextPreview = false;
        return await new Promise(resolve => { qaHeldPreviewResolve = resolve; });
      }
      return { ok: true };
    },
    setLifxLight: async update => { qaSetColors.push(update); return { light: update }; },
    volumeMixer: async update => {
      if (update) {
        qaMixerUpdates.push(update);
        qaMixerChannels = qaMixerChannels.map(channel => channel.id === update.id ? { ...channel, volume: update.volume } : channel);
      }
      return qaMixerChannels;
    },
  };
`;
const card = type => `[data-widget-type="${type}"]`;

await withBrowser(root, mock, async ({ command, evaluate, waitFor, click, errors }) => {
  async function pointer(selector, type, x, y, pointerId) {
    await evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      element.__qaCaptures ||= new Set();
      element.setPointerCapture = id => element.__qaCaptures.add(id);
      element.hasPointerCapture = id => element.__qaCaptures.has(id);
      element.releasePointerCapture = id => element.__qaCaptures.delete(id);
      const pressed = ${JSON.stringify(type)} !== 'pointerup' && ${JSON.stringify(type)} !== 'pointercancel';
      element.dispatchEvent(new PointerEvent(${JSON.stringify(type)}, { bubbles: true, pointerId: ${pointerId}, pointerType: 'mouse',
        isPrimary: true, button: 0, buttons: pressed ? 1 : 0, clientX: ${x}, clientY: ${y} }));
    })()`);
  }
  await waitFor('document.readyState === "complete"');
  async function add(type) {
    await click('#widget-add');
    const option = `[data-add-widget="${type}"]`;
    await waitFor(`document.querySelector(${JSON.stringify(option)})`);
    await evaluate(`document.querySelector(${JSON.stringify(option)}).scrollIntoView({block: 'nearest'}); true`);
    await click(option);
    await waitFor(`document.querySelector(${JSON.stringify(card(type))})`);
  }

  await add('lifx');
  const wheel = `${card('lifx')} .lifx-color-wheel`;
  await waitFor(`document.querySelector(${JSON.stringify(wheel)})`);
  const wheelBounds = await evaluate(`(() => {
    const {x,y,width,height} = document.querySelector(${JSON.stringify(wheel)}).getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  const start = [wheelBounds.x + wheelBounds.width / 2, wheelBounds.y + wheelBounds.height / 2];
  await pointer(wheel, 'pointerdown', ...start, 9);
  await pointer(wheel, 'pointermove', start[0] + 20, start[1] - 18, 9);
  await pointer(wheel, 'pointermove', start[0] + 29, start[1] - 4, 9);
  await pointer(wheel, 'pointermove', start[0] + 34, start[1] + 12, 9);
  await pointer(wheel, 'pointerup', start[0] + 34, start[1] + 12, 9);
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.ok(await evaluate('qaPreviewColors.length > 0'), JSON.stringify(await evaluate(`(() => {
    const wheel = document.querySelector(${JSON.stringify(wheel)});
    return { previews: qaPreviewColors.length, api: typeof overlayAPI.previewLifxColor, inert: wheel?.inert, aria: wheel?.getAttribute('aria-disabled'),
      bounds: wheel?.getBoundingClientRect().toJSON(), elements: document.elementsFromPoint(${start[0] + 34}, ${start[1] + 12}).map(e => e.className) };
  })()`)));
  await waitFor(`qaPreviewColors.at(-1).color.hue === Number(document.querySelector(${JSON.stringify(wheel)}).getAttribute('aria-valuenow'))`);
  const previews = await evaluate('qaPreviewColors');
  assert.ok(previews.length < 4, `rapid wheel movement should coalesce preview packets, sent ${previews.length}`);
  assert.equal(previews.at(-1).id, '000000000001');
  assert.equal(await evaluate('qaSetColors.length'), 0, 'pointer previews must not use the acknowledged reload path');
  const previewsBeforeCancel = previews.length;
  await pointer(wheel, 'pointerdown', ...start, 11);
  await pointer(wheel, 'pointermove', start[0] - 28, start[1] - 9, 11);
  await pointer(wheel, 'pointercancel', start[0] - 28, start[1] - 9, 11);
  await waitFor(`qaPreviewColors.length > ${previewsBeforeCancel}`);
  await waitFor(`qaPreviewColors.at(-1).color.hue === Number(document.querySelector(${JSON.stringify(wheel)}).getAttribute('aria-valuenow'))`);

  const sustainedStart = await evaluate('qaPreviewColors.length');
  const sustainedStartedAt = Date.now();
  await pointer(wheel, 'pointerdown', ...start, 13);
  await waitFor(`qaPreviewColors.length > ${sustainedStart}`);
  for (const [index, offset] of [[1, 16], [2, 28], [3, 36], [4, 22], [5, 8]]) {
    await pointer(wheel, 'pointermove', start[0] + offset, start[1] - index * 9, 13);
    await new Promise(resolve => setTimeout(resolve, 55));
  }
  const sustainedDuration = Date.now() - sustainedStartedAt;
  const sustainedBeforeUp = await evaluate(`({ count: qaPreviewColors.length,
    times: qaPreviewTimes.slice(${sustainedStart}) })`);
  assert.ok(sustainedDuration > 100, `sustained drag lasted only ${sustainedDuration}ms`);
  assert.ok(sustainedBeforeUp.count - sustainedStart >= 3,
    `sustained drag should send repeated previews, got ${sustainedBeforeUp.count - sustainedStart}`);
  assert.ok(sustainedBeforeUp.count - sustainedStart <= 6,
    `40ms scheduler should bound sustained previews, got ${sustainedBeforeUp.count - sustainedStart}`);
  for (let index = 1; index < sustainedBeforeUp.times.length; index++) {
    assert.ok(sustainedBeforeUp.times[index] - sustainedBeforeUp.times[index - 1] >= 30,
      'sustained previews should respect the bounded send cadence');
  }
  await pointer(wheel, 'pointerup', start[0] + 8, start[1] - 54, 13);
  await waitFor(`qaPreviewColors.at(-1).color.hue === Number(document.querySelector(${JSON.stringify(wheel)}).getAttribute('aria-valuenow'))`);

  const inFlightStart = await evaluate('qaPreviewColors.length');
  await evaluate('qaHoldNextPreview = true');
  await pointer(wheel, 'pointerdown', ...start, 14);
  await waitFor('qaHeldPreviewResolve !== null');
  await pointer(wheel, 'pointermove', start[0] + 25, start[1] - 10, 14);
  await new Promise(resolve => setTimeout(resolve, 55));
  await pointer(wheel, 'pointermove', start[0] - 12, start[1] + 30, 14);
  await new Promise(resolve => setTimeout(resolve, 55));
  const latestPosition = [start[0] - 35, start[1] - 14];
  await pointer(wheel, 'pointerup', ...latestPosition, 14);
  const latestHue = await evaluate(`Number(document.querySelector(${JSON.stringify(wheel)}).getAttribute('aria-valuenow'))`);
  assert.equal(await evaluate('qaPreviewColors.length'), inFlightStart + 1,
    'in-flight work should retain only the latest queued preview');
  const releaseStartedAt = await evaluate('performance.now()');
  await evaluate('qaHeldPreviewResolve({ ok: true }); qaHeldPreviewResolve = null');
  await waitFor(`qaPreviewColors.length === ${inFlightStart + 2}`);
  const flushed = await evaluate(`({ color: qaPreviewColors.at(-1).color, sentAt: qaPreviewTimes.at(-1) })`);
  assert.equal(flushed.color.hue, latestHue, 'pointerup should flush the latest queued hue');
  assert.ok(flushed.sentAt - releaseStartedAt < 100,
    `pointerup flush waited ${flushed.sentAt - releaseStartedAt}ms after in-flight work completed`);
  assert.equal(await evaluate('qaSetColors.length'), 0, 'wheel drags must stay on the preview path');

  await evaluate(`document.querySelector(${JSON.stringify(wheel)}).focus()`);
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight' });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' });
  await waitFor('qaSetColors.length === 1');
  assert.equal(await evaluate('qaSetColors[0].id'), '000000000001', 'keyboard path remains acknowledged');

  await evaluate(`qaRoomFixtureIds = ['000000000001']`);
  const findLights = `${card('lifx')} button`;
  await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(findLights)})).find(button => button.textContent === 'Find lights').click()`);
  await waitFor(`document.querySelector(${JSON.stringify(wheel)})?.inert === true`);
  const lock = `${card('lifx')} .lifx-room-wheel-lock`;
  assert.equal(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(lock)})).some(label =>
    !label.hidden && label.textContent.includes('Room Studio is controlling this light'))`), true);

  await add('volume-mixer');
  const dial = `${card('volume-mixer')} .mixer-dial`;
  await waitFor(`document.querySelector(${JSON.stringify(dial)})`);
  const dialBounds = await evaluate(`(() => {
    const {x,y,width,height} = document.querySelector(${JSON.stringify(dial)}).getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  const dialStart = [dialBounds.x + dialBounds.width / 2, dialBounds.y + dialBounds.height / 2];
  await pointer(dial, 'pointerdown', ...dialStart, 10);
  await pointer(dial, 'pointermove', dialStart[0], dialStart[1] - 8, 10);
  await pointer(dial, 'pointermove', dialStart[0], dialStart[1] - 14, 10);
  await pointer(dial, 'pointermove', dialStart[0], dialStart[1] - 20, 10);
  await pointer(dial, 'pointerup', dialStart[0], dialStart[1] - 20, 10);
  await waitFor('qaMixerUpdates.length > 0');
  await waitFor(`qaMixerUpdates.at(-1).volume === Number(document.querySelector(${JSON.stringify(dial)} + ' input').value)`);
  const updates = await evaluate('qaMixerUpdates');
  assert.ok(updates.length < 4, `rapid dial movement should coalesce native updates, sent ${updates.length}`);
  assert.equal(updates.at(-1).id, 'master');
  assert.ok(updates.at(-1).volume > 50, 'the final pointer position should be flushed');
  const firstDialVolume = updates.at(-1).volume;
  await pointer(dial, 'pointerdown', ...dialStart, 12);
  await pointer(dial, 'pointermove', dialStart[0], dialStart[1] - 9, 12);
  await pointer(dial, 'pointercancel', dialStart[0], dialStart[1] - 9, 12);
  await waitFor(`qaMixerUpdates.length > ${updates.length}`);
  const cancelled = await evaluate('qaMixerUpdates.at(-1)');
  assert.ok(cancelled.volume > firstDialVolume, 'pointercancel should flush the latest dial value');
  assert.deepEqual(errors, []);
  console.log('LIFX pointer colors coalesce and flush without reloads; Room-owned wheels lock; mixer dials send coalesced live volume and preserve keyboard path.');
});
