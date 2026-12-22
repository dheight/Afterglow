import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
  globalThis.overlayAPI = {
    fetchWidget: async (type) => type === 'airtraffic' ? {
      receivedAt: Date.now(), provider: 'Test',
      aircraft: [{ id:'abc123', flight:'TEST123', lat:35, lon:-105, track:90, speed:420, altitude:31000 }]
    } : type === 'quakes' ? { events:[{key:'q1',title:'Test quake',lat:35,lon:-105,magnitude:4,time:Date.now()}] } : {},
    getHotkey: async () => 'Shift+Tab'
  };
`;
await withBrowser(root, mock, async ({ evaluate, waitFor, click, errors }) => {
  await waitFor('document.readyState === "complete"');
  await evaluate('document.querySelector("#widget-add").click(); document.querySelector(\'[data-add-widget="airtraffic"]\').click()');
  const card = '[data-widget-type="airtraffic"]';
  const q = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  await waitFor(q(card + ' button[aria-pressed]') + ' != null');
  await evaluate(`Array.from(document.querySelectorAll('${card} button')).find(b =>
    b.textContent === '3D terrain' && b.getAttribute('aria-pressed') === 'true')?.click()`);
  await waitFor(q(card + ' .quake-globe-canvas') + '?.clientWidth > 0');
  await waitFor(q(card + ' select[aria-label="Aircraft on map"]') + '?.options.length > 1');
  await evaluate(q(card + ' select[aria-label="Aircraft on map"]') + `.value='abc123'; ` +
    q(card + ' select[aria-label="Aircraft on map"]') + `.dispatchEvent(new Event('change'))`);
  await waitFor(q(card + ' .quake-globe') + '.dataset.longitude === "-105.0"', 4000);
  assert.equal(await evaluate(q(card + ' .quake-globe').replace('document.querySelector', '!!document.querySelector')), true);
  await evaluate(`Array.from(document.querySelectorAll('${card} button')).find(b => b.textContent === 'Regional map').click()`);
  await waitFor(q(card + ' .air-map') + '.clientWidth > 0');
  assert.equal(await evaluate('getComputedStyle(' + q(card + ' .quake-globe') + ').display'), 'none');
  await evaluate(`Array.from(document.querySelectorAll('${card} button')).find(b => b.textContent === 'Globe view').click()`);
  await waitFor(q(card + ' .quake-globe-canvas') + '.clientWidth > 0');
  await evaluate(`Array.from(document.querySelectorAll('${card} button')).find(b => b.textContent === 'Trails').click()`);
  assert.equal(await evaluate(q(card + ' button[title="Show observed flight trails colored by altitude"]') + '.getAttribute("aria-pressed")'), 'false');
  await evaluate(`(() => {
    const node = (tag, cls = '', text = '') => { const el = document.createElement(tag); el.className = cls; el.textContent = text; return el; };
    const button = text => node('button', '', text);
    const globe = AfterglowQuakeGlobe.create({ node, button, onSelect: event => { window.testSelected = event?.key; } });
    globe.root.id = 'test-globe';
    Object.assign(globe.root.style, { position: 'fixed', inset: '30px auto auto 30px', width: '500px', zIndex: 99999, background: '#000' });
    document.body.append(globe.root);
    globe.setEvents([{ key: 'q1', title: 'Test quake', lat: 35, lon: -105, magnitude: 4 }]);
  })()`);
  await waitFor('document.querySelector("#test-globe").dataset.zoom === "1.0"');
  await click('#test-globe .quake-globe-canvas');
  await waitFor('window.testSelected === "q1" && document.querySelector("#test-globe").dataset.zoom === "1.7"', 4000);
  await evaluate('Array.from(document.querySelectorAll("#test-globe button")).find(b => b.textContent === "Reset").click()');
  await waitFor('document.querySelector("#test-globe").dataset.zoom === "1.0" && window.testSelected === undefined');
  await evaluate('document.querySelector("#test-globe").remove()');
  assert.deepEqual(errors, []);
  console.log('Air globe selection and regional map switching passed.');
});
