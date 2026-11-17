'use strict';

window.AfterglowPublicWidgets = (() => {
  const registry = {
    airquality: { title: 'Air Quality', icon: '◌', caption: 'US AQI, particulate matter and forecast', width: 365, height: 288 },
    weatheralerts: { title: 'Weather Alerts', icon: '△', caption: 'National Weather Service notices near you', width: 365, height: 258 },
    quakes: { title: 'Earthquakes', icon: '⌁', caption: 'Rotatable globe · USGS magnitude 2.5+', width: 430, height: 505 },
    githubstatus: { title: 'GitHub Status', icon: '◉', caption: 'Incidents and service health', width: 360, height: 310 },
    releases: { title: 'Release Watch', icon: '✦', caption: 'Latest stable release for a public GitHub project', width: 360, height: 248 },
  };
  for (const definition of Object.values(registry)) definition.category = 'Live feeds';

  const boardman = { name: 'Boardman, OR', latitude: 45.8399, longitude: -119.7006 };
  const date = (value) => value && Number.isFinite(new Date(value).getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';
  const text = (value) => String(value ?? '').replaceAll('_', ' ');
  const aqiBands = [
    [50, 'Good', '#31d99c'], [100, 'Moderate', '#e5d16b'], [150, 'Unhealthy for sensitive groups', '#ffa96e'],
    [200, 'Unhealthy', '#ff797a'], [300, 'Very unhealthy', '#d49aff'], [Infinity, 'Hazardous', '#ff9fbb'],
  ];

  function render(content, widget, { node, button, api, save, getLayoutWidgets }) {
    const root = node('div', 'feed-widget');
    const header = node('div', 'feed-toolbar');
    const data = node('div', 'feed-data');
    const status = node('p', 'widget-caption feed-status');
    status.setAttribute('role', 'status');
    const label = node('span', 'feed-source');
    const refresh = button('Refresh');
    refresh.addEventListener('click', () => update(true));
    header.append(label, refresh);
    root.append(header, status, data);
    content.append(root);

    const state = widget.extra ??= {};
    const type = widget.type;
    const quakeDetails = (event) => {
      data.replaceChildren();
      data.hidden = !event;
      if (event) data.append(quakeRow(event));
    };
    const globe = type === 'quakes' ? window.AfterglowQuakeGlobe?.create({ node, button, onSelect: quakeDetails }) : null;
    if (globe) {
      root.classList.add('quake-feed');
      data.hidden = true;
      data.setAttribute('aria-live', 'polite');
      root.insertBefore(globe.root, data);
    }
    let generation = 0;
    let busy = false;
    const link = (title, url) => {
      if (typeof url !== 'string' || !url.startsWith('https://')) return node('strong', '', title);
      const item = node('a', 'feed-link', title);
      item.href = url;
      item.addEventListener('click', (event) => {
        event.preventDefault();
        void api?.openLink(url).catch(() => { status.textContent = 'Could not open the link.'; });
      });
      return item;
    };
    const row = (name, detail, url) => {
      const item = node('article', 'feed-row');
      item.append(url ? link(name, url) : node('strong', '', name));
      if (detail) item.append(node('span', 'widget-caption', detail));
      return item;
    };
    const quakeRow = (event) => {
      const detail = row(event.title || 'Earthquake', [
        Number.isFinite(event.magnitude) ? 'M ' + event.magnitude.toFixed(1) : '', date(event.time),
        Number.isFinite(event.depthKm) ? event.depthKm.toFixed(1) + ' km deep' : '',
        Number.isFinite(event.lat) && Number.isFinite(event.lon) ? `${event.lat.toFixed(2)}°, ${event.lon.toFixed(2)}°` : '',
      ].filter(Boolean).join(' · '), event.url);
      const close = button('×', 'quake-detail-close');
      close.setAttribute('aria-label', 'Close earthquake details');
      close.addEventListener('click', () => globe.clearSelection());
      detail.append(close);
      return detail;
    };
    const featured = (heading, caption) => {
      const item = node('div', 'feed-feature');
      item.append(node('strong', '', heading), node('span', '', caption));
      return item;
    };

    if (type === 'releases') {
      const form = node('form', 'feed-toolbar');
      const repo = node('input');
      repo.setAttribute('aria-label', 'GitHub repository');
      repo.placeholder = 'owner/repository';
      repo.value = state.repository || 'electron/electron';
      const submit = node('button', '', 'Watch');
      submit.type = 'submit';
      form.append(repo, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const value = repo.value.trim();
        if (!/^[\w.-]+\/[\w.-]+$/.test(value)) {
          status.textContent = 'Enter a public repository as owner/repository.';
          return;
        }
        state.repository = value;
        save();
        void update(true);
      });
      root.insertBefore(form, status);
    }

    function show(payload) {
      data.replaceChildren();
      if (type === 'airquality') {
        const band = Number.isFinite(payload.aqi) && aqiBands.find(([max]) => payload.aqi <= max);
        const hero = featured(band ? Math.round(payload.aqi) + ' US AQI' : '— US AQI', band ? band[1] : 'Reading unavailable');
        if (band) hero.style.setProperty('--feed-signal', band[2]);
        const units = (value) => Number.isFinite(value) ? value.toFixed(1) + ' µg/m³' : '—';
        data.append(hero, row('PM2.5', units(payload.pm25)), row('PM10', units(payload.pm10)));
        const points = (payload.hourly || []).filter((item) => Number.isFinite(item.aqi)).slice(0, 24);
        if (points.length) {
          const trend = node('div', 'feed-spark');
          trend.setAttribute('role', 'img');
          trend.setAttribute('aria-label', 'Hourly AQI forecast, ' + points.map(({ aqi }) => Math.round(aqi)).join(', '));
          const max = Math.max(50, ...points.map(({ aqi }) => aqi));
          for (const { aqi } of points) {
            const bar = node('span');
            bar.style.height = Math.max(5, 100 * aqi / max) + '%';
            trend.append(bar);
          }
          data.append(node('span', 'widget-caption', 'Hourly forecast · ' + points.length + ' hours'), trend);
        }
      } else if (type === 'quakes') {
        const events = payload.events || [];
        if (globe) {
          globe.setEvents(events);
          return events.some(globe.canLocate) ? '' : 'No mappable events in this feed.';
        }
        if (!events.length) data.append(row('No events in this feed'));
        for (const event of events) data.append(quakeRow(event));
      } else if (type === 'githubstatus') {
        const feature = featured(payload.description || 'Status unknown', 'GitHub Status');
        feature.dataset.indicator = payload.indicator || 'none';
        data.append(feature);
        for (const incident of payload.incidents || []) data.append(row(incident.name, text(incident.status), incident.url));
        for (const component of (payload.components || []).slice(0, 12)) data.append(row(component.name, text(component.status)));
      } else if (type === 'weatheralerts') {
        const alerts = payload.alerts || [];
        if (!alerts.length) data.append(featured('No active notices', 'National Weather Service'));
        for (const alert of alerts) {
          data.append(row(alert.headline || alert.event, [text(alert.severity), date(alert.expires)].filter(Boolean).join(' · '), alert.url));
        }
      } else {
        data.append(featured(payload.tag || 'No release found', payload.name || 'Latest stable release'));
        data.append(row('Open release notes', date(payload.published), payload.url));
      }
    }

    async function update(force = false) {
      if (busy && !force) return;
      const id = ++generation;
      busy = true;
      const location = getLayoutWidgets?.().find((entry) => entry.type === 'weather')?.location || boardman;
      const needsLocation = type === 'airquality' || type === 'weatheralerts';
      const sources = { airquality: 'Open-Meteo / CAMS', weatheralerts: 'NWS', quakes: 'USGS · past 24 hours', githubstatus: 'GitHub Status', releases: state.repository || 'electron/electron' };
      label.textContent = needsLocation ? location.name + ' · ' + sources[type] : sources[type];
      status.textContent = 'Updating…';
      try {
        if (!api?.fetchWidget) throw new Error('Live feeds require the desktop app.');
        const payload = await api.fetchWidget(type, needsLocation
          ? { latitude: location.latitude, longitude: location.longitude }
          : type === 'releases' ? { repository: state.repository || 'electron/electron' } : undefined);
        if (id !== generation) return;
        status.textContent = show(payload) || '';
      } catch (error) {
        if (id === generation) status.textContent = String(error?.message || 'Feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
      } finally { if (id === generation) busy = false; }
    }
    void update();
    const timer = setInterval(() => {
      if (!root.isConnected) clearInterval(timer);
      else if (!document.hidden && !root.closest('.widget')?.hidden) void update();
    }, type === 'quakes' ? 120000 : 5 * 60 * 1000);
  }

  return { registry, render };
})();
