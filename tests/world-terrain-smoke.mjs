import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
globalThis.overlayAPI = {
  getHotkey: async () => 'Shift+Tab',
  fetchWidget: async type => ({
    airtraffic: { aircraft: [{id:'abc123', flight:'TEST123', type:'B738', lat:35, lon:-105, altitude:31000, track:90, speed:420}] },
    quakes: { events: [{key:'q1', title:'Test quake', lat:35, lon:-105, magnitude:4}] },
    naturalEvents: { events: [{key:'n1', title:'Test fire', category:'Wildfires', lat:36, lon:-105}] },
    spaceIss: null, spaceLaunches: [], weathermap: {cells:[]}, weatheralerts: {alerts:[]}
  })[type] || {}
};`;
await withBrowser(root, mock, async ({ evaluate, waitFor, errors, command }) => {
  await waitFor('document.readyState === "complete"');
  await evaluate('document.querySelector("#widget-add").click(); document.querySelector(\'[data-add-widget="worldmonitor"]\').click()');
  await waitFor('document.querySelector(\'[data-widget-type="worldmonitor"]\') != null');
  const card = 'document.querySelector(\'[data-widget-type="worldmonitor"]\')';
  await waitFor(card + '.textContent.includes("Test fire") || ' + card + '.textContent.includes("Natural hazards")');
  await evaluate(`(() => { const form = ${card}.querySelector('.world-location');
    const inputs = form.querySelectorAll('input'); inputs[0].value = '35'; inputs[1].value = '-105';
    form.requestSubmit(); })()`);
  await evaluate(`Array.from(${card}.querySelectorAll('button')).find(b => b.textContent === '3D terrain' && b.getAttribute('aria-pressed') !== 'true')?.click()`);
  const frame = card + '.querySelector("iframe.terrain-map-frame")';
  await waitFor(frame + '?.contentDocument?.querySelector("#scene canvas") != null && ' +
    frame + '.contentDocument.querySelector("#labels") != null', 15000);
  if (!process.env.TERRAIN_LIVE_TILES) await evaluate(frame + '.contentDocument.querySelector("#layers").click()');
  try {
    await waitFor(frame + '.contentDocument.querySelector("#status").textContent.includes("' +
      (process.env.TERRAIN_LIVE_TILES ? ' · streets ' : 'Flat grid') + '")', process.env.TERRAIN_LIVE_TILES ? 90000 : 5000);
  } catch (error) {
    console.log('Frame diagnostics', await evaluate(`(() => { const d = ${frame}.contentDocument; return {
      status:d.querySelector('#status')?.textContent, layers:d.querySelector('#layers')?.textContent,
      canvas:!!d.querySelector('canvas'), labels:!!d.querySelector('#labels'),
      namespace:!!d.defaultView.AdsbMap3d, vendor:!!d.defaultView.AdsbMap3d?.vendor
    }; })()`), errors);
    throw error;
  }
  await waitFor(frame + '.contentDocument.querySelector("#labels").textContent.includes("TEST123")', 15000);
  assert.equal(await evaluate(frame + '.contentDocument.querySelector("canvas").width > 0'), true);
  await evaluate(frame + '.contentDocument.querySelector("#north").click()');
  await waitFor(frame + '.contentDocument.querySelector("#north").title.includes("Heading 0°")');
  if (process.env.TERRAIN_SCREENSHOT) {
    const shot = await command('Page.captureScreenshot');
    await writeFile(process.env.TERRAIN_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  await evaluate(`Array.from(${card}.querySelectorAll('button')).find(b => b.textContent === '3D terrain').click()`);
  await waitFor(frame + '.hidden');
  assert.deepEqual(errors, []);
  console.log('World terrain, live marker rendering, and globe switching passed.');
}, { disableGpu:false, browserArgs:['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
