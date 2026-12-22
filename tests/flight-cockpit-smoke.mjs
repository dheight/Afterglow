import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `globalThis.overlayAPI = {
  getHotkey: async () => 'Shift+Tab',
  fetchWidget: async () => ({ receivedAt: Date.now(), provider: 'Test', aircraft: [
    {id:'abc123', flight:'TEST123', type:'B738', lat:35, lon:-105, altitude:31000, speed:420, track:90}
  ] })
};`;
await withBrowser(root, mock, async ({ evaluate, waitFor, errors, command }) => {
  await waitFor('document.readyState === "complete"');
  await evaluate('document.querySelector("#widget-add").click(); document.querySelector(\'[data-add-widget="airtraffic"]\').click()');
  const card = 'document.querySelector(\'[data-widget-type="airtraffic"]\')';
  await waitFor(card + '?.textContent.includes("TEST123")');
  await evaluate(`Array.from(${card}.querySelectorAll('button')).find(b => b.textContent === 'First-person sim').click()`);
  const frame = card + '.querySelector("iframe.terrain-map-frame")';
  try { await waitFor(frame + '?.contentDocument?.querySelector("body.cockpit-mode #callsign")?.textContent === "TEST123"', 20000); }
  catch (error) {
    console.log('Cockpit diagnostics', await evaluate(`(() => { const f = ${frame}; return {
      frame:!!f, hidden:f?.hidden, body:f?.contentDocument?.body?.className,
      status:f?.contentDocument?.querySelector('#status')?.textContent,
      callsign:f?.contentDocument?.querySelector('#callsign')?.textContent,
      card:${card}.textContent.slice(0,400) }; })()`), errors);
    throw error;
  }
  assert.equal(await evaluate(frame + '.contentDocument.querySelector("#speed").textContent'), '420 kt');
  assert.equal(await evaluate(frame + '.contentDocument.querySelector("#altitude").textContent'), '31,000 ft');
  if (!process.env.TERRAIN_LIVE_TILES) {
    // The cockpit remains usable when tile sources are disabled.
    await evaluate(frame + '.contentDocument.querySelector("#layers").click()');
  } else {
    await waitFor(frame + '.contentDocument.querySelector("#status").textContent.includes(" · streets ")', 90000);
  }
  if (process.env.TERRAIN_SCREENSHOT) {
    const shot = await command('Page.captureScreenshot');
    await writeFile(process.env.TERRAIN_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  await evaluate(`Array.from(${card}.querySelectorAll('button')).find(b => b.textContent === 'Map view').click()`);
  await waitFor(frame + '?.contentDocument?.querySelector("body:not(.cockpit-mode)") != null');
  assert.deepEqual(errors, []);
  console.log('Terrain cockpit and return to map passed.');
}, { disableGpu:false, browserArgs:['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
