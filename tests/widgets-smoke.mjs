import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const query = selector => `document.querySelector(${JSON.stringify(selector)})`;
const card = type => `[data-widget-type="${type}"]`;
const mock = `
  globalThis.qaCalls = [];
  globalThis.overlayAPI = {
    getHotkey: async () => 'Shift+Tab',
    fetchWidget: async (type, args) => {
      qaCalls.push([type, args]);
      if (type === 'weather') return { current: { temperature_2m: 64, weather_code: 0 } };
      if (type === 'systemVitals') return { cpu: 31, memory: 57, uptime: 7380 };
      if (type === 'network') return {
        hostname: 'afterglow-pc',
        neighbors: [
          { address: '10.0.0.4', mac: '02:00:00:00:00:04', interface: 'Ethernet', state: 'reachable', latencyMs: 0.8 },
          { address: '10.0.0.5', mac: '02:00:00:00:00:05', interface: 'Ethernet', state: 'cached', latencyMs: null },
        ],
        devices: [{ name: 'Pinned server', address: '10.0.0.4', port: 8096, reachable: true, latencyMs: 0.8 }],
      };
      if (type === 'calendar') return { events: [
        { id: 'qa-arr-event', source: 'radarr', sourceLabel: 'Radarr', title: 'QA movie release', subtitle: 'Digital release',
          start: new Date(Date.now() + 3600000).toISOString(), end: new Date(Date.now() + 3600000).toISOString(), allDay: false,
          artwork: 'data:image/jpeg;base64,AQID' },
        { id: 'qa-sonarr-event', source: 'sonarr', sourceLabel: 'Sonarr', title: 'QA episode release', subtitle: 'S02E03 · New episode',
          start: new Date(Date.now() + 7200000).toISOString(), end: new Date(Date.now() + 7200000).toISOString(), allDay: false,
          artwork: 'data:image/jpeg;base64,AQID' },
        { id: 'qa-event', source: 'google', sourceLabel: 'Google Calendar', title: 'QA synced event',
          start: new Date(Date.now() + 3600000).toISOString(),
          end: new Date(Date.now() + 7200000).toISOString(), allDay: false },
      ], recentMedia: [{ source: 'radarr', sourceLabel: 'Radarr', title: 'QA recent download', status: 'Imported',
        date: '2026-11-24T12:00:00Z', artwork: 'data:image/jpeg;base64,AQID' }],
      sources: { google: 'ready', radarr: 'ready', sonarr: 'not-configured', lidarr: 'not-configured' } };
      if (['radarr', 'sonarr', 'lidarr'].includes(type)) return {
        queued: 0, queue: [], recent: [{ title: 'QA completed download', status: 'Imported', date: '2026-11-24T12:00:00Z',
          artwork: 'data:image/jpeg;base64,AQID' }], health: [], calendarUnavailable: false,
        calendar: [{ id: 'qa-release', source: type, title: 'QA scheduled release', subtitle: 'Upcoming', start: '2026-11-25', allDay: true,
          artwork: 'data:image/jpeg;base64,AQID' }],
      };
      if (type === 'jellyfin') return {
        movies: 172, series: 59, episodes: 1303, streams: [], libraryUnavailable: false,
        library: Array.from({ length: 12 }, (_, index) => ({
          id: 'qa-jellyfin-' + index,
          title: 'QA Jellyfin ' + ['Movie', 'Series', 'Album'][index % 3] + ' ' + (index + 1),
          type: ['movie', 'series', 'album'][index % 3], year: 2014 + index,
          artwork: 'data:image/jpeg;base64,AQID',
        })),
      };
      if (type === 'steamNews') return [{ id: 'qa-steam', title: 'QA Steam Featured update', source: 'SteamDB',
        summary: 'A compact summary for the featured announcement.', image: 'data:image/jpeg;base64,AQID',
        url: 'https://store.steampowered.com/news/externalpost/steamdb/qa/', date: 1700000000 }];
      if (type === 'steamStore') return {
        releases: [{ id: '100', appId: 100, name: 'QA New Release', image: '', discount: 0,
          storeUrl: 'https://store.steampowered.com/app/100/', steamDbUrl: 'https://steamdb.info/app/100/' }],
        popular: [{ id: '200', appId: 200, name: 'QA Popular Game', image: '', discount: 0,
          storeUrl: 'https://store.steampowered.com/app/200/', steamDbUrl: 'https://steamdb.info/app/200/' }],
        sales: [], discounts: [],
      };
      if (type === 'ggDealsPrices') return [{ appId: 440, title: 'QA Steam Game', url: 'https://gg.deals/game/qa-game/', currency: 'USD',
        currentRetail: 4.99, currentKeyshops: 2.99, historicalRetail: 1.99, historicalKeyshops: 1.49 }];
      if (type === 'ggDealsBundles') return [];
      throw new Error('Unknown test provider');
    },
    getCalendarStatus: async () => ({
      connected: localStorage.getItem('qaCalendar') === 'yes', persistent: true,
    }),
    getGGDealsConfig: async () => ({ configured: localStorage.getItem('qaGGKey') === 'yes', persistent: true }),
    setGGDealsKey: async key => {
      qaCalls.push(['setGGDealsKey', key.length]);
      if (key) localStorage.setItem('qaGGKey', 'yes'); else localStorage.removeItem('qaGGKey');
      return { configured: Boolean(key), persistent: true };
    },
    connectCalendar: async credentials => {
      qaCalls.push(['connectCalendar', credentials]);
      localStorage.setItem('qaCalendar', 'yes');
      return { connected: true, persistent: true };
    },
    disconnectCalendar: async () => {
      qaCalls.push(['disconnectCalendar']);
      localStorage.removeItem('qaCalendar');
      return { connected: false, persistent: false };
    },
    openLink: async url => qaCalls.push(['openLink', url]),
    openJellyfinMedia: async id => { qaCalls.push(['openJellyfinMedia', id]); return true; },
    pickPlaybackMedia: async () => ({
      url: 'overlay-media://background/test-audio.mp3', kind: 'audio', name: 'test-audio.mp3',
    }),
  };
`;

