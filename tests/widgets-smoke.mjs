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
      if (type === 'calendar') return [{ id: 'qa-event', title: 'QA synced event',
        start: new Date(Date.now() + 3600000).toISOString(),
        end: new Date(Date.now() + 7200000).toISOString(), allDay: false }];
      if (type === 'steamNews') return [{ id: 'qa-steam', title: 'QA Steam game update',
        url: 'https://store.steampowered.com/news/', date: 1700000000 }];
      throw new Error('Unknown test provider');
    },
    getCalendarStatus: async () => ({
      connected: localStorage.getItem('qaCalendar') === 'yes', persistent: true,
    }),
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
  const firstMonth = await evaluate(`${query(month)}.textContent`);
  await press('calendar', '›');
  await waitFor(`${query(month)}.textContent !== ${JSON.stringify(firstMonth)}`);
  const calendarForm = `${card('calendar')} details summary`;
  await evaluate(`${query(calendarForm)}.scrollIntoView({block: 'nearest'}); true`);
  await click(calendarForm);
  await changeValue(`${card('calendar')} [aria-label="Desktop OAuth client ID"]`, '123456-qa.apps.googleusercontent.com');
  await changeValue(`${card('calendar')} [aria-label="Desktop OAuth client secret"]`, 'qa-client-secret');
  await press('calendar', 'Sign in with Google');
  await waitFor(`${query(card('calendar'))}.innerText.includes('QA synced event')`);
  assert.equal(await evaluate('localStorage.getItem("glass-overlay.v1").includes("qa-client-secret")'), false);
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
    widgets: ['media', 'spotify', 'youtube', 'playstation', 'steam'].map((type, index) => ({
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

  await changeValue(`${card('steam')} [aria-label="Steam app ID"]`, '440');
  await press('steam', 'Load');
  await waitFor(`${query(card('steam'))}.innerText.includes('QA Steam game update')`);
  assert.deepEqual(await evaluate('qaCalls.find(([type]) => type === "steamNews")'), ['steamNews', { appId: 440 }]);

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
