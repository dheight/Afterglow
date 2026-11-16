import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
  globalThis.qaCalls = [];
  globalThis.qaMediaKind = 'image';
  globalThis.qaFailWeather = false;
  globalThis.overlayAPI = {
    getHotkey: async () => localStorage.getItem('qaHotkey') || 'Shift+Tab',
    setHotkey: async shortcut => {
      qaCalls.push(['setHotkey', shortcut]);
      localStorage.setItem('qaHotkey', shortcut);
      return { ok: true, shortcut };
    },
    hideOverlay: async () => qaCalls.push(['hideOverlay']),
    quit: async () => qaCalls.push(['quit']),
    pickMedia: async () => ({
      url: qaMediaKind === 'video' ? 'overlay-media://background/test-background.mp4' : 'overlay-media://background/test-background.gif',
      kind: qaMediaKind, name: qaMediaKind === 'video' ? 'test-background.mp4' : 'test-background.gif',
    }),
    fetchWidget: async (type, args) => {
      qaCalls.push([type, args]);
      if (type === 'weather' && qaFailWeather) {
        throw new Error("Error invoking remote method 'overlay:widget-data': TypeError: fetch failed");
      }
      const forecast = {
        current: { temperature_2m: 73, apparent_temperature: 70,
          relative_humidity_2m: 52, weather_code: 0, wind_speed_10m: 9 },
        current_units: { temperature_2m: '°F', wind_speed_10m: 'km/h' },
        daily: { time: ['2026-11-15'], weather_code: [0], sunrise: ['2026-11-15T07:00'], sunset: ['2026-11-15T17:00'],
          temperature_2m_max: [78], temperature_2m_min: [50] },
      };
      const feeds = {
        weather: forecast,
        weatherSearch: { results: [{ name: 'Boardman', admin1: 'Oregon',
          country: 'United States', latitude: 45.84, longitude: -119.7 }] },
        news: [{ id: 10, title: 'Integration test headline', url: 'https://example.com', score: 11, by: 'tester' }],
        crypto: { bitcoin: { usd: 100000, usd_24h_change: 2.5 },
          ethereum: { usd: 5000, usd_24h_change: -1 }, solana: { usd: 120, usd_24h_change: 9 } },
      };
      if (!(type in feeds)) throw new Error('Unexpected API request: ' + type);
      return feeds[type];
    },
    openStory: async id => qaCalls.push(['openStory', id]),
    openLink: async url => qaCalls.push(['openLink', url]),
  };