await withBrowser(root, mock, async ({ command, evaluate, waitFor, click, errors }) => {
  async function changeValue(selector, value) {
    await evaluate(`${query(selector)}.value = ${JSON.stringify(value)}`);
  }

  async function add(type) {
    await click('#widget-add');
    const option = `[data-add-widget="${type}"]`;
    await waitFor(query(option));
    await evaluate(`${query(option)}.scrollIntoView({block: 'nearest'}); true`);
    await click(option);
    await waitFor(`${query(card(type))} && getComputedStyle(${query(card(type))}).opacity > 0.99`);
  }

  async function press(type, label) {
    const selector = `${card(type)} .extra-widget button`;
    await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find(item => item.textContent === ${JSON.stringify(label)});
      if (!button) throw new Error('Missing widget button: ' + ${JSON.stringify(label)});
      button.dataset.qaClick = 'yes';
      button.scrollIntoView({block: 'nearest'});
      return true;
    })()`);
    await click(`${selector}[data-qa-click="yes"]`);
    await evaluate(`document.querySelectorAll('[data-qa-click]').forEach(item => delete item.dataset.qaClick)`);
  }

  await waitFor('document.readyState === "complete"');
  await click('#layout-add');
  await changeValue('#layout-name', 'New widgets');
  await click('#layout-submit');
  await add('stopwatch');
  const clock = `${card('stopwatch')} .stopwatch-value`;
  await press('stopwatch', 'Start');
  await waitFor(`${query(clock)}.textContent !== '00:00:00.00'`);
  await press('stopwatch', 'Lap');
  await waitFor(query(`${card('stopwatch')} ol li`));
  await press('stopwatch', 'Pause');
  const paused = await evaluate(`${query(clock)}.textContent`);
  await command('Page.reload');
  await waitFor(`${query(clock)}?.textContent === ${JSON.stringify(paused)}`);
  await press('stopwatch', 'Reset');
  assert.equal(await evaluate(`${query(clock)}.textContent`), '00:00:00.00');
  assert.equal(await evaluate(`!!${query(`${card('stopwatch')} ol li`)}`), false);

  await add('todo');
  await changeValue(`${card('todo')} input[aria-label="New task"]`, 'Verify overlay');
  await press('todo', 'Add');
  const done = `${card('todo')} input[aria-label="Complete Verify overlay"]`;
  await waitFor(query(done));
  await click(done);
  await command('Page.reload');
  await waitFor(`${query(done)}?.checked`);

  await add('calendar');
  const month = `${card('calendar')} .calendar-header strong`;
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA movie release')`);
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA episode release')`);
  assert.ok(await evaluate(`qaCalls.some(([type, args]) => type === 'calendar' && /^\\d{4}-\\d{2}-01$/.test(args?.range?.start || '') && /^\\d{4}-\\d{2}-01$/.test(args?.range?.end || ''))`));
  const firstMonth = await evaluate(`${query(month)}.textContent`);
  await press('calendar', '›');
  await waitFor(`${query(month)}.textContent !== ${JSON.stringify(firstMonth)}`);
  await press('calendar', '‹');
  await waitFor(`${query(month)}.textContent === ${JSON.stringify(firstMonth)}`);
  const calendarForm = `${card('calendar')} details summary`;
  await evaluate(`${query(calendarForm)}.scrollIntoView({block: 'nearest'}); true`);
  await click(calendarForm);
  await changeValue(`${card('calendar')} [aria-label="Desktop OAuth client ID"]`, '123456-qa.apps.googleusercontent.com');
  await changeValue(`${card('calendar')} [aria-label="Desktop OAuth client secret"]`, 'qa-client-secret');
  await press('calendar', 'Sign in with Google');
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA synced event')`);
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA recent download')`);
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA episode release')`);
  assert.equal(await evaluate(`!Boolean(${query(`${card('calendar')} .calendar-media-card`)})`), true);
  assert.ok(await evaluate(`Boolean(${query(`${card('calendar')} .calendar-recent-card img`)})`));
  assert.equal(await evaluate(`${query(`${card('calendar')} .calendar-recent-card`)}.children.length`), 2);
  assert.equal(await evaluate(`!Boolean(${query(`${card('calendar')} .calendar-events`)})`), true);
  assert.ok(await evaluate(`Boolean(${query(`${card('calendar')} .calendar-day-cell[aria-label*="QA movie release"]`)})`));
  assert.equal(await evaluate(`!Boolean(${query(`${card('calendar')} .calendar-day-events img`)})`), true);
  const releaseDay = `${card('calendar')} .calendar-day-cell[aria-label*="QA movie release"]`;
  await click(releaseDay);
  assert.equal(await evaluate(`${query(releaseDay)}.getAttribute('aria-pressed')`), 'true');
  await waitFor(`${query(`${card('calendar')} .calendar-selected-events`)}.innerText.includes('QA movie release')`);
  assert.equal(await evaluate('localStorage.getItem("glass-overlay.v1").includes("qa-client-secret")'), false);
  await add('radarr');
  await waitFor(`${query(card('radarr'))}.innerText.includes('Upcoming movies') && ${query(card('radarr'))}.innerText.includes('QA scheduled release')`);
  assert.ok(await evaluate(`Boolean(${query(`${card('radarr')} .service-month-grid`)})`));
  assert.ok(await evaluate(`Boolean(${query(`${card('radarr')} .service-month-event`)})`));
  assert.ok(await evaluate(`qaCalls.some(([type, args]) => type === 'radarr' && /^\\d{4}-\\d{2}-01$/.test(args?.range?.start || '') && args.range.end > args.range.start)`));
  assert.equal(await evaluate(`!Boolean(${query(`${card('radarr')} .service-upcoming-list .service-calendar-card`)})`), true);
  assert.equal(await evaluate(`!Boolean(${query(`${card('radarr')} .service-upcoming-list img`)})`), true);
  assert.ok(await evaluate(`Boolean(${query(`${card('radarr')} .service-recent-downloads .service-download-card img`)})`));
  assert.ok(await evaluate(`${query(card('radarr'))}.innerText.includes('QA completed download')`));
  assert.equal(await evaluate(`${query(`${card('radarr')} .service-download-card`)}.children.length`), 2);
  await add('sonarr');
  await waitFor(`${query(card('sonarr'))}.innerText.includes('Upcoming episodes')`);
  await add('lidarr');
  await waitFor(`${query(card('lidarr'))}.innerText.includes('Upcoming releases')`);
  await add('jellyfin');
  await waitFor(`${query(card('jellyfin'))}.innerText.includes('Recently added') && ${query(card('jellyfin'))}.innerText.includes('QA Jellyfin Album')`);
  await evaluate(`(() => { const widget = ${query(card('jellyfin'))}; widget.style.width = '880px'; widget.style.height = '820px'; return true; })()`);
  await waitFor(`${query(`${card('jellyfin')} .jellyfin-library-grid`)}.getBoundingClientRect().height > 270`);
  assert.equal(await evaluate(`${query(`${card('jellyfin')} .jellyfin-library-grid img`)}.length`), 12);
  assert.equal(await evaluate(`${query(`${card('jellyfin')} .jellyfin-library-rail`)}.length`), 3);
  assert.equal(await evaluate(`${query(`${card('jellyfin')} .jellyfin-library-rail-movie .jellyfin-library-card`)}.length`), 4);
  assert.equal(await evaluate(`${query(`${card('jellyfin')} .jellyfin-library-rail-series .jellyfin-library-card`)}.length`), 4);
  assert.equal(await evaluate(`${query(`${card('jellyfin')} .jellyfin-library-rail-album .jellyfin-library-card`)}.length`), 4);
  assert.equal(await evaluate(`getComputedStyle(${query('.widget-content:has(.jellyfin-library)')}).display`), 'flex');
  assert.equal(await evaluate(`getComputedStyle(${query('.jellyfin-library-grid')}).maxHeight`), 'none');
  assert.equal(await evaluate(`getComputedStyle(${query('.jellyfin-library-grid')}).overflowY`), 'auto');
  assert.ok(await evaluate(`getComputedStyle(${query('.jellyfin-library-grid')}).flexGrow > 0`));
  const jellyGrid = `${card('jellyfin')} .jellyfin-library-grid`;
  await evaluate(`${query(jellyGrid)}.scrollTop = 25`);
  await press('jellyfin', 'Refresh');
  await waitFor(`${query(jellyGrid)}.scrollTop === 25`);
  const holdButton = `${card('jellyfin')} .jellyfin-library-card .jellyfin-hold-play`;
  await evaluate(`(() => { const button = ${query(holdButton)}; button.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, pointerId:1, button:0 })); return true; })()`);
  await waitFor(`${query(holdButton)}.classList.contains('is-holding')`);
  await waitFor(`parseFloat(${query(holdButton)}.style.getPropertyValue('--hold-progress')) > 0`);
  await waitFor(`qaCalls.some(([type]) => type === 'openJellyfinMedia')`, 1400);
  await waitFor(`${query(holdButton)}.style.getPropertyValue('--hold-progress') === '0%'`);
  await add('weather');
  await add('briefing');
  await waitFor(`${query(card('briefing'))}.innerText.includes('64°F')`);
  await waitFor(`${query(card('briefing'))}.innerText.includes('QA synced event')`);
  await waitFor(`${query(card('briefing'))}.innerText.includes('All clear')`);
  await changeValue(`${card('todo')} input[aria-label="New task"]`, 'Next priority');
  // The new cards can overlap earlier ones, so exercise the existing To-do form directly.
  await evaluate(`${query(`${card('todo')} form`)}.requestSubmit()`);
  await waitFor(`${query(card('briefing'))}.innerText.includes('Next priority')`, 4000);

  await add('system');
  await add('network');
  await waitFor(`${query(card('network'))}.innerText.includes('Ping from this PC')`);
  assert.equal(await evaluate(`${query(card('network'))}.querySelectorAll('.network-node:not(.network-node-host)').length`), 2);
  assert.ok(await evaluate(`${query(card('network'))}.innerText.includes('<1 ms')`));
  assert.ok(await evaluate(`${query(card('network'))}.innerText.includes('RTT unavailable')`));
  assert.ok(await evaluate(`${query(card('network'))}.innerText.includes('Pinned server')`));
  const memory = `${card('system')} meter[aria-label="Memory used"]`;
  await waitFor(`${query(memory)}?.value === 57`);
  assert.match(await evaluate(`${query(card('system'))}.innerText`), /31%[\s\S]*2h 3m/i);

  await add('focus');
  const focus = `${card('focus')} output`;
  await waitFor(`${query(focus)}?.textContent === '25:00'`);
  await press('focus', 'Break');
  await waitFor(`${query(focus)}?.textContent === '05:00'`);
  await press('focus', 'Start');
  await command('Page.reload');
  await waitFor(`(() => {
    const remaining = ${query(focus)}?.textContent;
    return remaining > '04:40' && remaining < '05:00';
  })()`);
  await press('focus', 'Pause');
  await waitFor(`Array.from(${query(card('focus'))}.querySelectorAll('button')).some(button => button.textContent === 'Start')`);

  await click('#widget-add');
  for (const type of ['media', 'spotify', 'youtube', 'playstation']) {
    assert.equal(await evaluate(`Boolean(${query(`[data-add-widget="${type}"]`)})`), false);
  }
  await click('#widget-add');
  const legacyLayout = {
    id: 'legacy-widget-qa',
    name: 'Legacy cards',
    widgets: ['media', 'spotify', 'youtube', 'playstation', 'steam', 'dealsgg'].map((type, index) => ({
      id: 'legacy-' + type, type, x: 24 + index % 3 * 385, y: 20 + Math.floor(index / 3) * 340,
    })),
  };
  await evaluate(`(() => {
    const key = 'glass-overlay.v1';
    const saved = JSON.parse(localStorage.getItem(key));
    saved.layouts.push(${JSON.stringify(legacyLayout)});
    saved.active = 'legacy-widget-qa';
    localStorage.setItem(key, JSON.stringify(saved));
  })()`);
  await command('Page.reload');
  await waitFor(query(card('media')));

  await press('media', 'Choose audio or video');
  await waitFor(`${query(`${card('media')} audio`)}?.controls`);

  await press('steam', 'News');
  await waitFor(`${query(card('steam'))}.innerText.includes('QA Steam Featured update')`);
  assert.ok(await evaluate(`Boolean(${query(`${card('steam')} .steam-news-image`)})`));
  assert.ok(await evaluate(`${query(`${card('steam')} .steam-news-card`)}.innerText.includes('SteamDB')`));
  assert.ok(await evaluate(`${query(`${card('steam')} .steam-news-card`)}.innerText.includes('compact summary')`));
  assert.ok(await evaluate('qaCalls.some(([type, args]) => type === "steamNews" && args == null)'));
  assert.equal(await evaluate(`${query(card('steam'))}.querySelector('[aria-label="Steam app ID"]') === null`), true);
  await press('steam', 'New releases');
  await waitFor(`${query(card('steam'))}.innerText.includes('QA New Release')`);
  await waitFor(`${query(card('steam'))}.innerText.includes('QA Popular Game') === false`);
  await waitFor(`${query(card('dealsgg'))} [aria-label="GG.deals API key"]`);
  await changeValue(`${card('dealsgg')} [aria-label="GG.deals API key"]`, 'qa-free-key');
  await press('dealsgg', 'Save key');
  await waitFor(`${query(card('dealsgg'))}.innerText.includes('API key encrypted in app settings.')`);
  await changeValue(`${card('dealsgg')} [aria-label="Steam App ID"]`, '440');
  await press('dealsgg', 'Add');
  await waitFor(`${query(card('dealsgg'))}.innerText.includes('QA Steam Game')`);
  await waitFor(query(`${card('dealsgg')} a[href="https://gg.deals/api/"]`));

  await changeValue(`${card('spotify')} [aria-label="Spotify link"]`, 'https://open.spotify.com/track/example?si=removed');
  await press('spotify', 'Save');
  assert.equal(await evaluate(`${query(`${card('spotify')} iframe`)}.getAttribute('src')`), 'https://open.spotify.com/embed/track/example');
  assert.match(await evaluate(`${query(`${card('spotify')} iframe`)}.getAttribute('sandbox')`), /allow-scripts/);

  await changeValue(`${card('youtube')} [aria-label="YouTube video link"]`, 'https://youtu.be/dQw4w9WgXcQ');
  await press('youtube', 'Save');
  await waitFor(query(`${card('youtube')} a[href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"]`));
  await waitFor(query(`${card('playstation')} a[href="https://status.playstation.com/"]`));

  assert.deepEqual(errors, []);
  console.log('Briefing, System Vitals, persistent Focus Timer, stopwatch, to-do, Google Calendar, Steam news and previously saved media widgets passed.');
});
