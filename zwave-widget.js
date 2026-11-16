'use strict';

window.AfterglowZwave = (() => {
  const definition = { title: 'Z-Wave', icon: '⌁', caption: 'Switches, dimmers and readings from Z-Wave JS', width: 392, height: 331, category: 'Smart home' };

  function mount(target, { node, button, api }, selected) {
    const section = node('details', 'service-settings');
    section.dataset.service = 'zwave';
    section.open = selected === 'zwave';
    const form = node('form', 'zwave-connection');
    const url = node('input');
    url.placeholder = 'ws://192.168.1.5:3000';
    url.setAttribute('aria-label', 'Z-Wave JS WebSocket URL');
    const submit = button('Save');
    submit.type = 'submit';
    const status = node('div', 'connection-status');
    const message = node('p', 'local-summary', 'Enable the WebSocket server in Z-Wave JS UI. Your Z-Wave adapter and paired devices are managed there.');
    status.setAttribute('role', 'status');
    form.append(url, submit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const saved = await api.setZwaveConfig({ url: url.value.trim() });
        url.value = saved.url;
        status.textContent = saved.url ? 'Z-Wave server saved.' : 'Z-Wave server cleared.';
        window.dispatchEvent(new CustomEvent('afterglow-connection', { detail: 'zwave' }));
      } catch (error) { status.textContent = errorText(error); }
      finally { submit.disabled = false; }
    });
    section.append(node('summary', '', 'Z-Wave JS'), message, form, status);
    target.append(section);
    void api?.getZwaveConfig?.().then((settings) => { url.value = settings.url; })
      .catch((error) => { status.textContent = errorText(error); });
  }

  const errorText = (error) => String(error?.message || 'Z-Wave request failed.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
  function render(content, { node, button, api, openConnections }) {
    const root = node('div', 'local-widget');
    const tools = node('div', 'zwave-actions');
    const refresh = button('Refresh');
    const connection = button('Connection settings');
    const list = node('div', 'zwave-devices');
    const status = node('div', 'connection-status');
    status.setAttribute('role', 'status');
    let busy = false;
    let rerun = false;
    async function act(element, patch) {
      element.disabled = true;
      try {
        await api.setZwaveValue(patch);
        status.textContent = 'Command accepted by Z-Wave JS.';
        await load();
      } catch (error) { status.textContent = errorText(error); }
      finally { element.disabled = false; }
    }
    function device(item) {
      const card = node('section', 'zwave-device');
      card.append(node('strong', '', item.name));
      if (item.location) card.append(node('span', 'local-summary', item.location));
      if (!item.ready) card.append(node('span', 'local-summary', 'Interview pending'));
      for (const control of item.controls) {
        const patch = { id: item.id, endpoint: control.endpoint, kind: control.kind };
        const label = item.name + ' endpoint ' + control.endpoint;
        if (control.kind === 'power') {
          const toggle = button(control.value ? 'Turn off' : 'Turn on');
          toggle.disabled = !item.ready;
          toggle.setAttribute('aria-label', toggle.textContent + ' ' + label);
          toggle.setAttribute('aria-pressed', String(control.value === true));
          toggle.addEventListener('click', () => act(toggle, { ...patch, value: !control.value }));
          card.append(toggle);
        } else {
          const row = node('label', 'lifx-range');
          const level = node('input');
          level.type = 'range';
          level.min = '0';
          level.max = '99';
          level.value = String(control.value ?? 0);
          level.disabled = !item.ready;
          level.setAttribute('aria-label', 'Dim level for ' + label);
          const value = node('output', '', level.value + '%');
          level.addEventListener('input', () => { value.value = level.value + '%'; });
          level.addEventListener('change', () => act(level, { ...patch, value: +level.value }));
          row.append(node('span', '', 'Dim level'), level, value);
          card.append(row);
        }
      }
      for (const reading of item.readings) card.append(node('span', 'local-summary',
        reading.label + ' · ' + String(reading.value) + (reading.unit ? ' ' + reading.unit : '')));
      if (!item.controls.length && !item.readings.length && item.ready) card.append(node('span', 'local-summary', 'No displayable values'));
      return card;
    }
    async function load(quiet = false) {
      if (busy) { rerun = true; return; }
      busy = true;
      refresh.disabled = true;
      try {
        if (!api?.fetchWidget) throw new Error('Z-Wave requires the desktop app.');
        const { nodes } = await api.fetchWidget('zwave');
        if (quiet && list.contains(document.activeElement)) return;
        list.replaceChildren(...nodes.map(device));
        status.textContent = nodes.length ? '' : 'No paired devices reported.';
      } catch (error) { status.textContent = errorText(error); }
      finally {
        busy = false;
        refresh.disabled = false;
        if (rerun && root.isConnected) { rerun = false; void load(); }
      }
    }
    tools.append(refresh, connection);
    root.append(tools, status, list);
    content.append(root);
    refresh.addEventListener('click', () => load());
    connection.addEventListener('click', () => openConnections?.('zwave'));
    const update = (event) => { if (event.detail === 'zwave') void load(); };
    window.addEventListener('afterglow-connection', update);
    const timer = setInterval(() => {
      if (!root.isConnected) {
        clearInterval(timer);
        window.removeEventListener('afterglow-connection', update);
      } else if (!document.hidden && !root.closest('.widget')?.hidden) void load(true);
    }, 12000);
    void load();
  }
  return { definition, mount, render };
})();
