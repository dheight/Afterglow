'use strict';

window.AfterglowExtras = (() => {
  const registry = {
    ...window.AfterglowPublicWidgets.registry,
    ...window.AfterglowMapFeeds.registry,
    ...window.AfterglowFinance.registry,
    ...window.AfterglowSteamWidgets.registry,
    ...window.AfterglowInternetRadio.registry,
    ...window.AfterglowPoliceScanner.registry,
    ...window.AfterglowRpgWidget.registry,
    ...window.AfterglowArcadeWidget.registry,
    ...window.AfterglowApartmentTopology.registry,
    space: window.AfterglowSpace.definition,
    airtraffic: window.AfterglowAirTraffic.definition,
    briefing: { title: 'Briefing', icon: '◈', caption: 'The next task, event, and local conditions', width: 336, height: 245 },
    focus: { title: 'Focus Timer', icon: '◎', caption: '25-minute focus and 5-minute breaks', width: 275, height: 245 },
    stopwatch: { title: 'Stopwatch', icon: '◴', caption: 'Time and record laps', width: 258, height: 190 },
    calendar: { title: 'Calendar', icon: '▦', caption: 'Month view and events saved on this device', width: 330, height: 465 },
    todo: { title: 'To-do', icon: '✓', caption: 'Keep a checklist on this layout', width: 290, height: 245 },
  };
  const pad = (number) => String(number).padStart(2, '0');
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

  function render(content, widget, context) {
    if (Object.hasOwn(window.AfterglowInternetRadio.registry, widget.type)) return window.AfterglowInternetRadio.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowPoliceScanner.registry, widget.type)) return window.AfterglowPoliceScanner.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowApartmentTopology.registry, widget.type)) return window.AfterglowApartmentTopology.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowRpgWidget.registry, widget.type)) return window.AfterglowRpgWidget.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowArcadeWidget.registry, widget.type)) return window.AfterglowArcadeWidget.render(content, widget, context);
    if (widget.type === 'airtraffic') return window.AfterglowAirTraffic.render(content, widget, context);
    if (widget.type === 'space') return window.AfterglowSpace.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowMapFeeds.registry, widget.type)) return window.AfterglowMapFeeds.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowFinance.registry, widget.type)) return window.AfterglowFinance.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowSteamWidgets.registry, widget.type)) return window.AfterglowSteamWidgets.render(content, widget, context);
    if (Object.hasOwn(window.AfterglowPublicWidgets.registry, widget.type)) {
      window.AfterglowPublicWidgets.render(content, widget, context);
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
          const allEvents = getLayoutWidgets().filter(entry => entry.type === 'calendar')
            .flatMap(entry => entry.extra?.localEvents ?? []);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const localTime = value => new Date(value + 'T00:00:00').getTime();
          const event = allEvents.filter(item => localTime(item.start) >= today.getTime())
            .sort((a, b) => localTime(a.start) - localTime(b.start))[0];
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
      const selectedSection = node('section', 'calendar-selected-events');
      const selectedHeading = node('strong', 'calendar-section-title');
      const selectedList = node('div', 'calendar-selected-list');
      selectedSection.append(selectedHeading, selectedList);
      const visibleEvents = Array.isArray(state.localEvents) ? state.localEvents : (state.localEvents = []);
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
          const remove = act('Remove', () => {
            visibleEvents.splice(visibleEvents.indexOf(event), 1);
            save();
            draw();
          });
          remove.setAttribute('aria-label', 'Remove ' + event.title);
          item.append(remove);
          selectedList.append(item);
        }
        if (!selected.length) selectedList.append(node('span', 'widget-caption', 'No events for this day.'));
      };
      const move = (delta) => {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
        selectedDay = dateKey(cursor.getFullYear(), cursor.getMonth(), 1);
        draw();
      };
      const header = row(act('‹', () => move(-1)), month, act('›', () => move(1)));
      header.classList.add('calendar-header');
      const form = node('form', 'extra-row calendar-local-form');
      const title = node('input');
      title.placeholder = 'Event title';
      title.setAttribute('aria-label', 'Event title');
      title.maxLength = 100;
      title.required = true;
      const add = button('Add event');
      add.type = 'submit';
      form.append(title, add);
      form.addEventListener('submit', event => {
        event.preventDefault();
        const value = title.value.trim();
        if (!value) return;
        visibleEvents.push({ title: value, start: selectedDay, allDay: true });
        title.value = '';
        save();
        draw();
      });
      root.append(header, grid, selectedSection, form);
      draw();
      return;
    }

  }

  return { registry, render };
})();
