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
  const registry = {
    'police-scanner': { title: 'Police Scanner', icon: '◉', caption: 'Browse U.S. public-safety scanner feeds by region',
      width: 390, height: 430, category: 'Media' },
  };
  const isPlayableStream = (url) => ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
    !/(^|\.)((broadcastify)|(radioreference))\.com$/i.test(url.hostname);

  function render(content, widget, { node, button, api, save }) {
    const state = widget.extra ??= {};
    state.favorites = Array.isArray(state.favorites) ? state.favorites.slice(0, 100).filter(item =>
      item && typeof item.name === 'string' && typeof item.stream === 'string') : [];
    state.mode = state.mode === 'favorites' ? 'favorites' : 'directory';
    state.region = Object.hasOwn(states, state.region) ? state.region : 'West';
    const root = node('section', 'police-scanner');
    const geography = node('div', 'scanner-geography');
    const region = node('select', 'scanner-region');
    region.setAttribute('aria-label', 'United States region');
    for (const name of Object.keys(states)) {
      const option = node('option', '', name); option.value = name; region.append(option);
    }
    region.value = state.region;
    const place = node('select', 'scanner-state');
    place.setAttribute('aria-label', 'State');
    const browse = button('Browse feeds'); browse.type = 'button';
    geography.append(region, place, browse);
    const note = node('p', 'scanner-note', 'Feed availability varies by county. Browse opens the public directory; feeds play here when you add a direct stream URL.');
    const custom = node('details', 'scanner-custom');
    const summary = node('summary', '', 'Add a public stream');
    const form = node('form', 'scanner-form');
    const name = node('input'); name.type = 'text'; name.maxLength = 120; name.required = true; name.placeholder = 'Feed name';
    name.setAttribute('aria-label', 'Feed name');
    const stream = node('input'); stream.type = 'url'; stream.maxLength = 2048; stream.required = true; stream.placeholder = 'Direct HTTPS stream URL';
    stream.setAttribute('aria-label', 'Direct stream URL');
    const streamState = node('select'); streamState.setAttribute('aria-label', 'Feed state');
    const add = button('Save feed'); add.type = 'submit';
    form.append(name, stream, streamState, add); custom.append(summary, form);
    const nav = node('nav', 'scanner-tabs');
    const directoryTab = button('U.S. directory'); directoryTab.type = 'button';
    const favoritesTab = button('Saved feeds'); favoritesTab.type = 'button';
    nav.append(directoryTab, favoritesTab);
    const status = node('p', 'scanner-status', 'Choose a state to browse its public feeds.'); status.setAttribute('role', 'status');
    const list = node('div', 'scanner-list');
    const current = node('div', 'scanner-current');
    const title = node('strong', 'scanner-current-title', 'Choose a feed');
    const audio = node('audio'); audio.preload = 'none'; audio.hidden = true;
    const controls = node('div', 'scanner-controls');
    const toggle = button('▶'); toggle.type = 'button'; toggle.setAttribute('aria-label', 'Play or pause');
    const stop = button('■'); stop.type = 'button'; stop.setAttribute('aria-label', 'Stop');
    const volumeLabel = node('label', 'scanner-volume-label', 'Volume');
    const volume = node('input'); volume.type = 'range'; volume.min = '0'; volume.max = '100';
    volume.value = String(Number.isFinite(state.volume) ? Math.max(0, Math.min(100, state.volume)) : 70);
    volume.setAttribute('aria-label', 'Scanner volume'); volumeLabel.append(volume);
    controls.append(toggle, stop, volumeLabel); current.append(title, controls);
    root.append(geography, note, custom, nav, status, list, current, audio); content.append(root);
    let active = null;

    const allPlaces = () => Object.values(states).flat();
    const refreshPlaces = () => {
      place.replaceChildren();
      for (const [label, id] of states[state.region]) {
        const option = node('option', '', label); option.value = String(id); place.append(option);
      }
      const picked = states[state.region].some(([, id]) => String(id) === place.value);
      if (!picked) place.selectedIndex = 0;
      streamState.replaceChildren();
      for (const [label, id] of allPlaces()) {
        const option = node('option', '', label); option.value = String(id); streamState.append(option);
      }
      streamState.value = place.value;
    };
    const draw = () => {
      list.replaceChildren();
      const feeds = state.favorites;
      if (state.mode === 'favorites') {
        if (!feeds.length) list.append(node('p', 'scanner-empty', 'No saved streams yet.'));
        for (const feed of feeds) {
          const row = node('article', 'scanner-feed');
          const play = button('▶'); play.type = 'button'; play.setAttribute('aria-label', `Play ${feed.name}`);
          play.addEventListener('click', () => start(feed));
          const text = node('div', 'scanner-feed-info'); text.append(node('strong', '', feed.name));
          text.append(node('small', '', [feed.stateName, feed.region].filter(Boolean).join(' · ') || 'User-saved public stream'));
          const remove = button('×'); remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${feed.name}`);
          remove.addEventListener('click', () => { state.favorites = feeds.filter(item => item.stream !== feed.stream); save(); draw(); });
          row.append(play, text, remove); list.append(row);
        }
      } else {
        const selected = place.selectedOptions[0]?.textContent || 'Select a state';
        const row = node('article', 'scanner-feed scanner-directory-feed');
        const open = button('↗'); open.type = 'button'; open.setAttribute('aria-label', `Browse ${selected} feed directory`);
        open.addEventListener('click', () => openDirectory());
        const text = node('div', 'scanner-feed-info'); text.append(node('strong', '', `${selected} public-safety feeds`));
        text.append(node('small', '', `${state.region} · Open the state directory to browse by county`));
        row.append(open, text); list.append(row);
      }
    };
    const openDirectory = async () => {
      const id = Number(place.value);
      if (!Number.isInteger(id)) return;
      try { await api.openLink(`https://status.broadcastify.com/listen/stid/${id}`); }
      catch { status.textContent = 'Could not open the public feed directory.'; }
    };
    const start = async (feed) => {
      let url;
      try { url = new URL(feed.stream); } catch { status.textContent = 'This feed URL is invalid.'; return; }
      if (!isPlayableStream(url)) { status.textContent = 'Use a direct HTTP or HTTPS audio stream published for in-app playback.'; return; }
      active = feed; audio.src = url.href; audio.load(); title.textContent = feed.name;
      status.textContent = `Connecting to ${feed.name}…`;
      try { await audio.play(); status.textContent = `Live · ${feed.name}`; }
      catch { status.textContent = 'Could not play this stream. It may require a browser page or another player.'; }
      toggle.textContent = audio.paused ? '▶' : 'Ⅱ';
    };
    region.addEventListener('change', () => { state.region = region.value; refreshPlaces(); draw(); save(); });
    place.addEventListener('change', () => { streamState.value = place.value; draw(); });
    browse.addEventListener('click', () => void openDirectory());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      let url;
      try { url = new URL(stream.value.trim()); } catch { status.textContent = 'Enter a valid direct stream URL.'; return; }
      const label = name.value.trim().slice(0, 120);
      if (!label || !isPlayableStream(url)) { status.textContent = 'Enter a feed name and direct stream URL published for in-app playback.'; return; }
      if (state.favorites.some(item => item.stream === url.href)) { status.textContent = 'That stream is already saved.'; return; }
      if (state.favorites.length >= 100) { status.textContent = 'The saved feed list is full.'; return; }
      const pair = allPlaces().find(([, id]) => String(id) === streamState.value);
      state.favorites.push({ id: url.href, name: label, stream: url.href, stateName: pair?.[0] || '', region: state.region });
      state.mode = 'favorites'; form.reset(); custom.open = false; updateTabs(); save(); draw();
      status.textContent = 'Public stream saved.';
    });
    const updateTabs = () => {
      directoryTab.setAttribute('aria-pressed', String(state.mode === 'directory'));
      favoritesTab.setAttribute('aria-pressed', String(state.mode === 'favorites'));
      geography.hidden = state.mode === 'favorites'; note.hidden = state.mode === 'favorites'; custom.hidden = state.mode === 'favorites';
    };
    directoryTab.addEventListener('click', () => { state.mode = 'directory'; updateTabs(); draw(); });
    favoritesTab.addEventListener('click', () => { state.mode = 'favorites'; updateTabs(); status.textContent = `${state.favorites.length} saved stream${state.favorites.length === 1 ? '' : 's'}.`; draw(); });
    toggle.addEventListener('click', () => {
      if (!active) { status.textContent = 'Choose a saved stream first.'; return; }
      if (audio.paused) void audio.play().then(() => { status.textContent = `Live · ${active.name}`; }).catch(() => { status.textContent = 'Could not resume this stream.'; });
      else audio.pause();
    });
    stop.addEventListener('click', () => { audio.pause(); audio.removeAttribute('src'); audio.load(); active = null; title.textContent = 'Choose a feed'; status.textContent = 'Playback stopped.'; toggle.textContent = '▶'; });
    volume.addEventListener('input', () => { audio.volume = Number(volume.value) / 100; state.volume = Number(volume.value); save(); });
    audio.volume = Number(volume.value) / 100;
    audio.addEventListener('playing', () => { toggle.textContent = 'Ⅱ'; });
    audio.addEventListener('pause', () => { toggle.textContent = '▶'; });
    audio.addEventListener('error', () => { if (active) status.textContent = `Stream unavailable · ${active.name}`; });
    refreshPlaces(); updateTabs(); draw();
  }

  return { registry, render };
})();
