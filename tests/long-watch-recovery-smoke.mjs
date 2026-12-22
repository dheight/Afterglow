import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

await withBrowser(fileURLToPath(new URL('..', import.meta.url)),
  'globalThis.overlayAPI = { getHotkey: async () => "Shift+Tab" };',
  async ({ evaluate, waitFor, click }) => {
    await waitFor('document.readyState === "complete"');
    await click('#widget-add');
    await evaluate(`(() => {
      const search = document.querySelector('#widget-search');
      search.value = 'Prototype Arcade';
      search.dispatchEvent(new Event('input'));
    })()`);
    await click('[data-add-widget="prototype-arcade"]');
    const card = '[data-widget-type="prototype-arcade"]';
    await waitFor(`!!document.querySelector('${card} .prototype-arcade-world')`);
    await evaluate(`(() => {
      const picker = document.querySelector('${card} select');
      picker.value = 'long-watch';
      picker.dispatchEvent(new Event('change'));
      globalThis.oldWorld = document.querySelector('${card} .prototype-arcade-world');
      globalThis.loss = oldWorld.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!loss) throw Error('Context loss extension unavailable');
      loss.loseContext();
    })()`);
    await waitFor(`document.querySelector('${card} .prototype-arcade-world') !== oldWorld`, 15000);
    assert.match(await evaluate(`document.querySelector('${card} .prototype-arcade-status').textContent`), /recovered|Resume|Paused/i);
    await evaluate(`[...document.querySelectorAll('${card} button')].find(b => /^(Play|Resume)$/.test(b.textContent)).click()`);
    await waitFor(`document.querySelector('${card} .prototype-arcade-status').textContent === 'Playing'`, 10000);
    console.log('Long Watch recovered from forced WebGL context loss.');
  }, { disableGpu: false, browserArgs: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
