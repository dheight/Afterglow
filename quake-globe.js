'use strict';

window.AfterglowQuakeGlobe = (() => {
  const radians = Math.PI / 180;
  const valid = ({ lat, lon }) => Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lon) && Math.abs(lon) <= 180;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const normalizeLongitude = (value) => ((value + 180) % 360 + 360) % 360 - 180;
  function vertex(lon, lat) {
    const x = lon * radians;
    const y = lat * radians;
    const cos = Math.cos(y);
    return [cos * Math.sin(x), Math.sin(y), cos * Math.cos(x)];
  }

  const coastlines = (window.AfterglowQuakeLand || []).map((ring) => {
    const points = [];
    for (let i = 0; i < ring.length; i += 2) points.push(vertex(ring[i], ring[i + 1]));
    return points;
  });
  const stateLines = (window.AfterglowBoundaries?.states || []).map((line) => {
    const points = [];
    for (let i = 0; i < line.length; i += 2) points.push(vertex(line[i], line[i + 1]));
    return points;
  });
  const grid = [];
  for (let lon = -180; lon < 180; lon += 30) {
    grid.push(Array.from({ length: 61 }, (_, i) => vertex(lon, -90 + i * 3)));
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    grid.push(Array.from({ length: 121 }, (_, i) => vertex(-180 + i * 3, lat)));
  }

  function create({ node, button, mode, api }) {
    const root = node('section', 'quake-globe');
    const space = mode === 'space';
    const viewport = node('div', 'quake-globe-view');
    const canvas = node('canvas', 'quake-globe-canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', (space ? 'ISS globe.' : 'Earthquake globe.') + ' Drag or use arrow keys to rotate. Plus and minus zoom. Home resets.');
    const axes = node('div', 'quake-globe-coordinates');
    axes.setAttribute('aria-hidden', 'true');
    const heading = node('div', 'quake-globe-title', space ? 'ISS • ORBIT VIEW' : 'USGS • WORLD VIEW');
    const credit = node('span', 'quake-globe-credit', 'Coastlines: Natural Earth');
    const readout = node('div', 'quake-globe-readout');
    readout.setAttribute('role', 'status');
    readout.hidden = true;
    const tools = node('div', 'quake-globe-controls');
    const control = (value, label, run) => {
      const item = button(value);
      item.setAttribute('aria-label', label);
      item.title = label;
      item.addEventListener('click', run);
      tools.append(item);
    };
    const initial = { lon: -105, lat: 19, zoom: 1 };
    const view = { ...initial };
    let points = [];
    let hits = [];
    let selected;
    let gesture;
    let frame;
    const ctx = canvas.getContext('2d');
    viewport.append(canvas, heading, axes, credit, tools, readout);
    root.append(viewport);
    control('−', 'Zoom out', () => zoom(-.2));
    control('+', 'Zoom in', () => zoom(.2));
    control('Reset', 'Reset globe view', () => {
      Object.assign(view, initial);
      selected = undefined;
      readout.hidden = true;
      schedule();
    });

    function schedule() {
      if (frame === undefined && ctx) frame = requestAnimationFrame(draw);
    }

    function draw() {
      frame = undefined;
      const { width, height } = canvas.getBoundingClientRect();
      if (width < 2 || height < 2) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(width, height) * .425 * view.zoom;
      const cosLon = Math.cos(view.lon * radians);
      const sinLon = Math.sin(view.lon * radians);
      const cosLat = Math.cos(view.lat * radians);
      const sinLat = Math.sin(view.lat * radians);
      function project([x, y, z]) {
        const depth = z * cosLon + x * sinLon;
        return [
          centerX + radius * (x * cosLon - z * sinLon),
          centerY - radius * (y * cosLat - depth * sinLat),
          y * sinLat + depth * cosLat,
        ];
      }

      function strokePaths(paths) {
        ctx.beginPath();
        for (const path of paths) {
          let prev;
          for (const point of path) {
            const next = project(point);
            if (prev) {
              if (prev[2] >= 0 && next[2] >= 0) {
                ctx.lineTo(next[0], next[1]);
              } else if ((prev[2] >= 0) !== (next[2] >= 0)) {
                const factor = prev[2] / (prev[2] - next[2]);
                const x = prev[0] + (next[0] - prev[0]) * factor;
                const y = prev[1] + (next[1] - prev[1]) * factor;
                if (next[2] >= 0) {
                  ctx.moveTo(x, y);
                  ctx.lineTo(next[0], next[1]);
                } else ctx.lineTo(x, y);
              }
            } else if (next[2] >= 0) ctx.moveTo(next[0], next[1]);
            prev = next;
          }
        }
        ctx.stroke();
      }

      const glow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
      glow.addColorStop(0, '#152336');
      glow.addColorStop(.85, '#101623');
      glow.addColorStop(1, '#271b28');
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#e5b152';
      ctx.stroke();
      ctx.fillStyle = '#25454a';
      for (const ring of coastlines) {
        const points = ring.map(project);
        const visible = [];
        let prior = points.at(-1);
        for (const next of points) {
          if ((prior[2] >= 0) !== (next[2] >= 0)) {
            const t = prior[2] / (prior[2] - next[2]);
            visible.push([prior[0] + (next[0] - prior[0]) * t, prior[1] + (next[1] - prior[1]) * t]);
          }
          if (next[2] >= 0) visible.push(next);
          prior = next;
        }
        if (visible.length < 3) continue;
        ctx.beginPath();
        visible.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
        ctx.closePath();
        ctx.fill();
      }
      ctx.lineWidth = .65;
      ctx.strokeStyle = '#543b49';
      strokePaths(grid);
      ctx.lineWidth = 1.05;
      ctx.strokeStyle = '#5accc3';
      strokePaths(coastlines);
      ctx.lineWidth = .5;
      ctx.strokeStyle = '#82919c';
      strokePaths(stateLines);

      hits = [];
      for (const item of points) {
        const [x, y, depth] = project(item.position);
        if (depth < 0) continue;
        const highlighted = selected?.event === item.event;
        const size = highlighted || space ? 5.5 : clamp(item.event.magnitude, 2.5, 9) * .65;
        const color = highlighted ? '#fff0af' : item.event.magnitude >= 5 ? '#ff6eaa' : '#ffd16c';
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = .9;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, size + 3, 0, Math.PI * 2);
        ctx.stroke();
        if (highlighted) {
          ctx.beginPath();
          ctx.moveTo(x - 12, y);
          ctx.lineTo(x - 7, y);
          ctx.moveTo(x + 7, y);
          ctx.lineTo(x + 12, y);
          ctx.stroke();
        }
        hits.push({ item, x, y });
      }

      const degrees = (angle, positive, negative) => Math.abs(angle).toFixed(0) + '°' + (angle >= 0 ? positive : negative);
      axes.textContent = degrees(view.lat, 'N', 'S') + ' / ' + degrees(view.lon, 'E', 'W');
      root.dataset.longitude = view.lon.toFixed(1);
      root.dataset.latitude = view.lat.toFixed(1);
      root.dataset.zoom = view.zoom.toFixed(1);
    }

    function rotate(lon, lat) {
      view.lon = normalizeLongitude(view.lon + lon);
      view.lat = clamp(view.lat + lat, -85, 85);
      schedule();
    }

    function zoom(change) {
      view.zoom = clamp(Math.round((view.zoom + change) * 10) / 10, .8, 2);
      schedule();
    }

    function locate(event) {
      const item = points.find((point) => point.event === event || point.event.key && point.event.key === event.key);
      if (!item) return;
      selected = item;
      view.lon = event.lon;
      view.lat = clamp(event.lat, -85, 85);
      readout.replaceChildren();
      const top = node('div', 'quake-detail-top');
      top.append(node('strong', '', space ? event.title : 'M ' + Number(event.magnitude).toFixed(1) + ' · ' + event.title));
      const close = button('×', 'quake-detail-close');
      close.setAttribute('aria-label', 'Close event details');
      close.addEventListener('click', () => { selected = undefined; readout.hidden = true; schedule(); });
      top.append(close);
      readout.append(top);
      if (!space) {
        const timestamp = Number.isFinite(event.time) ? new Date(event.time).toLocaleString() : 'Time unavailable';
        const depth = Number.isFinite(event.depthKm) ? ' · ' + event.depthKm.toFixed(1) + ' km deep' : '';
        const coordinates = Math.abs(event.lat).toFixed(2) + '°' + (event.lat >= 0 ? 'N' : 'S') +
          ' · ' + Math.abs(event.lon).toFixed(2) + '°' + (event.lon >= 0 ? 'E' : 'W');
        readout.append(node('span', '', timestamp + depth), node('span', '', coordinates));
      }
      if (event.url && api?.openLink) {
        const link = node('button', 'quake-detail-link', space ? 'Mission details' : 'USGS event details');
        link.addEventListener('click', () => void api.openLink(event.url).catch(() => {}));
        readout.append(link);
      }
      readout.hidden = false;
      schedule();
    }

    function focus(event) {
      if (!event || !valid(event)) return;
      selected = undefined;
      view.lon = event.lon;
      view.lat = clamp(event.lat, -85, 85);
      readout.hidden = true;
      schedule();
    }

    function setEvents(events) {
      const selectedKey = selected?.event.key;
      points = events.filter(valid).map((event) => ({ event, position: vertex(event.lon, event.lat) }));
      selected = selectedKey ? points.find(({ event }) => event.key === selectedKey) : undefined;
      if (selected) locate(selected.event);
      else readout.hidden = true;
      schedule();
    }

    function pick(event) {
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      let nearest;
      let distance = 23;
      for (const hit of hits) {
        const delta = Math.hypot(x - hit.x, y - hit.y);
        if (delta < distance) {
          nearest = hit.item;
          distance = delta;
        }
      }
      if (nearest) locate(nearest.event);
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || gesture) return;
      canvas.setPointerCapture(event.pointerId);
      gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (gesture?.pointerId !== event.pointerId) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      gesture.distance += Math.abs(dx) + Math.abs(dy);
      if (gesture.distance >= 3) rotate(-dx * .6 / view.zoom, dy * .6 / view.zoom);
    });
    canvas.addEventListener('pointerup', (event) => {
      if (gesture?.pointerId !== event.pointerId) return;
      if (gesture.distance < 3) pick(event);
      gesture = undefined;
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, () => { gesture = undefined; });
    }
    canvas.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') rotate(-10, 0);
      else if (event.key === 'ArrowRight') rotate(10, 0);
      else if (event.key === 'ArrowUp') rotate(0, 10);
      else if (event.key === 'ArrowDown') rotate(0, -10);
      else if (event.key === '+' || event.key === '=') zoom(.2);
      else if (event.key === '-') zoom(-.2);
      else if (event.key === 'Home') tools.lastElementChild.click();
      else return;
      event.preventDefault();
    });
    new ResizeObserver(schedule).observe(canvas);
    schedule();
    return { root, locate, focus, setEvents, canLocate: valid };
  }

  return { create };
})();
