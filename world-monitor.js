'use strict';

window.AfterglowWorldMonitor = {
  definition: { title: 'World Monitor', icon: '◎', caption: 'Global events and flights with local 3D terrain', width: 520, height: 560, category: 'Live feeds' },
  render(content, widget, { node, button, api, save, getLayoutWidgets }) {
    const state = widget.extra ??= {};
    const layers = state.worldLayers ??= { flights: true, quakes: true, iss: true, launches: false, weather: false, natural: true, alerts: false };
    layers.disasters ??= true; layers.natural ??= true;
    const root = node('section', 'world-monitor');
    const toolbar = node('div', 'feed-toolbar');
    const toggles = node('div', 'feed-toolbar');
    const status = node('div', 'widget-caption');
    status.setAttribute('role', 'status');
    const readout = node('div', 'widget-caption world-readout');
    readout.hidden = true;
    let selectedMarker, markers = [], terrainCenter, drawFrame;
    let terrainEnabled = state.worldTerrain !== false;
    const terrain = window.AfterglowTerrainView?.create({
      worldMonitor: true,
      onSelect: key => {
        selectedMarker = markers.find(m => m.key === key);
        if (selectedMarker) globe.locate(selectedMarker);
        else globe.clearSelection();
        terrain?.select(key);
      },
      onAvailability: (ok, reason) => {
        if (!ok) { terrainEnabled = false; status.textContent = '3D terrain unavailable · ' + reason; }
        displayMap();
      }
    });
    const terrainToggle = button('3D terrain');
    const focus = button('3D at selection');
    const homeButton = button('Map home');
    function displayMap() {
      terrain?.enable(terrainEnabled);
      globe.root.hidden = terrainEnabled;
      terrainToggle.setAttribute('aria-pressed', String(terrainEnabled));
      terrainToggle.disabled = !terrain || !terrain.available;
      focus.disabled = !selectedMarker || !terrain?.available;
    }
    terrainToggle.addEventListener('click', () => {
      terrainEnabled = !terrainEnabled;
      state.worldTerrain = terrainEnabled; save();
      if (terrainEnabled && !terrainCenter) terrainCenter = home();
      syncTerrain(); displayMap();
    });
    focus.addEventListener('click', () => {
      if (!selectedMarker) return;
      terrainCenter = { latitude: selectedMarker.lat, longitude: selectedMarker.lon };
      terrainEnabled = true; state.worldTerrain = true; save(); syncTerrain(); displayMap();
    });
    homeButton.addEventListener('click', () => {
      terrainCenter = chosenLocation || home(); selectedMarker = undefined;
      globe.clearSelection(); globe.focus(terrainCenter.longitude, terrainCenter.latitude);
      syncTerrain(); displayMap();
    });
    function syncTerrain() {
      terrain?.setState({ center: terrainCenter || home(), selected: selectedMarker?.key,
        trails: true, records: markers.map(m => ({ ...m, kind: m.key.startsWith('flight:') ? 'flight' : 'event',
          type: m.type || '', details: [m.detail].filter(Boolean) })) });
    }
    const globe = window.AfterglowQuakeGlobe.create({ node, button, mode: 'world', onSelect: (event) => {
      selectedMarker = event;
      if (event) focus.disabled = !terrain?.available;
      else focus.disabled = true;
      readout.replaceChildren(document.createTextNode(event ? `${event.title}${event.detail ? ' · ' + event.detail : ''}` : 'Select a marker to center the globe and inspect it.'));
      readout.hidden = !event;
      if (event?.url && /^https:\/\//i.test(event.url) && api?.openLink) {
        const link = button('Open source');
        link.addEventListener('click', () => void api.openLink(event.url).catch(() => { status.textContent = 'Could not open source.'; }));
        readout.append(' ', link);
      }
    }});
    const globeNorth = node('span', 'world-globe-north', '▲ N');
    globeNorth.setAttribute('aria-label', 'North is up');
    globe.root.querySelector('.quake-globe-view')?.append(globeNorth);
    const definitions = [
      ['flights', 'Flights', '#64fce5'], ['quakes', 'Earthquakes', '#ff6eaa'],
      ['iss', 'ISS', '#ffd16c'], ['launches', 'Launch sites', '#a998ff'], ['weather', 'Weather grid', '#69a9ff'],
      ['disasters', 'GDACS disasters', '#ff795e'], ['natural', 'Natural hazards', '#ff9259'], ['alerts', 'NWS alerts', '#fce66a'],
    ];
    const cache = {};
    const errors = {};
    const inFlight = new Set();
    let pending = false, pendingLocationRefresh = false;
    let centerLocation, chosenLocation;
    const flightTracks = new Map();
    const refresh = button('Refresh');
    refresh.addEventListener('click', () => void update(true));
    toolbar.append(refresh, terrainToggle, focus, homeButton);
    const header = node('div', 'world-monitor-header');
    header.append(toolbar);
    const locationForm = node('form', 'feed-toolbar world-location');
    const lat = node('input'), lon = node('input'), go = button('Go');
    lat.type = lon.type = 'number'; lat.min = '-85'; lat.max = '85'; lon.min = '-180'; lon.max = '180';
    lat.step = lon.step = 'any'; lat.placeholder = 'Latitude'; lon.placeholder = 'Longitude';
    lat.setAttribute('aria-label', 'Map latitude'); lon.setAttribute('aria-label', 'Map longitude');
    go.type = 'submit'; locationForm.append(lat, lon, go);
    header.append(locationForm);
    locationForm.addEventListener('submit', e => {
      e.preventDefault();
      if (!lat.value || !lon.value || !lat.checkValidity() || !lon.checkValidity()) return;
      chosenLocation = { latitude: +lat.value, longitude: +lon.value, name: 'Custom location' };
      centerLocation = chosenLocation; terrainCenter = chosenLocation;
      globe.clearSelection(); globe.focus(chosenLocation.longitude, chosenLocation.latitude);
      syncTerrain();
      if (pending) pendingLocationRefresh = true;
      else void update(true);
    });
    for (const [key, label, color] of definitions) {
      const toggle = button(label);
      toggle.classList.add('world-layer-toggle');
      toggle.style.setProperty('--world-key', color);
      toggle.setAttribute('aria-pressed', String(layers[key]));
      toggle.addEventListener('click', () => {
        layers[key] = !layers[key];
        toggle.setAttribute('aria-pressed', String(layers[key]));
        save();
        draw();
        if (layers[key]) void load(key, true);
      });
      toggles.append(toggle);
    }
    root.append(header, toggles, status, globe.root, ...(terrain ? [terrain.frame] : []), readout);
    if (terrainEnabled) { terrainCenter = home(); syncTerrain(); }
    displayMap();
    content.append(root);

    function home() {
      return getLayoutWidgets?.().find((entry) => entry.type === 'weather')?.location ??
        { name: 'Boardman, OR', latitude: 45.8399, longitude: -119.7006 };
    }
    function metrics() {
      const count = {
        flights: cache.flights?.aircraft?.length,
        quakes: cache.quakes?.events?.length,
        iss: cache.iss ? 1 : undefined,
        launches: cache.launches?.length,
        weather: cache.weather?.cells?.length,
        disasters: cache.disasters?.events?.length, natural: cache.natural?.events?.length, alerts: cache.alerts?.alerts?.length,
      };
      const shown = definitions.filter(([key]) => layers[key]).map(([key, label]) =>
        errors[key] ? `${label}: ${errors[key]}` : Number.isFinite(count[key]) ? `${label} ${count[key]}` : `${label} loading`);
      status.textContent = shown.join(' · ') || 'Turn on a data layer to begin.';
      status.title = status.textContent;
    }
    function draw() {
      if (drawFrame !== undefined) cancelAnimationFrame(drawFrame);
      drawFrame = undefined;
      markers = [];
      if (layers.flights) for (const flight of cache.flights?.aircraft || []) markers.push({
        key: 'flight:' + flight.id, title: flight.flight || flight.registration || flight.id.toUpperCase(),
        detail: [flight.type, Number.isFinite(flight.altitude) ? Math.round(flight.altitude).toLocaleString() + ' ft' : '',
          Number.isFinite(flight.speed) ? Math.round(flight.speed) + ' kt' : ''].filter(Boolean).join(' · '),
        lat: flight.lat, lon: flight.lon, altitude: flight.altitude, track: flight.track, type: flight.type,
        trail: flightTracks.get(flight.id) || [], size: 2.6, color: flight.altitude === 0 ? '#ff9a74' : '#64fce5',
      });
      if (layers.quakes) for (const quake of cache.quakes?.events || []) markers.push({
        ...quake, key: 'quake:' + quake.key, title: `M${quake.magnitude.toFixed(1)} · ${quake.title}`,
        detail: Number.isFinite(quake.depthKm) ? quake.depthKm.toFixed(1) + ' km deep' : '',
        size: Math.min(6, 2.5 + quake.magnitude * .45), color: '#ff6eaa',
      });
      if (layers.iss && cache.iss) markers.push({
        ...cache.iss, key: 'space:iss', title: 'International Space Station',
        detail: Number.isFinite(cache.iss.altitude) ? Math.round(cache.iss.altitude) + ' km altitude' : '',
        size: 5.5, color: '#ffd16c',
      });
      if (layers.launches) for (const launch of cache.launches || []) if (Number.isFinite(launch.lat) && Number.isFinite(launch.lon)) markers.push({
        ...launch, key: 'launch:' + launch.name + launch.net, title: launch.name,
        detail: [launch.net, launch.pad, launch.status].filter(Boolean).join(' · '), size: 3.2, color: '#a998ff',
      });
      if (layers.disasters) for (const event of cache.disasters?.events || []) markers.push({
        ...event, key: 'disaster:' + event.key,
        detail: [event.category, event.severity + ' alert', event.time, 'GDACS'].filter(Boolean).join(' · '),
        color: event.severity === 'Red' ? '#ff4e55' : event.severity === 'Orange' ? '#ff9d42' : '#e5d16b', size: 4
      });
      if (layers.natural) for (const event of cache.natural?.events || []) markers.push({
        ...event, key: 'natural:' + event.key, detail: [event.category, event.time, 'NASA EONET'].filter(Boolean).join(' · '),
        color: '#ff9259', size: 4
      });
      if (layers.alerts) for (const [index, alert] of (cache.alerts?.alerts || []).entries()) {
        if (!Number.isFinite(alert.lat) || !Number.isFinite(alert.lon)) continue;
        markers.push({ key: 'alert:' + index + ':' + alert.event, title: alert.event,
          detail: [alert.severity, alert.area, alert.headline, alert.expires].filter(Boolean).join(' · '),
          lat: alert.lat, lon: alert.lon, color: '#fce66a', size: 4, url: alert.url });
      }
      if (layers.weather) for (const [index, cell] of (cache.weather?.cells || []).entries()) {
        const temperature = Number.isFinite(cell.temperature_2m) ? Math.round(cell.temperature_2m) : null;
        const wind = Number.isFinite(cell.wind_speed_10m) ? Math.round(cell.wind_speed_10m) : null;
        const wet = Number.isFinite(cell.precipitation) && cell.precipitation >= .5;
        markers.push({
          key: `weather:${index}:${cell.lat}:${cell.lon}`, title: `Weather · ${temperature === null ? '—' : temperature + '°F'}`,
          detail: [wind === null ? '' : `wind ${wind} km/h`, wet ? `${cell.precipitation} mm rain` : ''].filter(Boolean).join(' · '),
          lat: cell.lat, lon: cell.lon, size: wet ? 4.3 : 3.2,
          color: wet ? '#6d9bff' : temperature === null ? '#69a9ff' : temperature < 40 ? '#63c9eb' : temperature < 68 ? '#65d49c' : '#f0a35b',
        });
      }
      globe.setEvents(markers);
      syncTerrain();
      metrics();
    }
    async function load(key, force = false) {
      if (!layers[key] || inFlight.has(key)) return;
      inFlight.add(key);
      const location = chosenLocation || centerLocation || home();
      const requests = {
        flights: () => api.fetchWidget('airtraffic', { latitude: location.latitude, longitude: location.longitude, radius: 250 }),
        quakes: () => api.fetchWidget('quakes'),
        iss: () => api.fetchWidget('spaceIss'),
        launches: () => api.fetchWidget('spaceLaunches'),
        disasters: () => api.fetchWidget('disasterEvents'),
        natural: () => api.fetchWidget('naturalEvents'),
        alerts: () => api.fetchWidget('weatheralerts', { latitude: location.latitude, longitude: location.longitude }),
        weather: () => api.fetchWidget('weathermap', { latitude: location.latitude, longitude: location.longitude, zoom: 'regional' }),
      };
      try {
        if (!api?.fetchWidget) throw new Error('Live feeds require the desktop app.');
        const result = await requests[key]();
        if (result?.error) throw new Error(result.error);
        if (key === 'flights') {
          cache.flights = result;
          if (!chosenLocation) centerLocation = location;
          const seen = new Set();
          for (const f of result?.aircraft || []) {
            if (!Number.isFinite(f.lat) || !Number.isFinite(f.lon)) continue;
            seen.add(f.id);
            const track = flightTracks.get(f.id) || [];
            const previous = track.at(-1);
            if (!previous || previous.lat !== f.lat || previous.lon !== f.lon || previous.altitude !== f.altitude) {
              track.push({ lat: f.lat, lon: f.lon, altitude: f.altitude, time: Date.now() });
              if (track.length > 120) track.shift();
            }
            flightTracks.set(f.id, track);
          }
          for (const id of flightTracks.keys()) if (!seen.has(id)) flightTracks.delete(id);
        } else if (key === 'quakes') cache.quakes = result;
        else if (key === 'iss') cache.iss = result;
        else if (key === 'launches') cache.launches = result;
        else if (key === 'disasters') cache.disasters = result;
        else if (key === 'natural') cache.natural = result;
        else if (key === 'alerts') cache.alerts = result;
        else cache.weather = result;
        if (result?.feedError) {
          errors[key] = (result.stale ? 'Showing cached data · ' : 'Temporarily unavailable · ') +
            'retry ' + new Date(result.retryAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } else delete errors[key];
      } catch (error) {
        errors[key] = String(error?.message || 'Feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
      } finally {
        inFlight.delete(key);
      }
      if (drawFrame === undefined) drawFrame = requestAnimationFrame(draw);
    }
    async function update(force = false) {
      if (pending) return;
      pending = true;
      status.textContent = 'Updating live feeds…';
      await Promise.all(definitions.filter(([key]) => layers[key]).map(([key]) => load(key, force)));
      pending = false;
      draw();
      if (pendingLocationRefresh) { pendingLocationRefresh = false; void update(true); }
    }
    void update();
    const timer = setInterval(() => {
      if (!root.isConnected) {
        clearInterval(timer);
        if (drawFrame !== undefined) cancelAnimationFrame(drawFrame);
        terrain?.dispose();
      }
      else if (!document.hidden && !root.closest('.widget')?.hidden) void update();
    }, 60000);
  },
};
