'use strict';

window.AfterglowInternetRadio = (() => {
  const registry = {
    'internet-radio': { title: 'Internet Radio', icon: '◖', caption: 'Search, save, and play internet radio stations',
      width: 390, height: 500, category: 'Media' },
  };

  function render(content, widget, { node, button, api, save }) {
    const state = widget.extra ??= {};
    state.favorites = Array.isArray(state.favorites) ? state.favorites.slice(0, 100) : [];
    state.mode = state.mode === 'favorites' ? 'favorites' : 'directory';
    state.radioView = state.radioView === 'dial' ? 'dial' : 'stations';
    const root = node('section', 'internet-radio');
    const search = node('form', 'radio-search');
    const query = node('input', 'radio-query');
    query.type = 'search'; query.maxLength = 80; query.placeholder = 'Station or genre';
    query.value = typeof state.query === 'string' ? state.query.slice(0, 80) : '';
    query.setAttribute('aria-label', 'Search radio stations');
    const field = node('select', 'radio-search-field');
    field.setAttribute('aria-label', 'Search by station or genre');
    for (const [value, title] of [['name','Station'],['tag','Genre']]) {
      const option = node('option', '', title); option.value = value; field.append(option);
    }
    field.value = state.field === 'tag' ? 'tag' : 'name';
    const searchButton = button('Search'); searchButton.type = 'submit';
    const genres = [
      ['rock', 'Rock'], ['metal', 'Metal'], ['alternative', 'Alternative'],
      ['electronic', 'Electronic'], ['rap', 'Rap'], ['hip hop', 'Hip Hop'],
    ];
    const genreBar = node('div', 'radio-genres');
    genreBar.setAttribute('aria-label', 'Station genres');
    const genreButtons = new Map();
    for (const [value, title] of genres) {
      const genre = button(title); genre.type = 'button'; genre.dataset.genre = value;
      genre.setAttribute('aria-pressed', String(state.genre === value));
      genre.addEventListener('click', () => {
        state.genre = value; field.value = 'tag'; query.value = value;
        for (const [key, control] of genreButtons) control.setAttribute('aria-pressed', String(key === value));
        void loadDirectory(value);
      });
      genreButtons.set(value, genre); genreBar.append(genre);
    }
    search.append(query, field, searchButton);
    const custom = node('details', 'radio-custom');
    const customSummary = node('summary', '', 'Add a stream URL');
    const customForm = node('form', 'radio-custom-form');
    const customName = node('input'); customName.type = 'text'; customName.maxLength = 120; customName.required = true; customName.placeholder = 'Station name';
    customName.setAttribute('aria-label', 'Station name');
    const customUrl = node('input'); customUrl.type = 'url'; customUrl.maxLength = 2048; customUrl.required = true; customUrl.placeholder = 'https://… or http://…';
    customUrl.setAttribute('aria-label', 'Station stream URL');
    const customAdd = button('Save station'); customAdd.type = 'submit';
    customForm.append(customName, customUrl, customAdd);
    custom.append(customSummary, customForm);

    const nav = node('nav', 'radio-tabs');
    const directoryTab = button('Directory'); directoryTab.type = 'button';
    const favoritesTab = button('Favorites'); favoritesTab.type = 'button';
    nav.append(directoryTab, favoritesTab);
    const viewNav = node('nav', 'radio-view-tabs');
    const stationsViewButton = button('Stations'); stationsViewButton.type = 'button';
    const dialViewButton = button('◉ Dial'); dialViewButton.type = 'button';
    dialViewButton.title = 'Tune between stations with the rotary dial';
    viewNav.append(stationsViewButton, dialViewButton);
    const status = node('p', 'radio-status', 'Loading popular stations…');
    status.setAttribute('role', 'status');
    const list = node('div', 'radio-stations');
    const dialView = node('section', 'radio-dial-view');
    dialView.hidden = true;
    dialView.setAttribute('aria-label', 'Radio station tuner');
    const dialHeading = node('div', 'radio-dial-heading');
    const dialStationName = node('strong', 'radio-dial-station', 'Choose a station');
    const dialPosition = node('span', 'radio-dial-position', '—');
    dialHeading.append(dialStationName, dialPosition);
    const dialControls = node('div', 'radio-dial-controls');
    const dialPrevious = button('−'); dialPrevious.type = 'button'; dialPrevious.title = 'Previous station';
    const dialFace = node('div', 'radio-dial-face');
    dialFace.tabIndex = 0;
    dialFace.setAttribute('role', 'slider');
    dialFace.setAttribute('aria-label', 'Tune radio station');
    dialFace.setAttribute('aria-valuemin', '1');
    dialFace.setAttribute('aria-valuemax', '1');
    dialFace.setAttribute('aria-valuenow', '1');
    dialFace.setAttribute('aria-valuetext', 'No stations available');
    const dialTicks = node('div', 'radio-dial-ticks');
    const dialKnob = node('div', 'radio-dial-knob');
    const dialNotch = node('span', 'radio-dial-notch');
    dialKnob.append(dialNotch); dialFace.append(dialTicks, dialKnob);
    const dialNext = button('+'); dialNext.type = 'button'; dialNext.title = 'Next station';
    dialControls.append(dialPrevious, dialFace, dialNext);
    const dialScale = node('div', 'radio-dial-scale');
    const dialHint = node('span', 'radio-dial-hint', 'Drag the dial or use arrow keys to tune · release to play');
    dialView.append(dialHeading, dialControls, dialScale, dialHint);
    const nowPlaying = node('div', 'radio-now-playing');
    const audio = node('audio'); audio.preload = 'none'; audio.hidden = true;
    const nowTitle = node('strong', 'radio-now-title', 'Choose a station');
    const nowTrack = node('span', 'radio-now-track', 'Artist and song will appear when the station provides track info.');
    const nowDetail = node('span', 'radio-now-detail', 'Internet radio');
    const playback = node('div', 'radio-playback');
    const toggle = button('▶'); toggle.type = 'button'; toggle.title = 'Play or pause';
    const stop = button('■'); stop.type = 'button'; stop.title = 'Stop';
    const volumeLabel = node('label', 'radio-volume-label', 'Volume');
    const volume = node('input'); volume.type = 'range'; volume.min = '0'; volume.max = '100'; volume.value = String(
      Number.isFinite(state.volume) ? Math.max(0, Math.min(100, state.volume)) : 70);
    volume.setAttribute('aria-label', 'Radio volume');
    volumeLabel.append(volume);
    playback.append(toggle, stop, volumeLabel);
    nowPlaying.append(nowTitle, nowTrack, nowDetail, playback);
    root.append(genreBar, search, custom, nav, viewNav, status, list, dialView, nowPlaying, audio);
    content.append(root);

    let stations = [];
    let generation = 0;
    let activeStation = null;
    let attemptedFallback = false;
    let trackMetadata = '';
    let metadataGeneration = 0;
    let dialIndex = -1;
    let dialStream = '';
    let dialDrag;
    const chronixAggression = {
      id: 'chronix-aggression', name: 'ChroniX Aggression',
      stream: 'https://17653.live.streamtheworld.com/SP_R4206866_SC',
      fallbackStream: 'https://usa19.fastcast4u.com:5720/;', country: 'Canada', codec: 'MP3', bitrate: 256,
      tags: 'rock · metal · heavy metal',
    };
    const bestOfRockHardRock = {
      id: 'best-of-rock-hardrock', name: 'Best of Rock FM - Hard Rock',
      stream: 'https://bestofrockfm.stream.vip/hardrock/mp3-256', country: 'Germany', codec: 'MP3', bitrate: 256,
      tags: 'hard rock · metal · rock',
    };
    const normalizeStream = (value) => {
      try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
      } catch { return ''; }
    };
    customForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const stream = normalizeStream(customUrl.value.trim());
      const name = customName.value.trim().slice(0, 120);
      if (!stream || !name) { status.textContent = 'Enter a station name and a valid HTTP or HTTPS stream URL.'; return; }
      if (state.favorites.some(item => item.stream === stream)) { status.textContent = 'That stream is already saved.'; return; }
      if (state.favorites.length >= 100) { status.textContent = 'The station favorites list is full.'; return; }
      state.favorites.push({ id: stream, name, stream, country: '', codec: '', bitrate: 0, tags: 'Custom station' });
      state.mode = 'favorites'; customForm.reset(); custom.open = false; updateTabs(); save();
      status.textContent = 'Station saved to Favorites.'; drawStations();
    });
    const isFavorite = (station) => state.favorites.some(item => item.stream === station.stream);
    const paintPlayback = () => {
      toggle.textContent = audio.paused ? '▶' : 'Ⅱ';
      toggle.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
      nowTitle.textContent = activeStation?.name || 'Choose a station';
      nowTrack.textContent = activeStation ? trackMetadata || 'Waiting for station track information…' : 'Artist and song will appear when the station provides track info.';
      nowDetail.textContent = activeStation ? [activeStation.country, activeStation.codec, activeStation.bitrate ? `${activeStation.bitrate} kbps` : ''].filter(Boolean).join(' · ') || 'Live stream' : 'Internet radio';
    };
    async function readTrackMetadata(stream, generation = metadataGeneration) {
      if (!api?.fetchWidget || !stream) return;
      try {
        const result = await api.fetchWidget('radioMetadata', { stream });
        if (generation !== metadataGeneration || activeStation?.stream !== stream) return;
        trackMetadata = result?.available && (result.artist || result.title)
          ? [result.artist, result.title].filter(Boolean).join(' — ')
          : 'No artist or song metadata received from this stream.';
      } catch {
        if (generation !== metadataGeneration || activeStation?.stream !== stream) return;
        trackMetadata = 'Track information is unavailable for this station.';
      }
      paintPlayback();
    }
    const play = async (station) => {
      const stream = normalizeStream(station?.stream);
      if (!station?.name || !stream) { status.textContent = 'That station has an invalid stream URL.'; return; }
      if (audio.src !== stream) {
        audio.pause(); audio.src = stream; audio.load();
      }
      attemptedFallback = false;
      metadataGeneration++;
      trackMetadata = '';
      activeStation = { ...station, stream };
      state.lastStation = { name: activeStation.name, stream };
      save(); paintPlayback();
      status.textContent = `Connecting to ${activeStation.name}…`;
      void readTrackMetadata(stream, metadataGeneration);
      try { await audio.play(); status.textContent = `Live · ${activeStation.name}`; }
      catch (error) {
        if (station.fallbackStream && !attemptedFallback) {
          attemptedFallback = true;
          await playFallback(station);
        } else status.textContent = error?.name === 'NotAllowedError' ? 'Press Play to start the station.' : 'Could not play this stream. Try another station or stream URL.';
      }
      paintPlayback();
    };
    const playFallback = async (station) => {
      const stream = normalizeStream(station.fallbackStream);
      if (!stream) return;
      audio.pause(); audio.src = stream; audio.load();
      metadataGeneration++;
      trackMetadata = '';
      activeStation = { ...station, stream };
      status.textContent = `Trying alternate stream for ${station.name}…`;
      void readTrackMetadata(stream, metadataGeneration);
      try { await audio.play(); status.textContent = `Live · ${station.name}`; }
      catch { status.textContent = 'Both ChroniX streams failed. Try again later.'; }
      paintPlayback();
    };
    const drawStations = () => {
      const visible = state.mode === 'favorites' ? state.favorites : stations;
      drawDial(visible);
      list.replaceChildren();
      if (!visible.length) {
        list.append(node('p', 'radio-empty', state.mode === 'favorites' ? 'No saved stations yet.' : 'Search by station name or genre to find stations.'));
        return;
      }
      for (const station of visible) {
        const row = node('article', 'radio-station');
        const playButton = button('▶'); playButton.type = 'button'; playButton.classList.add('radio-station-play');
        playButton.title = `Play ${station.name}`; playButton.setAttribute('aria-label', `Play ${station.name}`);
        playButton.addEventListener('click', () => void play(station));
        const info = node('div', 'radio-station-info');
        info.append(node('strong', 'radio-station-name', station.name));
        const metadata = [station.country, station.codec, station.bitrate ? `${station.bitrate} kbps` : '', station.tags].filter(Boolean).join(' · ');
        info.append(node('small', 'radio-station-meta', metadata || 'Live internet stream'));
        const favorite = button(isFavorite(station) ? '★' : '☆'); favorite.type = 'button';
        favorite.title = isFavorite(station) ? 'Remove favorite' : 'Save favorite';
        favorite.setAttribute('aria-label', favorite.title);
        favorite.setAttribute('aria-pressed', String(isFavorite(station)));
        favorite.addEventListener('click', () => {
          if (isFavorite(station)) state.favorites = state.favorites.filter(item => item.stream !== station.stream);
          else if (state.favorites.length < 100) state.favorites.push({ id: station.id || station.stream, name: station.name,
            stream: station.stream, country: station.country || '', codec: station.codec || '', bitrate: station.bitrate || 0, tags: station.tags || '' });
          else { status.textContent = 'The station favorites list is full.'; return; }
          save(); drawStations();
        });
        row.append(playButton, info, favorite); list.append(row);
      }
    };
    function drawDial(visible = state.mode === 'favorites' ? state.favorites : stations) {
      if (dialStream) {
        const matching = visible.findIndex(item => item.stream === dialStream);
        if (matching >= 0) dialIndex = matching;
        else { dialStream = ''; dialIndex = -1; }
      }
      if (dialIndex < 0 && visible.length) {
        const active = visible.findIndex(item => item.stream === activeStation?.stream);
        dialIndex = active >= 0 ? active : 0;
      }
      if (dialIndex >= visible.length) dialIndex = visible.length - 1;
      if (!visible.length) dialIndex = -1;
      const station = visible[dialIndex];
      if (station) dialStream = station.stream;
      dialStationName.textContent = station?.name || 'No stations available';
      dialPosition.textContent = station ? `${dialIndex + 1} / ${visible.length}` : '—';
      dialFace.setAttribute('aria-valuemin', '1');
      dialFace.setAttribute('aria-valuemax', String(Math.max(1, visible.length)));
      dialFace.setAttribute('aria-valuenow', String(Math.max(1, dialIndex + 1)));
      dialFace.setAttribute('aria-valuetext', station ? `${station.name}, station ${dialIndex + 1} of ${visible.length}` : 'No stations available');
      dialFace.setAttribute('aria-disabled', String(!visible.length));
      dialPrevious.disabled = dialNext.disabled = dialFace.getAttribute('aria-disabled') === 'true';
      const angle = visible.length > 1 ? -135 + 270 * dialIndex / (visible.length - 1) : 0;
      dialKnob.style.setProperty('--dial-angle', `${angle}deg`);
      const start = Math.max(0, Math.min(visible.length - 5, dialIndex - 2));
      dialScale.replaceChildren(...visible.slice(start, start + 5).map((item, offset) => {
        const index = start + offset;
        const mark = button(String(index + 1)); mark.type = 'button';
        mark.classList.toggle('selected', index === dialIndex);
        mark.title = item.name; mark.setAttribute('aria-label', `Tune to ${item.name}`);
        mark.addEventListener('click', () => tuneDial(index, true));
        return mark;
      }));
    }
    function tuneDial(index, startPlayback = false) {
      const visible = state.mode === 'favorites' ? state.favorites : stations;
      if (!visible.length) { dialIndex = -1; drawDial(visible); return; }
      const next = Math.max(0, Math.min(visible.length - 1, index));
      const changed = next !== dialIndex;
      dialIndex = next;
      const station = visible[dialIndex];
      dialStream = station.stream;
      drawDial(visible);
      if (startPlayback && (changed || audio.paused || activeStation?.stream !== station.stream)) void play(station);
    }
    const tuneStep = (delta, startPlayback = true) => tuneDial(dialIndex + delta, startPlayback);
    dialPrevious.addEventListener('click', () => tuneStep(-1));
    dialNext.addEventListener('click', () => tuneStep(1));
    dialFace.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); tuneStep(-1); }
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); tuneStep(1); }
      else if (event.key === 'Home') { event.preventDefault(); tuneDial(0, true); }
      else if (event.key === 'End') { event.preventDefault(); tuneDial((state.mode === 'favorites' ? state.favorites : stations).length - 1, true); }
      else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); tuneDial(dialIndex, true); }
    });
    dialFace.addEventListener('wheel', event => {
      event.preventDefault(); tuneStep(event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    dialFace.addEventListener('pointerdown', event => {
      if (!dialFace.hasAttribute('aria-disabled') || dialFace.getAttribute('aria-disabled') !== 'true') {
        dialDrag = { y: event.clientY, remainder: 0, index: dialIndex };
        dialFace.setPointerCapture(event.pointerId);
      }
    });
    dialFace.addEventListener('pointermove', event => {
      if (!dialDrag) return;
      const dy = dialDrag.y - event.clientY;
      const steps = Math.trunc(dy / 22);
      if (steps && dialDrag.index + steps !== dialIndex) tuneDial(dialDrag.index + steps, false);
    });
    const finishDialDrag = () => {
      if (!dialDrag) return;
      const changed = dialIndex !== dialDrag.index;
      dialDrag = undefined;
      if (changed) tuneDial(dialIndex, true);
    };
    dialFace.addEventListener('pointerup', finishDialDrag);
    dialFace.addEventListener('pointercancel', finishDialDrag);
    const loadDirectory = async (term = query.value) => {
      const text = term.trim();
      state.query = text; state.field = field.value;
      state.genre = field.value === 'tag' && genres.some(([value]) => value === text.toLocaleLowerCase()) ? text.toLocaleLowerCase() : '';
      for (const [key, control] of genreButtons) control.setAttribute('aria-pressed', String(key === state.genre));
      save();
      const token = ++generation;
      state.mode = 'directory'; updateTabs();
      status.textContent = text ? 'Searching Radio Browser…' : 'Loading popular stations…'; list.replaceChildren();
      try {
        const result = await api.fetchWidget('radioStations', { query: text, field: field.value });
        if (token !== generation || state.mode !== 'directory') return;
        stations = (Array.isArray(result?.stations) ? result.stations : []).filter(item => normalizeStream(item.stream) && item.name &&
          !(/^http:/i.test(item.stream) && /hard rock radio fm/i.test(item.name)));
        if (['rock', 'metal'].includes(text.toLocaleLowerCase()) && !stations.some(item => /chronix/i.test(item.name))) {
          stations.unshift(chronixAggression);
        }
        if (['rock', 'metal'].includes(text.toLocaleLowerCase()) && !stations.some(item => /best of rock fm.*hard rock/i.test(item.name))) {
          stations.unshift(bestOfRockHardRock);
        }
        status.textContent = stations.length ? `${stations.length} ${result?.popular ? 'popular ' : ''}stations · Radio Browser directory` : 'No stations found. Try a different search.';
        drawStations();
      } catch (error) {
        if (token === generation) { status.textContent = error?.message || 'Could not search the radio directory.'; list.replaceChildren(); }
      }
    };
    function updateTabs() {
      directoryTab.setAttribute('aria-pressed', String(state.mode === 'directory'));
      favoritesTab.setAttribute('aria-pressed', String(state.mode === 'favorites'));
      search.hidden = state.mode === 'favorites';
      genreBar.hidden = state.mode === 'favorites';
      custom.hidden = state.mode === 'favorites';
      stationsViewButton.setAttribute('aria-pressed', String(state.radioView === 'stations'));
      dialViewButton.setAttribute('aria-pressed', String(state.radioView === 'dial'));
      list.hidden = state.radioView === 'dial';
      dialView.hidden = state.radioView !== 'dial';
    }
    search.addEventListener('submit', event => { event.preventDefault(); void loadDirectory(); });
    directoryTab.addEventListener('click', () => {
      state.mode = 'directory'; updateTabs();
      if (!stations.length) void loadDirectory(state.genre || ''); else drawStations();
    });
    favoritesTab.addEventListener('click', () => { ++generation; state.mode = 'favorites'; updateTabs(); status.textContent = `${state.favorites.length} saved station${state.favorites.length === 1 ? '' : 's'}.`; drawStations(); });
    stationsViewButton.addEventListener('click', () => { state.radioView = 'stations'; save(); updateTabs(); });
    dialViewButton.addEventListener('click', () => { state.radioView = 'dial'; save(); updateTabs(); drawDial(); });
    toggle.addEventListener('click', () => {
      if (!audio.src && state.lastStation) void play(state.lastStation);
      else if (audio.paused && activeStation) void audio.play().then(() => { status.textContent = `Live · ${activeStation.name}`; }).catch(() => { status.textContent = 'Could not resume this stream.'; });
      else audio.pause();
    });
    stop.addEventListener('click', () => { metadataGeneration++; trackMetadata = ''; audio.pause(); audio.removeAttribute('src'); audio.load(); activeStation = null; status.textContent = 'Playback stopped.'; paintPlayback(); });
    volume.addEventListener('input', () => { audio.volume = Number(volume.value) / 100; state.volume = Number(volume.value); save(); });
    audio.volume = Number(volume.value) / 100;
    audio.addEventListener('playing', () => {
      paintPlayback();
      if (activeStation) void readTrackMetadata(activeStation.stream, metadataGeneration);
    });
    audio.addEventListener('pause', paintPlayback);
    audio.addEventListener('error', () => {
      if (activeStation?.fallbackStream && !attemptedFallback) {
        attemptedFallback = true;
        void playFallback(activeStation);
        return;
      }
      const code = audio.error?.code;
      const reason = code === 2 ? 'network error' : code === 3 ? 'decode error' : code === 4 ? 'unsupported stream' : 'stream unavailable';
      status.textContent = `${reason} · ${activeStation?.name || 'station'}; try another station or retry later.`;
      paintPlayback();
    });
    audio.addEventListener('waiting', () => { if (activeStation) status.textContent = `Buffering · ${activeStation.name}`; });
    const metadataTimer = setInterval(() => {
      if (!root.isConnected) { clearInterval(metadataTimer); return; }
      if (!audio.paused && activeStation && !document.hidden && !root.closest('.widget')?.hidden) {
        void readTrackMetadata(activeStation.stream, metadataGeneration);
      }
    }, 20000);
    updateTabs(); paintPlayback(); drawStations();
    void loadDirectory(genres.some(([value]) => value === state.genre) ? state.genre : 'rock');
    if (state.lastStation?.name && normalizeStream(state.lastStation.stream)) {
      activeStation = { ...state.lastStation };
      paintPlayback();
      drawDial();
    }
  }

  return { registry, render };
})();
