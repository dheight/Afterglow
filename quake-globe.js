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
  let landDots;
  function getLandDots() {
    if (landDots) return landDots;
    landDots = [];
    const mask = document.createElement('canvas');
    mask.width = 720; mask.height = 360;
    const context = mask.getContext('2d', { willReadFrequently: true });
    if (!context?.getImageData) return landDots;
    context.fillStyle = '#fff';
    for (const ring of window.AfterglowQuakeLand || []) {
      context.beginPath();
      for (let i = 0; i < ring.length; i += 2) {
        const x = (ring[i] + 180) * 2, y = (90 - ring[i + 1]) * 2;
        if (!i) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.closePath(); context.fill();
    }
    const pixels = context.getImageData(0, 0, 720, 360).data;
    for (let lat = -88; lat <= 88; lat += 1.5) {
      const step = 1.5 / Math.max(.18, Math.cos(lat * radians));
      for (let lon = -179; lon < 180; lon += step) {
        const x = Math.min(719, Math.floor((lon + 180) * 2));
        const y = Math.min(359, Math.floor((90 - lat) * 2));
        if (pixels[(y * 720 + x) * 4 + 3] > 100) landDots.push(vertex(lon, lat));
      }
    }
    return landDots;
  }
  for (let lon = -180; lon < 180; lon += 30) {
    grid.push(Array.from({ length: 61 }, (_, i) => vertex(lon, -90 + i * 3)));
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    grid.push(Array.from({ length: 121 }, (_, i) => vertex(-180 + i * 3, lat)));
  }

  function create({ node, button, mode, onSelect, initialView }) {
    const root = node('section', 'quake-globe');
    const space = mode === 'space';
    const viewport = node('div', 'quake-globe-view');
    const canvas = node('canvas', 'quake-globe-canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', space
      ? 'ISS globe. Drag or use arrow keys to rotate. Plus and minus zoom. Home resets.'
      : 'Interactive globe. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom. Enter selects a marker. Home resets.');
    const axes = node('div', 'quake-globe-coordinates');
    axes.setAttribute('aria-hidden', 'true');
    const heading = node('div', 'quake-globe-title', space ? 'ISS • ORBIT VIEW' : mode === 'air' ? 'ADS-B • WORLD VIEW' : 'USGS • WORLD VIEW');
    const credit = node('span', 'quake-globe-credit', 'Coastlines: Natural Earth');
    viewport.append(canvas, heading, axes, credit);
    const detail = node('aside', 'quake-globe-detail');
    detail.hidden = true;
    viewport.append(detail);
    function showDetail(event) {
      detail.replaceChildren();
      detail.hidden = !event || mode !== 'air';
      if (detail.hidden) return;
      const close = button('×');
      close.setAttribute('aria-label', 'Close aircraft details');
      close.addEventListener('click', clearSelection);
      detail.append(node('strong', '', event.title), node('span', '', (event.details || []).join(' · ')), close);
    }
    const instructions = space ? 'Drag to rotate · Select the ISS marker to center it' : 'Drag to rotate · Scroll to zoom · Select a marker';
    const readout = node('div', 'quake-globe-readout', instructions);
    readout.setAttribute('role', 'status');
    const tools = node('div', 'quake-globe-controls');
    const control = (value, label, run) => {
      const item = button(value);
      item.setAttribute('aria-label', label);
      item.title = label;
      item.addEventListener('click', run);
      tools.append(item);
    };
    const initial = { lon: initialView?.lon ?? -105, lat: initialView?.lat ?? 19, zoom: 1 };
    const view = { ...initial };
    let points = [];
    let hits = [];
    let selected;
    let initialized = false;
    let gesture;
    let frame;
    let motion;
    const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    root.append(viewport, tools, readout);
    control('−', 'Zoom out', () => zoom(-.2));
    control('+', 'Zoom in', () => zoom(.2));
    control('Reset', 'Reset globe view', () => {
      stopMotion();
      Object.assign(view, initial);
      clearSelection();
    });

    function clearSelection() {
      selected = undefined;
      showDetail();
      readout.textContent = instructions;
      onSelect?.();
      schedule();
    }

    function schedule() {
      if (frame === undefined && ctx) frame = requestAnimationFrame(draw);
    }

    function draw() {
      frame = undefined;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width < 2 || height < 2) return;
      const ratio = Math.min(devicePixelRatio || 1, 2, 2048 / Math.max(width, height));
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(width, height) * .49 * view.zoom;
      ctx.fillStyle = '#030a08'; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#5c8273'; ctx.beginPath();
      for (let i = 1; i <= 85; i++) {
        const x = ((i * 73.37) % 101) / 101 * width, y = ((i * 47.13) % 103) / 103 * height;
        ctx.rect(x, y, i % 7 === 0 ? 1.5 : .8, i % 7 === 0 ? 1.5 : .8);
      }
      ctx.fill();
      const atmosphere = ctx.createRadialGradient(centerX, centerY, radius * .92, centerX, centerY, radius * 1.07);
      atmosphere.addColorStop(0, '#4bd98800'); atmosphere.addColorStop(.55, '#4bd98835');
      atmosphere.addColorStop(1, '#4bd98800');
      ctx.fillStyle = atmosphere; ctx.beginPath(); ctx.arc(centerX, centerY, radius * 1.07, 0, Math.PI * 2); ctx.fill();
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

      function horizon(a, b) {
        const fraction = a[2] / (a[2] - b[2]);
        const x = a[0] + (b[0] - a[0]) * fraction - centerX;
        const y = a[1] + (b[1] - a[1]) * fraction - centerY;
        const angle = Math.atan2(y, x);
        return { x: centerX + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle), angle };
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
                const { x, y } = horizon(prev, next);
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
      glow.addColorStop(0, '#04100b');
      glow.addColorStop(.85, '#050e0a');
      glow.addColorStop(1, '#0c2114');
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#07170d';
      for (const ring of coastlines) {
        const points = ring.map(project);
        const first = points.findIndex((point) => point[2] >= 0);
        if (first < 0) continue;
        ctx.beginPath();
        let prior = points[first];
        let exit;
        ctx.moveTo(prior[0], prior[1]);
        for (let index = 1; index <= points.length; index++) {
          const next = points[(first + index) % points.length];
          if (prior[2] >= 0 && next[2] < 0) {
            exit = horizon(prior, next);
            ctx.lineTo(exit.x, exit.y);
          } else if (prior[2] < 0 && next[2] >= 0 && exit) {
            const entry = horizon(prior, next);
            const sweep = ((entry.angle - exit.angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
            ctx.arc(centerX, centerY, radius, exit.angle, exit.angle + sweep, sweep < 0);
            exit = undefined;
          }
          if (next[2] >= 0) ctx.lineTo(next[0], next[1]);
          prior = next;
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.lineWidth = .65;
      ctx.strokeStyle = '#214739';
      strokePaths(grid);
      ctx.fillStyle = '#35bc65';
      ctx.beginPath();
      for (const point of getLandDots()) {
        const [x, y, depth] = project(point);
        if (depth <= 0) continue;
        const size = Math.max(.65, Math.min(2, radius / 125)) * (.65 + depth * .35);
        ctx.rect(x - size / 2, y - size / 2, size, size);
      }
      ctx.fill();
      ctx.lineWidth = .8;
      ctx.strokeStyle = '#48ad76';
      strokePaths(coastlines);
      ctx.lineWidth = .5;
      ctx.strokeStyle = '#82919c';
      strokePaths(stateLines);
      if (mode === 'air') {
        const colors = ['#ffb65c', '#9ce57b', '#56e5d0', '#69baff', '#c19aff'];
        for (let band = 0; band < colors.length; band++) {
          ctx.beginPath();
          for (const item of points) {
            const trail = item.event.trail;
            if (!Array.isArray(trail)) continue;
            for (let i = 1; i < trail.length; i++) {
              const a = trail[i - 1], b = trail[i];
              if (!valid(a) || !valid(b) || clamp(Math.floor((b.altitude || 0) / 10000), 0, 4) !== band) continue;
              const p = project(vertex(a.lon, a.lat)), q = project(vertex(b.lon, b.lat));
              if (p[2] < 0 || q[2] < 0) continue;
              ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
            }
          }
          ctx.strokeStyle = colors[band]; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      ctx.restore();
      const shade = ctx.createRadialGradient(centerX - radius * .35, centerY - radius * .4, radius * .2,
        centerX, centerY, radius);
      shade.addColorStop(0, '#aaffcc12'); shade.addColorStop(.72, '#00120b00'); shade.addColorStop(1, '#00100988');
      ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(centerX, centerY, radius, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#5fe49a';
      ctx.stroke();

      hits = [];
      let beams = 0;
      for (const item of points) {
        const [x, y, depth] = project(item.position);
        if (depth < 0) continue;
        const highlighted = selected?.event === item.event;
        let headingAngle = 0;
        if (mode === 'air' && Number.isFinite(item.event.track)) {
          const bearing = item.event.track * radians;
          const lat = item.event.lat * radians, lon = item.event.lon * radians, distance = .002;
          const nextLat = Math.asin(Math.sin(lat) * Math.cos(distance) + Math.cos(lat) * Math.sin(distance) * Math.cos(bearing));
          const nextLon = lon + Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(lat),
            Math.cos(distance) - Math.sin(lat) * Math.sin(nextLat));
          const next = project(vertex(nextLon / radians, nextLat / radians));
          headingAngle = Math.atan2(next[1] - y, next[0] - x) + Math.PI / 2;
          if (highlighted && next[2] > 0) {
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (next[0] - x) * 20, y + (next[1] - y) * 20);
            ctx.strokeStyle = '#b7ffc9'; ctx.lineWidth = 1.5; ctx.stroke();
          }
        }
        const size = highlighted || space ? 5.5 : mode === 'air' ? 4 : Number.isFinite(item.event.size)
          ? clamp(item.event.size, 2, 7) : clamp(item.event.magnitude, 2.5, 9) * .65;
        const color = highlighted ? '#fff0af' : item.event.color || (item.event.magnitude >= 5 ? '#ff6eaa' : '#ffd16c');
        if (mode !== 'air' && (beams < 80 || highlighted)) {
          beams++;
          const dx = x - centerX, dy = y - centerY;
          const distance = Math.hypot(dx, dy);
          const ux = distance < 1 ? .7 : dx / distance, uy = distance < 1 ? -.7 : dy / distance;
          const length = Math.max(15, radius * (highlighted ? .32 : .10 + depth * .13));
          const endX = x + ux * length, endY = y + uy * length;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const ray = ctx.createLinearGradient(x, y, endX, endY);
          ray.addColorStop(0, '#fff9ce');
          ray.addColorStop(.15, '#c6ff8cbb');
          ray.addColorStop(1, '#3cf68b00');
          ctx.strokeStyle = ray;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(endX, endY);
          ctx.lineWidth = highlighted ? 7 : 4; ctx.globalAlpha = .32; ctx.stroke();
          ctx.lineWidth = 1.4; ctx.globalAlpha = .9; ctx.stroke();
          const halo = ctx.createRadialGradient(x, y, 0, x, y, highlighted ? 15 : 9);
          halo.addColorStop(0, '#ffffff'); halo.addColorStop(.25, '#d1ff9fbb'); halo.addColorStop(1, '#29ff7900');
          ctx.globalAlpha = 1; ctx.fillStyle = halo;
          ctx.beginPath(); ctx.arc(x, y, highlighted ? 15 : 9, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = .9;
        ctx.beginPath();
        if (mode === 'air' && Number.isFinite(item.event.track)) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(headingAngle);
          ctx.moveTo(0, -8); ctx.lineTo(2, -2); ctx.lineTo(8, 2); ctx.lineTo(8, 4);
          ctx.lineTo(2, 2); ctx.lineTo(2, 6); ctx.lineTo(4, 8); ctx.lineTo(0, 7);
          ctx.lineTo(-4, 8); ctx.lineTo(-2, 6); ctx.lineTo(-2, 2); ctx.lineTo(-8, 4);
          ctx.lineTo(-8, 2); ctx.lineTo(-2, -2); ctx.closePath();
          ctx.fill(); ctx.restore();
        } else {
          ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fffde4';
          ctx.beginPath(); ctx.arc(x, y, Math.max(1, size * .55), 0, Math.PI * 2); ctx.fill();
        }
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

    function animateView(target) {
      if (motion !== undefined) cancelAnimationFrame(motion);
      if (reducedMotion()) { Object.assign(view, target); schedule(); return; }
      const start = { ...view }, started = performance.now();
      const tick = (time) => {
        const t = Math.min(1, (time - started) / 420), ease = 1 - (1 - t) ** 3;
        view.lon = normalizeLongitude(start.lon + normalizeLongitude(target.lon - start.lon) * ease);
        view.lat = start.lat + (target.lat - start.lat) * ease;
        view.zoom = start.zoom + (target.zoom - start.zoom) * ease;
        schedule();
        if (t < 1) motion = requestAnimationFrame(tick); else motion = undefined;
      };
      motion = requestAnimationFrame(tick);
    }

    function stopMotion() {
      if (motion !== undefined) cancelAnimationFrame(motion);
      motion = undefined;
    }

    function zoom(change) {
      animateView({ ...view, zoom: clamp(view.zoom + change, .8, 2.5) });
    }

    function select(item, center) {
      selected = item;
      showDetail(item.event);
      if (center) {
        animateView({ ...view, lon: item.event.lon, lat: clamp(item.event.lat, -85, 85), zoom: Math.max(view.zoom, 1.7) });
      }
      readout.textContent = mode === 'air'
        ? [item.event.title, Number.isFinite(item.event.altitude) ? Math.round(item.event.altitude).toLocaleString() + ' ft' : '',
          Number.isFinite(item.event.track) ? 'Heading ' + Math.round(item.event.track) + '°' : ''].filter(Boolean).join(' · ')
        : space || mode === 'world' ? item.event.title : instructions;
      onSelect?.(item.event);
      schedule();
    }

    function locate(event) {
      const item = points.find((point) => point.event === event);
      if (item) select(item, true);
    }

    function setEvents(events) {
      const selectedKey = selected?.event.key;
      points = events.filter(valid).map((event) => ({ event, position: vertex(event.lon, event.lat) }));
      selected = selectedKey ? points.find(({ event }) => event.key === selectedKey) : undefined;
      if (!space && mode !== 'air' && !initialized && points.length) {
        initialized = true;
        view.lon = points[0].event.lon;
        view.lat = clamp(points[0].event.lat, -85, 85);
      }
      if (!selected) readout.textContent = instructions;
      showDetail(selected?.event);
      onSelect?.(selected?.event);
      schedule();
    }

    function hitAt(event) {
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = (event.clientX - bounds.left) * canvas.clientWidth / bounds.width;
      const y = (event.clientY - bounds.top) * canvas.clientHeight / bounds.height;
      let nearest;
      let distance = 14;
      for (const hit of hits) {
        const delta = Math.hypot(x - hit.x, y - hit.y);
        if (delta < distance) {
          nearest = hit.item;
          distance = delta;
        }
      }
      return nearest;
    }

    function pick(event) {
      const nearest = hitAt(event);
      if (nearest) select(nearest, true);
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.ctrlKey || gesture) return;
      stopMotion();
      canvas.setPointerCapture(event.pointerId);
      gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!gesture) {
        const hit = hitAt(event);
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        canvas.title = hit ? (hit.event.title || 'Select marker') : '';
        return;
      }
      if (gesture.pointerId !== event.pointerId) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      gesture.distance += Math.abs(dx) + Math.abs(dy);
      if (gesture.distance >= 3) rotate(-dx * .6 / view.zoom, dy * .6 / view.zoom);
    });
    canvas.addEventListener('pointerup', (event) => {
      if (gesture?.pointerId !== event.pointerId) return;
      if (gesture.distance < 3 && !event.ctrlKey) pick(event);
      gesture = undefined;
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, () => { gesture = undefined; });
    }
    canvas.addEventListener('wheel', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault(); event.stopPropagation();
      zoom(clamp(-event.deltaY * .002, -.35, .35));
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') rotate(-10, 0);
      else if (event.key === 'ArrowRight') rotate(10, 0);
      else if (event.key === 'ArrowUp') rotate(0, 10);
      else if (event.key === 'ArrowDown') rotate(0, -10);
      else if (event.key === '+' || event.key === '=') zoom(.2);
      else if (event.key === '-') zoom(-.2);
      else if (event.key === 'Home') tools.lastElementChild.click();
      else if (!space && event.key === 'Enter' && points.length) {
        select(points[(points.indexOf(selected) + 1) % points.length], true);
      }
      else return;
      event.preventDefault();
    });
    new ResizeObserver(schedule).observe(canvas);
    schedule();
    function focus(lon, lat) {
      if (valid({ lon, lat })) animateView({ ...view, lon, lat: clamp(lat, -85, 85) });
    }
    return { root, locate, focus, setEvents, clearSelection, canLocate: valid };
  }

  return { create };
})();
