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
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    get() { return this.dataset.testSrc || ''; },
    set(value) { this.dataset.testSrc = value; },
  });
  globalThis.horizonArcs = 0;
  const drawArc = CanvasRenderingContext2D.prototype.arc;
  CanvasRenderingContext2D.prototype.arc = function (x, y, radius, start, end, ...args) {
    if (this.canvas.classList.contains('quake-globe-canvas') && radius > 20 && Math.abs(end - start) < Math.PI * 1.99) {
      horizonArcs++;
    }
    return drawArc.call(this, x, y, radius, start, end, ...args);
  };
  globalThis.quakeEvents = [
    { key: 'one', title: 'First test event', lat: 35, lon: -105, magnitude: 4.2,
      time: 1700000000000, depthKm: 12.8, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/one' },
    { key: 'two', title: 'Second test event', lat: 30, lon: -120, magnitude: 3.0,
      time: 1699990000000 },
  ];
  globalThis.openedUrl = '';
  globalThis.redditRequests = [];
  globalThis.redditPageRequests = [];
  globalThis.rssRequests = [];
  globalThis.redditBatchRequests = [];
  globalThis.redditSingleMediaRequests = [];
  globalThis.playbackCommands = [];
  globalThis.overlayAPI = {
    getHotkey: async () => 'Shift+Tab',
    musicBeeNowPlaying: async () => ({ title: 'Fixture song', artist: 'Fixture artist', album: 'Fixture album', playing: true }),
    volumeMixer: async (update) => [
      { id: 'master', name: 'Master', volume: 70 },
      { id: 'fixture', name: 'Fixture Player', volume: update?.id === 'fixture' ? update.volume : 45 },
    ],
    controlDesktopPlayback: async (player, action) => { playbackCommands.push([player, action]); },
    prepareWidgetPopout: async () => 'test-popout',
    fetchWidget: async (type, args) => {
      if (type === 'quakes') return { events: quakeEvents };
      if (type === 'rss') {
        rssRequests.push(args.id);
        const thumbnail = args.id === 'ars' ? 'https://cdn.arstechnica.net/fixture.jpg' : 'https://127.0.0.1/unsafe.jpg';
        return { xml: '<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>' + args.id +
          ' fixture story</title><media:thumbnail url="' + thumbnail + '" /></item></channel></rss>' };
      }
      if (type === 'redditSlideshow') {
        redditRequests.push(args.source);
        redditPageRequests.push({ ...args });
        if (args.source.includes('gone')) throw new Error('This feed is unavailable (HTTP 404).');
        const entries = args.after
          ? Array.from({ length: 30 }, (_, index) => '<entry><id>t3_more' + index + '</id><title>More slide ' + index +
            '</title><media:thumbnail url="https://i.redd.it/more' + index + '.jpg"/></entry>').join('')
          : '<entry><id>t3_post0</id><title>First slide</title><link href="https://www.reddit.com/r/test/comments/abc"/><media:thumbnail url="https://i.redd.it/first.jpg"/></entry>' +
            '<entry><id>t3_post1</id><title>Second slide</title><media:thumbnail url="https://i.redd.it/second.jpg"/><media:content url="https://v.redd.it/test/DASH_480.mp4" type="video/mp4"/></entry>' +
            '<entry><id>t3_post2</id><title>RedGIFs slide</title><media:thumbnail url="https://media.redgifs.com/FixtureClip-mobile.jpg"/></entry>' +
            '<entry><id>t3_post3</id><title>RedGIFs direct</title><content type="html">&lt;iframe src="//www.redgifs.com/ifr/directclip"&gt;&lt;/iframe&gt;</content></entry>';
        return { base: 'https://www.reddit.com/', xml: '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">' + entries + '</feed>' };
      }
      if (type === 'redditSlideMedia') {
        redditSingleMediaRequests.push(args);
        return [];
      }
      if (type === 'weathermap') return { center: { lat: 35, lon: -105 }, cells: Array.from({ length: 25 }, (_, index) => ({
        lat: 35 + (Math.floor(index / 5) - 2) * 3.4, lon: -105 + (index % 5 - 2) * 5.5,
        temperature_2m: 50 + index, precipitation: index === 12 ? 0 : 2, wind_speed_10m: index, wind_direction_10m: 90,
      })) };
      return {};
    },
    openLink: async (url) => { openedUrl = url; },
  };
`;

await withBrowser(root, mock, async ({ click, command, evaluate, waitFor, mouse, drag, center, errors }) => {
  await waitFor('document.readyState === "complete"');
  assert.equal(await evaluate(`document.querySelector('#shortcut-label').nextElementSibling.id`), 'settings-open');
  const clock = '[data-widget-type="clock"]';
  const clockTitle = query(`${clock} .widget-titlebar`);
  await waitFor(`${query(clock)} && !${query(clock)}.classList.contains('entering')`);
  assert.equal(await evaluate(`getComputedStyle(${query(clock)}, '::after').content`), 'none');
  const [titleX, titleY] = await evaluate(`(() => {
    const bounds = ${clockTitle}.getBoundingClientRect();
    return [Math.round(bounds.left + 15), Math.round(bounds.top + 15)];
  })()`);
  const geometry = `layout().widgets.find(widget => widget.type === 'clock')`;
  const startX = await evaluate(`${geometry}.x`);
  await mouse('mouseMoved', titleX, titleY);
  await mouse('mousePressed', titleX, titleY, 1);
  await mouse('mouseMoved', titleX + 29, titleY + 21, 1);
  await waitFor(`Math.abs(${geometry}.x - (${startX} + 29 / camera.scale)) < 0.01`);
  await mouse('mouseReleased', titleX + 29, titleY + 21);
  assert.equal(await evaluate(`${geometry}.x % 16 === 0 && ${geometry}.y % 16 === 0`), true);
  const [resizeX, resizeY] = await center(`${clock} [data-edge="e"]`);
  await drag(resizeX, resizeY, resizeX + 27, resizeY);
  assert.equal(await evaluate(`(${geometry}.x + ${geometry}.width) % 16 === 0`), true);
  assert.equal(await evaluate(`snapWidgetCoordinate(23, { shiftKey: true })`), 23);
  await evaluate(`${query(`${clock} [data-widget-action="hide-title"]`)}.click()`);
  const [hoverX, hoverY] = await center(`${clock} .title-reveal`);
  await mouse('mouseMoved', hoverX, hoverY);
  await new Promise((resolve) => setTimeout(resolve, 1800));
  assert.equal(await evaluate(`${query(clock)}.classList.contains('title-peek')`), false);
  await waitFor(`${query(clock)}.classList.contains('title-peek')`, 600);
  await evaluate(`document.querySelector('#layout-tabs [role="tab"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    document.querySelector('#layout-name').value = 'Renamed layout';
    document.querySelector('#layout-form').requestSubmit()`);
  await waitFor(`document.querySelector('#layout-tabs').textContent.includes('Renamed layout')`);

  await evaluate(`${query('#widget-add')}.click()`);
  await evaluate(`${query('[data-add-widget="quakes"]')}.click()`);
  await waitFor(`${query(globe)}?.dataset.longitude === '-105.0'`);
  await waitFor('horizonArcs > 0');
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
  const originalBitmapWidth = await evaluate(`${query(canvas)}.width`);
  await evaluate(`camera.setView({ x: 0, y: 0, scale: 3 }); ${query(`${globe} [aria-label="Zoom in"]`)}.click()`);
  await waitFor(`${query(globe)}.dataset.zoom === '1.2'`);
  assert.equal(await evaluate(`${query(canvas)}.width`), originalBitmapWidth);
  await evaluate('camera.resetView()');

  const add = async (type) => {
    await evaluate(`${query('#widget-add')}.click()`);
    await evaluate(`${query(`[data-add-widget="${type}"]`)}.click()`);
  };
  await add('weathermap');
  await add('volume-mixer');
  const appDial = query('[aria-label="Fixture Player volume"]');
  await waitFor(`${appDial}?.value === '45'`);
  await evaluate(`${appDial}.value = 54; ${appDial}.dispatchEvent(new Event('change'))`);
  await waitFor(`${appDial}.closest('.mixer-channel').querySelector('output').textContent === '54%'`);
  await evaluate('isWidgetViewed = () => true');
  for (const [widget, player] of [['spotify-desktop', 'spotify'], ['musicbee', 'musicbee']]) {
    await add(widget);
    await evaluate(`Array.from(document.querySelectorAll('[data-widget-type="${widget}"] button'))
      .find(button => button.textContent === 'Play / Pause' || button.getAttribute('aria-label') === 'Play / Pause').click()`);
    await waitFor(`playbackCommands.some(([player, action]) => player === '${player}' && action === 'toggle')`);
  }
  await waitFor(`document.querySelector('.musicbee-title')?.textContent === 'Fixture song' &&
    document.querySelector('.musicbee-artist')?.textContent === 'Fixture artist'`, 6500);
  const weather = '[data-widget-type="weathermap"]';
  const reading = query(`${weather} .weather-map-reading`);
  const weatherCanvas = query(`${weather} canvas`);
  await waitFor(`${reading}?.textContent.includes('62°F')`);
  assert.equal(await evaluate(`${weatherCanvas}.clientHeight > 100`), true);
  await evaluate(`${weatherCanvas}.focus()`);
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight' });
  await waitFor(`${reading}.textContent.includes('63°F')`);
  await evaluate(`(() => {
    const layer = ${query(`${weather} select`)};
    layer.value = 'rain';
    layer.dispatchEvent(new Event('change'));
  })()`);
  await waitFor(`${query(`${weather} .weather-map-legend`)}?.textContent.includes('Dry')`);
  assert.match(await evaluate(`${reading}.textContent`), /63°F/);
  await evaluate(`(() => {
    const zoom = ${query(`${weather} [aria-label="Weather map zoom"]`)};
    zoom.value = 'local';
    zoom.dispatchEvent(new Event('change'));
  })()`);
  await waitFor(`layout().widgets.find(widget => widget.type === 'weathermap').extra.zoom === 'local'`);

  await evaluate('globalThis.feedViewed = false; isWidgetViewed = () => feedViewed');
  await add('rss-ars');
  await add('rss-bbc');
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.deepEqual(await evaluate('rssRequests'), []);
  await evaluate(`Array.from(document.querySelectorAll('[data-widget-type="rss-ars"] button')).find(button => button.textContent === 'Refresh').click()`);
  assert.deepEqual(await evaluate('rssRequests'), []);
  await evaluate('feedViewed = true');
  await waitFor(`${query('[data-widget-type="rss-ars"]')}?.textContent.includes('ars fixture story')`);
  await waitFor(`${query('[data-widget-type="rss-bbc"]')}?.textContent.includes('bbc fixture story')`);
  assert.equal(await evaluate(`${query('[data-widget-type="rss-ars"] select')}`), null);
  assert.equal(await evaluate(`${query('[data-widget-type="rss-ars"] .rss-thumbnail')}.dataset.testSrc`), 'https://cdn.arstechnica.net/fixture.jpg');
  assert.equal(await evaluate(`${query('[data-widget-type="rss-bbc"] .rss-thumbnail')}`), null);
  await evaluate('feedViewed = false');
  await add('redditslideshow');
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.deepEqual(await evaluate('redditRequests'), []);
  await evaluate('feedViewed = true');
  const reddit = '[data-widget-type="redditslideshow"]';
  const slide = query(`${reddit} .reddit-slide-caption`);
  const redditButton = label => `Array.from(document.querySelectorAll('${reddit} button')).find(button => button.textContent === '${label}')`;
  await waitFor(`${slide}?.textContent === 'First slide'`);
  await evaluate(`${redditButton('Open post')}.click()`);
  assert.equal(await evaluate('openedUrl.endsWith("/comments/abc")'), true);
  await evaluate(`${redditButton('Pause')}.click(); ${redditButton('Next')}.click()`);
  await waitFor(`${slide}.textContent === 'Second slide'`);
  const video = query(`${reddit} video`);
  assert.equal(await evaluate(`${video}.src`), 'https://v.redd.it/test/DASH_480.mp4');
  assert.equal(await evaluate(`${video}.muted && ${video}.loop && !${video}.hidden && ${video}.paused`), true);
  await evaluate(`${redditButton('Next')}.click(); ${redditButton('Play')}.click()`);
  const embed = query(`${reddit} iframe`);
  await waitFor(`${embed}.getAttribute('src') === 'https://www.redgifs.com/ifr/fixtureclip'`);
  await evaluate(`${redditButton('Pause')}.click()`);
  assert.equal(await evaluate(`${embed}.hasAttribute('src')`), false);
  await evaluate(`${redditButton('Next')}.click(); ${redditButton('Play')}.click()`);
  await waitFor(`${embed}.getAttribute('src') === 'https://www.redgifs.com/ifr/directclip'`);
  await evaluate(`${redditButton('Pause')}.click(); ${redditButton('Next')}.click()`);
  await waitFor(`redditPageRequests.some(request => request.after === 't3_post3')`);
  await waitFor(`Array.from(document.querySelectorAll('${reddit} span')).some(span => /\\/ 34$/.test(span.textContent))`);
  assert.deepEqual(await evaluate('redditSingleMediaRequests'), []);
  const combined = 'r/' + Array.from({ length: 20 }, (_, index) => 'group' + index).join('+');
  const combinedBefore = await evaluate('redditRequests.length');
  await evaluate(`(() => {
    const form = ${query(`${reddit} form`)};
    form.querySelector('input').value = ${JSON.stringify(combined)};
    form.requestSubmit();
  })()`);
  await waitFor(`${slide}.textContent === 'First slide'`);
  assert.equal(await evaluate('redditRequests.length'), combinedBefore + 1);
  assert.equal(await evaluate('redditRequests.at(-1)'), combined);
  await evaluate(`(() => {
    const form = ${query(`${reddit} form`)};
    form.querySelector('input').value = 'u/fixture_user';
    form.requestSubmit();
  })()`);
  await waitFor(`redditRequests.at(-1) === 'u/fixture_user'`);
  await evaluate(`${redditButton('Open in Presentation Mode')}.click()`);
  assert.equal(await evaluate('openedUrl'), 'https://www.reddit.com/user/fixture_user/submitted/?redditp=1');
  await evaluate(`(() => {
    const form = ${query(`${reddit} form`)};
    form.querySelector('input').value = 'r/gone+games';
    form.requestSubmit();
  })()`);
  await waitFor(`redditRequests.includes('r/gone') && redditRequests.at(-1) === 'r/games' && ${slide}.textContent === 'First slide'`);
  assert.deepEqual(await evaluate('redditSingleMediaRequests'), []);
  await evaluate('globalThis.realFeedNow = Date.now; globalThis.feedTimeShift = 0; Date.now = () => realFeedNow() + feedTimeShift; feedViewed = false; feedTimeShift += 601000');
  const hiddenCounts = await evaluate('({ rss: rssRequests.length, reddit: redditRequests.length })');
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.deepEqual(await evaluate('({ rss: rssRequests.length, reddit: redditRequests.length })'), hiddenCounts);
  await evaluate('Date.now = realFeedNow');

  await evaluate(`(() => {
    const popup = Object.assign(new EventTarget(), { document: document.implementation.createHTMLDocument(''), closed: false });
    popup.close = () => { popup.closed = true; popup.dispatchEvent(new Event('pagehide')); };
    globalThis.testPopup = popup;
    window.open = () => popup;
    ${query('[data-widget-type="notes"] [data-widget-action="pop-out"]')}.click();
  })()`);
  await waitFor(`testPopup.document.querySelector('[data-widget-type="notes"] textarea') !== null`);
  assert.equal(await evaluate(`${query('[data-widget-type="notes"]')}`), null);
  await evaluate(`(() => {
    const note = testPopup.document.querySelector('textarea');
    note.value = 'Edited while popped out';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    testPopup.close();
  })()`);
  await waitFor(`${query('[data-widget-type="notes"] textarea')}?.value === 'Edited while popped out'`);
  assert.deepEqual(errors, []);
  console.log('Drop-only widget snapping, title recovery, maps, RSS thumbnails, and Reddit Slideshow passed.');
});
