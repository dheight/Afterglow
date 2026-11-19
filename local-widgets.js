'use strict';

window.AfterglowLocalWidgets = (() => {
  const services = {
    radarr: ['Radarr', '▣', 'Movies'],
    sonarr: ['Sonarr', '◫', 'TV shows'],
    lidarr: ['Lidarr', '♫', 'Artists'],
    immich: ['Immich', '◈', 'Photo and video library'],
    jellyfin: ['Jellyfin', '▶', 'Media library and active streams'],
    pihole: ['Pi-hole', '⛨', 'DNS queries and blocked traffic'],
    nzbget: ['NZBGet', '↓', 'Usenet downloads'],
  };
  const arr = new Set(['radarr', 'sonarr', 'lidarr']);
  const registry = Object.fromEntries(Object.entries(services).map(([id, [title, icon, caption]]) =>
    [id, { title, icon, caption, width: 384, height: 320, category: 'Local services' }]));
  registry.network = { title: 'Network', icon: '⌘', caption: 'Nearby devices and pinned service reachability', width: 395, height: 328, category: 'Local services' };
  registry.homeassistant = { title: 'Home Assistant', icon: '⌂', caption: 'Smart-home controls, favorites, and sensors', width: 468, height: 378, category: 'Smart home' };

  registry.lifx = { title: 'LIFX Lights', icon: '✺', caption: 'Discover and control LIFX bulbs on your LAN', width: 400, height: 345, category: 'Smart home' };

  registry.wled = { title: 'WLED', icon: '◉', caption: 'Power, brightness and color for a WLED controller', width: 355, height: 249, category: 'Smart home' };
  registry.shelly = { title: 'Shelly Switch', icon: '⏻', caption: 'Relay control and energy from Shelly Gen2 or Plus', width: 355, height: 270, category: 'Smart home' };

  if (window.AfterglowZwave) registry.zwave = window.AfterglowZwave.definition;

  function errorText(error) {
    return String(error?.message || 'Request failed.').replace(/^Error invoking remote method .*?: Error: /, '');
  }

  function editTools(node, button) {
    const action = (label, handler, className) => {
      const item = button(label, className);
      item.addEventListener('click', handler);
      return item;
    };
    const input = (label, options = {}) => {
      const item = node('input');
      Object.assign(item, options);
      item.setAttribute('aria-label', label);
      return item;
    };
    return { action, input };
  }

  function mountConnections(target, { node, button, api }, selected) {
    target.replaceChildren();
    const { action, input } = editTools(node, button);
    const status = node('div', 'connection-status');
    status.setAttribute('role', 'status');
    const haForm = node('form', 'connection-fields');
    const url = input('Home Assistant URL', { id: 'ha-url', type: 'url', placeholder: 'http://homeassistant.local:8123', required: true });
    const token = input('Home Assistant long-lived access token', { id: 'ha-token', type: 'password', placeholder: 'Long-lived access token', autocomplete: 'off' });
    const save = node('button', '', 'Save Home Assistant');
    save.id = 'ha-save';
    save.type = 'submit';
    const update = (config) => {
      url.value = config.url || '';
      token.placeholder = config.configured ? 'Token configured' : 'Long-lived access token';
      status.textContent = config.configured
        ? config.persistent ? 'Home Assistant token saved' : 'Home Assistant token available for this session'
        : '';
    };
    const connect = async (clear = false) => {
      save.disabled = true;
      try {
        if (!api?.setHomeAssistantConfig) throw new Error('Connections require the desktop app.');
        const result = await api.setHomeAssistantConfig({ url: url.value.trim(), ...(clear || token.value ? { token: clear ? '' : token.value.trim() } : {}) });
        token.value = '';
        update(result);
        window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: 'homeassistant' }));
      } catch (error) {
        status.textContent = errorText(error);
      } finally {
        save.disabled = false;
      }
    };
    haForm.append(url, token, save, action('Clear token', () => connect(true)));
    haForm.addEventListener('submit', (event) => { event.preventDefault(); void connect(); });
    const section = (id, name) => {
      const details = node('details', 'service-settings');
      details.dataset.service = id;
      details.open = selected === id;
      details.append(node('summary', '', name));
      target.append(details);
      return details;
    };
    const home = section('homeassistant', 'Home Assistant');
    home.append(node('p', 'local-summary', 'Optional connection to an existing Home Assistant server.'), haForm, status);
    const localConfig = api?.getLocalServicesConfig?.();
    for (const [type, [name]] of Object.entries(services)) {
      const details = section(type, name);
      const form = node('form', 'connection-fields');
      const port = input('Service port', { type: 'number', min: '1', max: '65535', required: true });
      const address = input('Jellyfin server address', { required: true, placeholder: '192.168.1.10' });
      const username = input('NZBGet username', { placeholder: 'Username', autocomplete: 'off' });
      const credential = input('Service credential', { type: 'password', autocomplete: 'off' });
      const message = node('div', 'connection-status');
      message.setAttribute('role', 'status');
      const submit = node('button', '', 'Save connection');
      submit.type = 'submit';
      const update = (value) => {
        if (!value) return;
        port.value = value.port;
        address.value = value.address;
        username.value = value.username || '';
        const kind = type === 'pihole' ? 'App password or API token' : type === 'nzbget' ? 'Password' : 'API key';
        credential.placeholder = value.configured ? kind + ' configured' : kind;
        message.textContent = value.address + (value.configured ? value.persistent ? ' · Credential saved' : ' · Session credential' : '');
      };
      const saveConfig = async (clear = false) => {
        submit.disabled = true;
        try {
          const result = await api.setLocalServiceConfig({
            id: type, port: +port.value, ...(type === 'nzbget' && { username: username.value.trim() }),
            ...(type === 'jellyfin' && { address: address.value.trim() }),
            ...(clear || credential.value ? { secret: clear ? '' : credential.value.trim() } : {}),
          });
          credential.value = '';
          update(result[type] || result);
          window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: type }));
        } catch (error) {
          message.textContent = errorText(error);
        } finally { submit.disabled = false; }
      };
      if (type === 'jellyfin') form.append(inputLabel('Server address', address));
      form.append(inputLabel('Port', port));
      if (type === 'nzbget') form.append(inputLabel('Username', username));
      form.append(inputLabel(type === 'pihole' ? 'Credential' : type === 'nzbget' ? 'Password' : 'API key', credential));
      const actions = node('div', 'local-tools');
      actions.append(submit, action('Clear credential', () => saveConfig(true)));
      form.append(actions, message);
      form.addEventListener('submit', (event) => { event.preventDefault(); void saveConfig(); });
      details.append(form);
      void localConfig?.then((all) => update(all[type]), (error) => { message.textContent = errorText(error); });
    }
    const lanConfig = api?.getLanControlConfig?.();
    for (const [type, title] of [['wled', 'WLED'], ['shelly', 'Shelly Gen2 / Plus']]) {
      const details = section(type, title);
      const form = node('form', 'connection-fields');
      const address = input(title + ' IPv4 address', { placeholder: '10.0.0.x', required: true });
      const port = input(title + ' port', { type: 'number', min: '1', max: '65535', value: 80, required: true });
      const save = node('button', '', 'Save address');
      save.type = 'submit';
      const message = node('div', 'connection-status');
      message.setAttribute('role', 'status');
      form.append(inputLabel('Private IPv4 address', address), inputLabel('Port', port), save, message);
      details.append(form);
      const update = (config) => {
        if (!config) return;
        address.value = config.address || '';
        port.value = config.port || 80;
      };
      void lanConfig?.then((all) => update(all[type]), (error) => { message.textContent = errorText(error); });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          update(await api.setLanControlConfig({ id: type, address: address.value.trim(), port: +port.value }));
          message.textContent = 'Address saved.';
          window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: type }));
        } catch (error) { message.textContent = errorText(error); }
        finally { save.disabled = false; }
      });
    }
    const calendar = section('calendar', 'Google Calendar');
    const id = input('Desktop OAuth client ID', { placeholder: 'Desktop OAuth client ID' });
    const secret = input('Desktop OAuth client secret', { placeholder: 'Desktop OAuth client secret', type: 'password', autocomplete: 'off' });
    const calStatus = node('div', 'connection-status');
    const calFields = node('div', 'connection-fields');
    const calConnect = action('Sign in with Google', async () => {
      calConnect.disabled = true;
      calStatus.textContent = 'Finish signing in in your browser.';
      try {
        await api.connectCalendar({ clientId: id.value.trim(), clientSecret: secret.value.trim() });
        id.value = secret.value = '';
        await calendarStatus();
        window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: 'calendar' }));
      } catch (error) { calStatus.textContent = errorText(error); }
      finally { calConnect.disabled = false; }
    });
    const calDisconnect = action('Disconnect Google Calendar', async () => {
      try {
        await api.disconnectCalendar();
        await calendarStatus();
        window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: 'calendar' }));
      } catch (error) { calStatus.textContent = errorText(error); }
    });
    async function calendarStatus() {
      const info = await api?.getCalendarStatus?.();
      calFields.hidden = Boolean(info?.connected);
      calDisconnect.hidden = !info?.connected;
      calStatus.textContent = info?.connected ? 'Connected to Google Calendar' : '';
    }
    calDisconnect.hidden = true;
    calFields.append(id, secret, calConnect);
    calendar.append(calFields, calDisconnect, calStatus);
    void calendarStatus().catch((error) => { calStatus.textContent = errorText(error); });
    window.AfterglowZwave?.mount(target, { node, button, api }, selected);

    function inputLabel(label, control) {
      const wrap = node('label', '', label);
      wrap.append(control);
      return wrap;
    }
    if (api?.getHomeAssistantConfig) void api.getHomeAssistantConfig().then(update, (error) => { status.textContent = errorText(error); });
  }

  function render(content, widget, { node, button, api, save, openConnections }) {
    if (widget.type === 'zwave') {
      window.AfterglowZwave.render(content, { node, button, api, openConnections });
      return;
    }
    const root = node('div', 'local-widget');
    content.append(root);
    const { action, input } = editTools(node, button);
    const status = node('div', 'connection-status');
    status.setAttribute('role', 'status');
    let interval;
    let busy = false;
    let repeat = false;
    let repeatOptions;
    const sync = async (type, refresh, options) => {
      if (busy) {
        repeat = true;
        if (options?.refresh) repeatOptions = options;
        return;
      }
      busy = true;
      try {
        if (!api?.fetchWidget) throw new Error('This widget requires the desktop app.');
        const payload = await api.fetchWidget(type, options);
        refresh(payload);
        status.textContent = '';
      } catch (error) {
        status.textContent = errorText(error);
      } finally {
        busy = false;
        if (repeat && root.isConnected) {
          repeat = false;
          const options = repeatOptions;
          repeatOptions = undefined;
          void sync(type, refresh, options);
        }
      }
    };
    const start = (type, refresh, intervalMs) => {
      const load = (options) => sync(type, refresh, options);
      const update = (event) => { if (event.detail === type) void load(); };
      window.addEventListener('afterglow-connection', update);
      interval = setInterval(() => {
        if (!root.isConnected) {
          clearInterval(interval);
          window.removeEventListener('afterglow-connection', update);
        } else if (!document.hidden && !root.closest('.widget')?.hidden) void load();
      }, intervalMs);
      void load();
      return load;
    };
    const state = widget.extra ??= {};
    const type = widget.type;
    const format = new Intl.NumberFormat();
    const numeric = (value) => Number.isFinite(value) ? format.format(value) : '—';
    const line = (name, value) => {
      const row = node('div', 'local-readout');
      row.append(node('span', '', name), node('strong', '', value));
      return row;
    };

    if (type === 'wled' || type === 'shelly') {
      const values = node('div', 'network-data');
      const tools = node('div', 'local-tools');
      tools.append(action('Refresh', () => load({ refresh: true })), action('Connection settings', () => openConnections?.(type)));
      root.append(tools, status, values);
      const wled = type === 'wled';
      async function send(control, patch) {
        control.disabled = true;
        try {
          paint(await api.setLanControl({ id: type, ...patch }), true);
          status.textContent = '';
        } catch (error) { status.textContent = errorText(error); }
        finally { control.disabled = false; }
      }
      function paint(device, force = false) {
        if (!force && values.contains(document.activeElement) && ['range', 'color'].includes(document.activeElement.type)) return;
        const section = node('section', 'lifx-device');
        const header = node('div', 'ha-device-header');
        const power = action(device.power ? 'Turn off' : 'Turn on', () => send(power, { power: !device.power }));
        power.setAttribute('aria-pressed', String(Boolean(device.power)));
        header.append(node('strong', '', device.label || (wled ? 'WLED' : 'Shelly')), power);
        section.append(header);
        if (wled) {
          const brightness = input('WLED brightness', { type: 'range', min: 0, max: 100, value: Math.round(device.brightness ?? 100) });
          brightness.addEventListener('change', () => void send(brightness, { brightness: +brightness.value }));
          const color = input('WLED color', { type: 'color', value: device.color || '#ffffff' });
          color.addEventListener('change', () => void send(color, { color: color.value }));
          const brightnessRow = node('label', 'lifx-range');
          const output = node('output', '', brightness.value + '%');
          brightness.addEventListener('input', () => { output.textContent = brightness.value + '%'; });
          brightnessRow.append(node('span', '', 'Brightness'), brightness, output);
          section.append(brightnessRow, color);
        } else {
          const value = (metric, unit) => Number.isFinite(metric) ? numeric(metric) + ' ' + unit : '—';
          section.append(line('Power', value(device.watts, 'W')), line('Voltage', value(device.voltage, 'V')),
            line('Current', value(device.amperes, 'A')), line('Energy', value(device.energyWh, 'Wh')));
        }
        values.replaceChildren(section);
      }
      const load = start(type, paint, 15000);
      return;
    }

    if (type === 'lifx') {
      const list = node('div', 'lifx-list');
      const refresh = action('Find lights', () => load({ refresh: true }));
      const layoutControls = node('div', 'local-tools');
      const density = input('LIFX minimum card width', { type:'range', min:135, max:280, value:state.lifxCardWidth || 195 });
      const densityLabel = node('label','lifx-density','Card width');
      densityLabel.append(density);
      const applyDensity = () => list.style.setProperty('--lifx-card-width', density.value + 'px');
      density.addEventListener('input', applyDensity);
      density.addEventListener('change', () => { state.lifxCardWidth = +density.value; save(); });
      applyDensity();
      layoutControls.append(refresh, densityLabel);
      let currentLights = [];
      let draggedLight;
      let roomFixtureIds = new Set();
      function drawLights() {
        const order = Array.isArray(state.lifxOrder) ? state.lifxOrder : [];
        const rank = (light) => { const index = order.indexOf(light.id); return index < 0 ? Infinity : index; };
        const sorted = [...currentLights].sort((a,b) => rank(a) - rank(b));
        list.replaceChildren(...(sorted.length ? sorted.map(controls)
          : [node('p', 'local-summary', 'No LIFX lights found. Connect this PC and the lights to the same network, then select Find lights.')]));
      }
      function updateWheelLocks() {
        for (const item of list.querySelectorAll('[data-light-id]')) {
          const wheel = item.querySelector('.lifx-color-wheel');
          const note = item.querySelector('.lifx-room-wheel-lock');
          const locked = roomFixtureIds.has(item.dataset.lightId);
          if (!wheel || !note) continue;
          wheel.inert = locked;
          wheel.setAttribute('aria-disabled', String(locked));
          wheel.classList.toggle('lifx-wheel-room-locked', locked);
          wheel.title = locked ? 'Room Studio is controlling this light. Stop its active effect to use this color wheel.' : '';
          note.hidden = !locked;
        }
      }
      function moveLight(source, target) {
        const ids = [...list.querySelectorAll('[data-light-id]')].map(item => item.dataset.lightId);
        const from = ids.indexOf(source), to = ids.indexOf(target);
        if (from < 0 || to < 0 || from === to) return;
        ids.splice(to, 0, ids.splice(from, 1)[0]);
        const prior = Array.isArray(state.lifxOrder) ? state.lifxOrder : [];
        state.lifxOrder = [...ids, ...prior.filter(id => !ids.includes(id))];
        save();
      }
      const controls = (light) => {
        const item = node('section', 'lifx-device');
        item.dataset.lightId = light.id;
        const grip = button('⠿', 'lifx-card-grip');
        grip.draggable = true;
        grip.setAttribute('aria-label', 'Move ' + light.label);
        grip.title = 'Drag to reorder, or use arrow keys';
        grip.addEventListener('dragstart', (event) => {
          draggedLight = light.id;
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', light.id);
        });
        grip.addEventListener('dragend', () => { draggedLight = undefined; });
        item.addEventListener('dragover', (event) => {
          if (draggedLight && draggedLight !== light.id) event.preventDefault();
        });
        item.addEventListener('drop', (event) => {
          if (!draggedLight) return;
          event.preventDefault();
          moveLight(draggedLight, light.id);
          draggedLight = undefined;
          drawLights();
        });
        grip.addEventListener('keydown', (event) => {
          const delta = {ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
          if (!delta) return;
          event.preventDefault();
          const next = (delta < 0 ? item.previousElementSibling : item.nextElementSibling)?.dataset.lightId;
          if (next) {
            moveLight(light.id, next);
            drawLights();
            [...list.children].find(child => child.dataset.lightId === light.id)?.querySelector('.lifx-card-grip')?.focus();
          }
        });
        const header = node('div', 'ha-device-header');
        const switchedOn = Boolean(light.power);
        const power = action(switchedOn ? 'Turn off' : 'Turn on', async () => change(power, { power: !switchedOn }));
        power.setAttribute('aria-pressed', String(switchedOn));
        header.append(grip, node('strong', '', light.label || 'LIFX light'), power);
        item.append(header);
        const range = (label, min, max, value, suffix) => {
          const field = input(label + ' for ' + light.label, { type: 'range', min, max, value });
          const row = node('label', 'lifx-range');
          const metric = node('output', '', field.value + suffix);
          field.addEventListener('input', () => { metric.textContent = field.value + suffix; });
          row.append(node('span', '', label), field, metric);
          item.append(row);
          return field;
        };
        const brightness = range('Brightness', 0, 100, Math.round(light.brightness ?? 100), '%');
        const wheel = node('div', 'lifx-color-wheel');
        wheel.tabIndex = 0;
        wheel.setAttribute('role', 'slider');
        wheel.setAttribute('aria-label', 'Hue for ' + light.label);
        wheel.setAttribute('aria-valuemin', '0');
        wheel.setAttribute('aria-valuemax', '359');
        const mark = node('span', 'lifx-wheel-marker');
        wheel.append(mark);
        item.append(wheel);
        const roomLock = node('div', 'widget-caption lifx-room-wheel-lock');
        roomLock.hidden = true;
        roomLock.textContent = 'Room Studio is controlling this light. Stop its active effect to use this color wheel.';
        item.append(roomLock);
        const temperature = range('White temperature', 2500, 9000, Math.round(light.kelvin ?? 3500), ' K');
        let hue = Math.round(light.hue ?? 0) % 360;
        let saturation = Math.round(light.saturation ?? 0);
        const draw = () => {
          const angle = hue * Math.PI / 180;
          mark.style.left = 50 + Math.sin(angle) * saturation * .46 + '%';
          mark.style.top = 50 - Math.cos(angle) * saturation * .46 + '%';
          mark.style.background = `hsl(${hue} ${saturation}% 55%)`;
          wheel.setAttribute('aria-valuenow', String(hue));
          wheel.setAttribute('aria-valuetext', hue + ' degrees, ' + saturation + '% saturation');
        };
        const position = (event) => {
          const box = wheel.getBoundingClientRect();
          const x = event.clientX - box.left - box.width / 2;
          const y = event.clientY - box.top - box.height / 2;
          hue = (Math.round(Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360;
          saturation = Math.min(100, Math.round(200 * Math.hypot(x, y) / box.width));
          draw();
        };
        let activePointer;
        let pendingPreview;
        let previewTimer;
        let previewBusy = false;
        let lastPreviewAt = -Infinity;
        let flushPreview = false;
        const previewInterval = 40;
        const lockWheel = (message = 'Room Studio is controlling this light. Stop its active effect to use this color wheel.') => {
          roomFixtureIds.add(light.id);
          clearTimeout(previewTimer);
          previewTimer = undefined;
          pendingPreview = undefined;
          flushPreview = false;
          wheel.inert = true;
          wheel.setAttribute('aria-disabled', 'true');
          wheel.title = message;
          roomLock.textContent = message;
          roomLock.hidden = false;
          wheel.classList.add('lifx-wheel-room-locked');
        };
        if (roomFixtureIds.has(light.id)) lockWheel();
        const sendPreview = async () => {
          clearTimeout(previewTimer);
          previewTimer = undefined;
          if (previewBusy || !pendingPreview || wheel.inert) return;
          const update = pendingPreview;
          pendingPreview = undefined;
          previewBusy = true;
          flushPreview = false;
          lastPreviewAt = performance.now();
          try {
            const result = await api.previewLifxColor(update);
            if (result?.blocked) lockWheel(result.message);
            else if (result === false) status.textContent = (light.label || 'LIFX light') + ' is off. Turn it on before changing its color.';
          } catch (error) { status.textContent = errorText(error); }
          finally {
            previewBusy = false;
            if (pendingPreview && !wheel.inert) {
              const delay = flushPreview ? 0 : Math.max(0, previewInterval - (performance.now() - lastPreviewAt));
              previewTimer = setTimeout(() => void sendPreview(), delay);
            }
          }
        };
        const queuePreview = (flush = false) => {
          if (wheel.inert || !api?.previewLifxColor) return;
          pendingPreview = { id: light.id, color: { hue, saturation, kelvin: +temperature.value } };
          if (flush) {
            clearTimeout(previewTimer);
            previewTimer = undefined;
            flushPreview = true;
            void sendPreview();
          } else if (previewTimer === undefined && !previewBusy) {
            const delay = Math.max(0, previewInterval - (performance.now() - lastPreviewAt));
            previewTimer = setTimeout(() => void sendPreview(), delay);
          }
        };
        const setColor = (control) => change(control, { color: { hue, saturation, kelvin: +temperature.value } });
        wheel.addEventListener('pointerdown', (event) => {
          if (event.button !== 0 || wheel.inert) return;
          event.preventDefault();
          activePointer = event.pointerId;
          wheel.setPointerCapture(event.pointerId);
          position(event);
          queuePreview();
        });
        wheel.addEventListener('pointermove', (event) => {
          if (activePointer !== event.pointerId) return;
          position(event);
          queuePreview();
        });
        const finishPreview = (event, updatePosition) => {
          if (activePointer !== event.pointerId) return;
          if (updatePosition) {
            position(event);
            queuePreview();
          }
          activePointer = undefined;
          if (wheel.hasPointerCapture(event.pointerId)) wheel.releasePointerCapture(event.pointerId);
          queuePreview(true);
        };
        wheel.addEventListener('pointerup', (event) => finishPreview(event, true));
        wheel.addEventListener('pointercancel', (event) => finishPreview(event, false));
        wheel.addEventListener('lostpointercapture', (event) => finishPreview(event, false));
        wheel.addEventListener('keydown', (event) => {
          const direction = {ArrowLeft:-1, ArrowRight:1, ArrowDown:-1, ArrowUp:1}[event.key];
          if (!direction || wheel.inert) return;
          event.preventDefault();
          if (event.shiftKey) saturation = Math.max(0, Math.min(100, saturation + direction * 5));
          else {
            hue = (hue + direction * 5 + 360) % 360;
            if (!saturation) saturation = 100;
          }
          draw();
          void setColor(wheel);
        });
        draw();
        brightness.addEventListener('change', () => change(brightness, { brightness: +brightness.value }));
        temperature.addEventListener('change', () => setColor(temperature));
        async function change(control, patch) {
          control.inert = true;
          try {
            await api.setLifxLight({ id: light.id, ...patch });
            await load();
          } catch (error) { status.textContent = errorText(error); }
          finally { control.inert = false; }
        }
        return item;
      };
      root.append(layoutControls, status, list);
      status.textContent = 'Looking for lights on your local network…';
      const load = start(type, (result) => {
        roomFixtureIds = new Set(Array.isArray(result.roomFixtureIds) ? result.roomFixtureIds : []);
        if (list.contains(document.activeElement) && document.activeElement.type === 'range') {
          updateWheelLocks();
          return;
        }
        currentLights = result.lights || [];
        if (!draggedLight) drawLights();
      }, 20000);
      return;
    }

    if (type === 'homeassistant') {
      let entities = [];
      let priorState;
      let view = 'All';
      const favorites = new Set(Array.isArray(state.haFavorites) ? state.haFavorites : []);
      const search = input('Find Home Assistant entities', { type: 'search', placeholder: 'Find an entity' });
      const tools = node('div', 'local-tools');
      const list = node('div', 'ha-grid');
      const summary = node('div', 'local-summary');
      const filterButtons = ['All', 'Favorites', 'Controls', 'Sensors'].map((filter) => action(filter, () => {
        view = filter;
        draw();
      }));
      const matches = (entity) => {
        if (view === 'Favorites' && !favorites.has(entity.id)) return false;
        if (view === 'Controls' && !entity.control && !entity.id.startsWith('light.')) return false;
        if (view === 'Sensors' && !/^(sensor|binary_sensor)\./.test(entity.id)) return false;
        const term = search.value.trim().toLowerCase();
        return !term || [entity.id, entity.name, entity.deviceClass, entity.state].some((value) => value?.toLowerCase().includes(term));
      };
      const send = async (handler, payload, element) => {
        element.disabled = true;
        try {
          await handler(payload);
          await load();
        } catch (error) {
          status.textContent = errorText(error);
        } finally {
          element.disabled = false;
        }
      };
      function draw() {
        filterButtons.forEach((item) => item.setAttribute('aria-pressed', String(item.textContent === view)));
        const visible = entities.filter(matches);
        summary.textContent = entities.length ? `${visible.length} of ${entities.length} entities · ${entities.filter((entity) => entity.state === 'on' && (entity.control === 'toggle' || entity.id.startsWith('light.'))).length} on` : '';
        list.replaceChildren();
        for (const entity of visible.slice(0, 60)) {
          const domain = entity.domain || entity.id.split('.')[0];
          const item = node('article', 'ha-device');
          item.dataset.entityId = entity.id;
          item.dataset.domain = domain;
          item.dataset.state = entity.state;
          const top = node('div', 'ha-device-header');
          const pin = action(favorites.has(entity.id) ? '★' : '☆', () => {
            if (!favorites.delete(entity.id)) favorites.add(entity.id);
            state.haFavorites = [...favorites];
            save();
            draw();
          }, 'ha-pin');
          pin.setAttribute('aria-label', 'Favorite ' + entity.name);
          pin.setAttribute('aria-pressed', String(favorites.has(entity.id)));
          top.append(node('strong', '', entity.name), pin);
          const label = entity.detail ? entity.state + ' · ' + entity.detail : [entity.state, entity.unit].filter(Boolean).join(' ');
          item.append(top, node('div', 'ha-state', label));
          const controls = node('div', 'ha-controls');
          const on = entity.state === 'on';
          const available = entity.state !== 'unavailable';
          if (entity.control === 'toggle' || domain === 'light' || entity.control === 'scene') {
            const scene = entity.control === 'scene';
            const handler = domain === 'light' ? api?.setHomeAssistantLight : api?.setHomeAssistantEntity;
            const toggle = action(scene ? 'Activate scene' : on ? 'Turn off' : 'Turn on', () =>
              send(handler, { entityId: entity.id, on: scene || !on }, toggle), 'ha-toggle');
            toggle.disabled = !handler || !available;
            if (!scene) toggle.setAttribute('aria-pressed', String(on));
            controls.append(toggle);
          }
          if (domain === 'light' && entity.supportsBrightness) {
            const brightness = input('Brightness for ' + entity.name, {
              type: 'range', min: '1', max: '100', value: entity.brightness || 100, className: 'ha-brightness',
            });
            brightness.disabled = !api?.setHomeAssistantLight || !available;
            brightness.addEventListener('change', () => send(api.setHomeAssistantLight, {
              entityId: entity.id, on: true, brightness: +brightness.value,
            }, brightness));
            controls.append(brightness);
          }
          if (domain === 'light' && entity.supportsColor) {
            const color = input('Color for ' + entity.name, { type: 'color', value: entity.color || '#ffffff', className: 'ha-color' });
            color.disabled = !api?.setHomeAssistantLight || !available;
            color.addEventListener('change', () => send(api.setHomeAssistantLight, { entityId: entity.id, on: true, color: color.value }, color));
            controls.append(color);
          }
          if (domain === 'light' && entity.effects?.length) {
            const effects = node('select', 'ha-effect');
            effects.setAttribute('aria-label', 'Effect for ' + entity.name);
            const placeholder = node('option', '', 'Choose light effect');
            placeholder.value = '';
            effects.append(placeholder);
            for (const name of entity.effects) {
              const option = node('option', '', name);
              option.value = name;
              effects.append(option);
            }
            effects.value = entity.effects.includes(entity.effect) ? entity.effect : '';
            effects.disabled = !api?.setHomeAssistantLight || !available;
            effects.addEventListener('change', () => {
              if (effects.value) void send(api.setHomeAssistantLight, {
                entityId: entity.id, on: true, effect: effects.value,
              }, effects);
            });
            controls.append(effects);
          }
          if (controls.childElementCount) item.append(controls);
          list.append(item);
        }
        if (visible.length > 60) list.append(node('p', 'local-summary', 'Search to narrow the results.'));
        if (!visible.length && entities.length) list.append(node('p', 'local-summary', 'No matching entities.'));
      }
      search.addEventListener('input', draw);
      tools.append(search, action('Refresh', () => load()));
      const filters = node('div', 'ha-filters');
      filters.append(...filterButtons);
      tools.append(action('Connection settings', () => openConnections?.(type)));
      root.append(tools, filters, summary, status, list);
      const load = start(type, (payload) => {
        const next = [...(payload.entities || payload.lights || [])].sort((a, b) => a.name.localeCompare(b.name));
        const signature = JSON.stringify(next);
        if (signature === priorState) return;
        if (list.contains(document.activeElement) && ['range', 'color'].includes(document.activeElement.type)) return;
        priorState = signature;
        entities = next;
        draw();
      }, 6000);
      return;
    }

    if (type === 'network') {
      const data = node('div', 'network-data');
      let devices = [];
      const known = new Map(Array.isArray(state.networkSeen) ? state.networkSeen : []);
      const pinForm = node('form', 'connection-fields');
      const name = input('Device name', { placeholder: 'Device name', required: true, maxLength: 60 });
      const address = input('Private IPv4 address', { placeholder: '10.0.0.x', required: true });
      const port = input('TCP port', { type: 'number', min: '1', max: '65535', placeholder: 'TCP port', required: true });
      const submit = node('button', '', 'Pin device');
      submit.type = 'submit';
      pinForm.append(name, address, port, submit);
      const set = async (next) => {
        try {
          await api.setNetworkDevices(next.map(({ name, address, port }) => ({ name, address, port })));
          await load();
          return true;
        } catch (error) {
          status.textContent = errorText(error);
          return false;
        }
      };
      pinForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (await set([...devices, { name: name.value.trim(), address: address.value.trim(), port: +port.value }])) pinForm.reset();
      });
      root.append(action('Refresh devices', () => load({ refresh: true })), data, pinForm, status);
      const load = start(type, (payload) => {
        devices = payload.devices || [];
        const neighbors = new Map();
        const now = Date.now();
        let discovered = false;
        for (const device of payload.neighbors || []) {
          const key = device.mac || device.address;
          const observed = neighbors.get(key) || { addresses: new Set(), states: new Set(), mac: device.mac };
          observed.addresses.add(device.address);
          observed.states.add(device.state);
          observed.name ||= device.name || devices.find((pin) => pin.address === device.address)?.name;
          if (!known.has(key)) {
            known.set(key, now);
            discovered = true;
          }
          observed.isNew = now - known.get(key) < 120000;
          neighbors.set(key, observed);
        }
        if (discovered) {
          state.networkSeen = [...known].slice(-256);
          save();
        }
        const section = node('section', 'network-neighbors');
        section.append(node('h3', '', 'Discovered devices'), node('p', 'local-summary', neighbors.size
          ? neighbors.size + ' seen by this PC · includes cached entries'
          : 'No nearby devices have been observed yet.'));
        for (const { addresses, states, mac, name, isNew } of [...neighbors.values()].sort((a,b) => Number(b.isNew) - Number(a.isNew))) {
          const ordered = [...addresses].sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')));
          const row = line(name || ordered[0], states.has('reachable') ? 'Reachable' : 'Observed');
          if (isNew) {
            row.classList.add('new-neighbor');
            row.firstElementChild.append(node('span', 'neighbor-badge', 'New'));
          }
          const details = [name ? ordered[0] : '', mac, ...ordered.slice(1)].filter(Boolean);
          if (details.length) row.append(node('small', 'local-summary', details.join(' · ')));
          section.append(row);
        }
        data.replaceChildren(section);
        if (devices.length) data.append(node('h3', '', 'Pinned services'));
        for (const device of devices) {
          const item = line(device.name, device.reachable ? 'Reachable' : 'No TCP response');
          item.dataset.reachable = String(device.reachable);
          item.title = device.address + ':' + device.port;
          item.append(action('Unpin', () => set(devices.filter((entry) => entry !== device))));
          data.append(item);
        }
      }, 12000);
      return;
    }

    const info = node('div', 'service-info');
    const tools = node('div', 'local-tools');
    const handoff = { immich: 'Open Immich to upload', pihole: 'Manage domains in Pi-hole', nzbget: 'Open NZBGet to add' };
    tools.append(action('Refresh', () => load({ refresh: true })), action(handoff[type] || 'Open web app', async () => {
      try { await api.openLocalService(type); } catch (error) { status.textContent = errorText(error); }
    }));
    tools.append(action('Connection settings', () => openConnections?.(type)));
    root.append(tools, status, info);

    const mutationStatus = node('div', 'connection-status');
    mutationStatus.setAttribute('role', 'status');
    const mutate = async (control, run, success) => {
      control.disabled = true;
      mutationStatus.textContent = '';
      try {
        const result = await run();
        if (result.added || result.duplicate) {
          mutationStatus.textContent = result.duplicate ? 'This file is already in Immich.' : success;
          await load();
        }
      } catch (error) {
        mutationStatus.textContent = errorText(error);
      } finally {
        control.disabled = false;
      }
    };
    if (type === 'nzbget' || type === 'immich') {
      const downloader = type === 'nzbget';
      const addFile = action(downloader ? 'Add NZB file' : 'Upload file', () => mutate(addFile,
        () => downloader ? api.addNzbFile() : api.addImmichFile(),
        downloader ? 'NZB added to the queue.' : 'File uploaded to Immich.'));
      tools.append(addFile);
      root.insertBefore(mutationStatus, info);
    }
    if (type === 'pihole') {
      const details = node('details', 'service-add');
      const form = node('form', 'local-tools');
      const domain = input('Domain', { placeholder: 'example.com', required: true });
      const rule = node('select');
      rule.setAttribute('aria-label', 'Domain rule');
      for (const [value, label] of [['deny', 'Block exact domain'], ['allow', 'Allow exact domain']]) {
        const option = node('option', '', label);
        option.value = value;
        rule.append(option);
      }
      const addRule = node('button', '', 'Add rule');
      addRule.type = 'submit';
      form.append(domain, rule, addRule);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        void mutate(addRule, () => api.addPiHoleDomain({ type: rule.value, domain: domain.value.trim() }), 'Domain rule added.');
      });
      details.append(node('summary', '', 'Add a Pi-hole v6 domain rule'), form, mutationStatus);
      root.insertBefore(details, info);
    }

    if (arr.has(type)) {
      const add = node('details', 'service-add');
      const addLabel = { sonarr: 'Add a TV show', radarr: 'Add a movie', lidarr: 'Add an artist' };
      const form = node('form', 'local-tools');
      const term = input('Search catalog', { type: 'search', placeholder: 'Search catalog', minLength: 2, required: true });
      const searchButton = node('button', '', 'Search');
      searchButton.type = 'submit';
      const results = node('div', 'local-search-results');
      const addStatus = node('div', 'connection-status');
      form.append(term, searchButton);
      add.append(node('summary', '', addLabel[type]), form, results, addStatus);
      root.insertBefore(add, info);
      const select = (label, items, id, name) => {
        const control = node('select');
        control.setAttribute('aria-label', label);
        for (const item of items) {
          const option = node('option', '', item[name]);
          option.value = item[id];
          control.append(option);
        }
        return control;
      };
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        searchButton.disabled = true;
        results.replaceChildren();
        addStatus.textContent = 'Searching…';
        try {
          const result = await api.lookupLocalService({ id: type, term: term.value.trim() });
          if (!result.items.length) { addStatus.textContent = 'No matches.'; return; }
          if (!result.profiles.length || !result.folders.length) {
            addStatus.textContent = 'Set up a quality profile and root folder in the web app.';
            return;
          }
          addStatus.textContent = '';
          const choice = select('Catalog result', result.items.map((item) => ({ ...item, label: item.title + (item.year ? ' (' + item.year + ')' : '') })), 'key', 'label');
          const profile = select('Quality profile', result.profiles, 'id', 'name');
          const folder = select('Root folder', result.folders, 'path', 'path');
          const metadata = result.metadataProfiles?.length ? select('Metadata profile', result.metadataProfiles, 'id', 'name') : null;
          const confirm = action('Add to ' + services[type][0], async () => {
            confirm.disabled = true;
            try {
              await api.addLocalServiceItem({ id: type, key: choice.value, profileId: +profile.value, rootFolderPath: folder.value,
                ...(metadata && { metadataProfileId: +metadata.value }) });
              addStatus.textContent = 'Added to the library.';
              results.replaceChildren();
              await load();
            } catch (error) {
              addStatus.textContent = errorText(error);
            } finally {
              confirm.disabled = false;
            }
          });
          results.append(choice, profile, folder, ...(metadata ? [metadata] : []), confirm);
        } catch (error) {
          addStatus.textContent = errorText(error);
        } finally {
          searchButton.disabled = false;
        }
      });
    }

    const load = start(type, (data) => {
      info.replaceChildren();
      if (type === 'jellyfin') {
        info.append(line('Movies', numeric(data.movies)), line('Series', numeric(data.series)),
          line('Episodes', numeric(data.episodes)), node('strong', '', 'Active streams'));
        for (const stream of data.streams) {
          info.append(line(stream.title, [stream.paused ? 'Paused' : 'Playing', stream.device].filter(Boolean).join(' · ')));
        }
        if (!data.streams.length) info.append(node('p', 'local-summary', 'Nothing is playing.'));
        return;
      }
      if (type === 'immich') {
        info.append(line('Photos', numeric(data.photos)), line('Videos', numeric(data.videos)),
          line('Storage', Number.isFinite(data.usageBytes) ? (data.usageBytes / 1e9).toFixed(2) + ' GB' : '—'));
        return;
      }
      if (type === 'pihole') {
        info.append(line('DNS queries', numeric(data.queries)), line('Blocked', numeric(data.blocked)),
          line('Block rate', data.percent == null ? '—' : numeric(data.percent) + '%'), line('Active clients', numeric(data.clients)),
          line('Domains on blocklist', numeric(data.domains)));
        return;
      }
      const list = (title, items, artwork = true) => {
        const section = node('section', 'service-list');
        section.append(node('strong', '', title));
        for (const item of (items || []).slice(0, 8)) {
          const row = line(item.title, [item.status, item.percent == null ? '' : Math.round(item.percent) + '%'].filter(Boolean).join(' · '));
          if (artwork) {
            const cover = item.artwork ? node('img', 'service-artwork') : node('span', 'service-artwork service-artwork-fallback', services[type]?.[1] || '▣');
            cover.setAttribute('aria-hidden', 'true');
            if (item.artwork) {
              cover.src = item.artwork;
              cover.alt = '';
              cover.loading = 'lazy';
              cover.decoding = 'async';
            }
            row.prepend(cover);
            row.classList.add('service-media-readout');
          }
          if (item.date && Number.isFinite(Date.parse(item.date))) {
            const date = node('time', 'local-summary', new Date(item.date).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
            date.dateTime = item.date;
            row.append(date);
          }
          section.append(row);
        }
        if (!items?.length) section.append(node('span', 'local-summary', items === null ? 'Unavailable' : 'None'));
        info.append(section);
      };
      list('Queue' + (data.queued == null ? '' : ' · ' + numeric(data.queued)), data.queue);
      list('Recent downloads', data.recent);
      if (data.health?.length) list('Health', data.health.map(({ message, severity }) => ({ title: message, status: severity })), false);
    }, 12000);
  }

  return { registry, render, mountConnections };
})();
