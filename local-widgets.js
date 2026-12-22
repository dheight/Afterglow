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
  registry['reolink-camera'] = { title: 'Reolink Camera', icon: '◉', caption: 'Local Reolink snapshot preview', width: 520, height: 420, category: 'Smart home' };

  registry.lifx = { title: 'LIFX Lights', icon: '✺', caption: 'Discover and control LIFX and Govee LAN lights', width: 400, height: 345, category: 'Smart home' };
  registry.comics = { title: 'Comics', icon: '▤', caption: 'Browse and read comics from Jellyfin', width: 640, height: 520, category: 'Media' };
  const neonReadbackNote = "No live power readback is available; this state is Afterglow's local assumption or last accepted ChromaLink command. Needs Monster Smart Desktop and Razer Synapse with Chroma.";

  registry.wled = { title: 'WLED', icon: '◉', caption: 'Power, brightness and color for a WLED controller', width: 355, height: 249, category: 'Smart home' };
  registry.shelly = { title: 'Shelly Switch', icon: '⏻', caption: 'Relay control and energy from Shelly Gen2 or Plus', width: 355, height: 270, category: 'Smart home' };

  if (window.AfterglowZwave) registry.zwave = window.AfterglowZwave.definition;

  function sendLightCommand(api, light, patch, preview = false) {
    if (light.id === 'monster-neon') return api.setMonsterNeon(patch);
    return preview
      ? api.previewLifxColor({ id: light.id, ...patch })
      : api.setLifxLight({ id: light.id, ...patch });
  }

  function hexToHsv(hex, brightness = 100) {
    const value = String(hex).replace('#', '');
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    const high = Math.max(r, g, b), low = Math.min(r, g, b), delta = high - low;
    let hue = 0;
    if (delta) hue = high === r ? 60 * (((g - b) / delta) % 6)
      : high === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
    return { hue: (hue + 360) % 360, saturation: high ? delta / high * 100 : 0,
      brightness: high * brightness };
  }

  function hsvToHex(hue, saturation = 100, value = 100) {
    const h = ((hue % 360) + 360) % 360 / 60;
    const s = saturation / 100, v = value / 100, c = v * s;
    const x = c * (1 - Math.abs(h % 2 - 1)), m = v - c;
    const parts = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x]
      : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
    return '#' + parts.map((channel) => Math.round((channel + m) * 255).toString(16).padStart(2, '0')).join('');
  }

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

  function mountReolinkCamera(content, widget, { node, button, api, isWidgetViewed }) {
    const root = node('section', 'reolink-widget');
    const toolbar = node('div', 'reolink-toolbar');
    const addDetails = node('details', 'reolink-add');
    const addSummary = node('summary', '', '＋ Add local camera');
    const form = node('form', 'reolink-form');
    const field = (label, options = {}) => {
      const input = node('input');
      Object.assign(input, options);
      input.setAttribute('aria-label', label);
      return input;
    };
    const name = field('Camera name', { placeholder: 'Living room', required: true, maxLength: 64 });
    const host = field('Camera private IPv4 address', { placeholder: '192.168.1.50', required: true, maxLength: 15, autocomplete: 'off' });
    const port = field('Camera HTTP port', { type: 'number', min: '1', max: '65535', value: 80, required: true });
    const protocol = node('select');
    protocol.setAttribute('aria-label', 'Camera connection security');
    for (const [value, label] of [['http', 'HTTP (default)'], ['https', 'HTTPS (trusted certificate required)']]) {
      const option = node('option', '', label); option.value = value; protocol.append(option);
    }
    const username = field('Camera username', { placeholder: 'Username', required: true, maxLength: 120, autocomplete: 'off' });
    const password = field('Camera password', { type: 'password', placeholder: 'Password', required: true, maxLength: 512, autocomplete: 'new-password' });
    const model = field('Camera model', { placeholder: 'Optional model name', maxLength: 80 });
    const channel = field('Camera channel', { type: 'number', min: '0', max: '15', value: 0 });
    const interval = node('select');
    interval.setAttribute('aria-label', 'Snapshot refresh interval');
    for (const [value, label] of [[1, 'Every 1 second'], [2, 'Every 2 seconds'], [3, 'Every 3 seconds'], [5, 'Every 5 seconds'], [10, 'Every 10 seconds'], [30, 'Every 30 seconds']]) {
      const option = node('option', '', label); option.value = String(value); interval.append(option);
    }
    interval.value = '2';
    const submit = node('button', 'primary', 'Save camera'); submit.type = 'submit';
    const formNote = node('small', 'reolink-form-note', 'Local JPEG snapshots only; continuous RTSP video is not supported here. Some camera models or NVR channels may not expose CGI snapshots. HTTP sends credentials over your local network; use HTTPS with a trusted certificate where supported. Camera passwords require Windows secure storage and stay in the desktop process.');
    const formStatus = node('span', 'reolink-form-status'); formStatus.setAttribute('role', 'status');
    const labeled = (label, input) => { const wrapper = node('label'); wrapper.append(node('span', '', label), input); return wrapper; };
    form.append(labeled('Name', name), labeled('Private IPv4 address', host), labeled('Port', port),
      labeled('Connection', protocol), labeled('Username', username), labeled('Password', password), labeled('Model (optional)', model),
      labeled('Channel', channel), labeled('Refresh', interval), submit, formNote, formStatus);
    addDetails.append(addSummary, form); toolbar.append(addDetails);
    const cards = node('div', 'reolink-cameras');
    const empty = node('p', 'reolink-empty', 'Add a camera to view its local JPEG snapshots. Snapshot updates pause while the widget is hidden or off-screen.');
    const status = node('p', 'reolink-status'); status.setAttribute('role', 'status');
    root.append(toolbar, cards, empty, status); content.append(root);
    const cached = new Map();
    const pending = new Set();
    const lastAttempt = new Map();
    let cameraList = [];
    let timer;

    const visible = () => root.isConnected && (isWidgetViewed ? isWidgetViewed(root) : !document.hidden && root.getClientRects().length > 0);
    const friendly = (error) => errorText(error).replace(/https?:\/\/[^\s]+/g, 'the local camera');
    const formatTime = (value) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(date);
    };
    function renderCards() {
      cards.replaceChildren();
      empty.hidden = cameraList.length > 0;
      for (const camera of cameraList) {
        const card = node('article', 'reolink-camera-card'); card.dataset.cameraId = camera.id;
        const head = node('header', 'reolink-camera-head');
        const title = node('strong', '', camera.name);
        const refresh = button('↻'); refresh.title = 'Refresh snapshot'; refresh.setAttribute('aria-label', `Refresh ${camera.name}`);
        const remove = button('×'); remove.title = 'Remove camera'; remove.setAttribute('aria-label', `Remove ${camera.name}`);
        head.append(title, refresh, remove);
        const passwordDetails = node('details', 'reolink-password-update');
        const passwordSummary = node('summary', '', 'Update password');
        const passwordForm = node('form', 'reolink-password-form');
        const passwordInput = node('input'); passwordInput.type = 'password'; passwordInput.required = true;
        passwordInput.autocomplete = 'new-password'; passwordInput.placeholder = 'Camera password'; passwordInput.setAttribute('aria-label', `${camera.name} password`);
        const passwordSave = node('button', '', 'Save password'); passwordSave.type = 'submit';
        const passwordStatus = node('span', 'reolink-form-status'); passwordStatus.setAttribute('role', 'status');
        passwordForm.append(passwordInput, passwordSave, passwordStatus); passwordDetails.append(passwordSummary, passwordForm);
        passwordForm.addEventListener('submit', async (event) => {
          event.preventDefault(); passwordSave.disabled = true; passwordStatus.textContent = 'Saving…';
          try {
            await api.reolinkCameraSetPassword({ id: camera.id, password: passwordInput.value });
            passwordInput.value = ''; passwordStatus.textContent = 'Password saved securely.'; passwordDetails.open = false;
            if (visible()) void loadSnapshot(camera, true);
          } catch (issue) { passwordStatus.textContent = friendly(issue); }
          finally { passwordSave.disabled = false; }
        });
        const image = node('img', 'reolink-camera-image'); image.alt = `${camera.name} snapshot`; image.loading = 'lazy';
        const placeholder = node('div', 'reolink-camera-placeholder', cached.has(camera.id) ? '' : 'Waiting for a snapshot');
        const metadata = node('div', 'reolink-camera-meta', `${camera.model || 'Model not specified'} · Channel ${camera.channel} · Snapshot every ${camera.intervalSeconds}s`);
        const captured = node('time', 'reolink-camera-time');
        const current = cached.get(camera.id);
        if (current?.image) { image.src = current.image; captured.textContent = `Updated ${formatTime(current.capturedAt)}`; placeholder.hidden = true; }
        else image.hidden = true;
        const error = node('span', 'reolink-camera-error');
        card.append(head, passwordDetails, image, placeholder, metadata, captured, error); cards.append(card);
        refresh.addEventListener('click', () => void loadSnapshot(camera, true));
        remove.addEventListener('click', async () => {
          remove.disabled = true;
          try { await api.reolinkCameraRemove(camera.id); cached.delete(camera.id); cameraList = cameraList.filter((entry) => entry.id !== camera.id); renderCards(); }
          catch (issue) { status.textContent = friendly(issue); remove.disabled = false; }
        });
      }
    }
    async function loadSnapshot(camera, manual = false) {
      if (pending.has(camera.id) || (!manual && !visible())) return;
      pending.add(camera.id);
      const card = [...cards.children].find((entry) => entry.dataset.cameraId === camera.id);
      const refresh = card?.querySelector('header button');
      lastAttempt.set(camera.id, Date.now());
      if (refresh) refresh.disabled = true;
      try {
        const result = await api.reolinkCameraSnapshot(camera.id);
        if (!root.isConnected || result?.id !== camera.id || typeof result.image !== 'string' || !/^data:image\/(?:jpeg|png);base64,/.test(result.image)) return;
        cached.set(camera.id, result);
        if (card) {
          const image = card.querySelector('img'); image.src = result.image; image.hidden = false;
          card.querySelector('.reolink-camera-placeholder').hidden = true;
          card.querySelector('time').textContent = `Updated ${formatTime(result.capturedAt)}`;
          card.querySelector('.reolink-camera-error').textContent = '';
        }
        status.textContent = '';
      } catch (issue) {
        if (card) card.querySelector('.reolink-camera-error').textContent = friendly(issue);
        if (manual) status.textContent = friendly(issue);
      } finally {
        pending.delete(camera.id);
        if (refresh?.isConnected) refresh.disabled = false;
      }
    }
    async function reloadList() {
      try {
        cameraList = await api.reolinkCameraList();
        if (!Array.isArray(cameraList)) cameraList = [];
        renderCards();
      } catch (issue) { status.textContent = friendly(issue); }
    }
    function beginPolling() {
      clearInterval(timer);
      timer = setInterval(() => {
        if (!root.isConnected) { clearInterval(timer); return; }
        if (!visible()) return;
        for (const camera of cameraList) {
          const intervalMs = Math.max(1000, Number(camera.intervalSeconds || 2) * 1000);
          if (Date.now() - (lastAttempt.get(camera.id) || 0) >= intervalMs) void loadSnapshot(camera);
        }
      }, 1000);
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); submit.disabled = true; formStatus.textContent = 'Saving camera…';
      try {
        await api.reolinkCameraSave({ name: name.value.trim(), host: host.value.trim(), port: Number(port.value), protocol: protocol.value,
          username: username.value.trim(), password: password.value, model: model.value.trim(), channel: Number(channel.value), intervalSeconds: Number(interval.value) });
        password.value = ''; username.value = ''; host.value = ''; name.value = ''; model.value = '';
        formStatus.textContent = 'Camera saved.'; addDetails.open = false; await reloadList();
      } catch (issue) { formStatus.textContent = friendly(issue); }
      finally { submit.disabled = false; }
    });
    void reloadList().then(() => { beginPolling(); if (visible()) for (const camera of cameraList) void loadSnapshot(camera); });
    return root;
  }

  function render(content, widget, { node, button, api, save, openConnections, isWidgetViewed, lifxRoom }) {
    if (widget.type === 'reolink-camera') {
      mountReolinkCamera(content, widget, { node, button, api, isWidgetViewed });
      return;
    }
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
    let repeatWaiters = [];
    const sync = async (type, refresh, options) => {
      if (busy) {
        repeat = true;
        if (options) repeatOptions = options;
        return new Promise((resolve) => repeatWaiters.push(resolve));
      }
      busy = true;
      let result;
      try {
        if (!api?.fetchWidget) throw new Error('This widget requires the desktop app.');
        const payload = await api.fetchWidget(type, options);
        refresh(payload);
        if (type !== 'lifx') status.textContent = '';
        result = payload;
      } catch (error) {
        status.textContent = errorText(error);
      } finally {
        busy = false;
        if (repeat && root.isConnected) {
          repeat = false;
          const options = repeatOptions;
          repeatOptions = undefined;
          const waiters = repeatWaiters;
          repeatWaiters = [];
          void sync(type, refresh, options).then((payload) => waiters.forEach((resolve) => resolve(payload)));
        } else {
          const waiters = repeatWaiters;
          repeatWaiters = [];
          waiters.forEach((resolve) => resolve(result));
        }
      }
      return result;
    };
    const start = (type, refresh, intervalMs, initialOptions) => {
      let currentOptions = initialOptions;
      const load = (options) => {
        if (type === 'lifx' && options) currentOptions = { goveeMac: options.goveeMac || '' };
        else if (options && options.refresh !== true) currentOptions = options;
        return sync(type, refresh, options ?? currentOptions);
      };
      const update = (event) => {
        if (event.detail === type || (type === 'comics' && event.detail === 'jellyfin')) void load();
      };
      window.addEventListener('afterglow-connection', update);
      interval = setInterval(() => {
        if (!root.isConnected) {
          clearInterval(interval);
          window.removeEventListener('afterglow-connection', update);
        } else if (!document.hidden && !root.closest('.widget')?.hidden) void load();
      }, intervalMs);
      void load(initialOptions);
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

    if (type === 'comics') {
      const tools = node('div', 'local-tools');
      const shelf = node('section', 'jellyfin-comics-library');
      const reader = node('section', 'jellyfin-comic-reader');
      reader.tabIndex = 0;
      reader.setAttribute('role', 'region');
      reader.setAttribute('aria-label', 'Comic reader');
      reader.hidden = true;
      const cards = node('div', 'jellyfin-comic-cards');
      const readerTools = node('div', 'local-tools jellyfin-comic-reader-tools');
      const back = action('Library', () => {
        reader.hidden = true;
        shelf.hidden = false;
        status.textContent = '';
      });
      const previous = action('←', () => void showPage(activePage - 1));
      previous.setAttribute('aria-label', 'Previous comic page');
      const pageReadout = node('span', 'jellyfin-comic-page-count');
      const next = action('→', () => void showPage(activePage + 1));
      next.setAttribute('aria-label', 'Next comic page');
      readerTools.append(back, previous, pageReadout, next);
      const readerTitle = node('strong', 'jellyfin-comic-title');
      const pageImage = node('img', 'jellyfin-comic-page');
      pageImage.alt = 'Comic page';
      pageImage.decoding = 'async';
      const readerHint = node('div', 'local-summary jellyfin-comic-hint', 'Use the arrows or keyboard ← / → to turn pages.');
      reader.append(readerTools, readerTitle, pageImage, readerHint);
      tools.append(action('Refresh', () => load({ refresh: true })),
        action('Connection settings', () => openConnections?.('jellyfin')));
      root.append(tools, status, shelf, reader);
      let books = [];
      let activeBook = null;
      let activePage = 0;
      let pageBusy = false;

      const showPage = async (index) => {
        if (!activeBook || pageBusy || !Number.isInteger(index) || index < 0 || index >= (activeBook.pageCount || 600)) return;
        pageBusy = true;
        previous.disabled = next.disabled = true;
        status.textContent = 'Loading page…';
        try {
          const result = await api.getJellyfinComicPage(activeBook.id, index);
          activePage = result.page;
          activeBook.pageCount = result.pageCount;
          readerTitle.textContent = activeBook.title;
          pageReadout.textContent = `${activePage + 1} / ${result.pageCount}`;
          pageImage.src = result.dataUrl;
          pageImage.alt = `${activeBook.title}, page ${activePage + 1}`;
          pageImage.title = result.pageName || '';
          previous.disabled = activePage <= 0;
          next.disabled = activePage >= result.pageCount - 1;
          status.textContent = '';
        } catch (error) {
          status.textContent = errorText(error);
          previous.disabled = activePage <= 0;
          next.disabled = false;
        } finally {
          pageBusy = false;
        }
      };
      const openBook = async (book) => {
        activeBook = book;
        activePage = 0;
        state.comicBookId = book.id;
        state.comicPageIndex = 0;
        shelf.hidden = true;
        reader.hidden = false;
        await showPage(0);
      };
      previous.addEventListener('click', () => { state.comicPageIndex = Math.max(0, activePage - 1); });
      next.addEventListener('click', () => { state.comicPageIndex = activePage + 1; });
      reader.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); void showPage(activePage - 1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); void showPage(activePage + 1); }
      });
      const paintBooks = (data) => {
        books = Array.isArray(data.books) ? data.books : [];
        cards.replaceChildren();
        for (const book of books) {
          const card = node('article', 'jellyfin-comic-card');
          if (!book.artwork) card.title = book.artworkStatus || 'Jellyfin did not return a cover image.';
          if (book.artwork) {
            const cover = node('img', 'jellyfin-comic-cover');
            cover.src = book.artwork;
            cover.alt = '';
            cover.loading = 'lazy';
            cover.decoding = 'async';
            card.append(cover);
          } else {
            card.append(node('div', 'jellyfin-comic-cover jellyfin-comic-cover-fallback', '▤'));
          }
          card.append(node('strong', 'jellyfin-comic-book-title', book.title));
          if (book.series || book.issue) card.append(node('span', 'local-summary', [book.series, book.issue].filter(Boolean).join(' · ')));
          card.append(action('Read', () => void openBook(book)));
          cards.append(card);
        }
        if (!books.length) cards.append(node('span', 'local-summary', 'No books or comics found in Jellyfin.'));
        shelf.replaceChildren(cards, ...(data.limited ? [node('span', 'local-summary jellyfin-comic-limit', `Showing ${books.length} of ${numeric(data.totalCount)} Jellyfin books.`)] : []));
        const restoredBook = state.comicBookId && books.find((book) => book.id === state.comicBookId);
        if (restoredBook && reader.hidden) {
          activeBook = restoredBook;
          activePage = Number.isInteger(state.comicPageIndex) ? state.comicPageIndex : 0;
          shelf.hidden = true;
          reader.hidden = false;
          void showPage(activePage);
        } else if (restoredBook) {
          activeBook = restoredBook;
          void showPage(Number.isInteger(state.comicPageIndex) ? state.comicPageIndex : 0);
        }
      };
      const load = start(type, paintBooks, 120000);
      return;
    }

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
      let load;
      const goveeMac = state.goveeMac || 'EC94CBEF2840';
      const refresh = action('Find lights', async () => {
        refresh.disabled = true;
        refresh.textContent = 'Scanning…';
        status.textContent = 'Scanning for LIFX and Govee lights…';
        try { await load({ refresh: true, goveeMac }); }
        finally {
          refresh.disabled = false;
          refresh.textContent = 'Find lights';
        }
      });
      const layoutControls = node('div', 'local-tools');
      const density = input('LIFX minimum card width', { type:'range', min:220, max:360, value:state.lifxCardWidth || 260 });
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
        : [node('p', 'local-summary', 'No compatible LIFX or Govee lights found. Connect the lights to this network, then select Find lights.')]));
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
      const onLightName = (event) => {
        if (!root.isConnected) { window.removeEventListener('afterglow-lifx-name', onLightName); return; }
        const { id, name } = event.detail || {};
        if (typeof id !== 'string' || typeof name !== 'string') return;
        currentLights = currentLights.map((light) => light.id === id ? { ...light, label: name } : light);
        if (!draggedLight) drawLights();
      };
      window.addEventListener('afterglow-lifx-name', onLightName);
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
        const monster = light.id === 'monster-neon';
        const goveeLight = light.provider === 'Govee';
        const item = node('section', `lifx-device${goveeLight && light.sku === 'H6076' ? ' lifx-device-govee-h6076' : ''}`);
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
        const name = node('strong', '', light.label || 'Light');
        const provider = node('span', 'lifx-provider', goveeLight ? 'Govee' : 'LIFX');
        const rename = button('✎', 'lifx-rename');
        rename.title = `Rename ${light.label || 'light'}`;
        rename.setAttribute('aria-label', `Rename ${light.label || 'light'}`);
        const nameField = input(`Name for ${light.label || 'light'}`, { type:'text', value:light.label || '', maxLength:48 });
        nameField.className = 'lifx-name-editor';
        nameField.hidden = true;
        const saveName = button('Save', 'lifx-name-save');
        saveName.hidden = true;
        const finishRename = async () => {
          const nextName = nameField.value.trim();
          if (!nextName) { nameField.value = light.label || ''; return; }
          saveName.disabled = true;
          try {
            const renamed = await api.setLifxName({ id: light.id, name: nextName });
            window.dispatchEvent(new CustomEvent('afterglow-lifx-name', { detail: renamed }));
            nameField.hidden = saveName.hidden = true;
          } catch (error) { status.textContent = errorText(error); }
          finally { saveName.disabled = false; }
        };
        rename.addEventListener('click', () => { nameField.hidden = saveName.hidden = false; nameField.focus(); nameField.select(); });
        saveName.addEventListener('click', () => void finishRename());
        nameField.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') { event.preventDefault(); void finishRename(); }
          if (event.key === 'Escape') { nameField.value = light.label || ''; nameField.hidden = saveName.hidden = true; }
        });
        header.append(grip, name, provider, rename, power);
        item.append(header);
        item.append(nameField, saveName);
        const range = (label, min, max, value, suffix) => {
          const field = input(label + ' for ' + light.label, { type: 'range', min, max, value });
          const row = node('label', 'lifx-range');
          row.dataset.control = label.toLowerCase().replaceAll(' ', '-');
          const metric = node('output', '', field.value + suffix);
          field.addEventListener('input', () => { metric.textContent = field.value + suffix; });
          row.append(node('span', '', label), field, metric);
          item.append(row);
          return field;
        };
        const brightness = range('Brightness', goveeLight ? 1 : 0, 100, Math.max(goveeLight ? 1 : 0, Math.round(light.brightness ?? 100)), '%');
        let applyGoveePattern;
        let selectedSegment;
        let updateSegmentColor;
        let leaveSegment;
        const publishSegments = colors => {
          if (colors) (state.goveeManualActive ??= {})[light.id] = true;
          else if (state.goveeManualActive) delete state.goveeManualActive[light.id];
          if (lifxRoom?.extra) {
            const saved = lifxRoom.extra.manualSegmentColors ??= {};
            if (colors) saved[light.id] = colors;
            else delete saved[light.id];
          }
          save();
          window.dispatchEvent(new CustomEvent('afterglow-light-segments', { detail: { id: light.id, colors } }));
        };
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
        const temperature = monster ? null : range('White temperature', goveeLight ? 2000 : 2500, 9000, Math.round(light.kelvin ?? 3500), ' K');
        if (monster) item.append(node('div', 'widget-caption', neonReadbackNote + ' Manual controls use ChromaLink.'));
        if (goveeLight) item.append(node('div', 'widget-caption lifx-govee-note', 'Govee LAN · same network and LAN Control required.'));
        if (goveeLight && light.sku === 'H6076') {
          const paintTools = node('div', 'govee-paint-tools');
          const togglePaint = action('Draw colors', () => {
            paintTools.hidden = !paintTools.hidden;
            togglePaint.textContent = paintTools.hidden ? 'Edit colors' : 'Hide tools';
          });
          togglePaint.classList.add('lifx-govee-edit-toggle');
          togglePaint.textContent = 'Edit colors';
          const favoriteName = input('Favorite name', { type: 'text', maxLength: 32 });
          favoriteName.placeholder = 'Favorite name';
          const favoritePicker = node('select');
          favoritePicker.setAttribute('aria-label', `Govee color favorite for ${light.label}`);
          const sevenColors = colors => colors.length === 7 ? [...colors]
            : Array.from({ length: 7 }, (_, index) => colors[Math.round(index * (colors.length - 1) / 6)]);
          const favorites = () => Array.isArray(state.goveeFavorites) ? state.goveeFavorites.filter((favorite) =>
            favorite && typeof favorite.id === 'string' && typeof favorite.name === 'string' &&
            Array.isArray(favorite.colors) && [7, 14].includes(favorite.colors.length) &&
            favorite.colors.every((color) => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color))) : [];
          const storedPattern = Array.isArray(state.goveePatterns?.[light.id]) ? state.goveePatterns[light.id] : [];
          const validPattern = storedPattern.length >= 2 && storedPattern.every((color) => typeof color === 'string' && /^#[\da-f]{6}$/i.test(color));
          const pattern = validPattern ? sevenColors(storedPattern)
            : Array.from({ length: 7 }, (_, index) => hsvToHex(index * 360 / 7));
          const paintGrid = node('div', 'govee-paint-grid');
          paintGrid.setAttribute('role', 'group');
          paintGrid.setAttribute('aria-label', 'Set colors for one Govee floor lamp with seven color segments');
          const wholeLamp = action('Whole lamp', () => leaveSegment());
          wholeLamp.classList.add('govee-lamp-whole');
          wholeLamp.hidden = true;
          const drawPaint = () => {
            paintGrid.replaceChildren();
            for (let visual = 0; visual < 7; visual++) {
              const index = 6 - visual;
              const tile = button('', 'govee-paint-zone');
              tile.dataset.zone = String(index);
              tile.style.backgroundColor = pattern[index];
              tile.setAttribute('aria-label', `Lamp section ${index + 1} from bottom, ${pattern[index]}`);
              tile.title = `Section ${index + 1} from bottom`;
              tile.setAttribute('aria-pressed', String(index === selectedSegment));
              tile.addEventListener('click', () => {
                if (roomFixtureIds.has(light.id)) { status.textContent = 'Stop Room Studio to edit this light.'; return; }
                selectedSegment = index;
                const color = hexToHsv(pattern[index]);
                hue = color.hue;
                saturation = color.saturation;
                wheel.setAttribute('aria-label', `Color for ${light.label}, section ${index + 1} from bottom`);
                wholeLamp.hidden = false;
                for (const section of paintGrid.children) section.setAttribute('aria-pressed', String(section === tile));
                draw();
                wheel.focus();
              });
              paintGrid.append(tile);
            }
          };
          const renderFavorites = () => {
            const selectedFavorite = favoritePicker.value;
            favoritePicker.replaceChildren();
            const placeholder = node('option', '', 'Load favorite…');
            placeholder.value = '';
            favoritePicker.append(placeholder);
            for (const favorite of favorites()) {
              const option = node('option', '', favorite.name);
              option.value = favorite.id;
              favoritePicker.append(option);
            }
            if (favorites().some((favorite) => favorite.id === selectedFavorite)) favoritePicker.value = selectedFavorite;
          };
          const persistPattern = () => {
            state.goveePatterns ||= {};
            state.goveePatterns[light.id] = [...pattern];
            save();
          };
          let applying = false;
          let pendingPattern;
          applyGoveePattern = async () => {
            if (roomFixtureIds.has(light.id)) {
              status.textContent = 'Stop Room Studio to edit this light.';
              return;
            }
            if (!light.power) {
              status.textContent = 'Turn on this Govee lamp to apply its section colors.';
              return;
            }
            pendingPattern = pattern.map(color => hexToHsv(color, Number(brightness.value)));
            if (applying) return;
            applying = true;
            try {
              while (pendingPattern && !roomFixtureIds.has(light.id)) {
                const colors = pendingPattern;
                pendingPattern = undefined;
                if (!await api.setGoveeSegments({ id: light.id, colors })) throw new Error('The lamp did not accept its section colors.');
                publishSegments(colors);
              }
            } catch (error) { status.textContent = errorText(error); }
            finally { applying = false; }
          };
          updateSegmentColor = () => {
            if (selectedSegment === undefined || wheel.inert) return;
            const next = hsvToHex(hue, saturation);
            if (pattern[selectedSegment] === next && state.goveeManualActive?.[light.id]) return;
            pattern[selectedSegment] = next;
            drawPaint();
            persistPattern();
            void applyGoveePattern();
          };
          leaveSegment = () => {
            selectedSegment = undefined;
            wholeLamp.hidden = true;
            hue = Math.round(light.hue ?? 0) % 360;
            saturation = Math.round(light.saturation ?? 0);
            wheel.setAttribute('aria-label', 'Hue for ' + light.label);
            drawPaint();
            draw();
          };
          drawPaint();
          renderFavorites();
          const favoriteActions = node('div', 'govee-favorite-actions');
          const saveFavorite = action('Save favorite', () => {
            const name = favoriteName.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32);
            if (!name) { status.textContent = 'Enter a name for this color favorite.'; favoriteName.focus(); return; }
            const items = favorites();
            const match = items.find((favorite) => favorite.name.toLowerCase() === name.toLowerCase());
            const favorite = { id: match?.id || `fav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
              name, colors: [...pattern] };
            state.goveeFavorites = [...items.filter((item) => item.id !== favorite.id), favorite].slice(-24);
            save();
            renderFavorites();
            favoritePicker.value = favorite.id;
            status.textContent = `Saved “${name}” for the Govee color controls.`;
          });
          const loadFavorite = action('Load', () => {
            const favorite = favorites().find((item) => item.id === favoritePicker.value);
            if (!favorite) return;
            pattern.splice(0, pattern.length, ...sevenColors(favorite.colors));
            drawPaint();
            persistPattern();
            void applyGoveePattern();
          });
          const deleteFavorite = action('Delete', () => {
            const id = favoritePicker.value;
            if (!id) return;
            state.goveeFavorites = favorites().filter((item) => item.id !== id);
            save();
            renderFavorites();
          });
          favoriteActions.append(favoritePicker, loadFavorite, deleteFavorite);
          const lampShape = node('div', 'govee-lamp-shape');
          lampShape.title = 'One Govee H6076 floor lamp · seven color segments';
          lampShape.append(node('span', 'govee-lamp-cap'), paintGrid, node('span', 'govee-lamp-base'));
          const paintNote = node('span', 'widget-caption', 'Select a section, then use the wheel to change its color.');
          paintTools.append(paintNote, favoriteName, saveFavorite, favoriteActions);
          paintTools.hidden = true;
          item.append(lampShape, wholeLamp, togglePaint, paintTools);
          const roomLocked = roomFixtureIds.has(light.id);
          togglePaint.disabled = roomLocked;
          if (roomLocked) togglePaint.title = 'Stop Room Studio screen sync before painting manual colors.';

        }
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
            const result = await sendLightCommand(api, light, update, true);
            if (result?.blocked) lockWheel(result.message);
            else if (result === false) status.textContent = (light.label || 'LIFX light') + ' is off. Turn it on before changing its color.';
            else if (goveeLight && light.sku === 'H6076' &&
                (state.goveeManualActive?.[light.id] || lifxRoom?.extra?.manualSegmentColors?.[light.id])) publishSegments(null);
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
          if (selectedSegment !== undefined) { if (!flush) updateSegmentColor?.(); return; }
          if (wheel.inert || (monster ? !api?.setMonsterNeon : !api?.previewLifxColor)) return;
          if (monster && !light.power) {
            status.textContent = 'Neon is off. Turn it on before changing its color.';
            return;
          }
          pendingPreview = { id: light.id, color: { hue, saturation, ...(temperature ? { kelvin: +temperature.value } : {}) } };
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
        const setColor = (control) => {
          if (monster && !light.power) {
            status.textContent = 'Neon is off. Turn it on before changing its color.';
            return;
          }
          return change(control, { color: { hue, saturation, ...(temperature ? { kelvin: +temperature.value } : {}) },
            ...(goveeLight && control === temperature ? { whiteTemperatureOnly: true } : {}) });
        };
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
          if (event.key === 'Escape' && selectedSegment !== undefined) { leaveSegment(); return; }
          const direction = {ArrowLeft:-1, ArrowRight:1, ArrowDown:-1, ArrowUp:1}[event.key];
          if (!direction || wheel.inert) return;
          event.preventDefault();
          if (event.shiftKey) saturation = Math.max(0, Math.min(100, saturation + direction * 5));
          else {
            hue = (hue + direction * 5 + 360) % 360;
            if (!saturation) saturation = 100;
          }
          draw();
          if (selectedSegment !== undefined) updateSegmentColor?.();
          else void setColor(wheel);
        });
        draw();
        brightness.addEventListener('change', () => {
          if (goveeLight && light.sku === 'H6076' && state.goveeManualActive?.[light.id]) void applyGoveePattern?.();
          else void change(brightness, { brightness: +brightness.value });
        });
        temperature?.addEventListener('change', () => setColor(temperature));
        async function change(control, patch) {
          control.inert = true;
          try {
            await sendLightCommand(api, light, patch);
            if (goveeLight && light.sku === 'H6076' && patch.color) publishSegments(null);
            await load();
            if (monster) status.textContent = 'Neon command accepted by ChromaLink.';
          } catch (error) { status.textContent = errorText(error); }
          finally { control.inert = false; }
        }
        return item;
      };
      root.append(layoutControls, status, list);
      status.textContent = 'Looking for lights on your local network…';
      load = start(type, (result) => {
        roomFixtureIds = new Set(Array.isArray(result.roomFixtureIds) ? result.roomFixtureIds : []);
        // Monster stays in the shared response for Room Studio, but is not a card here.
        const lights = Array.isArray(result.lights) ? result.lights.filter((light) => light?.id !== 'monster-neon') : [];
        const providerErrors = Array.isArray(result.providerErrors) ? result.providerErrors : [];
        const lifxCount = lights.filter((light) => light.provider !== 'Govee').length;
        const goveeCount = lights.length - lifxCount;
        const countText = `Found LIFX ${lifxCount} · Govee ${goveeCount}.`;
        const providerText = providerErrors.map(({ provider, message }) => `${provider}: ${message}`).join(' · ');
        const targetText = typeof result.targetStatus === 'string' ? result.targetStatus : '';
        status.textContent = [countText, targetText, providerText].filter(Boolean).join(' ');
        if (list.contains(document.activeElement) && document.activeElement.type === 'range') {
          updateWheelLocks();
          return;
        }
        currentLights = lights;
        if (!draggedLight) drawLights();
      }, 20000, { goveeMac });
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
      const importTools = node('div', 'network-import-tools');
      const importType = node('select', 'network-import-type');
      importType.setAttribute('aria-label', 'Import network devices as');
      importType.title = 'Choose the topology device type used when importing discovered devices.';
      for (const [value, label] of [
        ['network-device', 'Network device'], ['pc', 'PC tower'], ['tv', 'TV'], ['steam-link', 'Steam Link'],
        ['ps5', 'PS5'], ['ps4', 'PS4'], ['switch', 'Nintendo Switch'], ['vive', 'HTC Vive'], ['valve-index', 'Valve Index'],
        ['modem', 'Modem'], ['router', 'Router'], ['switch-5port', '5-port switch'], ['reolink-camera', 'Reolink camera'],
      ]) {
        const option = node('option', '', label);
        option.value = value;
        importType.append(option);
      }
      importTools.append(node('span', 'local-summary', 'Import as'), importType);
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
      root.append(action('Refresh devices', () => load({ refresh: true })), importTools, data, pinForm, status);
      const load = start(type, (payload) => {
        devices = payload.devices || [];
        const neighbors = new Map();
        const now = Date.now();
        let discovered = false;
        for (const device of payload.neighbors || []) {
          const key = device.mac || device.address;
          const observed = neighbors.get(key) || { addresses: new Set(), states: new Set(), mac: device.mac, latencyMs: null };
          observed.addresses.add(device.address);
          observed.states.add(device.state);
          observed.name ||= device.name || devices.find((pin) => pin.address === device.address)?.name;
          if (Number.isFinite(device.latencyMs)) observed.latencyMs = device.latencyMs;
          if (!known.has(key)) {
            known.set(key, now);
            discovered = true;
          }
          observed.isNew = now - known.get(key) < 120000;
          neighbors.set(key, observed);
        }
        for (const device of devices) {
          let observed = [...neighbors.values()].find((entry) => entry.addresses.has(device.address));
          if (!observed) {
            observed = { addresses: new Set([device.address]), states: new Set(), mac: '', latencyMs: null };
            neighbors.set('pinned:' + device.address, observed);
          }
          observed.name ||= device.name;
          observed.pinned = true;
          if (Number.isFinite(device.latencyMs)) observed.latencyMs = device.latencyMs;
          observed.tcpReachable = Boolean(device.reachable);
        }
        if (discovered) {
          state.networkSeen = [...known].slice(-256);
          save();
        }
        const section = node('section', 'network-neighbors');
        section.append(node('h3', '', 'Network map'), node('p', 'local-summary network-map-caption',
          'Ping from this PC · bands show response time, not physical distance.'));
        const host = node('div', 'network-node network-node-host');
        host.append(node('span', 'network-node-square', 'PC'), node('strong', '', payload.hostname || 'This PC'));
        section.append(host);
        const bands = [
          { label: 'Near · under 2 ms', test: (ms) => Number.isFinite(ms) && ms < 2 },
          { label: '2–10 ms', test: (ms) => Number.isFinite(ms) && ms >= 2 && ms <= 10 },
          { label: 'Over 10 ms', test: (ms) => Number.isFinite(ms) && ms > 10 },
          { label: 'RTT unavailable', test: (ms) => !Number.isFinite(ms) },
        ];
        for (const band of bands) {
          const entries = [...neighbors.values()].filter(({ latencyMs }) => band.test(latencyMs));
          if (!entries.length) continue;
          const group = node('section', 'network-latency-band');
          group.append(node('h4', '', band.label));
          const grid = node('div', 'network-node-grid');
          for (const { addresses, states, mac, name, isNew, pinned, latencyMs, tcpReachable } of entries.sort((a,b) => Number(b.isNew) - Number(a.isNew) || String(a.name || '').localeCompare(String(b.name || '')))) {
          const ordered = [...addresses].sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')));
          const label = name || ordered[0] || 'Unknown device';
          const row = node('article', 'network-node');
          row.dataset.reachable = String(states.has('reachable'));
          row.title = [label, ordered.join(' · '), mac, Number.isFinite(latencyMs) ? `Ping ${latencyMs} ms` : 'RTT unavailable',
            pinned ? `TCP ${tcpReachable ? 'reachable' : 'no response'}` : 'Observed on local network'].filter(Boolean).join('\n');
          const square = node('span', 'network-node-square', pinned ? '▣' : '•');
          row.append(square, node('strong', 'network-node-name', label));
          row.append(node('small', 'network-node-rtt', Number.isFinite(latencyMs) ? `${latencyMs < 1 ? '<1' : latencyMs} ms` : '— ms'));
          const primaryAddress = ordered[0] || '';
          const importButton = action('＋', () => {
            const helper = window.AfterglowLifxRoomLayout?.upsertNetworkTopologyDevice;
            if (!lifxRoom || typeof helper !== 'function') {
              status.textContent = 'Apartment Topology import is unavailable in this window.';
              return;
            }
            lifxRoom.extra ||= {};
            const priorTopology = lifxRoom.extra.topology || {};
            const normalizedMac = String(mac || '').toLowerCase().replace(/[^a-f0-9]/g, '');
            const normalizedIp = String(primaryAddress || '').trim().toLowerCase();
            const topology = helper(priorTopology, {
              mac: mac || '', ip: primaryAddress, label, name: label, hostname: label, source: 'network',
            }, importType.value);
            lifxRoom.extra.topology = topology;
            const imported = topology.devices?.find((device) => normalizedMac
              ? String(device.mac || '').toLowerCase().replace(/[^a-f0-9]/g, '') === normalizedMac
              : String(device.ip || '').trim().toLowerCase() === normalizedIp);
            save();
            window.dispatchEvent(new CustomEvent('afterglow-network-device-imported', { detail: { id: imported?.id || '' } }));
            status.textContent = `${label} added or updated in Apartment Topology. Choose its room and position there.`;
          }, 'network-import-device');
          importButton.type = 'button';
          importButton.setAttribute('aria-label', `Add ${label} to Apartment Topology`);
          importButton.title = `Add ${label} to Apartment Topology`;
          row.append(importButton);
          if (isNew) {
            row.classList.add('new-neighbor');
          }
          if (pinned) row.classList.add('network-node-pinned');
          grid.append(row);
          }
          group.append(grid);
          section.append(group);
        }
        if (!neighbors.size) section.append(node('p', 'local-summary', 'No nearby devices have been observed yet.'));
        const pinnedList = node('div', 'network-pinned-list');
        for (const device of devices) {
          const item = line(device.name, device.reachable ? 'TCP up' : 'TCP no response');
          item.title = `${device.address}:${device.port}`;
          item.append(action('Unpin', () => set(devices.filter((entry) => entry !== device))));
          pinnedList.append(item);
        }
        data.replaceChildren(section, ...(devices.length ? [node('h3', '', 'Pinned services'), pinnedList] : []));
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

    let arrMonth = null;
    const jellyfinScroll = { libraryTop: 0, rails: Object.create(null) };
    const dateString = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const getArrRange = () => {
      const [yearPart, monthPart] = String(state.arrCalendarMonth || '').split('-').map(Number);
      const year = Number.isInteger(yearPart) && yearPart >= 1900 ? yearPart : new Date().getFullYear();
      const month = Number.isInteger(monthPart) && monthPart >= 1 && monthPart <= 12 ? monthPart - 1 : new Date().getMonth();
      arrMonth = new Date(year, month, 1);
      state.arrCalendarMonth = `${year}-${String(month + 1).padStart(2, '0')}`;
      return { start: dateString(arrMonth), end: dateString(new Date(year, month + 1, 1)) };
    };
    let load;
    load = start(type, (data) => {
      if (type === 'jellyfin') {
        const previousGrid = info.querySelector('.jellyfin-library-grid');
        if (previousGrid) jellyfinScroll.libraryTop = previousGrid.scrollTop;
        for (const previousRail of info.querySelectorAll('.jellyfin-library-row')) {
          const mediaType = previousRail.closest('.jellyfin-library-rail')?.dataset.mediaType;
          if (mediaType) jellyfinScroll.rails[mediaType] = previousRail.scrollLeft;
        }
      }
      info.replaceChildren();
      if (type === 'jellyfin') {
        const mediaTiles = node('div', 'jellyfin-media-tiles')
        for (const [label, count] of [['Movies', data.movies], ['Shows', data.series], ['Episodes', data.episodes]]) {
          const tile = node('div', 'jellyfin-media-tile')
          tile.append(node('span', '', label), node('strong', '', numeric(count)))
          mediaTiles.append(tile)
        }
        const library = node('section', 'service-calendar jellyfin-library')
        const recentHeading = node('strong', '', 'Recently added')
        recentHeading.title = 'This view shows the 12 most recent items returned by Jellyfin. A title outside that response has no card here; hover a placeholder cover for its artwork failure reason.'
        library.append(recentHeading)
        const grid = node('div', 'service-calendar-grid jellyfin-library-grid')
        const recent = (data.library || []).slice(0, 12)
        for (const [mediaType, label] of [['movie', 'Movies'], ['series', 'Shows'], ['album', 'Music']]) {
          const items = recent.filter((item) => item.type === mediaType)
          if (!items.length) continue
          const rail = node('section', `jellyfin-library-rail jellyfin-library-rail-${mediaType}`)
          rail.dataset.mediaType = mediaType
          rail.append(node('strong', 'jellyfin-library-heading', label))
          const cards = node('div', 'jellyfin-library-row')
          cards.scrollLeft = jellyfinScroll.rails[mediaType] || 0
          for (const item of items) {
            const card = node('article', 'service-calendar-card jellyfin-library-card')
            if (!item.artwork) card.title = item.artworkStatus || 'Jellyfin did not return a usable cover image.'
            if (item.artwork) {
              const cover = node('img', `service-calendar-artwork jellyfin-library-artwork${item.type === 'album' ? ' jellyfin-album-artwork' : ''}`)
              cover.src = item.artwork
              cover.alt = ''
              cover.loading = 'lazy'
              cover.decoding = 'async'
              card.append(cover)
            } else {
              card.append(node('div', `service-calendar-artwork service-calendar-artwork-fallback${item.type === 'album' ? ' jellyfin-album-artwork' : ''}`,
                item.type === 'album' ? '♫' : item.type === 'series' ? '▤' : '▶'))
            }
            card.append(node('strong', 'service-calendar-title', item.title))
            if (item.year) card.append(node('span', 'service-calendar-date', String(item.year)))
            if (item.type === 'movie') {
              const play = node('button', 'jellyfin-hold-play', '▶ Hold to play')
              play.type = 'button'
              play.title = 'Hold for 0.6 seconds to open this file in its Windows default player.'
              play.setAttribute('aria-label', 'Hold to open ' + item.title + ' in the Windows default media player')
              let holdFrame = 0
              let holdStarted = 0
              let holdTriggered = false
              let playBusy = false
              const setHoldProgress = (value) => play.style.setProperty('--hold-progress', `${Math.round(value * 100)}%`)
              const clearHoldProgress = () => {
                if (holdFrame) cancelAnimationFrame(holdFrame)
                holdFrame = 0
                if (!playBusy) {
                  play.classList.remove('is-holding')
                  setHoldProgress(0)
                }
              }
              const openMedia = async () => {
                if (playBusy) return
                playBusy = true
                play.disabled = true
                play.classList.remove('is-holding')
                play.classList.add('is-opening')
                setHoldProgress(1)
                try {
                  await api.openJellyfinMedia(item.id)
                  status.textContent = ''
                } catch (error) {
                  status.textContent = errorText(error)
                } finally {
                  playBusy = false
                  play.disabled = false
                  play.classList.remove('is-opening')
                  setHoldProgress(0)
                }
              }
              const animateHold = () => {
                const progress = Math.min(1, (performance.now() - holdStarted) / 600)
                setHoldProgress(progress)
                if (progress >= 1) {
                  holdFrame = 0
                  holdTriggered = true
                  void openMedia()
                  return
                }
                holdFrame = requestAnimationFrame(animateHold)
              }
              const beginHold = (event) => {
                event.preventDefault()
                event.stopPropagation()
                if (playBusy || play.disabled) return
                clearHoldProgress()
                holdTriggered = false
                holdStarted = performance.now()
                play.classList.add('is-holding')
                setHoldProgress(0)
                holdFrame = requestAnimationFrame(animateHold)
              }
              const cancelHold = () => {
                if (!holdTriggered) clearHoldProgress()
                holdTriggered = false
              }
              play.addEventListener('pointerdown', beginHold)
              play.addEventListener('pointerup', cancelHold)
              play.addEventListener('pointerleave', cancelHold)
              play.addEventListener('pointercancel', cancelHold)
              play.addEventListener('keydown', (event) => {
                if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) beginHold(event)
              })
              play.addEventListener('keyup', (event) => {
                if (event.key === ' ' || event.key === 'Enter') cancelHold()
              })
              play.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation() })
              card.append(play)
            }
            cards.append(card)
          }
          rail.append(cards)
          grid.append(rail)
        }
        if (data.libraryUnavailable) grid.append(node('span', 'local-summary', 'Library artwork unavailable'))
        else if (!data.library?.length) grid.append(node('span', 'local-summary', 'No library items'))
        library.append(grid)
        grid.scrollTop = jellyfinScroll.libraryTop
        info.append(mediaTiles, library, node('strong', '', 'Active streams'));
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
          const row = line(item.title, [item.quality, item.status, item.percent == null ? '' : Math.round(item.percent) + '%'].filter(Boolean).join(' · '));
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
      if (arr.has(type)) {
        const upcomingTitle = type === 'radarr' ? 'Upcoming movies' : type === 'sonarr' ? 'Upcoming episodes' : 'Upcoming releases';
        const upcoming = node('section', 'service-list service-upcoming-list service-mini-calendar');
        const first = arrMonth || new Date();
        const heading = node('strong', '', new Intl.DateTimeFormat([], { month: 'long', year: 'numeric' }).format(first));
        const previous = button('‹', 'service-month-nav');
        const next = button('›', 'service-month-nav');
        previous.setAttribute('aria-label', 'Previous month');
        next.setAttribute('aria-label', 'Next month');
        const monthHeader = node('div', 'service-month-header');
        previous.addEventListener('click', () => {
          const month = new Date(first.getFullYear(), first.getMonth() - 1, 1);
          state.arrCalendarMonth = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
          void load({ range: getArrRange() });
        });
        next.addEventListener('click', () => {
          const month = new Date(first.getFullYear(), first.getMonth() + 1, 1);
          state.arrCalendarMonth = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
          void load({ range: getArrRange() });
        });
        monthHeader.append(previous, heading, next);
        const calendarGrid = node('div', 'service-month-grid');
        for (const label of ['S', 'M', 'T', 'W', 'T', 'F', 'S']) calendarGrid.append(node('span', 'service-month-weekday', label));
        const firstDay = new Date(first.getFullYear(), first.getMonth(), 1);
        const dayCount = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        for (let blank = 0; blank < firstDay.getDay(); blank++) calendarGrid.append(node('span', 'service-month-blank'));
        for (let day = 1; day <= dayCount; day++) {
          const date = dateString(new Date(first.getFullYear(), first.getMonth(), day));
          const dayEvents = (data.calendar || []).filter((item) => {
            if (item.allDay) return String(item.start).slice(0, 10) === date;
            const value = new Date(item.start);
            return Number.isFinite(value.getTime()) && dateString(value) === date;
          });
          const cell = node('div', 'service-month-day');
          cell.append(node('span', 'service-month-number', day));
          if (dayEvents.length) {
            cell.classList.add('has-events');
            cell.title = dayEvents.map((item) => [item.title, item.subtitle].filter(Boolean).join(' · ')).join('\n');
            const eventList = node('div', 'service-month-events');
            for (const item of dayEvents.slice(0, 2)) {
              const event = node('span', 'service-month-event');
              event.append(node('span', 'service-month-event-title', item.title));
              if (item.subtitle) event.append(node('span', 'service-month-event-subtitle', item.subtitle));
              eventList.append(event);
            }
            if (dayEvents.length > 2) eventList.append(node('span', 'service-month-more', `+${dayEvents.length - 2}`));
            cell.append(eventList);
          }
          calendarGrid.append(cell);
        }
        upcoming.append(node('strong', '', upcomingTitle), monthHeader, calendarGrid);
        if (data.calendarUnavailable) upcoming.append(node('span', 'local-summary', 'Calendar unavailable'));
        else if (!data.calendar?.length) upcoming.append(node('span', 'local-summary', 'No upcoming items this month'));
        info.append(upcoming);
      }
      list('Queue' + (data.queued == null ? '' : ' · ' + numeric(data.queued)), data.queue);
      const recent = node('section', 'service-calendar service-recent-downloads');
      recent.append(node('strong', '', 'Recent downloads'));
      const recentGrid = node('div', 'service-calendar-grid service-download-grid');
      for (const item of (data.recent || []).slice(0, 8)) {
        const card = node('article', 'service-calendar-card service-download-card');
        if (item.artwork) {
          const cover = node('img', 'service-calendar-artwork');
          cover.src = item.artwork;
          cover.alt = '';
          cover.loading = 'lazy';
          cover.decoding = 'async';
          card.append(cover);
        } else {
          card.append(node('div', 'service-calendar-artwork service-calendar-artwork-fallback', services[type]?.[1] || '▣'));
        }
        card.append(node('strong', 'service-calendar-title', item.title));
        recentGrid.append(card);
      }
      if (data.recent === null) recentGrid.append(node('span', 'local-summary', 'Recent downloads unavailable'));
      else if (!data.recent?.length) recentGrid.append(node('span', 'local-summary', 'No completed downloads'));
      recent.append(recentGrid);
      info.append(recent);
      if (data.health?.length) list('Health', data.health.map(({ message, severity }) => ({ title: message, status: severity })), false);
    }, 12000, arr.has(type) ? { range: getArrRange() } : undefined);
  }

  return { registry, render, mountConnections, sendLightCommand, neonReadbackNote };
})();
