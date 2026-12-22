'use strict';

window.AfterglowExtras = (() => {
  const registry = {
    ...window.AfterglowLocalWidgets.registry,
    ...window.AfterglowPublicWidgets.registry,
    ...window.AfterglowLifxRoom.registry,
    ...window.AfterglowStemMixer.registry,
    ...window.AfterglowMapFeeds.registry,
    ...window.AfterglowFinance.registry,
    ...window.AfterglowSteamWidgets.registry,
    ...window.AfterglowInternetRadio.registry,
    ...window.AfterglowPoliceScanner.registry,
    ...window.AfterglowRpgWidget.registry,
    ...window.AfterglowArcadeWidget.registry,
    ...window.AfterglowApartmentTopology.registry,
    'reolink-camera': { title: 'Reolink Camera', icon: '◉', caption: 'View cameras on your local Reolink network', width: 520, height: 420, category: 'Smart home' },
    space: window.AfterglowSpace.definition,
    filebrowser: window.AfterglowFileBrowser.definition,
    airtraffic: window.AfterglowAirTraffic.definition,
    worldmonitor: window.AfterglowWorldMonitor.definition,
    briefing: { title: 'Briefing', icon: '◈', caption: 'The next task, event, and local conditions', width: 336, height: 245 },
    system: { title: 'System Monitor', icon: '⌁', caption: 'Live CPU, memory, and Windows GPU load', width: 405, height: 240 },
    focus: { title: 'Focus Timer', icon: '◎', caption: '25-minute focus and 5-minute breaks', width: 275, height: 245 },
    stopwatch: { title: 'Stopwatch', icon: '◴', caption: 'Time and record laps', width: 258, height: 190 },
    calendar: { title: 'Calendar', icon: '▦', caption: 'Month view and Google Calendar events', width: 330, height: 345 },
    todo: { title: 'To-do', icon: '✓', caption: 'Keep a checklist on this layout', width: 290, height: 245 },
    media: { title: 'Media player', icon: '▶', caption: 'Play local audio and video', width: 345, height: 285, legacy: true },
    spotify: { title: 'Spotify', icon: '♫', caption: 'Preview tracks, albums, and playlists', width: 350, height: 275, legacy: true },
    'spotify-desktop': { title: 'Spotify Desktop', icon: '♫', caption: 'Control the Windows desktop player', width: 320, height: 170 },
    musicbee: { title: 'MusicBee', icon: '♫', caption: 'Now playing and desktop playback controls', width: 360, height: 220 },
    'volume-mixer': { title: 'Volume Mixer', icon: '◉', caption: 'Windows master and app volume', width: 370, height: 265 },
    youtube: { title: 'YouTube', icon: '▶', caption: 'Save and open YouTube videos', width: 310, height: 185, legacy: true },
    playstation: { title: 'PlayStation', icon: '△', caption: 'Official PlayStation links', width: 290, height: 185, legacy: true },
  };
  const pad = (number) => String(number).padStart(2, '0');
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  function render(content, widget, context) {
    if (widget.type === 'stem-mixer') return window.AfterglowStemMixer.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowInternetRadio.registry, widget.type)) return window.AfterglowInternetRadio.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowPoliceScanner.registry, widget.type)) return window.AfterglowPoliceScanner.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowApartmentTopology.registry, widget.type)) return window.AfterglowApartmentTopology.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowRpgWidget.registry, widget.type)) return window.AfterglowRpgWidget.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowArcadeWidget.registry, widget.type)) return window.AfterglowArcadeWidget.render(content, widget, context);
    if (widget.type === 'filebrowser') return window.AfterglowFileBrowser.render(content, widget, context);
    if (widget.type === 'airtraffic') return window.AfterglowAirTraffic.render(content, widget, context);
    if (widget.type === 'worldmonitor') return window.AfterglowWorldMonitor.render(content, widget, context);
    if (widget.type === 'space') return window.AfterglowSpace.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowLifxRoom.registry, widget.type)) {
      window.AfterglowLifxRoom.render(content, widget, context);
      return;
    }
    if (Object.hasOwn(window.AfterglowMapFeeds.registry, widget.type)) return window.AfterglowMapFeeds.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowFinance.registry, widget.type)) return window.AfterglowFinance.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowSteamWidgets.registry, widget.type)) return window.AfterglowSteamWidgets.render(content, widget, context);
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
          if (performance.now() - lastCalendar < 120000) return;
          lastCalendar = performance.now();
          const result = await api.fetchWidget('calendar');
          const allEvents = Array.isArray(result) ? result : Array.isArray(result?.events) ? result.events : [];
          const now = Date.now();
          const event = allEvents.filter((item) => Number.isFinite(Date.parse(item.start)) && Date.parse(item.start) >= now)
            .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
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
        const visible = adapters.filter(({ load }) => Number.isFinite(load));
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
        const note = notes[status === 'ready' && !visible.length ? 'unavailable' : status] || notes.unavailable;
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
      const recentSection = node('section', 'calendar-recent');
      recentSection.append(node('strong', 'calendar-section-title', 'Recently downloaded'));
      const mediaGrid = node('div', 'calendar-recent-grid');
      recentSection.append(mediaGrid);
      const selectedSection = node('section', 'calendar-selected-events');
      const selectedHeading = node('strong', 'calendar-section-title');
      const selectedList = node('div', 'calendar-selected-list');
      selectedSection.append(selectedHeading, selectedList);
      let visibleEvents = [];
      let calendarRequest = 0;
      const dateKey = (year, monthIndex, day) => `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      let selectedDay = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
      const dayForEvent = (event) => {
        if (event.allDay) return String(event.start).slice(0, 10);
        const date = new Date(event.start);
        return Number.isFinite(date.getTime()) ? dateKey(date.getFullYear(), date.getMonth(), date.getDate()) : '';
      };
      const draw = () => {
        month.textContent = monthFormat.format(cursor);
        const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
        const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => node('span', 'widget-caption', label));
        const blanks = Array.from({ length: cursor.getDay() }, () => node('span'));
        const dates = Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const current = day === today.getDate() && cursor.getMonth() === today.getMonth() && cursor.getFullYear() === today.getFullYear();
          const key = dateKey(cursor.getFullYear(), cursor.getMonth(), day);
          const dayEvents = visibleEvents.filter((event) => dayForEvent(event) === key);
          const cell = node('button', ['calendar-day-cell', current ? 'today' : '', dayEvents.length ? 'has-event' : '', key === selectedDay ? 'selected' : ''].filter(Boolean).join(' '));
          cell.type = 'button';
          cell.setAttribute('aria-pressed', String(key === selectedDay));
          cell.append(node('span', 'calendar-day-number', day));
          if (dayEvents.length) {
            cell.setAttribute('aria-label', `${key}: ${dayEvents.map((event) => `${event.sourceLabel || 'Event'}: ${event.title}${event.subtitle ? `, ${event.subtitle}` : ''}`).join('; ')}`);
            const cards = node('div', 'calendar-day-events');
            for (const event of dayEvents.slice(0, 2)) {
              const chip = node('span', 'calendar-day-event', event.title);
              chip.title = [event.sourceLabel, event.subtitle].filter(Boolean).join(' · ');
              cards.append(chip);
            }
            if (dayEvents.length > 2) cards.append(node('span', 'calendar-day-more', `+${dayEvents.length - 2} more`));
            cell.append(cards);
          }
          cell.addEventListener('click', () => {
            selectedDay = key;
            draw();
          });
          return cell;
        });
        grid.replaceChildren(...labels, ...blanks, ...dates);
        selectedHeading.textContent = 'Events · ' + dateFormat.format(new Date(selectedDay + 'T00:00:00'));
        const selected = visibleEvents.filter((event) => dayForEvent(event) === selectedDay);
        selectedList.replaceChildren();
        for (const event of selected.slice(0, 8)) {
          const item = node('div', 'calendar-selected-event');
          item.append(node('strong', '', event.title));
          item.append(node('span', 'calendar-selected-meta', [event.sourceLabel, event.subtitle].filter(Boolean).join(' · ')));
          if (!event.allDay && Number.isFinite(Date.parse(event.start))) {
            item.append(node('time', 'calendar-selected-meta', dateFormat.format(new Date(event.start))));
          }
          selectedList.append(item);
        }
        if (!selected.length) selectedList.append(node('span', 'widget-caption', 'No events for this day.'));
      };
      const move = (delta) => {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
        selectedDay = dateKey(cursor.getFullYear(), cursor.getMonth(), 1);
        draw();
        void sync();
      };
      const header = row(act('‹', () => move(-1)), month, act('›', () => move(1)));
      header.classList.add('calendar-header');
      const refresh = act('Refresh events', () => sync());
      const setup = act('Connection settings', () => context.openConnections?.('calendar'));
      async function sync() {
        if (!api?.fetchWidget) return;
        const requestId = ++calendarRequest;
        try {
          let connection = null;
          try { connection = await api?.getCalendarStatus?.(); } catch {}
          const start = dateKey(cursor.getFullYear(), cursor.getMonth(), 1);
          const nextMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
          const end = dateKey(nextMonth.getFullYear(), nextMonth.getMonth(), 1);
          const result = await api.fetchWidget('calendar', { range: { start, end } });
          if (requestId !== calendarRequest || !root.isConnected) return;
          const upcoming = Array.isArray(result) ? result : Array.isArray(result?.events) ? result.events : [];
          visibleEvents = upcoming;
          draw();
          mediaGrid.replaceChildren();
          for (const item of (Array.isArray(result?.recentMedia) ? result.recentMedia : []).slice(0, 12)) {
            const card = node('article', 'calendar-recent-card');
            const cover = item.artwork ? node('img', 'calendar-recent-artwork') : node('div', 'calendar-recent-artwork calendar-recent-artwork-fallback',
              item.source === 'sonarr' ? '◫' : item.source === 'lidarr' ? '♫' : '▣');
            if (item.artwork) {
              cover.src = item.artwork;
              cover.alt = '';
              cover.loading = 'lazy';
              cover.decoding = 'async';
            }
            const title = node('strong', 'calendar-recent-title', item.title);
            card.append(cover, title);
            mediaGrid.append(card);
          }
          if (!mediaGrid.children.length) mediaGrid.append(node('span', 'widget-caption', 'No completed downloads yet.'));
          const sources = result?.sources || {};
          const configured = Object.entries(sources).filter(([, state]) => state === 'ready').map(([source]) => source);
          const unavailable = Object.values(sources).some((state) => state === 'unavailable');
          const googleNote = connection?.connected ? (connection.persistent ? 'Google connected' : 'Google · this session only') : 'Google not connected';
          const localNote = configured.filter((source) => source !== 'google').length
            ? ' · downloader calendars active' : '';
          const errorNote = unavailable ? ' · some sources unavailable' : '';
          status.textContent = upcoming.length
            ? `${upcoming.length} events · ${googleNote}${localNote}${errorNote}`
            : `No events this month · ${googleNote}${localNote}${errorNote}`;
        } catch {
          if (requestId === calendarRequest) status.textContent = 'Calendar could not sync. Try refreshing or reconnecting.';
        }
      }
      const onConnection = (event) => {
        if (!root.isConnected) window.removeEventListener('afterglow-connection', onConnection);
        else if (event.detail === 'calendar') void sync();
      };
      window.addEventListener('afterglow-connection', onConnection);
      root.append(header, grid, row(refresh, setup), selectedSection, status, recentSection);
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

    if (widget.type === 'volume-mixer') {
      const mixer = node('div', 'volume-mixer');
      let busy = false;
      const refresh = button('Refresh');
      function draw(channels) {
        const orderedChannels = [...channels.filter(channel => channel.id !== 'master'), ...channels.filter(channel => channel.id === 'master')];
        mixer.replaceChildren(...orderedChannels.map(channel => {
          const box = node('label', 'mixer-channel');
          const dial = node('div', 'mixer-dial');
          const input = node('input');
          input.type = 'range';
          input.min = 0;
          input.max = 100;
          input.value = channel.volume;
          input.disabled = channel.available === false;
          input.dataset.available = String(channel.available !== false);
          input.setAttribute('aria-label', channel.name + ' volume');
          const value = node('output', 'mixer-value');
          const paint = () => {
            dial.style.setProperty('--dial-turn', (-135 + Number(input.value) * 2.7) + 'deg');
            value.textContent = input.value + '%';
          };
          let volumePending;
          let volumeTimer;
          let volumeSending = false;
          const flushVolume = async () => {
            clearTimeout(volumeTimer);
            volumeTimer = undefined;
            if (volumeSending || !volumePending) return;
            const update = volumePending;
            volumePending = undefined;
            volumeSending = true;
            try {
              if (!api?.volumeMixer) throw new Error('Volume Mixer requires the Windows desktop app.');
              currentChannels = await api.volumeMixer(update);
              status.textContent = '';
            } catch (error) {
              status.textContent = String(error?.message || 'Could not adjust the Windows volume.')
                .replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
            } finally {
              volumeSending = false;
              if (volumePending) volumeTimer = setTimeout(() => void flushVolume(), 0);
            }
          };
          const queueVolume = (volume, flush = false) => {
            volumePending = { id: channel.id, volume };
            clearTimeout(volumeTimer);
            volumeTimer = flush ? undefined : setTimeout(() => void flushVolume(), 80);
            if (flush) void flushVolume();
          };
          let drag;
          dial.addEventListener('pointerdown', event => {
            if (event.button !== 0 || busy || channel.available === false) return;
            event.preventDefault();
            input.focus();
            drag = { id: event.pointerId, y: event.clientY, volume: Number(input.value) };
            dial.setPointerCapture(event.pointerId);
          });
          const updateDial = event => {
            if (drag?.id !== event.pointerId) return;
            input.value = Math.max(0, Math.min(100, drag.volume + Math.round((drag.y - event.clientY) / 1.5)));
            paint();
            queueVolume(Number(input.value));
          };
          const finishDial = (event, update) => {
            if (drag?.id !== event.pointerId) return;
            if (update) updateDial(event);
            const changed = Number(input.value) !== drag.volume;
            drag = undefined;
            if (dial.hasPointerCapture(event.pointerId)) dial.releasePointerCapture(event.pointerId);
            if (changed) queueVolume(Number(input.value), true);
          };
          dial.addEventListener('pointermove', updateDial);
          dial.addEventListener('pointerup', event => finishDial(event, true));
          dial.addEventListener('pointercancel', event => finishDial(event, false));
          dial.addEventListener('lostpointercapture', event => {
            if (!drag) return;
            finishDial(event, false);
          });
          input.addEventListener('input', paint);
          input.addEventListener('change', () => queueVolume(Number(input.value), true));
          dial.append(input);
          const name = node('span', 'mixer-name', channel.name);
          name.title = channel.available === false
            ? 'Windows has not created an audio session for ChatGPT yet. It will become adjustable when ChatGPT plays audio.'
            : channel.name;
          box.append(dial, name, value);
          paint();
          return box;
        }));
      }
      async function load(update) {
        if (busy) return;
        busy = true;
        refresh.disabled = true;
        for (const input of mixer.querySelectorAll('input')) input.disabled = true;
        try {
          if (!api?.volumeMixer) throw new Error('Volume Mixer requires the Windows desktop app.');
          const channels = await api.volumeMixer(update);
          currentChannels = channels;
          const focused = mixer.contains(root.ownerDocument.activeElement) ? root.ownerDocument.activeElement.getAttribute('aria-label') : null;
          draw(channels);
          if (focused) [...mixer.querySelectorAll('input')].find(input => input.getAttribute('aria-label') === focused)?.focus();
          status.textContent = '';
        } catch (error) {
          status.textContent = String(error?.message || 'Could not read the volume mixer.')
            .replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
          if (update) draw(currentChannels);
        } finally {
          refresh.disabled = false;
          for (const input of mixer.querySelectorAll('input')) input.disabled = input.dataset.available === 'false';
          busy = false;
        }
      }
      let currentChannels = [];
      let checkingChatGpt = false;
      refresh.addEventListener('click', () => void load());
      const sessionWatch = setInterval(async () => {
        if (!root.isConnected) { clearInterval(sessionWatch); return; }
        if (document.visibilityState === 'hidden' || !root.getClientRects().length || busy || checkingChatGpt ||
            !currentChannels.some(channel => channel.id === 'chatgpt-pending')) return;
        checkingChatGpt = true;
        try {
          const channels = await api.volumeMixer();
          const appeared = channels.some(channel => channel.id !== 'chatgpt-pending' && /chatgpt/i.test(channel.name));
          if (appeared) {
            currentChannels = channels;
            const focused = mixer.contains(root.ownerDocument.activeElement) ? mixer.querySelector('input:focus')?.getAttribute('aria-label') : null;
            draw(channels);
            if (focused) [...mixer.querySelectorAll('input')].find(input => input.getAttribute('aria-label') === focused)?.focus();
          }
        } catch { /* keep the pending entry until Windows exposes the real session */ }
        finally { checkingChatGpt = false; }
      }, 5000);
      root.append(row(refresh), mixer, status);
      void load();
      return;
    }
    if (widget.type === 'spotify-desktop' || widget.type === 'musicbee') {
      const player = widget.type === 'musicbee' ? 'musicbee' : 'spotify';
      const musicBee = player === 'musicbee';
      const symbols = { previous: '⏮', toggle: '▶', next: '⏭' };
      const controls = [['previous', 'Previous'], ['toggle', 'Play / Pause'], ['next', 'Next']]
        .map(([action, label]) => {
          const control = button(musicBee ? symbols[action] : label);
          if (musicBee) {
            control.setAttribute('aria-label', label);
            control.title = label;
          }
          control.addEventListener('click', async () => {
            if (!api?.controlDesktopPlayback) {
              status.textContent = 'Playback controls require the Windows desktop app.';
              return;
            }
            for (const item of controls) item.disabled = true;
            try {
              await api.controlDesktopPlayback(player, action);
              status.textContent = '';
              if (musicBee) void refreshTrack();
            } catch (error) {
              status.textContent = String(error?.message || 'Could not control playback.')
                .replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
            } finally {
              for (const item of controls) item.disabled = false;
            }
          });
          return control;
        });
      if (!musicBee) {
        root.append(row(...controls), status);
        return;
      }
      const panel = node('div', 'musicbee-panel');
      const cover = node('div', 'musicbee-cover');
      const artwork = node('img');
      artwork.alt = '';
      artwork.hidden = true;
      cover.append(artwork);
      const title = node('strong', 'musicbee-title', 'No track reported');
      const artist = node('span', 'musicbee-artist');
      const album = node('span', 'musicbee-album');
      const details = node('div', 'musicbee-details');
      const transport = node('div', 'musicbee-transport');
      transport.append(...controls);
      details.append(title, artist, album, transport);
      panel.append(cover, details);
      root.append(panel, status);
      let reading = false;
      let currentTrack = null;
      let currentWindowTrack = '';
      let currentLookupKey = '';
      let jellyfinFallback = null;
      let lastJellyfinLookup = 0;
      const normalized = (value) => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const paintTrack = () => {
        const track = currentTrack;
        const fallback = jellyfinFallback || {};
        const fullTitle = track?.title || currentWindowTrack || (track?.connected ? 'MusicBee is open' : 'Open MusicBee');
        const shownArtist = track?.artist || fallback.artist || '';
        const artistTrack = String(fullTitle).match(/^(.{1,180}?)\s+[–—-]\s+(.{1,180})$/u);
        title.textContent = artistTrack && shownArtist && normalized(artistTrack[1]) === normalized(shownArtist)
          ? artistTrack[2].trim() : fullTitle;
        artist.textContent = shownArtist || (track?.connected ? 'Enable MusicBee’s Windows media integration for track details.' : '');
        album.textContent = track?.album || fallback.album || '';
        artist.hidden = !artist.textContent;
        album.hidden = !album.textContent;
        const coverSource = track?.artwork || fallback.artwork;
        cover.classList.toggle('has-artwork', Boolean(coverSource));
        artwork.hidden = !coverSource;
        if (coverSource && artwork.getAttribute('src') !== coverSource) artwork.src = coverSource;
        else if (!coverSource) artwork.removeAttribute('src');
        controls[1].textContent = track?.playing ? '⏸' : '▶';
      };
      const lookupJellyfinTrack = (track, windowTrack) => {
        if (!api?.fetchWidget) return;
        const titleValue = track?.title || windowTrack;
        if (!titleValue || (track?.artist && track?.album && track?.artwork)) return;
        const key = [titleValue, track?.artist, track?.album].map(normalized).join('|');
        if (key !== currentLookupKey) {
          currentLookupKey = key;
          jellyfinFallback = null;
          lastJellyfinLookup = 0;
        }
        if (Date.now() - lastJellyfinLookup < 10 * 60 * 1000) return;
        lastJellyfinLookup = Date.now();
        void api.fetchWidget('jellyfinMusicTrack', {
          title: titleValue,
          artist: track?.artist || '',
          album: track?.album || '',
        }).then((result) => {
          if (currentLookupKey !== key || !result || result.localServiceError) return;
          jellyfinFallback = result;
          paintTrack();
        }).catch(() => {});
      };
      async function refreshTrack() {
        if (reading || !api?.musicBeeNowPlaying || !context.isWidgetViewed?.(root)) return;
        reading = true;
        try {
          const track = await api.musicBeeNowPlaying();
          const windowTrack = track?.windowTitle?.match(/^(.+?)\s+[-–—]\s+MusicBee$/i)?.[1];
          currentTrack = track;
          currentWindowTrack = windowTrack || '';
          const key = [track?.title || windowTrack, track?.artist, track?.album].map(normalized).join('|');
          if (key !== currentLookupKey) {
            currentLookupKey = key;
            jellyfinFallback = null;
            lastJellyfinLookup = 0;
          }
          paintTrack();
          lookupJellyfinTrack(track, windowTrack);
        } catch {
          title.textContent = 'Now playing unavailable';
        } finally {
          reading = false;
        }
      }
      const timer = setInterval(() => {
        if (!root.isConnected) clearInterval(timer);
        else void refreshTrack();
      }, 5000);
      requestAnimationFrame(() => { if (root.isConnected) void refreshTrack(); });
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

    root.append(
      anchor('PlayStation Store', 'https://store.playstation.com/'),
      anchor('PlayStation Network status', 'https://status.playstation.com/'),
      anchor('PlayStation account', 'https://www.playstation.com/en-us/playstation-network/'),
    );
  }

  return { registry, render };
})();
