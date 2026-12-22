import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
globalThis.qaRoomSession = null;
globalThis.qaRoomStarts = [];
globalThis.overlayAPI = {
  getHotkey: async () => 'Shift+Tab',
  getLifxRoomDisplays: async () => [{ id: 'qa-display', name: 'QA display' }],
  getLifxRoomStatus: async () => qaRoomSession || {},
  startLifxRoom: async args => {
    qaRoomStarts.push(args);
    qaRoomSession = { roomId: args.roomId, mode: args.mode, updating: 1 };
  },
  stopLifxRoom: async () => { qaRoomSession = null; },
  setLifxRoomSamplingArea: async () => true,
  fetchWidget: async type => type === 'lifx' ? { lights: [
    { id: '000000000001', label: 'QA light', power: true },
    { id: '000000000002', label: 'QA light 2', power: true },
  ] } : {},
};
`;
const room = '[data-widget-type="lifx-room"]';
const control = label => `document.querySelector('${room} [aria-label="${label}"]')`;
const button = label => `Array.from(document.querySelectorAll('${room} button')).find(button => button.textContent === '${label}')`;
const canvas = `document.querySelector('${room} .lifx-room-screen-map')`;
const roomMap = `document.querySelector('${room} .lifx-room-map')`;
const fixture = `state.lifxRoom.extra.fixtures['000000000001']`;
const fixture2 = `state.lifxRoom.extra.fixtures['000000000002']`;
const setControl = (label, value) => `(() => {
  const input = ${control(label)};
  input.value = ${JSON.stringify(String(value))};
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
})()`;

await withBrowser(root, mock, async ({ evaluate, waitFor, mouse, drag, command, errors }) => {
  await waitFor('document.readyState === "complete"');
  await evaluate(`document.querySelector('#widget-add').click();
    document.querySelector('[data-add-widget="lifx-room"]').click()`);
  await waitFor(`document.querySelector('${room}') && !document.querySelector('${room}').classList.contains('entering')`);
  const setWorkspaceZoom = value => evaluate(`(() => {
    const input = document.querySelector('#canvas-zoom-number');
    input.value = ${JSON.stringify(String(value))};
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const backingMatchesZoom = `(() => {
    const map = ${roomMap};
    const displayScale = map.getBoundingClientRect().width / map.offsetWidth;
    return Math.abs(map.width - Math.round(map.clientWidth * devicePixelRatio * displayScale)) <= 1;
  })()`;
  await setWorkspaceZoom(150);
  await waitFor(backingMatchesZoom);
  await setWorkspaceZoom(100);
  await waitFor(backingMatchesZoom);
  await waitFor(`Boolean(${button('Place QA light')})`);
  await evaluate(`${button('Place QA light')}.click()`);
  await waitFor(`Boolean(${button('Place QA light 2')})`);
  await evaluate(`${button('Place QA light 2')}.click()`);
  const markerDrag = await evaluate(`(() => {
    const map = ${roomMap};
    const bounds = map.getBoundingClientRect();
    const marker = JSON.parse(map.dataset.fixtureMarkers).find(point => point.id === '000000000002');
    const room = AfterglowLifxRoomLayout.rooms.find(item => item.id === 'bedroom-1');
    const apartment = AfterglowLifxRoomLayout.roomLocalToApartment(room.id, .5, .5);
    const world = AfterglowLifxRoomLayout.apartmentToWorld(apartment.x, apartment.y);
    const target = AfterglowLifxRoomLayout.worldToCanvasPoint({ ...world, z: .5 }, JSON.parse(map.dataset.projection));
    return { startX: bounds.left + marker.x * bounds.width, startY: bounds.top + marker.y * bounds.height,
      targetX: target.x, targetY: target.y };
  })()`);
  await drag(markerDrag.startX, markerDrag.startY, markerDrag.targetX, markerDrag.targetY);
  assert.equal(await evaluate(`${fixture2}.roomId`), 'bedroom-1', 'dragging the marker into a bedroom changes its apartment room');
  await evaluate(`(() => {
    const include = ${control('Include QA light 2 in active effect')};
    include.checked = false;
    include.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  assert.equal(await evaluate(`${fixture2}.roomId`), 'bedroom-1', 'selected light can be assigned to a bedroom');
  assert.equal(await evaluate(`${fixture2}.includeInEffect`), false, 'effect membership is stored per light');
  await evaluate(`${fixture}.screenX = .25; ${fixture}.screenY = .3;
    ${fixture2}.screenX = .75; ${fixture2}.screenY = .7`);
  await evaluate(setControl('Room effect', 'screen'));
  await waitFor(`${canvas}?.dataset.region`);
  assert.equal(await evaluate(`${canvas}.getAttribute('aria-label').includes('70')`), true);
  assert.equal(await evaluate(`Math.abs(${canvas}.clientWidth / ${canvas}.clientHeight - 16 / 9) < 0.035`), true);
  const selectionBounds = await evaluate(`(() => {
    const {x,y,width,height} = ${canvas}.getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  await mouse('mouseMoved', selectionBounds.x + selectionBounds.width * .25,
    selectionBounds.y + selectionBounds.height * .3);
  await mouse('mousePressed', selectionBounds.x + selectionBounds.width * .25,
    selectionBounds.y + selectionBounds.height * .3, 1);
  await mouse('mouseReleased', selectionBounds.x + selectionBounds.width * .25,
    selectionBounds.y + selectionBounds.height * .3);
  assert.equal(await evaluate(`document.querySelector('${room} .lifx-room-region-reading').textContent.includes('QA light ·')`), true,
    'clicking a second-view light marker selects that fixture');
  assert.equal(await evaluate(`${canvas}.dataset.region && Math.abs(JSON.parse(${canvas}.dataset.region).x - .25) < .001`), true);
  assert.equal(await evaluate(`${fixture2}.screenX`), .75, 'selection must not move the previously active fixture');
  assert.equal(await evaluate(`${fixture2}.screenY`), .7);
  const physicalBefore = await evaluate(`({x:${fixture}.x,y:${fixture}.y,z:${fixture}.z})`);
  await evaluate(`${button('Flip room view')}.click(); ${button('Swap views')}.click()`);
  assert.deepEqual(await evaluate(`({x:${fixture}.x,y:${fixture}.y,z:${fixture}.z})`), physicalBefore);
  await evaluate(setControl('Sampling shape', 'box'));
  await evaluate(`${button('Draw region')}.click(); ${canvas}.scrollIntoView({ block: 'center', inline: 'nearest' })`);
  const drawingBounds = await evaluate(`(() => {
    const {x,y,width,height} = ${canvas}.getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  await drag(drawingBounds.x + drawingBounds.width * 0.2, drawingBounds.y + drawingBounds.height * 0.2,
    drawingBounds.x + drawingBounds.width * 0.6, drawingBounds.y + drawingBounds.height * 0.6);
  const drawnBox = await evaluate(`JSON.parse(${canvas}.dataset.region)`);
  assert.equal(drawnBox.shape, 'box');
  assert.ok(Math.abs(drawnBox.left - 0.2) < 0.025);
  assert.ok(Math.abs(drawnBox.right - 0.6) < 0.025);
  assert.ok(Math.abs(drawnBox.top - 0.2) < 0.025, JSON.stringify({ drawingBounds, drawnBox }));
  assert.ok(Math.abs(drawnBox.bottom - 0.6) < 0.025);
  await evaluate(`${button('Move region')}.click()`);
  await evaluate(setControl('Sampling shape', 'circle'));
  await evaluate(`${button('Draw region')}.click()`);
  const circleBounds = await evaluate(`(() => {
    const {x,y,width,height} = ${canvas}.getBoundingClientRect();
    return {x,y,width,height};
  })()`);
  await drag(circleBounds.x + circleBounds.width * 0.2, circleBounds.y + circleBounds.height * 0.2,
    circleBounds.x + circleBounds.width * 0.4, circleBounds.y + circleBounds.height * 0.55);
  const drawnCircle = await evaluate(`JSON.parse(${canvas}.dataset.region)`);
  assert.equal(drawnCircle.shape, 'circle');
  assert.ok(Math.abs(drawnCircle.x - 0.3) < 0.025);
  assert.ok(Math.abs(drawnCircle.y - 0.375) < 0.025);
  assert.ok(Math.abs(drawnCircle.radiusY / drawnCircle.radiusX - 16 / 9) < 0.001);
  await evaluate(`${button('Move region')}.click()`);
  await evaluate(`(() => {
    const input = Array.from(document.querySelectorAll('${room} label')).find(label =>
      label.textContent.includes('Set this light’s screen position manually')).querySelector('input');
    if (!input.checked) input.click();
  })()`);
  await evaluate(setControl('From screen left', 25));
  await evaluate(setControl('From screen top', 35));
  await evaluate(setControl('Sampling shape', 'circle'));
  await evaluate(setControl('Sampling width', 20));
  await evaluate(setControl('Sampling area', 200));
  const circle = await evaluate(`JSON.parse(${canvas}.dataset.region)`);
  assert.equal(circle.shape, 'circle');
  assert.equal(circle.x, 0.25);
  assert.equal(circle.y, 0.35);
  assert.ok(Math.abs(circle.radiusX - 0.2) < 0.001);
  assert.ok(Math.abs(circle.radiusY / circle.radiusX - 16 / 9) < 0.001);
  assert.equal(await evaluate(`${control('Sampling height')}.disabled`), true);
  const defaultToggle = `Array.from(document.querySelectorAll('${room} label')).find(label =>
    label.textContent === 'Default').querySelector('input')`;
  await evaluate(`${defaultToggle}.click()`);
  const defaultCircle = await evaluate(`JSON.parse(${canvas}.dataset.region)`);
  assert.ok(Math.abs(defaultCircle.radiusX - 0.1) < 0.001);
  assert.equal(await evaluate(`${control('Sampling area')}.disabled && ${control('Sampling area')}.value === '200'`), true);
  await evaluate(`${defaultToggle}.click()`);
  assert.ok(Math.abs(await evaluate(`JSON.parse(${canvas}.dataset.region).radiusX`) - 0.2) < 0.001);
  assert.deepEqual(await evaluate(`({x:${fixture}.x,y:${fixture}.y,z:${fixture}.z})`), physicalBefore);
  await evaluate(setControl('Screen sync display', 'qa-display'));
  await evaluate(`${button('Start effect')}.click()`);
  await waitFor('qaRoomStarts.length === 1');
  const started = await evaluate('qaRoomStarts[0]');
  assert.equal(started.fixtures.find(light => light.id === '000000000001').sampleRegion.shape, 'circle');
  assert.equal(started.samplingArea, 200);
  assert.equal(started.fixtures.find(light => light.id === '000000000001').screenX, 0.25);
  assert.equal(started.fixtures.find(light => light.id === '000000000001').screenY, 0.35);
  assert.equal(started.fixtures.find(light => light.id === '000000000001').includeInEffect, true);
  assert.equal(started.fixtures.find(light => light.id === '000000000002').includeInEffect, false);
  assert.ok(started.fixtures.find(light => light.id === '000000000002').x > 1,
    'bedroom light is transformed into apartment-wide effect coordinates');
  const sameGeometry = await evaluate(`JSON.stringify(AfterglowRoomSampling.samplingRegion(
    qaRoomStarts[0].fixtures.find(light => light.id === '000000000001'), qaRoomStarts[0].screenPlacement,
    qaRoomStarts[0].samplingArea / 100)) === ${canvas}.dataset.region`);
  assert.equal(sameGeometry, true);
  await evaluate(`${button('Stop')}.click()`);
  await waitFor(`!${button('Start effect')}.disabled`);
  await evaluate(setControl('Room effect', 'chase'));
  await evaluate(setControl('Color theme', 'pastels'));
  await evaluate(setControl('Effect speed', 0.02));
  await evaluate(`${button('Start effect')}.click()`);
  await waitFor('qaRoomStarts.length === 2');
  assert.equal(await evaluate('qaRoomStarts[1].mode'), 'chase');
  assert.equal(await evaluate('qaRoomStarts[1].theme'), 'pastels');
  assert.equal(await evaluate('qaRoomStarts[1].tempo'), 0.02);
  await evaluate(`${button('Stop')}.click()`);
  await command('Page.reload');
  await waitFor(`document.readyState === 'complete' && Boolean(${control('Room effect')})`);
  assert.equal(await evaluate(`${fixture}.screenX`), 0.25);
  assert.equal(await evaluate(`${fixture}.screenY`), 0.35);
  assert.equal(await evaluate(`${fixture}.sampleRegion.shape`), 'circle');
  assert.equal(await evaluate(`${fixture2}.roomId`), 'bedroom-1', 'room assignment persists after reload');
  assert.equal(await evaluate(`${fixture2}.includeInEffect`), false, 'effect inclusion persists after reload');
  assert.equal(await evaluate(`${control('Color theme')}.value`), 'pastels');
  assert.equal(await evaluate(`${control('Room effect')}.value`), 'chase');
  assert.equal(await evaluate(`${control('Effect speed')}.value`), '0.02');
  assert.deepEqual(await evaluate(`({x:${fixture}.x,y:${fixture}.y,z:${fixture}.z})`), physicalBefore);
  await evaluate(`state.lifxRoom.extra.mode = 'aurora'; state.lifxRoom.extra.theme = 'original'; save()`);
  await command('Page.reload');
  await waitFor(`${control('Room effect')}?.value === 'breathe' && ${control('Color theme')}?.value === 'aurora'`);
  assert.deepEqual(errors, []);
  console.log('Room sampling preview matches capture geometry, preserves physical positions, and combines effect, palette, and speed.');
});
