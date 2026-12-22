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
        cryptoMarkets: { provider: 'CoinGecko', universe: 50, rows: [
          { id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', rank: 1, price: 100000, change: 2.5 },
          { id: 'ethereum', name: 'Ethereum', symbol: 'ETH', rank: 2, price: 5000, change: -1 },
          { id: 'solana', name: 'Solana', symbol: 'SOL', rank: 3, price: 120, change: 9 },
        ] },
        financeStocks: { fetchedAt: Date.now(), delayed: true, rows: ['AAPL', 'AMD', 'AMZN', 'AVGO', 'CAT', 'COST', 'GOOGL', 'JPM', 'KO', 'LLY', 'MA', 'META', 'MSFT', 'NFLX', 'NVDA', 'ORCL', 'TSLA', 'V', 'WMT', 'XOM'].map((symbol, index) => ({
          symbol, company: symbol + ' Corporation', price: 100 + index, change: index - 10,
          lastTrade: '11/22/2026 11:00 AM ET', delayed: true,
        })) },
        financeTreasury: { date: '2026-11-20', rates: [
          { tenor: '2 Yr', yield: 3.6, change: .05 }, { tenor: '10 Yr', yield: 4.1, change: .1 },
        ] },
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

  const tripleClick = async selector => {
    const [x, y] = await center(selector);
    for (let clickCount = 1; clickCount <= 3; clickCount++) {
      await command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount });
      await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount });
      await delay(40);
    }
  };
  const privateSettings = '#private-widget-settings';
  const weatherVisibility = `${privateSettings} input[data-regular-widget="weather"]`;
  await tripleClick('.build-version');
  await waitFor('document.body.dataset.privateMode === "true"');
  assert.equal(await evaluate(visible('#private-mode-indicator')), true);
  await click('#settings-open');
  await waitFor(`!document.querySelector('${privateSettings}').hidden`);
  assert.equal(await evaluate(`${exists(weatherVisibility)} && document.querySelector('${weatherVisibility}').checked`), true);
  await click(weatherVisibility);
  await waitFor(`!document.querySelector('${weatherVisibility}').checked`);
  assert.equal(await evaluate(visible(weather)), true, 'Disabled widgets remain available while private mode is active');
  const hiddenWidgetSaved = await evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('glass-overlay.v1'));
    return saved.hiddenWidgetTypes.includes('weather') &&
      saved.layouts.some(layout => layout.widgets.some(widget => widget.type === 'weather'));
  })()`);
  assert.equal(hiddenWidgetSaved, true, 'Disabling a widget persists its type without deleting its layout instance');
  await click('#settings-close');
  await click('#widget-add');
  assert.equal(await evaluate(exists('[data-add-widget="weather"]')), true,
    'Types disabled for regular mode stay in the private widget catalog');
  await click('#widget-add');
  await tripleClick('.build-version');
  await waitFor('document.body.dataset.privateMode === "false"');
  await waitFor(`!${visible(weather)}`);
  assert.equal(await evaluate(exists(weather)), true, 'Disabled widget instance remains retained in the layout');
  await click('#widget-add');
  assert.equal(await evaluate(exists('[data-add-widget="weather"]')), false, 'Disabled type is omitted from regular widget catalog');
  await click('#widget-add');
  await tripleClick('.build-version');
  await waitFor('document.body.dataset.privateMode === "true"');
  await click('#settings-open');
  await waitFor(`!document.querySelector('${privateSettings}').hidden`);
  assert.equal(await evaluate(`!document.querySelector('${weatherVisibility}').checked`), true,
    'Private settings restore persisted disabled state');
  await click(weatherVisibility);
  await click('#settings-close');
  await tripleClick('.build-version');
  await waitFor('document.body.dataset.privateMode === "false"');
  await waitFor(visible(weather));
  console.log('Triple-click Private Mode persisted widget visibility, kept disabled instances recoverable, and hid them from normal catalog/view.');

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
  const clockDate = await evaluate(rect(`${item} .clock-date`));
  assert.ok(Math.abs(clockColumn.x + clockColumn.width / 2 - clockFace.x - clockFace.width / 2) < 1);
  const clockBlockTop = Math.min(clockFace.y, clockDate.y);
  const clockBlockBottom = Math.max(clockFace.y + clockFace.height, clockDate.y + clockDate.height);
  assert.ok(Math.abs(clockColumn.y + clockColumn.height / 2 - (clockBlockTop + clockBlockBottom) / 2) < 5);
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
  const [gripX, gripY] = await center(`${item} .resize-grip[data-edge="e"]`);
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
  await delay(1500);
  assert.equal(await evaluate(visible(title)), false);
  await waitFor(visible(title), 1000);
  await mouse('mouseMoved', resized.x + 5, resized.y + 62);
  assert.equal(await evaluate(visible(title)), true);
  await mouse('mouseMoved', 1200, 700);
  await waitFor(`!${visible(title)}`);
  console.log('Resize preserved the hidden title bar. The two-second peek stayed visible over its widget and hid after leaving it.');

  // Enter at the trailing edge, where a button will cover the pointer when it peeks.
  await mouse('mouseMoved', resized.x + resized.width - 19, resized.y + 17);
  await waitFor(visible(title), 6200);
  await delay(400);
  assert.equal(await evaluate(visible(title)), true);
  await mouse('mouseMoved', resized.x + 5, resized.y + 62);
  assert.equal(await evaluate(visible(title)), true);
  await mouse('mouseMoved', 1200, 700);
  await waitFor(`!${visible(title)}`);
  console.log('Title recovery remained visible while the pointer was over a revealed title-bar control.');

  const changed = await evaluate(rect(item));
  const persistedClockState = () => evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('glass-overlay.v1'));
    const active = saved.layouts.find(layout => layout.id === saved.active);
    const id = document.querySelector('${item}').dataset.widgetId;
    const widget = active.widgets.find(candidate => candidate.id === id);
    return Object.fromEntries(['x', 'y', 'width', 'height', 'zoom', 'locked', 'titleHidden', 'minimized']
      .map(key => [key, widget[key]]));
  })()`);
  const changedWorld = await persistedClockState();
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
  const workspaceFrame = await evaluate(rect('#workspace'));
  for (const tab of ['#layout-tabs button:first-of-type', '#layout-tabs button:last-of-type']) {
    await click(tab);
    await waitFor(`document.querySelector('${tab}[aria-selected="true"]')`);
    await waitFor(settled(item));
    const framing = await evaluate(`(() => {
      const ws=document.querySelector('#workspace').getBoundingClientRect();
      const cards=[...document.querySelectorAll('#canvas-scene > .widget')].filter(card=>getComputedStyle(card).display!=='none');
      const bounds=cards.map(card=>card.getBoundingClientRect());
      const matrix=new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#canvas-scene')).transform);
      return {scale:matrix.a,workspace:{left:ws.left,top:ws.top,right:ws.right,bottom:ws.bottom,
          centerX:ws.left+ws.width/2,centerY:ws.top+ws.height/2},
        cards:bounds.map(card=>({left:card.left,top:card.top,right:card.right,bottom:card.bottom})),
        bounds:{left:Math.min(...bounds.map(card=>card.left)),top:Math.min(...bounds.map(card=>card.top)),
          right:Math.max(...bounds.map(card=>card.right)),bottom:Math.max(...bounds.map(card=>card.bottom))}};
    })()`);
    assert.ok(framing.scale <= 1, 'Layout selection fits visible cards without enlarging the canvas');
    assert.ok(framing.cards.length && framing.cards.every(card=>card.left>=framing.workspace.left &&
      card.top>=framing.workspace.top && card.right<=framing.workspace.right && card.bottom<=framing.workspace.bottom));
    assert.ok(Math.abs((framing.bounds.left+framing.bounds.right)/2-framing.workspace.centerX)<5);
    assert.ok(Math.abs((framing.bounds.top+framing.bounds.bottom)/2-framing.workspace.centerY)<5);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.layout-region.active')).visibility`), 'hidden');
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('.layout-region:not(.active)')).every(region => getComputedStyle(region).visibility === 'hidden')`), true,
      'Inactive layout footprints stay out of the way while viewing one layout');
  }
  console.log('Selecting each layout fitted its visible widget cards and hid the active region outline.');
  await click('#canvas-fit-all');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'overview'`);
  const overviewOwnership = await evaluate(`(() => {
    const saved = JSON.parse(localStorage.getItem('glass-overlay.v1'));
    const expected = saved.layouts.flatMap(layout => layout.widgets.map(widget => [widget.id, layout.id]));
    const rendered = [...document.querySelectorAll('#canvas-scene > .widget')]
      .filter(card => !card.hidden && !card.inert)
      .map(card => [card.dataset.widgetId, card.dataset.layoutId]);
    return { expected, rendered };
  })()`);
  assert.deepEqual(overviewOwnership.rendered.sort(), overviewOwnership.expected.sort(),
    'Overview renders full interactive widget cards with their owning layout IDs');
  await click('.layout-region[data-layout-id="default"] .layout-region-header');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout' &&
    document.querySelector('.layout-region.active').dataset.layoutId === 'default'`);
  await click('#layout-tabs button:last-of-type');
  await waitFor(`document.querySelector('#layout-tabs button:last-of-type').getAttribute('aria-selected') === 'true'`);
  console.log('Overview shows each full widget card, and clicking a layout footprint opens that layout.');
  await waitFor(settled(item));
  const preMinimize = await evaluate(`(() => {
    const card = document.querySelector('${item}');
    return { ...${rect(item)}, localHeight: card.style.height,
      cameraTransform: getComputedStyle(document.querySelector('#canvas-scene')).transform };
  })()`);
  const clickWidgetActionAfterHover = async actionName => {
    const selector = action(type, actionName);
    for (let attempt = 0; attempt < 3; attempt++) {
      const [x, y] = await center(selector);
      await mouse('mouseMoved', x, y);
      await delay(120);
      const hit = await evaluate(`document.elementFromPoint(${x}, ${y})?.closest('[data-widget-action]')?.dataset.widgetAction`);
      if (hit !== actionName) continue;
      await mouse('mousePressed', x, y, 1);
      await mouse('mouseReleased', x, y);
      return;
    }
    assert.fail(`Could not hit ${actionName} after hover settled`);
  };
  await clickWidgetActionAfterHover('minimize');
  await waitFor(`document.querySelector('${item}').classList.contains('minimized')`);
  await waitFor(`${rect(item)}.height < 60`);
  await clickWidgetActionAfterHover('minimize');
  await waitFor(`!document.querySelector('${item}').classList.contains('minimized')`);
  await waitFor(settled(item));
  const restoredFrame = await evaluate(`(() => {
    const card = document.querySelector('${item}');
    return { ...${rect(item)}, localHeight: card.style.height,
      cameraTransform: getComputedStyle(document.querySelector('#canvas-scene')).transform };
  })()`);
  assert.equal(restoredFrame.localHeight, preMinimize.localHeight, 'Restore should preserve the widget’s stored height');
  assert.equal(restoredFrame.cameraTransform, preMinimize.cameraTransform, 'Minimize/restore should not change camera scale or position');
  assert.ok(Math.abs(restoredFrame.height - preMinimize.height) < 2, 'Settled screen geometry should return to the pre-minimize height');
  await clickWidgetActionAfterHover('close');
  await waitFor(`!${exists(item)}`);
  console.log('The second layout supported independent widget instances, minimize, restore, and close.');

  for (const [feed, provider] of [['crypto', 'cryptoMarkets'], ['news', 'news']]) {
    await click('#widget-add');
    await click(`[data-add-widget="${feed}"]`);
    await waitFor(`qaCalls.some(([type]) => type === '${provider}')`);
  }
  await waitFor(`/Integration test headline/.test(document.querySelector('${card('news')}').innerText)`);
  await waitFor(`/Bitcoin/i.test(document.querySelector('${card('crypto')}').innerText)`);
  console.log('Crypto and Hacker News cards rendered stubbed provider responses.');

  for (const [type, provider] of [['stocks', 'financeStocks'], ['treasury', 'financeTreasury']]) {
    await click('#widget-add');
    await click(`[data-add-widget="${type}"]`);
    await waitFor(`qaCalls.some(([requested]) => requested === '${provider}')`);
  }
  await waitFor(`/AAPL/.test(document.querySelector('${card('stocks')}').innerText)`);
  await waitFor(`/10 Yr/.test(document.querySelector('${card('treasury')}').innerText)`);
  await waitFor(`/Nasdaq/.test(document.querySelector('${card('stocks')}').innerText)`);
  await waitFor(`document.querySelector('${card('stocks')}').querySelectorAll('.finance-stock-row').length === 20`);
  await waitFor(`document.querySelector('${card('stocks')}').querySelector('.finance-add-form').hidden`);
  console.log('Twenty-symbol public Nasdaq Stocks and Treasury yields widgets rendered stubbed provider responses.');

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
    nord: 'scene-aurora', aqua: 'ripple', synthwave: 'seismic-ripple', forest: 'scene-rockfall', mountain: 'flake',
    desert: 'scene-rockfall', cyber: 'scene-scanner', music: 'scene-mirrorball', holiday: 'scene-garland',
    everforest: 'leaf', cyberpunk: 'scene-gears', dracula: 'scene-mist',
  };
  for (const [theme, motif] of Object.entries(motifs)) {
    await evaluate('window.__qaOriginalRandom = Math.random; Math.random = () => .99');
    if (theme === 'synthwave') {
      await evaluate(`(() => {
        window.__qaOriginalRipple = window.createSeismicRipple;
        window.__qaSeismicRippleEmitted = false;
        window.createSeismicRipple = (layer, workspace) => {
          const ripple = window.__qaOriginalRipple(layer, workspace);
          const emit = ripple.emit.bind(ripple);
          ripple.emit = (...args) => {
            const result = emit(...args);
            window.__qaSeismicRippleEmitted = Boolean(layer.querySelector('canvas.seismic-ripple'));
            return result;
          };
          return ripple;
        };
      })()`);
    }
    try {
      await click(`button[data-theme="${theme}"]`);
      await waitFor(`document.body.dataset.theme === "${theme}"`);
      if (theme === 'synthwave') await waitFor('window.__qaSeismicRippleEmitted');
      else await waitFor(`document.querySelector('.theme-effect.${motif}')?.getAnimations().length > 0`);
    } finally {
      if (theme === 'synthwave') {
        await evaluate('window.createSeismicRipple = window.__qaOriginalRipple; delete window.__qaOriginalRipple; delete window.__qaSeismicRippleEmitted');
      }
      await evaluate('Math.random = window.__qaOriginalRandom; delete window.__qaOriginalRandom');
    }
  }
  await command('Emulation.setEmulatedMedia', { features: [{name: 'prefers-reduced-motion', value: 'reduce'}] });
  await waitFor(`!document.querySelector('.theme-effect')`, 3500);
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
  await evaluate(`document.querySelector('#shortcut-form button[type="submit"]').scrollIntoView({ block: 'center', inline: 'nearest' })`);
  const [shortcutX, shortcutY] = await center('#shortcut-form button[type="submit"]');
  await mouse('mouseMoved', shortcutX, shortcutY);
  await delay(100);
  const [shortcutClickX, shortcutClickY] = await center('#shortcut-form button[type="submit"]');
  await mouse('mouseMoved', shortcutClickX, shortcutClickY);
  await mouse('mousePressed', shortcutClickX, shortcutClickY, 1);
  await mouse('mouseReleased', shortcutClickX, shortcutClickY);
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
  const restoredWorld = await persistedClockState();
  assert.deepEqual(restoredWorld, changedWorld);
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
