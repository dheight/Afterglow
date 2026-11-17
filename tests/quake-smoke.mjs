import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const card = '[data-widget-type="quakes"]';
const globe = `${card} .quake-globe`;
const canvas = `${globe} canvas`;
const details = `${card} .feed-data`;
const status = `${card} .feed-status`;
const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const mock = `
  globalThis.quakeEvents = [
    { key: 'one', title: 'First test event', lat: 35, lon: -105, magnitude: 4.2,
      time: 1700000000000, depthKm: 12.8, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/one' },
    { key: 'two', title: 'Second test event', lat: 30, lon: -120, magnitude: 3.0,
      time: 1699990000000 },
  ];
  globalThis.openedUrl = '';
  globalThis.overlayAPI = {
    getHotkey: async () => 'Shift+Tab',
    fetchWidget: async (type) => type === 'quakes' ? { events: quakeEvents } : {},
    openLink: async (url) => { openedUrl = url; },
  };
`;

await withBrowser(root, mock, async ({ click, command, evaluate, waitFor, errors }) => {
  await waitFor('document.readyState === "complete"');
  await evaluate(`${query('#widget-add')}.click()`);
  await evaluate(`${query('[data-add-widget="quakes"]')}.click()`);
  await waitFor(`${query(globe)}?.dataset.longitude === '-105.0'`);
  await waitFor(`getComputedStyle(${query(card)}).opacity > 0.99`);
  assert.equal(await evaluate(`getComputedStyle(${query(details)}).display`), 'none');

  await click(canvas);
  await waitFor(`${query(details)}.innerText.includes('First test event')`);
  assert.equal(await evaluate(`${query(details)}.children.length`), 1);
  assert.match(await evaluate(`${query(details)}.innerText`), /M 4\.2/);
  assert.match(await evaluate(`${query(details)}.innerText`), /12\.8 km deep/);
  assert.match(await evaluate(`${query(details)}.innerText`), /35\.00°, -105\.00°/);
  await evaluate(`${query(`${details} a`)}.click()`);
  assert.match(await evaluate('openedUrl'), /eventpage\/one$/);

  await evaluate(`${query(canvas)}.focus()`);
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter' });
  await waitFor(`${query(details)}.innerText.includes('Second test event')`);
  await waitFor(`${query(globe)}.dataset.longitude === '-120.0'`);
  await evaluate(`quakeEvents.reverse(); quakeEvents[0].magnitude = 3.1; ${query(`${card} .feed-toolbar button`)}.click()`);
  await waitFor(`${query(details)}.innerText.includes('M 3.1')`);
  assert.equal(await evaluate(`${query(globe)}.dataset.longitude`), '-120.0');
  await click(`${details} [aria-label="Close earthquake details"]`);
  await waitFor(`${query(details)}.hidden`);

  await evaluate(`${query(`${globe} [aria-label="Reset globe view"]`)}.click()`);
  await waitFor(`${query(details)}.hidden`);
  await evaluate(`quakeEvents = []; ${query(`${card} .feed-toolbar button`)}.click()`);
  await waitFor(`${query(status)}.innerText.includes('No mappable events')`);
  assert.deepEqual(errors, []);
  console.log('Earthquake map selection, keyboard access, refresh and reset passed.');
});
