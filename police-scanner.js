'use strict';

window.AfterglowPoliceScanner = (() => {
  const states = {
    Northeast: [
      ['Connecticut', 9], ['Maine', 23], ['Massachusetts', 25], ['New Hampshire', 33],
      ['New Jersey', 34], ['New York', 36], ['Pennsylvania', 42], ['Rhode Island', 44], ['Vermont', 50],
    ],
    Midwest: [
      ['Illinois', 17], ['Indiana', 18], ['Iowa', 19], ['Kansas', 20], ['Michigan', 26],
      ['Minnesota', 27], ['Missouri', 29], ['Nebraska', 31], ['North Dakota', 38],
      ['Ohio', 39], ['South Dakota', 46], ['Wisconsin', 55],
    ],
    South: [
      ['Alabama', 1], ['Arkansas', 5], ['Delaware', 10], ['District of Columbia', 11], ['Florida', 12],
      ['Georgia', 13], ['Kentucky', 21], ['Louisiana', 22], ['Maryland', 24], ['Mississippi', 28],
      ['North Carolina', 37], ['Oklahoma', 40], ['South Carolina', 45], ['Tennessee', 47],
      ['Texas', 48], ['Virginia', 51], ['West Virginia', 54],
    ],
    West: [
      ['Alaska', 2], ['Arizona', 4], ['California', 6], ['Colorado', 8], ['Hawaii', 15], ['Idaho', 16],
      ['Montana', 30], ['Nevada', 32], ['New Mexico', 35], ['Oregon', 41], ['Utah', 49],
      ['Washington', 53], ['Wyoming', 56],
    ],
  };
  const categories = [['police', 'Police'], ['sheriff', 'Sheriff'], ['public safety', 'Public Safety'],
    ['fire', 'Fire'], ['ems', 'EMS']];
  const registry = {
    'police-scanner': { title: 'Police Scanner', icon: '◉', caption: 'Find and play U.S. public-safety scanner streams',
      width: 390, height: 430, category: 'Media' },
  };
  const safeStream = value => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
        !/(^|\.)((broadcastify)|(radioreference))\.com$/i.test(url.hostname) ? url.href : '';
    } catch { return ''; }
  };

  function render(content, widget, { node, button, api, save }) {
    const state = widget.extra ??= {};
    state.favorites = Array.isArray(state.favorites) ? state.favorites.slice(0, 100).filter(item =>
      item && typeof item.name === 'string' && safeStream(item.stream)) : [];
    state.mode = state.mode === 'favorites' ? 'favorites' : 'directory';
    state.region = Object.hasOwn(states, state.region) ? state.region : 'West';
    state.stateId = String(state.stateId || (state.region === 'West' ? 41 : ''));
    state.category = categories.some(([key]) => key === state.category) ? state.category : 'police';
    const root = node('section', 'police-scanner');
    const geography = node('div', 'scanner-geography');
    const region = node('select'); region.setAttribute('aria-label', 'United States region');
    for (const label of Object.keys(states)) { const option = node('option', '', label); option.value = label; region.append(option); }
    region.value = state.region;
    const place = node('select'); place.setAttribute('aria-label', 'State');
    const category = node('select'); category.setAttribute('aria-label', 'Feed type');
    for (const [key, label] of categories) { const option = node('option', '', label); option.value = key; category.append(option); }
    category.value = state.category;
    const search = button('Search'); search.type = 'button';
    geography.append(region, place, category, search);
    const custom = node('details', 'scanner-custom');
    const summary = node('summary', '', 'Add a direct public stream');
    const form = node('form', 'scanner-form');
    const customName = node('input'); customName.type = 'text'; customName.maxLength = 120; customName.required = true; customName.placeholder = 'Feed name';
    customName.setAttribute('aria-label', 'Feed name');
    const customUrl = node('input'); customUrl.type = 'url'; customUrl.maxLength = 2048; customUrl.required = true; customUrl.placeholder = 'HTTPS audio stream URL';
    customUrl.setAttribute('aria-label', 'Direct stream URL');
    const add = button('Save feed'); add.type = 'submit'; form.append(customName, customUrl, add); custom.append(summary, form);
    const nav = node('nav', 'scanner-tabs');
    const directoryTab = button('U.S. directory'); directoryTab.type = 'button';
    const favoritesTab = button('Favorites'); favoritesTab.type = 'button'; nav.append(directoryTab, favoritesTab);
    const status = node('p', 'scanner-status', 'Choose a region, state, and feed type.'); status.setAttribute('role', 'status');
    const list = node('div', 'scanner-list');
    const current = node('div', 'scanner-current');
    const title = node('strong', 'scanner-current-title', 'Choose a feed');
    const controls = node('div', 'scanner-controls');
    const toggle = button('▶'); toggle.type = 'button'; toggle.setAttribute('aria-label', 'Play or pause');
    const stop = button('■'); stop.type = 'button'; stop.setAttribute('aria-label', 'Stop');
    const volumeLabel = node('label', 'scanner-volume-label', 'Volume');
    const volume = node('input'); volume.type = 'range'; volume.min = '0'; volume.max = '100';
    volume.value = String(Number.isFinite(state.volume) ? Math.max(0, Math.min(100, state.volume)) : 70);
    volume.setAttribute('aria-label', 'Scanner volume'); volumeLabel.append(volume);
    controls.append(toggle, stop, volumeLabel); current.append(title, controls);
    const audio = node('audio'); audio.preload = 'none'; audio.hidden = true;
    root.append(geography, custom, nav, status, list, current, audio); content.append(root);
    let stations = [];
    let active = null;
    let requestId = 0;

    const allStates = () => Object.values(states).flat();
    const fillStateList = () => {
      place.replaceChildren();
      for (const [name, id] of states[state.region]) { const option = node('option', '', name); option.value = String(id); place.append(option); }
      const selectedState = allStates().find(([, id]) => String(id) === state.stateId);
      if (selectedState && states[state.region].some(([, id]) => String(id) === String(selectedState[1]))) place.value = String(selectedState[1]);
      else place.selectedIndex = 0;
      state.stateId = place.value;
    };
    const draw = () => {
      list.replaceChildren();
      const visible = state.mode === 'favorites' ? state.favorites : stations;
      if (!visible.length) {
        list.append(node('p', 'scanner-empty', state.mode === 'favorites' ? 'No saved feeds yet.' : 'No feeds loaded. Choose filters and Search.'));
        return;
      }
      for (const station of visible) {
        const row = node('article', 'scanner-feed');
        const play = button(active?.stream === station.stream && !audio.paused ? 'Ⅱ' : '▶'); play.type = 'button';
        play.setAttribute('aria-label', `Play ${station.name}`); play.addEventListener('click', () => void start(station));
        const info = node('div', 'scanner-feed-info'); info.append(node('strong', '', station.name));
        info.append(node('small', '', [station.state || station.stateName, station.codec, station.bitrate ? `${station.bitrate} kbps` : '', station.tags].filter(Boolean).join(' · ') || 'U.S. public stream'));
        const fav = button(state.favorites.some(item => item.stream === station.stream) ? '★' : '☆'); fav.type = 'button';
        fav.title = 'Save or remove favorite'; fav.setAttribute('aria-label', fav.title);
        fav.addEventListener('click', () => {
          const exists = state.favorites.some(item => item.stream === station.stream);
          if (exists) state.favorites = state.favorites.filter(item => item.stream !== station.stream);
          else if (state.favorites.length < 100) state.favorites.push({ ...station });
          else { status.textContent = 'The favorites list is full.'; return; }
          save(); draw();
        });
        row.append(play, info, fav); list.append(row);
      }
    };
    const loadDirectory = async () => {
      state.region = region.value; state.category = category.value; state.stateId = place.value; save();
      const token = ++requestId;
      const stateName = place.selectedOptions[0]?.textContent || '';
      const tag = state.category;
      status.textContent = `Searching U.S. ${stateName} ${category.selectedOptions[0]?.textContent.toLowerCase()} scanner feeds…`;
      stations = []; draw();
      try {
        const result = await api.fetchWidget('scannerStations', { state: stateName, tag });
        if (token !== requestId || state.mode !== 'directory') return;
        stations = (Array.isArray(result?.stations) ? result.stations : []).filter(item => item.name && safeStream(item.stream));
        status.textContent = stations.length ? `${stations.length} playable streams · Radio Browser · United States` : 'No playable feeds found for that selection. Try Public Safety or a nearby state.';
        draw();
      } catch (error) {
        if (token === requestId) { status.textContent = error?.message || 'Could not load scanner feeds.'; draw(); }
      }
    };
    async function start(station) {
      const url = safeStream(station?.stream);
      if (!url) { status.textContent = 'This source does not provide an embeddable stream.'; return; }
      if (active?.stream === url && !audio.paused) { audio.pause(); return; }
      if (audio.src !== url) { audio.pause(); audio.src = url; audio.load(); }
      active = { ...station, stream: url }; title.textContent = active.name; status.textContent = `Connecting to ${active.name}…`;
      try { await audio.play(); status.textContent = `Live · ${active.name}`; }
      catch { status.textContent = `Could not play ${active.name}; the feed may be offline or require a different stream format.`; }
      toggle.textContent = audio.paused ? '▶' : 'Ⅱ'; draw();
    }
    const updateTabs = () => {
      directoryTab.setAttribute('aria-pressed', String(state.mode === 'directory'));
      favoritesTab.setAttribute('aria-pressed', String(state.mode === 'favorites'));
      geography.hidden = state.mode === 'favorites'; custom.hidden = state.mode === 'favorites';
    };
    region.addEventListener('change', () => { state.region = region.value; fillStateList(); draw(); save(); });
    place.addEventListener('change', () => { state.stateId = place.value; save(); });
    category.addEventListener('change', () => { state.category = category.value; save(); });
    search.addEventListener('click', () => void loadDirectory());
    directoryTab.addEventListener('click', () => { state.mode = 'directory'; updateTabs(); if (!stations.length) void loadDirectory(); else draw(); });
    favoritesTab.addEventListener('click', () => { ++requestId; state.mode = 'favorites'; updateTabs(); status.textContent = `${state.favorites.length} saved stream${state.favorites.length === 1 ? '' : 's'}.`; draw(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const stream = safeStream(customUrl.value.trim()); const name = customName.value.trim().slice(0, 120);
      if (!stream || !name) { status.textContent = 'Enter a name and direct public HTTP or HTTPS audio URL.'; return; }
      if (state.favorites.some(item => item.stream === stream)) { status.textContent = 'That stream is already saved.'; return; }
      if (state.favorites.length >= 100) { status.textContent = 'The favorites list is full.'; return; }
      const placeName = place.selectedOptions[0]?.textContent || '';
      state.favorites.push({ id: stream, name, stream, state: placeName, tags: 'Custom public stream' });
      state.mode = 'favorites'; updateTabs(); form.reset(); custom.open = false; save(); draw(); status.textContent = 'Stream saved to Favorites.';
    });
    toggle.addEventListener('click', () => {
      if (!active) { status.textContent = 'Choose a feed first.'; return; }
      if (audio.paused) void audio.play().then(() => { toggle.textContent = 'Ⅱ'; status.textContent = `Live · ${active.name}`; })
        .catch(() => { status.textContent = 'Could not resume this stream.'; });
      else audio.pause();
    });
    stop.addEventListener('click', () => { audio.pause(); audio.removeAttribute('src'); audio.load(); active = null; title.textContent = 'Choose a feed'; toggle.textContent = '▶'; status.textContent = 'Playback stopped.'; draw(); });
    volume.addEventListener('input', () => { audio.volume = Number(volume.value) / 100; state.volume = Number(volume.value); save(); });
    audio.volume = Number(volume.value) / 100;
    audio.addEventListener('playing', () => { toggle.textContent = 'Ⅱ'; draw(); });
    audio.addEventListener('pause', () => { toggle.textContent = '▶'; draw(); });
    audio.addEventListener('error', () => { if (active) status.textContent = `Stream unavailable · ${active.name}`; });
    fillStateList(); category.value = state.category; updateTabs(); draw();
    void loadDirectory();
  }

  return { registry, render };
})();
