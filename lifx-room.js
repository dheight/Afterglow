'use strict';

window.AfterglowLifxRoom = (() => {
  const registry = { 'lifx-room': { title: 'LIFX Room Studio', icon: '◈', caption: 'Place lights in 3D and run spatial effects', width: 560, height: 560, category: 'Smart home' } };
  const modes = { aurora: 'Aurora', pulse: 'Spatial pulse', chase: 'Neon chase', dusk: 'Warm dusk', screen: 'Screen sync', audio: 'Audio-file visualizer' };
  const clamp = (x, lower, upper) => Math.min(upper, Math.max(lower, x));
  const MONSTER_ID = 'monster-neon';

  // Approximate plan traced from the supplied perspective illustration.
  // Coordinates use the same normalized floor space as the light fixtures.
  const apartmentOutline = [[.02,.15],[.31,.15],[.31,.02],[.98,.02],[.98,.98],[.02,.98]];
  const apartmentRooms = [
    ['Living / dining', .02,.38,.44,.98, '#507793'],
    ['Kitchen', .02,.15,.31,.38, '#577f7d'],
    ['Bedroom', .31,.02,.52,.51, '#726298'],
    ['Bedroom', .52,.02,.74,.51, '#726298'],
    ['Bedroom', .74,.02,.98,.48, '#726298'],
    ['Hall', .31,.51,.83,.65, '#587387'],
    ['Utility', .44,.65,.61,.98, '#526e78'],
    ['Bath', .61,.65,.80,.98, '#4c827e'],
    ['Bath / storage', .83,.48,.98,.98, '#4c827e'],
  ];
  const apartmentWalls = [
    [.31,.15,.31,.50], [.52,.02,.52,.51], [.74,.02,.74,.48],
    [.31,.51,.36,.51], [.42,.51,.56,.51], [.62,.51,.74,.51],
    [.74,.48,.83,.48], [.89,.48,.98,.48],
    [.44,.65,.50,.65], [.56,.65,.65,.65], [.71,.65,.80,.65],
    [.44,.65,.44,.98], [.61,.65,.61,.98], [.80,.65,.80,.98],
    [.83,.48,.83,.72], [.83,.76,.98,.76],
  ];

  function render(content, widget, { node, button, save, api }) {
    const state = widget.extra ??= {};
    const fixtures = state.fixtures ??= {};
    const dimensions = state.dimensions ??= { x: 8, y: 4, z: 2.5 };
    state.mode = Object.hasOwn(modes, state.mode) ? state.mode : 'aurora';
    const room = node('section', 'lifx-room');
    content.append(room);
    const status = node('p', 'widget-caption lifx-room-status');
    status.setAttribute('role', 'status');
    const error = (reason) => String(reason?.message || 'Request failed.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
    let bulbs = [];
    let selected = '';
    let rotation = Math.PI * .18;
    let tilt = .72;
    let floorZoom = clamp(Number(state.floorZoom) || 1.35, 1, 3);
    let drag;
    let audioFile;
    let audioRun;
    let running = false;
    let working = false;
    let polling = false;
    let updateTimer;

    const canvas = node('canvas', 'lifx-room-map');
    canvas.tabIndex = 0;
    const viewSize = node('input');
    viewSize.type = 'range';
    viewSize.min = '132';
    viewSize.max = '400';
    viewSize.step = '8';
    viewSize.value = String(clamp(state.viewHeight ?? 208, 132, 400));
    canvas.style.height = viewSize.value + 'px';
    viewSize.setAttribute('aria-label', 'Room view height');
    const viewSizeLabel = node('label', 'lifx-room-slider');
    const viewSizeOutput = node('output', '', viewSize.value + ' px');
    viewSizeLabel.append(node('span', '', 'Room view size'), viewSize, viewSizeOutput);
    viewSize.addEventListener('input', () => {
      canvas.style.height = viewSize.value + 'px';
      viewSizeOutput.textContent = viewSize.value + ' px';
    });
    viewSize.addEventListener('change', () => { state.viewHeight = Number(viewSize.value); save(); });
    canvas.setAttribute('aria-label', 'Room model. Drag or use arrow keys to rotate.');
    const plan = node('select');
    plan.setAttribute('aria-label', 'Room floor plan');
    for (const [value, title] of [['apartment','Apartment floor plan'],['grid','Plain room grid']]) {
      const option = node('option', '', title);
      option.value = value;
      plan.append(option);
    }
    plan.value = state.floorPlan === 'grid' ? 'grid' : 'apartment';
    plan.addEventListener('change', () => {
      state.floorPlan = plan.value;
      save();
      paint();
    });
    const points = node('div', 'lifx-room-fixtures');
    const axes = node('div', 'lifx-room-axes');
    const bar = node('div', 'lifx-room-toolbar');
    const mode = node('select');
    mode.setAttribute('aria-label', 'Room effect');
    for (const [value, title] of Object.entries(modes)) {
      const option = node('option', '', title);
      option.value = value;
      mode.append(option);
    }
    mode.value = state.mode;
    const display = node('select', 'lifx-room-display');
    display.setAttribute('aria-label', 'Screen sync display');
    const audio = node('input');
    audio.type = 'file';
    audio.accept = 'audio/*';
    audio.setAttribute('aria-label', 'Audio file');
    const action = (title, callback) => {
      const control = button(title);
      control.addEventListener('click', callback);
      return control;
    };
    const intensity = node('input');
    intensity.type = 'range';
    intensity.min = '5';
    intensity.max = '100';
    intensity.value = String(state.intensity ?? 60);
    intensity.setAttribute('aria-label', 'Maximum effect brightness');
    const intensityLabel = node('label', 'lifx-room-slider');
    const percent = node('output', '', intensity.value + '%');
    intensityLabel.append(node('span', '', 'Maximum brightness'), intensity, percent);

    const minimum = node('input');
    minimum.type = 'range';
    minimum.min = '0';
    minimum.max = intensity.value;
    minimum.value = String(Math.min(state.minimum ?? 5, Number(intensity.value)));
    minimum.setAttribute('aria-label', 'Minimum effect brightness');
    const minimumLabel = node('label', 'lifx-room-slider');
    const minimumPercent = node('output', '', minimum.value + '%');
    minimumLabel.append(node('span', '', 'Minimum brightness'), minimum, minimumPercent);

    function updateBrightnessLimits(persist = false) {
      const max = Number(intensity.value);
      minimum.max = String(max);
      if (Number(minimum.value) > max) minimum.value = String(max);
      intensity.min = minimum.value;
      percent.textContent = max + '%';
      minimumPercent.textContent = minimum.value + '%';
      if (persist) {
        state.intensity = max;
        state.minimum = Number(minimum.value);
        save();
      }
    }

    intensity.addEventListener('input', () => updateBrightnessLimits());
    intensity.addEventListener('change', () => updateBrightnessLimits(true));
    minimum.addEventListener('input', () => updateBrightnessLimits());
    minimum.addEventListener('change', () => updateBrightnessLimits(true));
    const tempo = node('select');
    tempo.setAttribute('aria-label', 'Effect speed');
    for (const [speed, title] of [[.5,'Slow'],[1,'Normal'],[1.75,'Fast']]) {
      const item = node('option', '', title);
      item.value = speed;
      tempo.append(item);
    }
    tempo.value = String(state.tempo || 1);
    tempo.addEventListener('change', () => { state.tempo = Number(tempo.value); save(); });
    const startBtn = action('Start effect', () => void start());
    const stopBtn = action('Stop', () => void stop());
    const discoverBtn = action('Find lights', () => void discover(true));
    const monsterHelp = node('p', 'widget-caption', 'Monster Neon control uses Monster Smart Desktop with Razer Chroma enabled. Sign in to Monster Smart Desktop and keep it and Razer Synapse running while the effect is active.');
    const resetView = action('Reset view', () => { rotation = Math.PI * .18; tilt = .72; paint(); });
    const mapTools = node('div', 'lifx-room-toolbar');
    const floorZoomReadout = node('output', '', Math.round(floorZoom * 100) + '%');
    const adjustFloorZoom = (change) => {
      floorZoom = clamp(Math.round((floorZoom + change) * 10) / 10, 1, 3);
      state.floorZoom = floorZoom;
      floorZoomReadout.textContent = Math.round(floorZoom * 100) + '%';
      save();
      paint();
    };
    mapTools.append(
      node('span', 'widget-caption', 'Front of room ↔ display'),
      action('−', () => adjustFloorZoom(-.1)),
      floorZoomReadout,
      action('+', () => adjustFloorZoom(.1)),
      action('Reset view', () => { rotation = Math.PI * .18; tilt = .72; floorZoom = 1.35; state.floorZoom = floorZoom; floorZoomReadout.textContent = '135%'; save(); paint(); }),
    );
    const dimensionEditor = node('details', 'lifx-room-dimensions');
    dimensionEditor.append(node('summary', '', 'Room dimensions'));
    const dimensionForm = node('div', 'lifx-room-dimension-grid');
    for (const [axis, title] of [['x', 'Width'], ['y', 'Depth'], ['z', 'Height']]) {
      const label = node('label', '', title + ' (m)');
      const input = node('input');
      input.type = 'number';
      input.min = '.1';
      input.max = '100';
      input.step = '.1';
      input.value = dimensions[axis];
      input.addEventListener('change', () => {
        dimensions[axis] = clamp(Number(input.value) || dimensions[axis], .1, 100);
        input.value = dimensions[axis];
        save();
        renderAxes();
        paint();
      });
      label.append(input);
      dimensionForm.append(label);
    }
    dimensionEditor.append(dimensionForm);
    bar.append(mode, tempo, startBtn, stopBtn);
    room.append(status, plan, canvas, mapTools, viewSizeLabel, dimensionEditor, discoverBtn, monsterHelp, points, axes, bar, display, audio, intensityLabel, minimumLabel);

    function line(ctx, a, b) {
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    function paint() {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pixelsWide = Math.round(canvas.clientWidth * ratio);
      const pixelsHigh = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width / ratio;
      const h = canvas.height / ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const styles = getComputedStyle(canvas);
      const accent = styles.getPropertyValue('--accent').trim() || '#80fdf5';
      const max = Math.max(dimensions.x, dimensions.y, dimensions.z);
      const zoom = Math.min(w * .64, h * .61) / max * floorZoom;
      function p(x, y, z) {
        const dx = (x - .5) * dimensions.x;
        const dy = (y - .5) * dimensions.y;
        const dz = (z - .5) * dimensions.z;
        const horizontal = dx * Math.cos(rotation) - dy * Math.sin(rotation);
        const depth = dx * Math.sin(rotation) + dy * Math.cos(rotation);
        return [w / 2 + horizontal * zoom, h / 2 + (depth * Math.sin(tilt) - dz * Math.cos(tilt)) * zoom];
      }
      if (plan.value === 'apartment') {
        const polygon = (coords) => {
          ctx.beginPath();
          coords.forEach(([x,y], index) => {
            if (index) ctx.lineTo(x,y);
            else ctx.moveTo(x,y);
          });
          ctx.closePath();
        };
        ctx.fillStyle = '#162433';
        polygon(apartmentOutline.map(([x,y]) => p(x,y,0)));
        ctx.fill();
        for (const [label,x1,y1,x2,y2,color] of apartmentRooms) {
          ctx.globalAlpha = .36;
          ctx.fillStyle = color;
          polygon([[x1,y1],[x2,y1],[x2,y2],[x1,y2]].map(([x,y]) => p(x,y,0)));
          ctx.fill();
          ctx.globalAlpha = .92;
          ctx.fillStyle = '#e0e8f3';
          ctx.textAlign = 'center';
          ctx.font = '9px system-ui';
          const [x,y] = p((x1+x2)/2,(y1+y2)/2,0);
          ctx.fillText(label,x,y,Math.max(20,zoom*dimensions.x*(x2-x1)*.9));
        }
        ctx.textAlign = 'start';
        const walls = apartmentOutline.map(([x,y], index) => [x,y,...apartmentOutline[(index+1)%apartmentOutline.length]]);
        for (const [x1,y1,x2,y2] of [...walls,...apartmentWalls]) {
          const low = p(x1,y1,0), high = p(x1,y1,.10);
          const end = p(x2,y2,0), top = p(x2,y2,.10);
          polygon([low,end,top,high]);
          ctx.globalAlpha = .32;
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.globalAlpha = .82;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1;
          line(ctx,high,top);
        }
      } else {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = .23;
        ctx.lineWidth = 1;
        for (let index = 0; index <= 10; index++) {
          const n = index / 10;
          line(ctx, p(n, 0, 0), p(n, 1, 0));
          line(ctx, p(0, n, 0), p(1, n, 0));
        }
        const corners = [[0,0], [1,0], [1,1], [0,1]];
        ctx.globalAlpha = .62;
        for (const [i, [x,y]] of corners.entries()) {
          const [nextX, nextY] = corners[(i + 1) % corners.length];
          line(ctx, p(x,y,0), p(x,y,1));
          line(ctx, p(x,y,1), p(nextX,nextY,1));
        }
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#f95bb3';
      ctx.lineWidth = 2;
      line(ctx, p(.2,0,.27), p(.8,0,.27));
      const position = ([id, place]) => ({ id, place, bulb: id === MONSTER_ID ? { label: 'Monster Neon' } : bulbs.find((bulb) => bulb.id === id), pixel: p(place.x, place.y, place.z) });
      for (const { id, place, bulb, pixel: [x,y] } of Object.entries(fixtures).map(position).sort((a,b) => a.pixel[1] - b.pixel[1])) {
        const color = id === MONSTER_ID ? '#ff63d8' : bulb ? `hsl(${bulb.hue || 0} ${bulb.saturation || 0}% ${bulb.power ? 66 : 42}%)` : accent;
        if (id === MONSTER_ID) {
          const half = (place.length || 3.66) / (2 * dimensions.x);
          const start = p(clamp(place.x - half, 0, 1), place.y, place.z);
          const end = p(clamp(place.x + half, 0, 1), place.y, place.z);
          ctx.globalAlpha = .9;
          ctx.strokeStyle = color;
          ctx.lineWidth = 5;
          ctx.shadowColor = color;
          ctx.shadowBlur = 12;
          line(ctx, start, end);
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        }
        ctx.globalAlpha = .48;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        line(ctx, [x,y], p(place.x, place.y, 0));
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 13;
        ctx.beginPath();
        ctx.arc(x,y, id === selected ? 5 : 3.5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (id === selected) {
          ctx.strokeStyle = '#fff';
          ctx.beginPath();
          ctx.arc(x,y,8,0,2 * Math.PI);
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.font = '11px system-ui';
          ctx.fillText(bulb?.label || 'Placed light', Math.max(4, Math.min(w - 92, x + 12)), Math.max(12, y - 6), 88);
        }
      }
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });
    const move = (event) => {
      if (drag?.id !== event.pointerId || !(event.buttons & 1)) return;
      rotation += (event.clientX - drag.x) * .012;
      tilt = clamp(tilt + (event.clientY - drag.y) * .012, .15, 1.48);
      drag.x = event.clientX; drag.y = event.clientY;
      paint();
    };
    const release = (event) => { if (drag?.id === event.pointerId || event.type === 'blur') drag = undefined; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    canvas.addEventListener('keydown', (event) => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      if (event.key === 'ArrowRight') rotation += .14;
      if (event.key === 'ArrowLeft') rotation -= .14;
      if (event.key === 'ArrowUp') tilt = clamp(tilt - .1, .15, 1.48);
      if (event.key === 'ArrowDown') tilt = clamp(tilt + .1, .15, 1.48);
      paint();
    });
    const resize = new ResizeObserver(paint);
    resize.observe(canvas);

    function renderAxes() {
      axes.replaceChildren();
      const place = fixtures[selected];
      if (!place) return;
      for (const [axis, title] of [['x', 'Left to right'], ['y', 'Front to back'], ['z', 'Height']]) {
        const label = node('label', 'lifx-room-slider');
        const field = node('input');
        field.type = 'range';
        field.min = '0';
        field.max = '100';
        field.value = String(place[axis] * 100);
        field.disabled = running;
        const meter = node('output', '', (place[axis] * dimensions[axis]).toFixed(2) + ' m');
        field.addEventListener('input', () => {
          place[axis] = Number(field.value) / 100;
          meter.textContent = (place[axis] * dimensions[axis]).toFixed(2) + ' m';
          paint();
        });
        field.addEventListener('change', save);
        label.append(node('span', '', title), field, meter);
        axes.append(label);
      }
    }

    function renderFixtures() {
      points.replaceChildren();
      const known = new Map(bulbs.map(({id,label}) => [id,label]));
      for (const [id, place] of Object.entries(fixtures)) {
        const row = node('div', 'lifx-room-fixture');
        const choose = action(known.get(id) || place.label || 'Offline light', () => {
          selected = id; renderFixtures(); renderAxes(); paint();
        });
        choose.setAttribute('aria-pressed', String(selected === id));
        const remove = action('Remove', () => {
          delete fixtures[id];
          if (selected === id) selected = Object.keys(fixtures)[0] || '';
          save(); renderFixtures(); renderAxes(); paint();
        });
        remove.disabled = running;
        row.append(choose, remove);
        points.append(row);
      }
      for (const bulb of bulbs.filter(({id}) => !Object.hasOwn(fixtures, id))) {
        const add = action('Place ' + bulb.label, () => {
          const part = Object.keys(fixtures).length;
          fixtures[bulb.id] = { label: bulb.label, x: [ .2, .8, .5 ][part % 3], y: .30 + .15 * (part % 4), z: .5 };
          selected = bulb.id; save(); renderFixtures(); renderAxes(); paint();
        });
        add.disabled = running || Object.keys(fixtures).length >= 16;
        points.append(add);
      }
      if (!Object.hasOwn(fixtures, MONSTER_ID)) {
        const addMonster = action('Place Monster Neon · hallway', () => {
          fixtures[MONSTER_ID] = { label: 'Monster Neon · hallway', x: .57, y: .58, z: .68, length: 3.66 };
          selected = MONSTER_ID;
          save(); renderFixtures(); renderAxes(); paint();
        });
        addMonster.disabled = running || Object.keys(fixtures).length >= 16;
        points.append(addMonster);
      }
      updateControls();
    }

    async function discover(refresh = false) {
      discoverBtn.disabled = true;
      try {
        const result = await api.fetchWidget('lifx', { refresh });
        bulbs = result?.lights || [];
        if (!running) status.textContent = bulbs.length ? 'Place lights, then choose an effect.' : 'No LAN lights found.';
        renderFixtures(); renderAxes(); paint();
      } catch (reason) { status.textContent = error(reason); }
      finally { discoverBtn.disabled = false; }
    }

    async function closeAudio() {
      if (!audioRun) return;
      const { context, source, timer } = audioRun;
      audioRun = undefined;
      clearInterval(timer);
      try { source.stop(); } catch { /* Already ended. */ }
      await context.close().catch(() => {});
    }

    async function startAudio() {
      if (!audioFile) throw new Error('Choose an audio file first.');
      if (audioFile.size > 30 * 1024 * 1024) throw new Error('Choose an audio file below 30 MB.');
      const context = new AudioContext();
      try {
        await context.resume();
        const buffer = await context.decodeAudioData(await audioFile.arrayBuffer());
        const source = context.createBufferSource();
        const analyser = context.createAnalyser();
        const gain = context.createGain();
        gain.gain.value = .6;
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = .48;
        source.buffer = buffer;
        source.connect(analyser).connect(gain).connect(context.destination);
        const values = new Uint8Array(analyser.frequencyBinCount);
        const bins = [[45,220], [220,2400], [2400,9000]].map(([low, high]) => [
          Math.floor(low * analyser.fftSize / context.sampleRate), Math.min(values.length, Math.ceil(high * analyser.fftSize / context.sampleRate)),
        ]);
        const timer = setInterval(() => {
          analyser.getByteFrequencyData(values);
          const bands = bins.map(([low, high]) => {
            let total = 0;
            for (let index = low; index < high; index++) total += values[index];
            return clamp(total / Math.max(1, high - low) / 175, 0, 1);
          });
          void api.pushLifxRoomAudio({ roomId: widget.id, bands }).catch(() => {});
        }, 350);
        audioRun = { context, source, timer };
        source.onended = () => { if (audioRun?.source === source) void stop(); };
      } catch (reason) {
        await context.close().catch(() => {});
        throw reason;
      }
    }

    async function start() {
      if (working || !api?.startLifxRoom) return;
      working = true;
      updateControls();
      try {
        if (mode.value === 'audio') await startAudio();
        const placed = Object.entries(fixtures).map(([id, place]) => ({ id, ...place }));
        await api.startLifxRoom({
          roomId: widget.id, mode: mode.value, displayId: display.value, fixtures: placed,
          strength: Number(intensity.value) / 100, minimum: Number(minimum.value), tempo: Number(tempo.value),
        });
        if (!room.isConnected) {
          await api.stopLifxRoom(widget.id);
          await closeAudio();
          return;
        }
        running = true;
        audioRun?.source.start();
        status.textContent = 'Effect active on powered-on placed lights.';
      } catch (reason) {
        await closeAudio();
        status.textContent = error(reason);
      } finally {
        working = false;
        renderFixtures(); renderAxes();
      }
    }

    async function stop() {
      if (working) return;
      working = true;
      updateControls();
      try {
        await api.stopLifxRoom(widget.id);
        await closeAudio();
        running = false;
        status.textContent = 'Effect stopped.';
      } catch (reason) { status.textContent = error(reason); }
      finally { working = false; renderFixtures(); renderAxes(); }
    }

    function updateControls() {
      display.hidden = mode.value !== 'screen';
      audio.hidden = mode.value !== 'audio';
      tempo.hidden = ['audio', 'screen'].includes(mode.value);
      mode.disabled = running || working;
      display.disabled = audio.disabled = intensity.disabled = minimum.disabled = tempo.disabled = running || working;
      startBtn.disabled = working || running || !api?.startLifxRoom || !Object.keys(fixtures).length ||
        (mode.value === 'screen' && !display.value) || (mode.value === 'audio' && !audioFile);
      stopBtn.disabled = working || !running;
    }

    async function update() {
      if (!room.isConnected) {
        clearInterval(updateTimer);
        resize.disconnect();
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        window.removeEventListener('blur', release);
        if (running && mode.value !== 'screen') void stop();
        return;
      }
      if (!api?.getLifxRoomStatus || working || polling) return;
      polling = true;
      try {
        const result = await api.getLifxRoomStatus();
        const wasRunning = running;
        running = result.roomId === widget.id;
        if (running) {
          status.textContent = result.error || `${modes[result.mode]} active · ${result.updating} powered-on light(s).`;
          const current = await api.fetchWidget('lifx').catch(() => null);
          if (current?.lights) {
            bulbs = current.lights;
            paint();
          }
        } else if (wasRunning) {
          await closeAudio();
          status.textContent = result.error || 'Effect stopped.';
        }
        if (wasRunning !== running) { renderFixtures(); renderAxes(); }
      } catch (reason) { status.textContent = error(reason); }
      finally { polling = false; }
    }

    mode.addEventListener('change', () => { state.mode = mode.value; save(); updateControls(); });
    display.addEventListener('change', () => { state.displayId = display.value; save(); updateControls(); });
    audio.addEventListener('change', () => { audioFile = audio.files[0]; updateControls(); });
    if (api?.getLifxRoomDisplays) {
      void api.getLifxRoomDisplays().then((items) => {
        for (const item of items) {
          const option = node('option', '', `${item.name} • ${item.width} × ${item.height}`);
          option.value = item.id;
          display.append(option);
        }
        if (items.some(({id}) => id === state.displayId)) display.value = state.displayId;
        updateControls();
      }, (reason) => { status.textContent = error(reason); });
    }
    selected = Object.keys(fixtures)[0] || '';
    renderFixtures(); renderAxes(); paint();
    updateTimer = setInterval(() => void update(), 950);
    if (api?.fetchWidget) void discover();
  }

  return { registry, render };
})();