`;

const card = type => `[data-widget-type="${type}"]`;
const action = (type, button) => `${card(type)} [data-widget-action="${button}"]`;
const rect = selector => `(() => {
  const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { x, y, width, height };
})()`;
const exists = selector => `!!document.querySelector(${JSON.stringify(selector)})`;
const visible = selector => `(() => {
  const node = document.querySelector(${JSON.stringify(selector)});
  if (!node || !node.getClientRects().length) return false;
  for (let current = node; current; current = current.parentElement) {
    const style = getComputedStyle(current);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  }
  return true;
})()`;

await withBrowser(root, mock, async ({ command, evaluate, waitFor, mouse, center, click, drag, errors }) => {
  await waitFor('document.readyState === "complete"');
  await waitFor(exists('#layout-add'));
  const bar = await evaluate(rect('.overlay-bar'));
  assert.equal(bar.y, 0);
  assert.ok(bar.height < 40, 'Overlay bar should be smaller than the previous 40px bar');
  assert.equal(await evaluate(exists('footer.status-bar')), false);
  for (const selector of ['#layout-add', '#widget-add', '#settings-open', '#shortcut-label', '#canvas-reset']) {
    assert.equal(await evaluate(`document.querySelector('${selector}').closest('.overlay-bar') !== null`), true);
  }
  for (const selector of ['#status', '#count']) {
    assert.equal(await evaluate(visible(`.overlay-bar ${selector}`)), false);
  }
  console.log('The compact top bar contains controls without a visible activity or widget count.');
  await waitFor(exists(card('weather')));
  await waitFor('qaCalls.some(([type]) => type === "weather")');
  await waitFor(`/73\s*°F/.test(document.querySelector('${card('weather')}').innerText)`);
  if (process.env.OVERLAY_QA_SCREENSHOT) {
    await delay(400);
    const { data } = await command('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.OVERLAY_QA_SCREENSHOT, Buffer.from(data, 'base64'));
  }
  const weather = card('weather');
  const refreshWeather = `${weather} [aria-label="Refresh widget data"]`;
  await evaluate('qaFailWeather = true');
  await click(refreshWeather);
  await waitFor(`${visible(`${weather} .widget-error`)} && document.querySelector('${weather} .widget-error').textContent !== 'Loading…'`);
  assert.equal(await evaluate(`document.querySelector('${weather} .widget-error').textContent.includes('Error invoking remote method')`), false);
  assert.match(await evaluate(`document.querySelector('${weather}').innerText`), /73\s*°F/);
  await evaluate('qaFailWeather = false');
  await click(refreshWeather);
  await waitFor(`!${visible(`${weather} .widget-error`)}`);
  console.log('Weather kept the last reading during provider failure, displayed a friendly error, and recovered on retry.');

  const notes = card('notes');
  await click(action('notes', 'hide-title'));
  await waitFor(`!${visible(`${notes} .widget-titlebar`)}`);
  const noteBounds = await evaluate(rect(`${notes} textarea`));
  await drag(noteBounds.x + 15, noteBounds.y + 8, noteBounds.x + 15, noteBounds.y + 8);
  assert.equal(await evaluate(`document.activeElement === document.querySelector('${notes} textarea')`), true);
  await command('Input.insertText', { text: 'Hidden title regression note' });
  console.log('The hidden title hover area left the underlying note editable.');

  const settled = selector => `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.classList.contains('entering')) return false;
    getComputedStyle(element).transform;
    return element.getAnimations().length === 0;
  })()`;
  const type = 'clock';
  const item = card(type);
  const title = `${item} .widget-titlebar`;
  await waitFor(settled(item));
  const initial = await evaluate(rect(item));
  const clockColumn = await evaluate(rect(`${item} .clock-content`));
  const clockFace = await evaluate(rect(`${item} .clock-time`));
  assert.ok(Math.abs(clockColumn.x + clockColumn.width / 2 - clockFace.x - clockFace.width / 2) < 1);
  assert.ok(Math.abs(clockColumn.y + clockColumn.height / 2 - clockFace.y - clockFace.height / 2) < 5);
  const [wheelX, wheelY] = await center(`${item} .widget-content`);
  const clockContent = `${item} .widget-content`;
  const zoom = `getComputedStyle(document.querySelector('${clockContent}')).getPropertyValue('--widget-zoom').trim()`;
  await command('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wheelX, y: wheelY, deltaX: 0, deltaY: -100, modifiers: 2 });
  await waitFor(`${zoom} === "1.1"`);
  assert.deepEqual(await evaluate(rect(item)), initial);
  await click(action(type, 'reset-zoom'));
  await waitFor(`${zoom} === "1"`);
  console.log('Ctrl-wheel zoomed the clock content only and reset restored 100%.');
  const [, titleY] = await center(title);
  await drag(initial.x + 52, titleY, initial.x + 122, titleY + 42);
  await waitFor(`${rect(item)}.x > ${initial.x + 30}`);
  await waitFor(settled(item));
  const moved = await evaluate(rect(item));
  await click(action(type, 'lock'));
  await drag(moved.x + 52, titleY + 42, moved.x + 102, titleY + 72);
  await delay(200);
  assert.deepEqual(await evaluate(rect(item)), moved);
  await click(action(type, 'lock'));
  console.log('Pointer input moved a widget and its lock blocked movement.');

  await click(action(type, 'hide-title'));
  await waitFor(`!${visible(title)}`);
  const [gripX, gripY] = await center(`${item} .resize-grip`);
  await mouse('mouseMoved', gripX, gripY);
  await mouse('mousePressed', gripX, gripY, 1);
  await mouse('mouseMoved', gripX + 55, moved.y + 15, 1);
  await delay(5250);
  assert.equal(await evaluate(visible(title)), false);
  await mouse('mouseReleased', gripX + 55, moved.y + 15);
  await mouse('mouseMoved', 1200, 700);
  await waitFor(`${rect(item)}.width > ${moved.width + 25}`);
  assert.equal(await evaluate(visible(title)), false);
  const [revealX, revealY] = await center(`${item} .title-reveal`);
  await mouse('mouseMoved', revealX, revealY);
  await delay(250);
  const resized = await evaluate(rect(item));
  await mouse('mouseMoved', resized.x + 5, resized.y + 17);
  await delay(4150);
  assert.equal(await evaluate(visible(title)), false);
  await waitFor(visible(title), 2000);
  await mouse('mouseMoved', resized.x + 5, resized.y + 62);
  await waitFor(`!${visible(title)}`);
  console.log('Resize preserved the hidden title bar. Five-second hover remained armed at the widget edge and disarmed below the title.');

  // Enter at the trailing edge, where a button will cover the pointer when it peeks.
  await mouse('mouseMoved', resized.x + resized.width - 19, resized.y + 17);
  await waitFor(visible(title), 6200);
  await delay(400);
  assert.equal(await evaluate(visible(title)), true);
  await mouse('mouseMoved', resized.x + 5, resized.y + 62);
  await waitFor(`!${visible(title)}`);
  console.log('Title recovery remained visible while the pointer was over a revealed title-bar control.');

  const changed = await evaluate(rect(item));
  await click('#layout-add');
  await evaluate('document.querySelector("#layout-name").value = "QA Layout"');
  await click('#layout-submit');
  await waitFor(`!${exists(item)}`);
  console.log('A new layout hid widgets from the previous layout.');

  await click('#widget-add');
  await click('[data-add-widget="clock"]');
  await waitFor(visible(item));
  await waitFor(settled(item));
  const second = await evaluate(rect(item));
  assert.notDeepEqual(second, changed);
  const movingClock = `document.querySelector('${item}')?.getAnimations()
    .some(animation => animation.effect.getKeyframes().some(frame => frame.transform?.startsWith('translate(')))`;
  for (const [tab, from, to] of [
    ['#layout-tabs button:first-of-type', second, changed],
    ['#layout-tabs button:last-of-type', changed, second],
  ]) {
    await click(tab);
    await waitFor(movingClock);
    const left = Math.min(from.x, to.x) + 2;
    const right = Math.max(from.x, to.x) - 2;
    await waitFor(`(() => {
      const clocks = document.querySelectorAll('${item}');
      if (clocks.length !== 1) return false;
      const { x } = clocks[0].getBoundingClientRect();
      return x > ${left} && x < ${right} && getComputedStyle(clocks[0]).opacity === '1';
    })()`);
    await waitFor(settled(item));
    assert.deepEqual(await evaluate(rect(item)), to);
  }
  console.log('Same-type layout changes moved a single fully opaque widget through intermediate geometry.');
  await click(action(type, 'minimize'));
  await waitFor(`${rect(item)}.height < 60`);
  await click(action(type, 'minimize'));
  await waitFor(`${rect(item)}.height > 100`);
  await click(action(type, 'close'));
  await waitFor(`!${exists(item)}`);
  console.log('The second layout supported independent widget instances, minimize, restore, and close.');

  for (const feed of ['crypto', 'news']) {
    await click('#widget-add');
    await click(`[data-add-widget="${feed}"]`);
    await waitFor(`qaCalls.some(([type]) => type === '${feed}')`);
  }
  await waitFor(`/Integration test headline/.test(document.querySelector('${card('news')}').innerText)`);
  await waitFor(`/Bitcoin/i.test(document.querySelector('${card('crypto')}').innerText)`);
  console.log('Crypto and Hacker News cards rendered stubbed provider responses.');

  await click('#settings-open');
  await evaluate(`(() => {
    for (const [id, value] of [['widget-padding', '22'], ['widget-glow', '60']]) {
      const control = document.getElementById(id);
      control.value = value;
      control.dispatchEvent(new Event('input', { bubbles: true }));
    }
  })()`);
  await waitFor('document.body.style.getPropertyValue("--widget-padding") === "22px"');
  await waitFor('document.body.style.getPropertyValue("--widget-glow") === "27px"');
  const motifs = {
    nord: 'prism', aqua: 'ripple', synthwave: 'horizon', forest: 'leaf', mountain: 'flake',
    desert: 'dune', cyber: 'packet', music: 'equalizer', holiday: 'star',
    everforest: 'spore', cyberpunk: 'glitch', dracula: 'ember',
  };
  for (const [theme, motif] of Object.entries(motifs)) {
    await click(`button[data-theme="${theme}"]`);
    await waitFor(`document.body.dataset.theme === "${theme}"`);
    await waitFor(`document.querySelector('.theme-effect.${motif}')?.getAnimations().length > 0`);
  }
  await command('Emulation.setEmulatedMedia', { features: [{name: 'prefers-reduced-motion', value: 'reduce'}] });
  await waitFor(`!document.querySelector('.theme-effect')`);
  await click('button[data-theme="aqua"]');
  assert.equal(await evaluate(exists('.theme-effect.ripple')), false);
  await command('Emulation.setEmulatedMedia', { features: [] });
  await click('button[data-theme="dracula"]');
  await waitFor('document.body.dataset.theme === "dracula"');
  console.log('Each theme produced its own animated motif and reduced-motion disabled particles.');
  await evaluate(`(() => {
    const picker = document.querySelector('#background-color');
    picker.value = '#123456';
    picker.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor('document.querySelector("#backdrop").style.background === "rgb(18, 52, 86)"');
  await click('#media-pick');
  await waitFor('document.querySelector("#media-name").textContent.includes("test-background.gif")');
  await waitFor(exists('#backdrop img'));
  await evaluate('qaMediaKind = "video"');
  await click('#media-pick');
  await waitFor('document.querySelector("#media-name").textContent.includes("test-background.mp4")');
  await waitFor('(() => { const video = document.querySelector("#backdrop video"); return video?.autoplay && video.loop && video.muted; })()');
  await evaluate('document.getElementById("shortcut-input").value = "Control+F8"');
  await click('#shortcut-form button[type="submit"]');
  await waitFor('qaCalls.some(([type, shortcut]) => type === "setHotkey" && shortcut === "Control+F8")');
  await click('#settings-close');

  await command('Page.reload');
  await waitFor(visible(card('news')));
  assert.equal(await evaluate(visible(item)), false);
  assert.equal(await evaluate('document.body.dataset.theme'), 'dracula');
  assert.equal(await evaluate(exists('#backdrop video')), true);
  await waitFor('document.querySelector("#shortcut-label").textContent.includes("F8")');
  await click('#layout-remove');
  await click('#layout-submit');
  await waitFor(visible(item));
  await delay(275);
  assert.equal(await evaluate(`document.querySelector('${notes} textarea').value`), 'Hidden title regression note');
  const restored = await evaluate(rect(item));
  assert.deepEqual(restored, changed);
  console.log('Layout selection, theme, video background, shortcut, note and original widget geometry survived reload.');

  await click('#widget-add');
  await click('[data-add-widget="news"]');
  const news = card('news');
  await waitFor(visible(news));
  await delay(280);
  const [fromX, fromY] = await center(`${news} .title`);
  const [toX, toY] = await center(`${weather} .title`);
  await mouse('mouseMoved', fromX, fromY);
  await mouse('mousePressed', fromX, fromY, 1);
  await mouse('mouseMoved', toX, toY, 1);
  await waitFor(exists(`${weather}.group-target`));
  await mouse('mouseReleased', toX, toY);
  await waitFor(exists(`${news} .widget-tab[aria-label="Weather"]`));
  assert.equal(await evaluate(visible(weather)), false);
  await click(`${news} .widget-tab[aria-label="Weather"]`);
  await waitFor(visible(weather));
  assert.equal(await evaluate(visible(news)), false);
  await command('Page.reload');
  await waitFor(visible(weather));
  await waitFor(exists(`${weather} .widget-tab[aria-label="Hacker News"]`));
  await delay(280);
  const [tabX, tabY] = await center(`${weather} .widget-tab[aria-label="Hacker News"]`);
  await drag(tabX, tabY, 1080, 595);
  await waitFor(visible(news));
  assert.equal(await evaluate(visible(weather)), true);
  assert.equal(await evaluate(visible(`${weather} .widget-tabs`)), false);
  assert.ok((await evaluate(rect(news))).x > 900);
  console.log('Title-to-title dragging created a persistent tab group. Clicking tabs switched content and dragging out detached a widget.');

  await click('#overlay-hide');
  await waitFor('qaCalls.some(([type]) => type === "hideOverlay")');
  assert.deepEqual(errors, []);
});
