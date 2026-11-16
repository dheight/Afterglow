'use strict';

window.AfterglowExtras = (() => {
  const registry = {
    ...window.AfterglowLocalWidgets.registry,
    ...window.AfterglowPublicWidgets.registry,
    ...window.AfterglowLifxRoom.registry,
    ...window.AfterglowMapFeeds.registry,
    space: window.AfterglowSpace.definition,
    filebrowser: window.AfterglowFileBrowser.definition,
    airtraffic: window.AfterglowAirTraffic.definition,
    briefing: { title: 'Briefing', icon: '◈', caption: 'The next task, event, and local conditions', width: 336, height: 245 },
    system: { title: 'System Monitor', icon: '⌁', caption: 'Live CPU, memory, and Windows GPU load', width: 405, height: 240 },
    focus: { title: 'Focus Timer', icon: '◎', caption: '25-minute focus and 5-minute breaks', width: 275, height: 245 },
    stopwatch: { title: 'Stopwatch', icon: '◴', caption: 'Time and record laps', width: 258, height: 190 },
    calendar: { title: 'Calendar', icon: '▦', caption: 'Month view and Google Calendar events', width: 330, height: 345 },
    todo: { title: 'To-do', icon: '✓', caption: 'Keep a checklist on this layout', width: 290, height: 245 },
    media: { title: 'Media player', icon: '▶', caption: 'Play local audio and video', width: 345, height: 285, legacy: true },
    spotify: { title: 'Spotify', icon: '♫', caption: 'Preview tracks, albums, and playlists', width: 350, height: 275, legacy: true },
    youtube: { title: 'YouTube', icon: '▶', caption: 'Save and open YouTube videos', width: 310, height: 185, legacy: true },
    steam: { title: 'Steam', icon: '◉', caption: 'Steam game news by app ID', width: 345, height: 300 },
    playstation: { title: 'PlayStation', icon: '△', caption: 'Official PlayStation links', width: 290, height: 185, legacy: true },
  };
  const pad = (number) => String(number).padStart(2, '0');
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  function render(content, widget, context) {
    if (widget.type === 'filebrowser') return window.AfterglowFileBrowser.render(content, widget, context);
    if (widget.type === 'airtraffic') return window.AfterglowAirTraffic.render(content, widget, context);
    if (widget.type === 'space') return window.AfterglowSpace.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowLifxRoom.registry, widget.type)) {
      window.AfterglowLifxRoom.render(content, widget, context);
      return;
    }
    if (Object.hasOwn(window.AfterglowMapFeeds.registry, widget.type)) return window.AfterglowMapFeeds.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowPublicWidgets.registry, widget.type)) {
      window.AfterglowPublicWidgets.render(content, widget, context);
      return;
    }
    if (Object.hasOwn(window.AfterglowLocalWidgets.registry, widget.type)) {
      window.AfterglowLocalWidgets.render(content, widget, context);
      return;
    }
    const { save, report, node, button, api, getLayoutWidgets = () => [] } = context;
    const root = node('div', 'extra-widget');
    content.append(root);
    const state = widget.extra ??= {};
    const status = node('div', 'widget-caption');
    status.setAttribute('role', 'status');
    const row = (...elements) => {
      const item = node('div', 'extra-row');
      item.append(...elements);
      return item;
    };
    const anchor = (title, url) => {
      const item = node('a', '', title);
      item.href = url;
      item.target = '_blank';
      item.rel = 'noopener noreferrer';
      if (api?.openLink) item.addEventListener('click', (event) => {
        event.preventDefault();
        api.openLink(url).catch(() => report('Could not open the link.'));
      });
      return item;
    };
    const act = (title, handler) => {
      const item = button(title);
      item.addEventListener('click', handler);
      return item;
    };
    const field = (name, value = '') => {
      const element = node('input');
      element.placeholder = name;
      element.setAttribute('aria-label', name);
      element.value = value;
      return element;
    };
    const form = (input, label, action) => {
      const element = node('form', 'extra-row');
      const submit = node('button', '', label);
      submit.type = 'submit';
      element.append(input, submit);
      element.addEventListener('submit', (event) => {
        event.preventDefault();
        action(input.value.trim(), input);
      });
      return element;
    };
    const every = (milliseconds, update) => {
      const interval = setInterval(() => {
        if (!root.isConnected) clearInterval(interval);
        else if (!document.hidden) void update();
      }, milliseconds);
      void update();
    };

    if (widget.type === 'briefing') {
      const date = node('strong', 'signal-date');
      const summary = node('div', 'signal-briefing');
      const labelDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
      const detail = (label) => {
        const item = node('div', 'signal-line');
        const value = node('span');
        item.append(node('span', 'signal-label', label), value);
        summary.append(item);
        return value;
      };
      const task = detail('Next task');
      const calendar = detail('Next event');
      const weather = detail('Outside');
      let weatherKey;
      let lastWeather = -Infinity;
      let lastCalendar = -Infinity;
      let checkingCalendar = false;
      const show = (element, value) => {
        if (element.textContent !== value) element.textContent = value;
      };
      root.append(date, summary);
      every(2000, async () => {
        show(date, labelDate.format(new Date()));
        const widgets = getLayoutWidgets();
        const todo = widgets.filter((entry) => entry.type === 'todo');
        const outstanding = todo.flatMap((entry) => entry.extra?.items || []).filter((item) => !item.done);
        show(task, outstanding.length ? outstanding[0].text + (outstanding.length > 1 ? ' · +' + (outstanding.length - 1) : '')
          : todo.length ? 'All clear' : 'Add a To-do widget');
        const location = widgets.find((entry) => entry.type === 'weather')?.location;
        const key = location && [location.latitude, location.longitude, location.name].join('|');
        if (key !== weatherKey || performance.now() - lastWeather >= 120000) {
          if (key !== weatherKey || !weather.textContent) show(weather, location ? 'Loading weather…' : 'Add a Weather widget');
          lastWeather = performance.now();
          weatherKey = key;
          if (location) {
            const requestedAt = lastWeather;
            void Promise.resolve().then(() => api.fetchWidget('weather', location)).then((data) => {
              if (lastWeather !== requestedAt) return;
              const temp = data.current?.temperature_2m;
              show(weather, Number.isFinite(temp)
                ? Math.round(temp) + '°F · ' + location.name + (data._stale ? ' (cached)' : '') : 'Weather unavailable');
            }, () => {
              if (lastWeather === requestedAt) show(weather, 'Weather unavailable');
            });
          }
        }
        if (checkingCalendar) return;
        checkingCalendar = true;
        try {
          const connection = await api?.getCalendarStatus?.();
          if (!connection?.connected) {
            lastCalendar = -Infinity;
            show(calendar, 'Connect through Calendar');
            return;
          }
          if (performance.now() - lastCalendar < 120000) return;
          lastCalendar = performance.now();
          const [event] = await api.fetchWidget('calendar');
          show(calendar, event
            ? (event.allDay ? event.start : dateFormat.format(new Date(event.start))) + ' · ' + event.title
            : 'No upcoming events');
        } catch {
          show(calendar, 'Calendar unavailable');
        } finally {
          checkingCalendar = false;
        }
      });
      return;
    }

    if (widget.type === 'system') {
      const uptime = node('div', 'signal-label');
      const gpuNote = node('div', 'signal-telemetry-note');
      const metric = (label) => {
        const block = node('div', 'signal-metric');
        const title = node('span', 'signal-label', label);
        const output = node('strong', 'signal-number', '—');
        const meter = node('meter', 'signal-meter');
        const values = [];
        const svg = 'http://www.w3.org/2000/svg';
        const chart = document.createElementNS(svg, 'svg');
        const line = document.createElementNS(svg, 'polyline');
        chart.setAttribute('class', 'signal-history');
        chart.setAttribute('viewBox', '0 0 100 24');
        chart.setAttribute('preserveAspectRatio', 'none');
        chart.setAttribute('aria-hidden', 'true');
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', 'var(--accent)');
        line.setAttribute('stroke-width', '1.4');
        line.setAttribute('vector-effect', 'non-scaling-stroke');
        chart.append(line);
        meter.min = 0;
        meter.max = 100;
        meter.setAttribute('aria-label', label);
        block.append(title, output, meter, chart);
        return {
          block,
          rename(name) {
            if (name === title.textContent) return;
            title.textContent = name;
            meter.setAttribute('aria-label', name);
          },
          show(value) {
            const text = value == null ? '—' : value + '%';
            if (output.textContent !== text) output.textContent = text;
            meter.value = value ?? 0;
            if (!Number.isFinite(value)) return;
            values.push(value);
            if (values.length > 30) values.shift();
            const points = values.map((mark, index) =>
              (29 - values.length + index + 1) * 100 / 29 + ',' + (23 - mark * .22));
            line.setAttribute('points', points.join(' '));
          },
        };
      };
      const cpu = metric('CPU load');
      const ram = metric('Memory used');
      const gpuCards = new Map();
      const metrics = node('div', 'signal-metrics');
      metrics.append(cpu.block, ram.block);
      root.append(metrics, uptime, gpuNote);
      const showGpu = ({ status, adapters } = { status: 'unavailable', adapters: [] }) => {
        const visible = adapters.length ? adapters : [{ id: 'pending', load: null }];
        for (const [id, card] of gpuCards) {
          if (visible.some((adapter) => adapter.id === id)) continue;
          card.block.remove();
          gpuCards.delete(id);
        }
        visible.forEach((adapter, index) => {
          const name = visible.length > 1 ? 'GPU ' + (index + 1) : 'GPU';
          let card = gpuCards.get(adapter.id);
          if (!card) {
            card = metric(name);
            gpuCards.set(adapter.id, card);
            metrics.append(card.block);
          }
          card.rename(name);
          card.show(adapter.load);
        });
        const notes = {
          ready: 'GPU · busiest engine per adapter',
          sampling: 'GPU · reading Windows counters…',
          unavailable: 'GPU counters unavailable',
          unsupported: 'GPU counters require Windows',
        };
        const note = notes[status] || notes.unavailable;
        if (gpuNote.textContent !== note) gpuNote.textContent = note;
      };
      let updating = false;
      every(1200, async () => {
        if (updating) return;
        updating = true;
        try {
          const reading = await api.fetchWidget('systemVitals');
          cpu.show(reading.cpu);
          ram.show(reading.memory);
          showGpu(reading.gpu);
          const minutes = Math.floor(reading.uptime / 60);
          const hours = Math.floor(minutes / 60);
          uptime.textContent = 'Uptime · ' + hours + 'h ' + (minutes % 60) + 'm';
        } catch {
          cpu.show(null);
          ram.show(null);
          showGpu();
          uptime.textContent = 'System readings unavailable';
        } finally {
          updating = false;
        }
      });
      return;
    }

    if (widget.type === 'focus') {
      const display = node('output', 'signal-number');
      const ring = node('div', 'signal-ring');
      const mode = node('div', 'signal-label');
      const duration = () => (state.focusMode === 'break' ? 5 : 25) * 60000;
      const left = () => Math.max(0, state.focusEnd ? state.focusEnd - Date.now() : state.focusRemaining ?? duration());
      const draw = () => {
        const remaining = left();
        if (state.focusEnd && !remaining) {
          delete state.focusEnd;
          state.focusRemaining = 0;
          save();
        }
        const seconds = Math.ceil(remaining / 1000);
        display.textContent = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
        ring.style.setProperty('--remaining', (remaining / duration() * 100) + '%');
        mode.textContent = (state.focusMode === 'break' ? 'Break' : 'Focus') + (remaining ? '' : ' complete');
        toggle.textContent = state.focusEnd ? 'Pause' : 'Start';
      };
      const choose = (next) => {
        state.focusMode = next;
        delete state.focusEnd;
        delete state.focusRemaining;
        save();
        draw();
      };
      const toggle = act('Start', () => {
        if (state.focusEnd) {
          state.focusRemaining = left();
          delete state.focusEnd;
        } else state.focusEnd = Date.now() + (left() || duration());
        save();
        draw();
      });
      root.classList.add('signal-focus');
      ring.append(display, mode);
      root.append(ring, row(toggle, act('Focus', () => choose('focus')), act('Break', () => choose('break'))));
      every(250, draw);
      return;
    }

    if (widget.type === 'stopwatch') {
      const display = node('output', 'stopwatch-value');
      const lapList = node('ol');
      const elapsed = () => Math.max(0, (state.elapsed || 0) + (state.started ? Date.now() - state.started : 0));
      const time = (ms) => `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(Math.floor(ms / 10) % 100)}`;
      let interval;
      const draw = () => {
        display.textContent = time(elapsed());
        toggle.textContent = state.started ? 'Pause' : 'Start';
        lap.disabled = !state.started;
        const laps = state.laps || [];
        const splits = laps.map((stamp, index) => stamp - (laps[index - 1] ?? state.lapBase ?? 0));
        const fastest = Math.min(...splits);
        lapList.replaceChildren(...laps.map((stamp, index) => {
          const item = node('li', '', time(stamp) + ' · split ' + time(splits[index]));
          if (laps.length > 1 && splits[index] === fastest) item.classList.add('fastest-lap');
          return item;
        }));
      };
      const run = () => {
        clearInterval(interval);
        if (state.started) interval = setInterval(() => {
          if (!root.isConnected) clearInterval(interval);
          else if (!document.hidden) display.textContent = time(elapsed());
        }, 40);
        draw();
      };
      const toggle = act('Start', () => {
        if (state.started) {
          state.elapsed = elapsed();
          delete state.started;
        } else state.started = Date.now();
        save();
        run();
      });
      const lap = act('Lap', () => {
        state.laps = [...(state.laps || []), elapsed()];
        if (state.laps.length > 100) state.lapBase = state.laps.shift();
        save();
        draw();
      });
      root.append(display, row(toggle, lap, act('Reset', () => {
        delete state.started;
        state.elapsed = 0;
        state.laps = [];
        delete state.lapBase;
        save();
        run();
      })), lapList);
      run();
      return;
    }

    if (widget.type === 'todo') {
      const items = state.items ??= [];
      const list = node('ul');
      const input = field('New task');
      input.maxLength = 300;
      const filter = node('select');
      filter.setAttribute('aria-label', 'Filter tasks');
      for (const label of ['All tasks','Open tasks','Completed tasks']) filter.append(node('option', '', label));
      const summary = node('output', 'widget-caption');
      filter.addEventListener('change', () => { state.taskFilter = filter.value; save(); draw(); });
      filter.value = state.taskFilter || 'All tasks';
      if (!filter.value) filter.value = 'All tasks';
      function draw() {
        summary.textContent = items.filter((entry) => !entry.done).length + ' open · ' + items.length + ' total';
        list.replaceChildren(...items.map((entry, index) => {
          if (filter.value === 'Open tasks' && entry.done || filter.value === 'Completed tasks' && !entry.done) return null;
          const item = node('li');
          const checkbox = node('input');
          checkbox.type = 'checkbox';
          checkbox.checked = entry.done;
          checkbox.setAttribute('aria-label', 'Complete ' + entry.text);
          checkbox.addEventListener('change', () => {
            entry.done = checkbox.checked;
            save();
            draw();
          });
          const remove = act('×', () => {
            items.splice(index, 1);
            save();
            draw();
          });
          remove.setAttribute('aria-label', 'Remove ' + entry.text);
          item.append(row(checkbox, node('span', entry.done ? 'completed' : '', entry.text), remove));
          return item;
        }).filter(Boolean));
      }
      root.append(form(input, 'Add', (value) => {
        if (!value || items.length >= 200) return;
        items.push({ text: value, done: false });
        input.value = '';
        save();
        draw();
      }), row(filter, summary), list);
      draw();
      return;
    }

    if (widget.type === 'calendar') {
      const today = new Date();
      let cursor = new Date(today.getFullYear(), today.getMonth(), 1);
      const month = node('strong');
      const grid = node('div', 'calendar-grid');
      const events = node('ul');
      const draw = () => {
        month.textContent = monthFormat.format(cursor);
        const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
        const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => node('span', 'widget-caption', label));
        const blanks = Array.from({ length: cursor.getDay() }, () => node('span'));
        const dates = Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const current = day === today.getDate() && cursor.getMonth() === today.getMonth() && cursor.getFullYear() === today.getFullYear();
          return node('span', current ? 'today' : '', day);
        });
        grid.replaceChildren(...labels, ...blanks, ...dates);
      };
      const move = (delta) => {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
        draw();
      };
      const header = row(act('‹', () => move(-1)), month, act('›', () => move(1)));
      header.classList.add('calendar-header');
      const refresh = act('Refresh events', () => sync());
      const setup = act('Connection settings', () => context.openConnections?.('calendar'));
      async function sync() {
        if (!api?.getCalendarStatus) return;
        try {
          const connection = await api.getCalendarStatus();
          refresh.hidden = !connection.connected;
          events.replaceChildren();
          if (!connection.connected) {
            status.textContent = 'Connect Google Calendar in Settings to sync events.';
            return;
          }
          const upcoming = await api.fetchWidget('calendar');
          for (const event of upcoming) {
            const date = event.allDay ? event.start : dateFormat.format(new Date(event.start));
            events.append(node('li', '', date + ' — ' + event.title));
          }
          status.textContent = (upcoming.length ? 'Upcoming events' : 'No upcoming events') + (connection.persistent ? '' : ' · this session only');
        } catch {
          status.textContent = 'Calendar could not sync. Try refreshing or reconnecting.';
        }
      }
      const onConnection = (event) => {
        if (!root.isConnected) window.removeEventListener('afterglow-connection', onConnection);
        else if (event.detail === 'calendar') void sync();
      };
      window.addEventListener('afterglow-connection', onConnection);
      refresh.hidden = true;
      root.append(header, grid, row(refresh, setup), status, events);
      draw();
      void sync();
      return;
    }

    if (widget.type === 'media') {
      const player = node('div');
      function draw() {
        player.replaceChildren();
        const item = state.media;
        if (!item) return;
        const target = node(item.kind === 'audio' ? 'audio' : 'video');
        target.controls = true;
        target.preload = 'metadata';
        target.src = item.url;
        target.addEventListener('error', () => { status.textContent = 'Could not play this file. Check its location and format.'; });
        player.append(node('div', 'widget-caption', item.name), target);
      }
      root.append(row(act('Choose audio or video', async () => {
        try {
          const item = await (api?.pickPlaybackMedia || api?.pickMedia)?.();
          if (!item) return;
          if (item.kind !== 'video' && item.kind !== 'audio') {
            status.textContent = 'Choose an audio or video file.';
            return;
          }
          state.media = item;
          status.textContent = '';
          save();
          draw();
        } catch {
          status.textContent = 'Could not open the file picker.';
        }
      })), status, player);
      draw();
      return;
    }

    if (widget.type === 'spotify' || widget.type === 'youtube') {
      const spotify = widget.type === 'spotify';
      const details = node('div');
      const input = field(spotify ? 'Spotify link' : 'YouTube video link', state.url);
      const parse = (value) => {
        try {
          const url = new URL(value);
          if (url.protocol !== 'https:' || url.username || url.password) return;
          if (spotify && url.hostname === 'open.spotify.com') {
            const match = url.pathname.match(/^\/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)\/?$/);
            if (match) return { url: 'https://open.spotify.com/' + match[1] + '/' + match[2], source: 'https://open.spotify.com/embed/' + match[1] + '/' + match[2] };
          }
          if (spotify) return;
          const video = url.hostname === 'youtu.be' ? url.pathname.slice(1)
            : ['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)
              ? url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)$/)?.[1] : '';
          if (/^[\w-]{11}$/.test(video || '')) return { url: 'https://www.youtube.com/watch?v=' + video };
        } catch { return; }
      };
      function draw() {
        const link = parse(state.url);
        details.replaceChildren();
        if (!link) return;
        details.append(anchor(spotify ? 'Open in Spotify' : 'Watch on YouTube', link.url));
        if (link.source) {
          const frame = node('iframe');
          frame.title = 'Spotify preview';
          frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
          frame.allow = 'autoplay; encrypted-media';
          frame.src = link.source;
          details.append(frame);
        }
      }
      root.append(form(input, 'Save', (value) => {
        const link = parse(value);
        if (!link) {
          status.textContent = 'Enter a valid ' + (spotify ? 'Spotify content' : 'YouTube video') + ' link.';
          return;
        }
        state.url = input.value = link.url;
        status.textContent = '';
        save();
        draw();
      }), status, details);
      draw();
      return;
    }

    if (widget.type === 'steam') {
      const output = node('ul');
      const store = node('div');
      async function load(value) {
        if (!/^\d{1,10}$/.test(value) || Number(value) < 1 || Number(value) > 4294967295) {
          status.textContent = 'Enter a Steam store app ID.';
          return;
        }
        state.appId = value;
        save();
        status.textContent = 'Loading Steam news…';
        output.replaceChildren();
        store.replaceChildren(anchor('Open Steam store page', 'https://store.steampowered.com/app/' + value + '/'));
        try {
          const stories = await api.fetchWidget('steamNews', { appId: Number(value) });
          if (state.appId !== value) return;
          for (const story of stories) {
            const entry = node('li');
            entry.append(anchor(story.title, story.url));
            output.append(entry);
          }
          status.textContent = stories.length ? '' : 'No recent news.';
        } catch {
          if (state.appId === value) status.textContent = 'Steam news is unavailable. Try again.';
        }
      }
      const input = field('Steam app ID', state.appId || '730');
      input.inputMode = 'numeric';
      root.append(form(input, 'Load', load), store, status, output);
      if (state.appId) void load(state.appId);
      return;
    }

    root.append(
      anchor('PlayStation Store', 'https://store.playstation.com/'),
      anchor('PlayStation Network status', 'https://status.playstation.com/'),
      anchor('PlayStation account', 'https://www.playstation.com/en-us/playstation-network/'),
    );
  }

  return { registry, render };
})();
