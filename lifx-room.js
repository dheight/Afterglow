'use strict';

window.AfterglowLifxRoom = (() => {
  const registry = {
    'lifx-room': { title: 'Light Room Studio', icon: '◈', caption: 'Place LIFX and Govee lights in 3D and run spatial effects', width: 960, height: 540, category: 'Smart home' },
    'room-concert': { title: 'Room Concert', icon: '♫', caption: 'A cinematic 3D room that moves with your music', width: 960, height: 540, category: 'Smart home' },
  };
  const modes = { aurora: 'Aurora', pulse: 'Spatial pulse', chase: 'Neon chase', dusk: 'Warm dusk', concert: 'Concert',
    tide: 'Rolling tide', breathe: 'Breathing room', pinwheel: 'Rainbow pinwheel', fireflies: 'Fireflies',
    forest: 'Forest', rose: 'Rose', glacier: 'Glacier', candlelight: 'Candlelight', sunset: 'Sunset', candy: 'Candy pastels',
    burningforest: 'Burning forest',
    complementary: 'Blue / amber', opposing: 'Opposing colors', pastels: 'Pastel spectrum',
    peachmint: 'Peach / mint', lavendercitrus: 'Lavender / citrus', tealcoral: 'Teal / coral',
    purpleorange: 'Purple / orange', berrylime: 'Berry / lime', arcticfire: 'Arctic / fire', tropical: 'Tropical mix',
    spotlight: 'Spotlight sweep', ripple: 'Room ripple', comet: 'Comet orbit', cascade: 'Color cascade',
    embers: 'Warm embers', ocean: 'Deep ocean', ultraviolet: 'Ultraviolet', screen: 'Screen sync',
    audio: 'System audio visualizer', visualizer: 'MilkDrop-inspired music lights', instruments: 'Drums and notes (experimental)', 'stem-lights': 'Live Mix instruments' };
  const clamp = (x, lower, upper) => Math.min(upper, Math.max(lower, x));
  const METERS_PER_FOOT = .3048;
  const TV_DIAGONAL_INCHES = 70;
  const { screenPosition, tallLampScreenPreset, normalizeRegion, samplingRegion, hitTestMarker } = window.AfterglowRoomSampling;
  const roomLayout = window.AfterglowLifxRoomLayout;
  const { defaultRoomDimensions } = roomLayout;

  // Trace the supplied plan in its top-down orientation. The TV is on its left exterior wall.
  const livingRoomBounds = { front: .05, back: .43, left: .97, right: .57 };
  const livingRoomOutline = [[0,0],[1,0],[1,1],[0,1]];
  function apartmentToLivingRoom(x, y) {
    const { left, right, back, front } = livingRoomBounds;
    return [(y - left) / (right - left), (x - front) / (back - front)];
  }
  const apartmentOutline = roomLayout.apartmentOutline;
  const apartmentRooms = roomLayout.rooms.filter(({ living }) => !living);
  const apartmentWalls = roomLayout.apartmentWalls;

  function renderConcertView(content, widget, { node, button, api, save, lifxRoom }) {
    const shared = lifxRoom?.extra || {};
    const state = widget.extra ??= {};
    const root = node('section', 'room-concert-widget');
    const toolbar = node('div', 'room-concert-toolbar');
    const status = node('span', 'widget-caption room-concert-status', 'Waiting for music sync from Light Room Studio');
    status.setAttribute('role', 'status');
    const auto = button(state.autoCamera === false ? 'Camera: manual' : 'Camera: auto', 'room-concert-auto');
    auto.setAttribute('aria-pressed', String(state.autoCamera !== false));
    const full = button('Full screen', 'room-concert-full-button');
    const canvas = node('canvas', 'room-concert-canvas');
    const dialog = node('dialog', 'room-concert-fullscreen');
    const fullCanvas = node('canvas', 'room-concert-canvas room-concert-canvas-full');
    const close = button('Exit full screen', 'room-concert-close');
    const fullBar = node('div', 'room-concert-fullbar');
    fullBar.append(node('strong', '', 'Room Concert'), close);
    dialog.append(fullBar, fullCanvas);
    toolbar.append(status, auto, full);
    root.append(toolbar, canvas, dialog);
    content.append(root);

    let frame = 0, previewTimer, statusTimer, previewPending = false;
    let colors = {}, roomStatus = {}, lastStatus = '';
    const musicModes = new Set(['audio', 'visualizer', 'instruments', 'stem-lights']);
    const dims = () => ({ x: Number(shared.dimensions?.x) || defaultRoomDimensions.x,
      y: Number(shared.dimensions?.y) || defaultRoomDimensions.y,
      z: Number(shared.dimensions?.z) || defaultRoomDimensions.z });
    const tvPlacement = (d) => {
      const bottom = (Number(shared.tv?.bottomInches) || 24) * .0254 / d.z;
      const diagonal = TV_DIAGONAL_INCHES * .0254;
      const screenHeight = diagonal * 9 / Math.hypot(16, 9) / d.z;
      const halfWidth = diagonal * 8 / Math.hypot(16, 9) / d.x;
      return { left: .5 - halfWidth, right: .5 + halfWidth, bottom, top: bottom + screenHeight };
    };
    function syncStatus() {
      if (!api?.getLifxRoomStatus) return;
      api.getLifxRoomStatus().then((result) => {
        roomStatus = result || {};
        const active = roomStatus.roomId === lifxRoom?.id;
        const message = active && musicModes.has(roomStatus.mode)
          ? `${modes[roomStatus.mode] || 'Music sync'} · ${roomStatus.updating || 0} lights driving the room`
          : 'Start a music-sync mode in Light Room Studio to animate this room';
        if (message !== lastStatus) { status.textContent = message; lastStatus = message; }
      }).catch(() => {});
    }
    async function syncColors() {
      if (previewPending || document.hidden || roomStatus.roomId !== lifxRoom?.id || !api?.getLifxRoomPreview) return;
      previewPending = true;
      try { colors = await api.getLifxRoomPreview(lifxRoom.id) || {}; }
      catch { /* keep the last rendered frame while the room engine reconnects */ }
      finally { previewPending = false; }
    }
    function drawScene(target, now) {
      const bounds = target.getBoundingClientRect();
      const width = bounds.width, height = bounds.height;
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(width * ratio), ph = Math.round(height * ratio);
      if (target.width !== pw || target.height !== ph) { target.width = pw; target.height = ph; }
      const ctx = target.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const d = dims(), tv = tvPlacement(d);
      const shots = [
        { name: 'Wide sweep', rotation: -.33, tilt: .57, zoom: 1.04, x: 0, y: 0 },
        { name: 'Stage flyby', rotation: .58, tilt: .43, zoom: 1.23, x: -.05, y: .02 },
        { name: 'Balcony cut', rotation: 1.04, tilt: .94, zoom: 1.13, x: .04, y: -.02 },
        { name: 'Room orbit', rotation: 1.82, tilt: .62, zoom: 1.07, x: 0, y: .01 },
      ];
      const musicActive = roomStatus.roomId === lifxRoom?.id && musicModes.has(roomStatus.mode);
      const shotIndex = state.autoCamera === false || !musicActive ? 0 : Math.floor(now / 7600) % shots.length;
      const shot = shots[shotIndex];
      const shotAge = (now % 7600) / 7600;
      const drift = state.autoCamera === false || !musicActive ? 0 : Math.sin(shotAge * Math.PI * 2) * .16;
      const rotation = (state.autoCamera === false ? (Number(state.rotation) || .28) : shot.rotation + drift);
      const tilt = state.autoCamera === false || !musicActive ? .67 : shot.tilt + Math.sin(shotAge * Math.PI) * .07;
      const project = (x, y, z) => {
        const dx = (x - .5) * d.x, dy = (y - .5) * d.y, dz = (z - .5) * d.z;
        const horizontal = dx * Math.cos(rotation) - dy * Math.sin(rotation);
        const depth = dx * Math.sin(rotation) + dy * Math.cos(rotation);
        return [horizontal, depth * Math.sin(tilt) - dz * Math.cos(tilt)];
      };
      const all = roomLayout.apartmentOutline.flatMap(([x,y]) => [project(...apartmentToLivingRoom(x,y), 0), project(...apartmentToLivingRoom(x,y), 1)]);
      all.push(project(.5, 0, tv.bottom), project(.5, 0, tv.top), project(tv.left,0,tv.bottom), project(tv.right,0,tv.top));
      const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const fullBleed = dialog.open || document.fullscreenElement === dialog;
      const fit = Math.min(width * (fullBleed ? 1.12 : .88) / (maxX - minX), height * (fullBleed ? 1.12 : .84) / (maxY - minY));
      const energy = clamp(Number(roomStatus.musicLevel) || (roomStatus.musicNote != null ? .58 : .3), 0, 1);
      const zoom = fit * (state.autoCamera === false || !musicActive ? 1 : shot.zoom * (1 + energy * .035));
      const offsetX = (state.autoCamera === false || !musicActive ? 0 : shot.x + drift * .35) * width;
      const offsetY = (state.autoCamera === false || !musicActive ? 0 : shot.y) * height;
      const p = (x,y,z) => {
        const [u,v] = project(x,y,z);
        return [width / 2 + (u - (minX + maxX) / 2) * zoom + offsetX,
          height / 2 + (v - (minY + maxY) / 2) * zoom + offsetY];
      };
      const fixtures = shared.fixtures && typeof shared.fixtures === 'object' ? shared.fixtures : {};
      const lamps = Object.entries(fixtures).flatMap(([id, place]) => {
        const out = colors[id];
        if (!out || !Number.isFinite(out.brightness) || out.brightness <= 0 || place?.includeInEffect === false) return [];
        const pos = roomLayout.fixtureWorldPosition(place);
        const zones = Array.isArray(out.zones) && out.zones.length ? out.zones : [out];
        return zones.map((zone,index) => ({ ...zone,
          brightness: zones.length > 1 ? zone.brightness / Math.sqrt(zones.length) : zone.brightness,
          at: [pos.x, pos.y, (place.z || 0) + (zones.length > 1 ? index / (zones.length - 1) * 1.363 / d.z : 0)] }));
      });
      const devices = (shared.topology?.devices || []).filter(device => device?.id && !Object.hasOwn(fixtures, device.id)).map(device => {
        const pos = roomLayout.fixtureWorldPosition(device);
        return { type: device.type, at: [pos.x, pos.y, device.z || 0] };
      });
      const walls = roomLayout.apartmentOutline.map(([x,y],i) => [x,y,...roomLayout.apartmentOutline[(i + 1) % roomLayout.apartmentOutline.length]]);
      window.AfterglowRoomConcert.draw(ctx, { p, toWorld: apartmentToLivingRoom, width, height, zoom, dimensions: d,
        outline: roomLayout.apartmentOutline, rooms: apartmentRooms, walls: [...walls,...apartmentWalls], tv, devices, lamps });
      if (lamps.length) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < lamps.length; i++) {
          const lamp = lamps[i];
          if (lamp.brightness < 10) continue;
          const [sx,sy] = p(lamp.at[0],lamp.at[1],lamp.at[2]);
          const sweep = Math.sin(now / 720 + i * 2.1) * width * .16;
          const ex = sx + sweep, ey = height * (.38 + .12 * Math.sin(now / 1200 + i));
          const beam = ctx.createLinearGradient(sx,sy,ex,ey);
          const tint = `hsla(${lamp.hue || 0},${lamp.saturation || 0}%,65%,${.08 + energy * .1})`;
          beam.addColorStop(0,tint); beam.addColorStop(1,'hsla(0,0%,100%,0)');
          ctx.fillStyle = beam;
          ctx.beginPath(); ctx.moveTo(sx - 5,sy); ctx.lineTo(ex - width*.035,ey); ctx.lineTo(ex + width*.035,ey); ctx.lineTo(sx + 5,sy); ctx.fill();
        }
        ctx.restore();
      }
      if (state.autoCamera !== false && musicActive && !fullBleed) {
        ctx.fillStyle = '#e8f6ffb8'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'right';
        ctx.fillText(shot.name, width - 12, height - 11); ctx.textAlign = 'start';
      }
    }
    function animate(now) {
      if (!root.isConnected) { cancelAnimationFrame(frame); clearInterval(previewTimer); clearInterval(statusTimer); return; }
      if (!document.hidden) { drawScene(canvas, now); if (dialog.open) drawScene(fullCanvas, now); }
      frame = requestAnimationFrame(animate);
    }
    auto.addEventListener('click', () => {
      state.autoCamera = state.autoCamera === false;
      auto.textContent = state.autoCamera ? 'Camera: auto' : 'Camera: manual';
      auto.setAttribute('aria-pressed', String(state.autoCamera));
      save?.();
    });
    full.addEventListener('click', async () => {
      if (!dialog.open) dialog.showModal();
      try { await dialog.requestFullscreen?.(); } catch { /* the borderless modal still fills the available view */ }
      drawScene(fullCanvas, performance.now());
    });
    const exitFull = async () => {
      if (document.fullscreenElement === dialog) try { await document.exitFullscreen(); } catch {}
      if (dialog.open) dialog.close();
    };
    close.addEventListener('click', () => void exitFull());
    dialog.addEventListener('click', event => { if (event.target === dialog) void exitFull(); });
    dialog.addEventListener('close', () => { if (document.fullscreenElement === dialog) void document.exitFullscreen().catch(() => {}); });
    syncStatus(); void syncColors();
    statusTimer = setInterval(syncStatus, 350);
    previewTimer = setInterval(() => void syncColors(), 50);
    frame = requestAnimationFrame(animate);
  }

  function render(content, widget, { node, button, save, api, lifxRoom, addRoomConcert, isCanvasInteracting = () => false }) {
    if (widget.type === 'room-concert') return renderConcertView(content, widget, { node, button, api, save, lifxRoom });
    const state = widget.extra ??= {};
    const fixtures = state.fixtures ??= {};
    let removedMonster = delete fixtures['monster-neon'];
    for (const [id, place] of Object.entries(fixtures)) fixtures[id] = roomLayout.normalizeFixture(place);
    if (state.topology && typeof state.topology === 'object') {
      if (Array.isArray(state.topology.devices)) {
        const devices = state.topology.devices.filter((device) => device?.id !== 'monster-neon');
        removedMonster ||= devices.length !== state.topology.devices.length;
        state.topology.devices = devices;
      }
      if (Array.isArray(state.topology.links)) {
        const links = state.topology.links.filter((link) => link?.from !== 'monster-neon' && link?.to !== 'monster-neon');
        removedMonster ||= links.length !== state.topology.links.length;
        state.topology.links = links;
      }
      if (Array.isArray(state.topology.fixtureIds)) {
        const fixtureIds = state.topology.fixtureIds.filter((id) => id !== 'monster-neon');
        removedMonster ||= fixtureIds.length !== state.topology.fixtureIds.length;
        state.topology.fixtureIds = fixtureIds;
      }
    }
    if (removedMonster) save();
    const dimensions = state.dimensions ??= { ...defaultRoomDimensions };
    const tv = state.tv ??= { bottomInches: 24 };
    state.mode = Object.hasOwn(modes, state.mode) ? state.mode : 'aurora';
    const room = node('section', 'lifx-room');
    content.append(room);
    const status = node('p', 'widget-caption lifx-room-status');
    status.setAttribute('role', 'status');
    const error = (reason) => String(reason?.message || 'Request failed.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
    let bulbs = [];
    let selected = '';
    let rotation = Number.isFinite(state.roomRotation) ? state.roomRotation : Math.PI * .18;
    let rearView = state.rearView === true;
    let tilt = Number.isFinite(state.roomTilt) ? clamp(state.roomTilt, .15, 1.48) : .72;
    const mapOffset = state.mapOffset && typeof state.mapOffset === 'object'
      ? { x: Number.isFinite(state.mapOffset.x) ? state.mapOffset.x : 0,
        y: Number.isFinite(state.mapOffset.y) ? state.mapOffset.y : 0 } : { x: 0, y: 0 };
    let drag;
    let mapPan;
    let projection;
    let markerHits = [];
    let running = false;
    let working = false;
    let polling = false;
    let updateTimer;
    let concertPoll;
    let concertColors = {};
    let concertPending = false;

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
    const floorZoom = node('input');
    const savedZoom = Number(state.floorZoom) || 100;
    floorZoom.type = 'range';
    floorZoom.min = '50';
    floorZoom.max = '300';
    floorZoom.step = '5';
    floorZoom.value = String(clamp(savedZoom >= 1 && savedZoom <= 3 ? Math.round(savedZoom * 100) : savedZoom, 50, 300));
    floorZoom.setAttribute('aria-label', 'Floor plan zoom');
    const floorZoomLabel = node('label', 'lifx-room-slider');
    const floorZoomOutput = node('output', '', floorZoom.value + '%');
    floorZoomLabel.append(node('span', '', 'Floor plan zoom'), floorZoom, floorZoomOutput);
    floorZoom.addEventListener('input', () => {
      floorZoomOutput.textContent = floorZoom.value + '%';
      paint();
    });
    floorZoom.addEventListener('change', () => { state.floorZoom = Number(floorZoom.value); save(); });
    canvas.setAttribute('aria-label', 'Apartment model. Drag light markers between rooms or drag the empty floor plan to rotate.');
    const plan = node('select');
    plan.setAttribute('aria-label', 'Room floor plan');
    for (const [value, title] of [['apartment','Apartment floor plan'],['concert','Concert view'],['grid','Plain room grid']]) {
      const option = node('option', '', title);
      option.value = value;
      plan.append(option);
    }
    plan.value = ['grid', 'concert'].includes(state.floorPlan) ? state.floorPlan : 'apartment';
    plan.addEventListener('change', () => {
      state.floorPlan = plan.value;
      save();
      updateConcertPolling();
      paint();
    });
    const points = node('div', 'lifx-room-fixtures');
    const axes = node('div', 'lifx-room-axes');
    const bar = node('div', 'lifx-room-toolbar');
    const mode = node('select');
    mode.setAttribute('aria-label', 'Room effect');
    const themeNames = ['aurora', 'dusk', 'embers', 'ocean', 'ultraviolet', 'forest', 'rose', 'glacier', 'candlelight', 'sunset', 'candy', 'burningforest',
      'complementary', 'opposing', 'pastels', 'peachmint', 'lavendercitrus', 'tealcoral', 'purpleorange', 'berrylime', 'arcticfire', 'tropical'];
    if (themeNames.includes(state.mode)) {
      if (!themeNames.includes(state.theme)) state.theme = state.mode;
      state.mode = 'breathe';
    }
    for (const [label, values] of [
      ['Screen and audio', ['screen', 'concert', 'audio', 'visualizer', 'instruments', 'stem-lights']],
      ['Effects', ['spotlight', 'ripple', 'pulse', 'chase', 'comet', 'cascade', 'tide', 'breathe', 'pinwheel', 'fireflies', 'burningforest']],
    ]) {
      const group = node('optgroup');
      group.label = label;
      for (const value of values) {
        const option = node('option', '', modes[value]);
        option.value = value;
        group.append(option);
      }
      mode.append(group);
    }
    mode.value = state.mode;
    const theme = node('select');
    theme.setAttribute('aria-label', 'Color theme');
    for (const value of ['original', ...themeNames]) {
      const option = node('option', '', value === 'original' ? 'Effect colors' : modes[value]);
      option.value = value;
      theme.append(option);
    }
    theme.value = themeNames.includes(state.theme) ? state.theme : 'original';
    theme.addEventListener('change', () => { state.theme = theme.value; save(); });
    const display = node('select', 'lifx-room-display');
    display.setAttribute('aria-label', 'Screen sync display');
    const captureMethod = node('select');
    captureMethod.setAttribute('aria-label', 'Screen capture method');
    for (const [value, label] of [['frame', 'Frame-driven stream (30 fps target, experimental)'],
      ['stream', 'Continuous stream (30 fps target)'],
      ['frame60', 'Frame-driven stream (60 fps target, experimental)'],
      ['stream60', 'Continuous stream (60 fps target)'],
      ['thumbnail', 'Snapshots (about 8 fps)']]) {
      const option = node('option', '', label);
      option.value = value;
      captureMethod.append(option);
    }
    captureMethod.value = ['frame', 'stream', 'frame60', 'stream60', 'thumbnail'].includes(state.captureMethod) ? state.captureMethod : 'frame';
    captureMethod.addEventListener('change', () => { state.captureMethod = captureMethod.value; save(); });
    const screenDefault = node('input');
    screenDefault.type = 'checkbox';
    screenDefault.checked = state.screenDefault === true;
    const defaultLabel = node('label', 'lifx-room-sampling');
    defaultLabel.append(screenDefault, node('span', '', 'Default'));
    defaultLabel.title = 'Frame-driven capture, 100% sampling, exact screen colors with short fades retargeted on each frame';
    screenDefault.addEventListener('change', () => {
      state.screenDefault = screenDefault.checked;
      save();
      updateControls();
      paintSampling();
    });
    const samplingArea = node('input');
    samplingArea.type = 'range';
    samplingArea.min = '50';
    samplingArea.max = '300';
    samplingArea.step = '5';
    samplingArea.value = String(clamp(Number(state.samplingArea) || 100, 50, 300));
    samplingArea.setAttribute('aria-label', 'Sampling area');
    const samplingLabel = node('label', 'lifx-room-slider');
    const samplingValue = node('output', '', `${samplingArea.value}%`);
    samplingLabel.append(node('span', '', 'Sampling area'), samplingArea, samplingValue);
    samplingArea.addEventListener('input', () => { samplingValue.textContent = `${samplingArea.value}%`; paintSampling(); });
    samplingArea.addEventListener('change', () => {
      state.samplingArea = Number(samplingArea.value);
      save();
      if (running) void api?.setLifxRoomSamplingArea?.({ roomId: widget.id, percent: state.samplingArea })
        .catch((reason) => { status.textContent = error(reason); });
    });
    const concertStyle = node('select');
    concertStyle.setAttribute('aria-label', 'Concert style');
    for (const [value, label] of [['auto', 'Concert style: Auto'], ['smooth', 'Concert style: Smooth'], ['energetic', 'Concert style: Energetic']]) {
      const option = node('option', '', label);
      option.value = value;
      concertStyle.append(option);
    }
    concertStyle.value = ['smooth', 'energetic'].includes(state.concertStyle) ? state.concertStyle : 'auto';
    concertStyle.addEventListener('change', () => { state.concertStyle = concertStyle.value; save(); });
    const sampleSwatches = new Map();
    const audio = node('p', 'widget-caption');
    audio.textContent = 'Syncs to the audio queued for playback.';
    audio.setAttribute('aria-label', 'Live Windows speaker output');
    const musicMappings = node('div', 'lifx-room-music');
    const musicHint = node('p', 'widget-caption', 'Assign a channel to each light. Drum hits pulse. Dominant note uses pitch for color and volume for brightness.');
    const musicRows = node('div', 'lifx-room-music-rows');
    const timing = node('label', 'lifx-room-music-timing');
    const lead = node('input');
    lead.type = 'number';
    lead.min = '-200';
    lead.max = '250';
    lead.step = '5';
    lead.value = String(Number.isFinite(state.lightLeadMs) ? state.lightLeadMs : 55);
    lead.setAttribute('aria-label', 'Light timing in milliseconds');
    timing.title = 'Increase if the lights are late. Decrease if they flash before the beat.';
    timing.append(node('span', '', 'Light lead (ms)'), lead);
    lead.addEventListener('change', () => {
      const value = lead.valueAsNumber;
      state.lightLeadMs = Number.isFinite(value) ? Math.max(-200, Math.min(250, value)) : 55;
      lead.value = String(state.lightLeadMs);
      save();
      if (running) void api?.setRoomLightTiming?.(widget.id, state.lightLeadMs)?.catch(() => {});
    });
    const musicColumns = node('div', 'lifx-room-music-columns');
    for (const label of ['Light', 'Instrument', 'Color', 'Sensitivity', 'Trigger %', 'Reverb']) {
      musicColumns.append(node('span', '', label));
    }
    musicColumns.setAttribute('aria-hidden', 'true');
    musicMappings.append(musicHint, musicColumns, musicRows);
    let musicRowsKey;

    const isMusicMode = () => ['instruments', 'stem-lights'].includes(mode.value);
    const musicField = () => mode.value === 'stem-lights' ? 'stemChannel' : 'musicChannel';
    const validMusicChannel = (key) => Object.hasOwn(ROOM_MUSIC_CHANNELS, key) &&
      (mode.value === 'stem-lights' || !ROOM_MUSIC_CHANNELS[key].stem);

    function updateMusicMappings() {
      musicMappings.hidden = !isMusicMode();
      if (musicMappings.hidden) return;
      const field = musicField();
      musicColumns.hidden = field !== 'stemChannel';
      musicHint.hidden = field === 'stemChannel';
      musicHint.textContent = mode.value === 'stem-lights'
        ? 'Assign a Live Mix channel to each light.'
        : 'Assign a channel to each light. Drum hits pulse. Dominant note uses pitch for color and volume for brightness.';
      const entries = Object.entries(fixtures).filter(([, place]) => place.includeInEffect !== false)
        .map(([id, place]) => [id, bulbs.find(bulb => bulb.id === id)?.label || place.label || id, place[field]]);
      const key = JSON.stringify([field, entries]);
      if (key !== musicRowsKey) {
        musicRowsKey = key;
        musicRows.replaceChildren(...entries.map(([id, name, channel], index) => {
          const label = node('label', 'lifx-room-music-row');
          const picker = node('select');
          let tuning;
          const reverb = button('Reverb', 'lifx-room-reverb');
          reverb.setAttribute('aria-label', 'Visual reverb for ' + name);
          reverb.title = 'Let this light fade after its instrument';
          const updateReverb = () => {
            reverb.hidden = !picker.value;
            reverb.setAttribute('aria-pressed', String(fixtures[id].visualReverb?.[picker.value] === true));
          };
          const trigger = node('input');
          trigger.type = 'number';
          trigger.min = '0';
          trigger.max = '100';
          trigger.step = '1';
          trigger.setAttribute('aria-label', name + ' trigger threshold percentage');
          const gate = node('label', 'lifx-room-trigger');
          gate.title = 'Minimum instrument signal. Raise it to reject weak triggers.';
          gate.append(node('span', '', 'Trigger %'), trigger);
          const response = node('div', 'lifx-room-response');
          response.append(gate, reverb);
          const refreshTrigger = () => {
            gate.hidden = !picker.value;
            trigger.value = String(fixtures[id].visualTrigger?.[picker.value] ?? 0);
          };
          trigger.addEventListener('change', () => {
            const channel = picker.value;
            if (!validMusicChannel(channel)) return;
            const value = clamp(Number(trigger.value) || 0, 0, 100);
            (fixtures[id].visualTrigger ??= {})[channel] = value;
            refreshTrigger();
            save();
            if (running) void api?.setRoomLightResponse?.({ roomId: widget.id, id, channel, trigger: value })?.catch(() => {});
          });
          reverb.addEventListener('click', () => {
            const channel = picker.value;
            if (!validMusicChannel(channel)) return;
            const settings = fixtures[id].visualReverb ??= {};
            const enabled = settings[channel] = settings[channel] !== true;
            updateReverb();
            save();
            if (running) void api?.setRoomLightResponse?.({ roomId: widget.id, id, channel, enabled })?.catch(() => {});
          });
          for (const [value, title] of [['', 'Unassigned'], ...Object.entries(ROOM_MUSIC_CHANNELS).filter(([value]) => validMusicChannel(value)).map(([value, info]) => [value, info.label])]) {
            const option = node('option', '', title);
            option.value = value;
            picker.append(option);
          }
          picker.value = validMusicChannel(channel) ? channel : '';
          updateReverb();
          refreshTrigger();
          picker.addEventListener('change', () => {
            if (picker.value) fixtures[id][field] = picker.value;
            else delete fixtures[id][field];
            if (tuning) tuning.hidden = !picker.value;
            updateReverb();
            refreshTrigger();
            entries[index][2] = fixtures[id][field];
            musicRowsKey = JSON.stringify([field, entries]);
            save();
            updateControls();
          });
          const nameLabel = node('span', '', name);
          nameLabel.title = name;
          label.append(nameLabel, picker);
          if (field !== 'stemChannel') {
            const row = node('div', 'lifx-room-drum-fixture');
            row.append(label, response);
            return row;
          }
          tuning = node('div', 'lifx-room-stem-tuning');
          tuning.hidden = !picker.value;
          const color = node('select');
          color.setAttribute('aria-label', name + ' color response');
          for (const [value, title] of [['notes', 'Note color'], ['fixed', 'Channel color'],
            ['custom', 'Custom color'], ['theme', 'Theme colors'], ['screen', 'Screen colors']]) {
            const option = node('option', '', title);
            option.value = value;
            color.append(option);
          }
          color.value = fixtures[id].stemColor || 'notes';
          if (!color.value) color.value = 'notes';
          const tint = node('input', 'lifx-room-stem-tint');
          tint.type = 'color';
          tint.value = fixtures[id].stemTint || '#46e8c0';
          tint.hidden = color.value !== 'custom';
          tint.setAttribute('aria-label', name + ' custom color');
          tint.addEventListener('change', () => { fixtures[id].stemTint = tint.value; save(); });
          color.addEventListener('change', () => {
            fixtures[id].stemColor = color.value;
            if (color.value === 'custom') fixtures[id].stemTint = tint.value;
            tint.hidden = color.value !== 'custom';
            save();
            updateControls();
          });
          const sensitivity = node('input');
          sensitivity.type = 'range';
          sensitivity.min = '25';
          sensitivity.max = '100';
          sensitivity.value = String(fixtures[id].stemSensitivity ?? 100);
          sensitivity.setAttribute('aria-label', name + ' sensitivity');
          const percent = node('output', '', sensitivity.value + '%');
          const drawSensitivity = () => {
            percent.textContent = sensitivity.value + '%';
            sensitivity.style.setProperty('--sensitivity-fill', ((Number(sensitivity.value) - 25) / .75) + '%');
          };
          drawSensitivity();
          sensitivity.addEventListener('input', () => {
            drawSensitivity();
            fixtures[id].stemSensitivity = Number(sensitivity.value);
            if (running) void api?.setRoomLightResponse?.({
              roomId: widget.id, id, channel: picker.value, sensitivity: Number(sensitivity.value),
            })?.catch(() => {});
          });
          sensitivity.addEventListener('change', save);
          const colorControls = node('label', 'lifx-room-stem-color');
          colorControls.append(node('span', '', 'Color'), color, tint);
          const gain = node('label', 'lifx-room-stem-gain');
          gain.append(node('span', '', 'Sensitivity'), sensitivity, percent);
          tuning.append(colorControls, gain, response);
          const row = node('div', 'lifx-room-stem-fixture');
          row.append(label, tuning);
          return row;
        }));
      }
      for (const picker of musicRows.querySelectorAll('select, input')) picker.disabled = running || working;
      for (const input of musicRows.querySelectorAll('.lifx-room-trigger input, .lifx-room-stem-gain input')) input.disabled = working;
      for (const button of musicRows.querySelectorAll('button')) button.disabled = working;
    }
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
    for (const [speed, title] of [[.02,'Glacial'],[.05,'Very slow'],[.1,'Slow'],[.25,'Relaxed'],[.5,'Medium'],[1,'Normal'],[1.75,'Fast']]) {
      const item = node('option', '', title);
      item.value = speed;
      tempo.append(item);
    }
    tempo.value = String(state.tempo || 1);
    tempo.addEventListener('change', () => { state.tempo = Number(tempo.value); save(); });
    const startBtn = action('Start effect', () => void start());
    const stopBtn = action('Stop', () => void stop());
    const discoverBtn = action('Find lights', () => void discover(true));
    const resetView = action('Reset view', () => {
      rotation = Math.PI * .18;
      state.roomRotation = rotation;
      rearView = state.rearView = false;
      tilt = .72;
      state.roomTilt = tilt;
      mapOffset.x = mapOffset.y = 0;
      state.mapOffset = { x: 0, y: 0 };
      floorZoom.value = '100';
      floorZoomOutput.textContent = '100%';
      state.floorZoom = 100;
      save();
      paint();
    });
    const mapTools = node('div', 'lifx-room-toolbar');
    const mapView = node('div', 'lifx-room-map-view');
    const mainPanel = node('div', 'lifx-room-main');
    const controlPanel = node('div', 'lifx-room-controls');
    const devicePanel = node('section', 'lifx-room-panel lifx-room-devices');
    const effectPanel = node('section', 'lifx-room-panel lifx-room-effects');
    const views = node('div', 'lifx-room-views');
    const physicalView = node('div', 'lifx-room-physical-view');
    const sampleView = node('div', 'lifx-room-sampling-view');
    const sampleCanvas = node('canvas', 'lifx-room-screen-map');
    sampleCanvas.tabIndex = 0;
    sampleCanvas.setAttribute('aria-label', '70-inch 16:9 TV sampling map. Drag to position the selected light, or use arrow keys.');
    const sampleHeading = node('strong', '', '70-inch TV · 16:9');
    const sampleReadout = node('div', 'widget-caption lifx-room-region-reading');
    const sampleControls = node('div', 'lifx-room-region-controls');
    sampleView.append(sampleHeading, sampleCanvas, sampleReadout, sampleControls);
    views.append(physicalView, sampleView);
    const flipRoom = action('Flip room view', () => {
      rearView = !rearView;
      state.rearView = rearView;
      save();
      paint();
    });
    flipRoom.setAttribute('aria-label', 'Flip physical room view');
    const swapViews = action('Swap views', () => {
      state.swapViews = !state.swapViews;
      views.classList.toggle('lifx-room-views-swapped', state.swapViews);
      save();
    });
    views.classList.toggle('lifx-room-views-swapped', state.swapViews === true);
    const expandedView = node('dialog', 'lifx-room-expanded');
    expandedView.setAttribute('aria-label', 'Expanded Room Studio floor plan');
    const expandedHeader = node('header', 'lifx-room-toolbar');
    const expandedBody = node('div', 'lifx-room-expanded-body');
    const expandedControls = node('div', 'lifx-room-expanded-controls');
    const closeView = action('Close expanded view', () => expandedView.close());
    expandedHeader.append(node('strong', '', 'Room floor plan'), closeView);
    expandedView.append(expandedHeader, expandedBody);
    const expandView = action('Expand room view', () => {
      expandedBody.append(mapView, expandedControls);
      expandedControls.append(controlPanel);
      expandedView.showModal();
      closeView.focus();
    });
    expandView.classList.add('lifx-room-expand-trigger');
    expandedView.addEventListener('close', () => {
      mainPanel.append(mapView, controlPanel);
      expandView.focus({ preventScroll: true });
    });
    mapTools.append(flipRoom, swapViews, resetView, expandView);
    const addConcertView = button('Add Room Concert widget');
    addConcertView.title = 'Add a standalone animated room view to this layout';
    addConcertView.addEventListener('click', () => addRoomConcert?.());
    mapTools.append(addConcertView);
    viewSizeLabel.classList.add('lifx-room-inline-size');
    physicalView.append(node('strong', '', 'Room placement'), plan, canvas, floorZoomLabel);
    mapView.append(views, mapTools, viewSizeLabel);
    const dimensionEditor = node('details', 'lifx-room-dimensions');
    dimensionEditor.append(node('summary', '', 'Room dimensions'));
    const dimensionForm = node('div', 'lifx-room-dimension-grid');
    for (const [axis, title] of [['x', 'Width'], ['y', 'Depth'], ['z', 'Height']]) {
      const label = node('label', '', title + ' (ft)');
      const input = node('input');
      input.type = 'number';
      input.min = (.1 / METERS_PER_FOOT).toFixed(2);
      input.max = (100 / METERS_PER_FOOT).toFixed(2);
      input.step = 'any';
      input.value = (dimensions[axis] / METERS_PER_FOOT).toFixed(2);
      input.addEventListener('change', () => {
        if (Number.isFinite(input.valueAsNumber)) dimensions[axis] = clamp(input.valueAsNumber * METERS_PER_FOOT, .1, 100);
        input.value = (dimensions[axis] / METERS_PER_FOOT).toFixed(2);
        save();
        renderAxes();
        paint();
      });
      label.append(input);
      dimensionForm.append(label);
    }
    dimensionEditor.append(dimensionForm);
    const tvEditor = node('div', 'lifx-room-dimension-grid');
    const tvHeightLabel = node('label', '', 'TV lower edge above floor (ft)');
    const tvHeight = node('input');
    tvHeight.type = 'number';
    tvHeight.min = '0';
    tvHeight.max = '10';
    tvHeight.step = 'any';
    tvHeight.value = (tv.bottomInches / 12).toFixed(2);
    tvHeight.addEventListener('change', () => {
      if (Number.isFinite(tvHeight.valueAsNumber)) tv.bottomInches = clamp(tvHeight.valueAsNumber, 0, 10) * 12;
      tvHeight.value = (tv.bottomInches / 12).toFixed(2);
      save();
      paint();
    });
    tvHeightLabel.append(tvHeight);
    tvEditor.append(node('span', 'widget-caption', `${TV_DIAGONAL_INCHES}-inch TV`), tvHeightLabel);
    bar.append(mode, theme, tempo, startBtn, stopBtn);
    devicePanel.append(discoverBtn, points, axes);
    effectPanel.append(bar, display, defaultLabel, captureMethod, samplingLabel, concertStyle, tvEditor, audio, musicMappings, timing, intensityLabel, minimumLabel, dimensionEditor);
    controlPanel.append(devicePanel, effectPanel);
    mainPanel.append(mapView, controlPanel);
    room.append(status, mainPanel, expandedView);

    function displayPlacement() {
      const bottom = tv.bottomInches * .0254 / dimensions.z;
      const diagonalMeters = TV_DIAGONAL_INCHES * .0254;
      const screenHeight = diagonalMeters * 9 / Math.hypot(16, 9) / dimensions.z;
      const halfWidth = diagonalMeters * 8 / Math.hypot(16, 9) / dimensions.x;
      return { left: .5 - halfWidth, right: .5 + halfWidth, bottom, top: bottom + screenHeight };
    }

    function fixtureWorld(place) {
      return { ...place, ...roomLayout.fixtureWorldPosition(place) };
    }

    function fixtureSegments(id) {
      if (Object.hasOwn(concertColors, id)) return concertColors[id].zones;
      return state.manualSegmentColors?.[id];
    }

    function fixtureRegion(place) {
      const explicit = normalizeRegion(place.sampleRegion);
      if (explicit) return explicit;
      const region = samplingRegion(fixtureWorld(place), displayPlacement());
      return { shape: 'box', width: region.radiusX * 2, height: region.radiusY * 2 };
    }

    function displayedRegion(place, id = selected) {
      const bulb = bulbs.find((item) => item.id === id);
      const isH6076 = (bulb?.provider === 'Govee' && bulb?.sku === 'H6076') ||
        (place.provider === 'Govee' && place.sku === 'H6076');
      const scale = screenDefault.checked ? 1 : Number(samplingArea.value) / 100;
      return samplingRegion({ ...fixtureWorld(place), sampleRegion: fixtureRegion(place) }, displayPlacement(),
        scale, isH6076 ? 1 : scale);
    }

    function paintSampling() {
      const width = sampleCanvas.clientWidth, height = sampleCanvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (sampleCanvas.width !== pixelWidth) sampleCanvas.width = pixelWidth;
      if (sampleCanvas.height !== pixelHeight) sampleCanvas.height = pixelHeight;
      const ctx = sampleCanvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const styles = getComputedStyle(sampleCanvas);
      const accent = styles.getPropertyValue('--accent').trim() || '#80fdf5';
      ctx.fillStyle = '#0b1520';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#ffffff20';
      ctx.lineWidth = 1;
      for (const fraction of [.25, .5, .75]) {
        line(ctx, [width * fraction, 0], [width * fraction, height]);
        line(ctx, [0, height * fraction], [width, height * fraction]);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      for (const [id, place] of Object.entries(fixtures)) {
        const region = displayedRegion(place);
        const isSelected = id === selected;
        const color = sampleSwatches.get(id)?.dataset.color || accent;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.globalAlpha = isSelected ? .19 : .05;
        ctx.beginPath();
        if (region.shape === 'circle') {
          ctx.ellipse(region.x * width, region.y * height, region.radiusX * width, region.radiusY * height, 0, 0, Math.PI * 2);
        } else ctx.rect(region.left * width, region.top * height,
          (region.right - region.left) * width, (region.bottom - region.top) * height);
        ctx.fill();
        ctx.globalAlpha = isSelected ? 1 : .4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(region.x * width, region.y * height, isSelected ? 4 : 2, 0, Math.PI * 2);
        ctx.fill();
      }
      const segmentedPlace = fixtures[selected];
      if (segmentedPlace?.screenProfile === 'govee-h6076-segmented') {
        const region = displayedRegion(segmentedPlace);
        const count = segmentedPlace.segmentZones || 7;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.globalAlpha = .42;
        for (let index = 1; index < count; index++) {
          const y = region.top + (region.bottom - region.top) * index / count;
          line(ctx, [region.left * width, y * height], [region.right * width, y * height]);
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      ctx.fillStyle = '#e2eaf2';
      ctx.font = '10px system-ui';
      ctx.fillText('Left', 5, 12);
      ctx.textAlign = 'right';
      ctx.fillText('Right', width - 5, 12);
      ctx.textAlign = 'start';
      const place = fixtures[selected];
      if (place) {
        const region = displayedRegion(place);
        const name = bulbs.find(bulb => bulb.id === selected)?.label || place.label || 'Selected light';
        sampleReadout.textContent = name + ' · ' + Math.round(region.x * 100) + '% left, ' +
          Math.round(region.y * 100) + '% top · ' + Math.round((region.right - region.left) * 100) +
          '% × ' + Math.round((region.bottom - region.top) * 100) + '% sampled' +
          (place.screenProfile === 'govee-h6076-segmented' ? ' · 7 H6076 color segments → 84 LEDs' : '');
        sampleCanvas.dataset.region = JSON.stringify(region);
      } else {
        sampleReadout.textContent = 'Select a placed light to edit its sampling region.';
        delete sampleCanvas.dataset.region;
      }
    }

    function line(ctx, a, b) {
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    function paint(mapOnly) {
      if (mapOnly !== true) paintSampling();
      const canvasBounds = canvas.getBoundingClientRect();
      const { width, height } = canvasBounds;
      if (!width || !height) return;
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      // Include widget zoom and workspace transforms in the backing resolution.
      // Cap magnification so extreme workspace zoom does not allocate huge buffers.
      const ratio = Math.min(3, (canvasBounds.width / canvas.offsetWidth) *
        (canvas.ownerDocument.defaultView?.devicePixelRatio || 1));
      const pixelsWide = Math.max(1, Math.round(w * ratio));
      const pixelsHigh = Math.max(1, Math.round(h * ratio));
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(pixelsWide / w, 0, 0, pixelsHigh / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const styles = getComputedStyle(canvas);
      const accent = styles.getPropertyValue('--accent').trim() || '#80fdf5';
      const isConcert = plan.value === 'concert';
      const isApartment = plan.value !== 'grid';
      const { left, right, bottom, top } = displayPlacement();
      function project(x, y, z) {
        const angle = rotation + (rearView ? Math.PI : 0);
        const dx = (x - .5) * dimensions.x;
        const dy = (y - .5) * dimensions.y;
        const dz = (z - .5) * dimensions.z;
        const horizontal = dx * Math.cos(angle) - dy * Math.sin(angle);
        const depth = dx * Math.sin(angle) + dy * Math.cos(angle);
        return [horizontal, depth * Math.sin(tilt) - dz * Math.cos(tilt)];
      }
      const bounds = livingRoomOutline.flatMap(([x, y]) => [project(x, y, 0), project(x, y, 1)]);
      bounds.push(project(left, 0, bottom), project(right, 0, top));
      if (isApartment) bounds.push(...apartmentOutline.map(([x, y]) => project(...apartmentToLivingRoom(x, y), 0)));
      const px = bounds.map(([x]) => x), py = bounds.map(([, y]) => y);
      const minX = Math.min(...px), maxX = Math.max(...px), minY = Math.min(...py), maxY = Math.max(...py);
      const zoom = Math.min(w * .88 / (maxX - minX), h * .84 / (maxY - minY)) * Number(floorZoom.value) / 100;
      projection = { x: canvasBounds.left + mapOffset.x, y: canvasBounds.top + mapOffset.y, width: w, height: h, zoom, minX, maxX, minY, maxY,
        dimensions: { ...dimensions }, rotation, rearView, tilt };
      canvas.dataset.projection = JSON.stringify(projection);
      function p(x, y, z) {
        const [u, v] = project(x, y, z);
        return [w / 2 + (u - (minX + maxX) / 2) * zoom + mapOffset.x,
          h / 2 + (v - (minY + maxY) / 2) * zoom + mapOffset.y];
      }
      const apartmentPoint = (x, y, z) => p(...apartmentToLivingRoom(x, y), z);
      if (isApartment) {
        const lamps = isConcert ? Object.entries(fixtures).flatMap(([id, place]) => {
          const position = fixtureWorld(place);
          const bulb = bulbs.find(light => light.id === id);
          const output = concertColors[id] ?? (bulb?.power ? bulb : undefined);
          if (!output || !Number.isFinite(output.brightness)) return [];
          const segments = fixtureSegments(id);
          const zones = segments?.length ? segments : [output];
          return zones.map((zone, index) => ({ ...zone,
            brightness: zones.length > 1 ? zone.brightness / Math.sqrt(zones.length) : zone.brightness,
            at: [position.x, position.y, place.z + (zones.length > 1 ? index / (zones.length - 1) * 1.363 / dimensions.z : 0)],
          }));
        }) : [];
        const devices = (state.topology?.devices ?? []).filter(device => device?.id &&
          !Object.hasOwn(fixtures, device.id)).map(device => {
          const position = roomLayout.fixtureWorldPosition(device);
          return { type: device.type, at: [position.x, position.y, device.z ?? 0] };
        });
        const walls = apartmentOutline.map(([x, y], index) => [x, y, ...apartmentOutline[(index + 1) % apartmentOutline.length]]);
        window.AfterglowRoomConcert.draw(ctx, { p, toWorld: apartmentToLivingRoom, width: w, height: h, zoom, dimensions,
          outline: apartmentOutline, rooms: apartmentRooms, walls: [...walls, ...apartmentWalls],
          tv: { left, right, bottom, top }, devices, lamps });
        if (!isConcert) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#e0e8f3';
          ctx.textAlign = 'center';
          ctx.font = '9px system-ui';
          for (const { name, x1, y1, x2, y2 } of apartmentRooms) {
            const [x, y] = apartmentPoint((x1 + x2) / 2, (y1 + y2) / 2, 0);
            ctx.fillText(name, x, y, Math.max(20, zoom * dimensions.x * (y2 - y1) / Math.abs(livingRoomBounds.right - livingRoomBounds.left) * .9));
          }
          ctx.font = '11px system-ui';
          const [labelX, labelY] = p(.5, .5, 0);
          ctx.fillText('Living room', labelX, labelY);
          ctx.font = '9px system-ui';
          ctx.fillText(`${(dimensions.x / METERS_PER_FOOT).toFixed(1)} × ${(dimensions.y / METERS_PER_FOOT).toFixed(1)} ft`, labelX, labelY + 12);
          ctx.textAlign = 'start';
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
        ctx.globalAlpha = .62;
        for (const [i, [x,y]] of livingRoomOutline.entries()) {
          const [nextX, nextY] = livingRoomOutline[(i + 1) % livingRoomOutline.length];
          line(ctx, p(x,y,0), p(x,y,1));
          line(ctx, p(x,y,1), p(nextX,nextY,1));
        }
      }
      ctx.globalAlpha = 1;
      if (!isConcert) {
        if (!isApartment) {
          ctx.strokeStyle = '#f95bb3';
          ctx.lineWidth = 2;
          line(ctx, p(left,0,bottom), p(right,0,bottom));
          ctx.globalAlpha = .5;
          line(ctx, p(left,0,bottom), p(left,0,top));
          line(ctx, p(left,0,top), p(right,0,top));
          line(ctx, p(right,0,top), p(right,0,bottom));
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#e0e8f3';
        ctx.font = '10px system-ui';
        for (const [label, y] of [['TV / front', 0], ['Rear', 1]]) {
          const [x, py] = p(.5, y, 0);
          ctx.fillText(label, Math.max(4, Math.min(w - 65, x)), Math.max(12, Math.min(h - 4, py)));
        }
      }
      markerHits = [];
      const position = ([id, place]) => {
        const world = isApartment ? fixtureWorld(place) : { ...place, x: place.roomX, y: place.roomY };
        const bulb = bulbs.find((item) => item.id === id);
        const h6076 = (bulb?.provider === 'Govee' && bulb?.sku === 'H6076') || (place.provider === 'Govee' && place.sku === 'H6076');
        return { id, place, world, bulb, h6076, pixel: p(world.x, world.y, place.z + (h6076 ? 1.363 / dimensions.z : 0)) };
      };
      for (const { id, place, world, bulb, h6076, pixel: [x,y] } of Object.entries(fixtures).map(position).sort((a,b) => a.pixel[1] - b.pixel[1])) {
        markerHits.push({ id, x: x / w, y: y / h });
        const output = isConcert && concertColors[id];
        const color = output ? `hsl(${output.hue || 0} ${output.saturation || 0}% ${Math.max(12, output.brightness * .6)}%)`
          : bulb ? `hsl(${bulb.hue || 0} ${bulb.saturation || 0}% ${bulb.power ? 66 : 42}%)` : accent;
        if (h6076) {
          const halfX = .1 / dimensions.x, halfY = .1 / dimensions.y;
          const base = [[world.x-halfX,world.y-halfY],[world.x+halfX,world.y-halfY],
            [world.x+halfX,world.y+halfY],[world.x-halfX,world.y+halfY]].map(([bx,by]) => p(bx,by,place.z));
          ctx.beginPath();
          base.forEach(([bx,by], index) => index ? ctx.lineTo(bx,by) : ctx.moveTo(bx,by));
          ctx.closePath();
          ctx.fillStyle = '#111a25';
          ctx.fill();
          ctx.strokeStyle = '#d4dde7';
          ctx.lineWidth = 1;
          ctx.stroke();
          const foot = p(world.x, world.y, place.z + .025 / dimensions.z);
          const top = p(world.x, world.y, place.z + 1.363 / dimensions.z);
          ctx.save();
          ctx.lineCap = 'round';
          ctx.strokeStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 8;
          ctx.lineWidth = Math.max(2, Math.min(8, zoom * .024));
          const segments = isApartment ? fixtureSegments(id) : undefined;
          if (segments?.length) {
            segments.forEach((segment, index) => {
              const at = part => p(world.x, world.y, place.z + (.025 + 1.338 * part / segments.length) / dimensions.z);
              const color = `hsl(${segment.hue} ${segment.saturation}% ${Math.max(10, segment.brightness * .57)}%)`;
              ctx.strokeStyle = ctx.shadowColor = color;
              line(ctx, at(index), at(index + 1));
            });
          } else line(ctx, foot, top);
          ctx.shadowBlur = 0;
          ctx.strokeStyle = '#f2f5fa';
          ctx.lineWidth = 1;
          if (!segments?.length) line(ctx, foot, top);
          ctx.restore();
        }
        ctx.globalAlpha = .48;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        if (!h6076) line(ctx, [x,y], p(world.x, world.y, 0));
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = output ? output.brightness / 5 : 13;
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
          const roomName = roomLayout.rooms.find(room => room.id === place.roomId)?.name;
          const label = `${bulb?.label || 'Placed light'}${place.includeInEffect === false ? ' · excluded' : ''}`;
          ctx.fillText(isApartment && roomName ? `${label} · ${roomName}` : label,
            Math.max(4, Math.min(w - 92, x + 12)), Math.max(12, y - 6), 88);
        }
        if (place.includeInEffect === false) {
          ctx.globalAlpha = .55;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, id === selected ? 11 : 8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      canvas.dataset.fixtureMarkers = JSON.stringify(markerHits);
    }

    function updateConcertPolling() {
      clearInterval(concertPoll);
      if (plan.value === 'grid' || !api?.getLifxRoomPreview) return;
      let lastFrame = '';
      async function refreshConcert() {
        if (!room.isConnected) {
          clearInterval(concertPoll);
          return;
        }
        const concert = plan.value === 'concert';
        if (concertPending || document.hidden || !canvas.getClientRects().length || (!concert && !running)) {
          if (!concert && !running && Object.keys(concertColors).length) { concertColors = {}; paint(true); }
          return;
        }
        concertPending = true;
        try {
          const settings = concert && !running && theme.value !== 'original' ? {
            theme: theme.value, strength: Number(intensity.value) / 100, minimum: Number(minimum.value),
            fixtures: Object.entries(fixtures).map(([id, place]) => ({ id, ...fixtureWorld(place) })),
          } : undefined;
          const colors = await api.getLifxRoomPreview(widget.id, settings);
          if (plan.value === 'grid') return;
          const frame = JSON.stringify(colors);
          if (frame === lastFrame) return;
          lastFrame = frame;
          concertColors = colors ?? {};
          paint(true);
        } catch {}
        finally { concertPending = false; }
      }
      concertPoll = setInterval(() => void refreshConcert(), plan.value === 'concert' ? 33 : 100);
      void refreshConcert();
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const bounds = canvas.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      const hit = hitTestMarker(markerHits, x, y, bounds.width, bounds.height, 16);
      if (hit) {
        selected = hit;
        renderFixtures();
        renderAxes();
        if (plan.value !== 'grid' && !running && !working) {
          drag = { id: event.pointerId, kind: 'fixture', fixtureId: hit, x: event.clientX, y: event.clientY, moved: false };
          canvas.setPointerCapture(event.pointerId);
        } else {
          drag = { id: event.pointerId, kind: 'marker' };
        }
        paint();
        return;
      }
      drag = { id: event.pointerId, kind: 'rotate', x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('mousedown', (event) => {
      if (!event.afterglowRoomMapPan || (event.buttons & 3) !== 3) return;
      event.preventDefault();
      event.stopPropagation();
      if (drag?.kind === 'fixture' && drag.moved) {
        save();
        renderFixtures();
        renderAxes();
      }
      drag = undefined;
      mapPan = { x: event.clientX, y: event.clientY, offsetX: mapOffset.x, offsetY: mapOffset.y };
      canvas.style.cursor = 'move';
    });
    const moveMapPan = (event) => {
      if (!mapPan) return;
      const targetMap = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.lifx-room-map');
      if ((event.buttons & 3) !== 3 || targetMap !== canvas) return finishMapPan();
      mapOffset.x = mapPan.offsetX + event.clientX - mapPan.x;
      mapOffset.y = mapPan.offsetY + event.clientY - mapPan.y;
      paint();
    };
    const finishMapPan = () => {
      if (!mapPan) return;
      mapPan = undefined;
      canvas.style.cursor = '';
      state.mapOffset = { x: mapOffset.x, y: mapOffset.y };
      save();
      paint();
    };
    window.addEventListener('mousemove', moveMapPan, true);
    window.addEventListener('mouseup', finishMapPan, true);
    window.addEventListener('blur', finishMapPan);
    const move = (event) => {
      if (drag?.id !== event.pointerId || !(event.buttons & 1)) return;
      if (mapPan) return;
      if (drag.kind === 'fixture') {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 3) drag.moved = true;
        if (!drag.moved || !projection) return;
        const place = fixtures[drag.fixtureId];
        if (!place) return;
        const world = roomLayout.worldFromCanvasPoint({ x: event.clientX, y: event.clientY }, { ...projection, z: place.z });
        const target = world && roomLayout.fixtureAtWorldPoint(world.x, world.y);
        if (target) {
          place.roomId = target.roomId;
          place.roomX = target.roomX;
          place.roomY = target.roomY;
          if (target.hallLayoutVersion) place.hallLayoutVersion = target.hallLayoutVersion;
          renderFixtures();
          renderAxes();
          paint();
        }
        return;
      }
      if (drag.kind !== 'rotate') return;
      rotation += (event.clientX - drag.x) * .012;
      tilt = clamp(tilt - (event.clientY - drag.y) * .012, .15, 1.48);
      drag.x = event.clientX; drag.y = event.clientY;
      paint();
    };
    const release = (event) => {
      if (drag?.id !== event.pointerId && event.type !== 'blur') return;
      const movedFixture = drag?.kind === 'fixture' && drag.moved;
      const rotated = drag?.kind === 'rotate';
      drag = undefined;
      if (movedFixture) { save(); renderFixtures(); renderAxes(); paint(); }
      if (rotated) saveRoomAngles();
    };
    function saveRoomAngles() {
      state.roomRotation = rotation;
      state.roomTilt = tilt;
      save();
    }
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    canvas.addEventListener('keydown', (event) => {
      if (!event.key.startsWith('Arrow')) return;
      event.preventDefault();
      if (event.key === 'ArrowRight') rotation += .14;
      if (event.key === 'ArrowLeft') rotation -= .14;
      if (event.key === 'ArrowUp') tilt = clamp(tilt - .1, .15, 1.48);
      if (event.key === 'ArrowDown') tilt = clamp(tilt + .1, .15, 1.48);
      saveRoomAngles();
      paint();
    });
    const resize = new ResizeObserver(paint);
    resize.observe(canvas);
    resize.observe(sampleCanvas);
    const redrawSegments = event => {
      if (Object.hasOwn(fixtures, event.detail?.id) && plan.value !== 'grid') paint(true);
    };
    window.addEventListener('afterglow-light-segments', redrawSegments);
    const redrawZoom = () => paint(true);
    window.addEventListener('afterglow-canvas-zoom', redrawZoom);
    window.addEventListener('afterglow-widget-zoom', redrawZoom);

    let sampleDrag;
    let drawRegion = false;
    function moveSampleCenter(x, y) {
      const place = fixtures[selected];
      if (!place || running || working) return;
      place.sampleRegion = fixtureRegion(place);
      place.screenX = clamp(x, 0, 1);
      place.screenY = clamp(y, 0, 1);
      paintSampling();
    }
    function sampleMarkerAt(x, y, width, height) {
      const markers = Object.entries(fixtures).map(([id, place]) => ({ id, ...displayedRegion(place, id) }));
      return hitTestMarker(markers, x, y, width, height);
    }
    const pointerSample = event => {
      const bounds = sampleCanvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
      if (drawRegion && sampleDrag && fixtures[selected]) {
        const place = fixtures[selected];
        const scale = screenDefault.checked ? 1 : Number(samplingArea.value) / 100;
        const selectedBulb = bulbs.find((bulb) => bulb.id === selected);
        const isH6076 = (selectedBulb?.provider === 'Govee' && selectedBulb?.sku === 'H6076') ||
          (place.provider === 'Govee' && place.sku === 'H6076');
        const verticalScale = isH6076 ? 1 : scale;
        const shape = fixtureRegion(place).shape;
        const width = Math.abs(x - sampleDrag.x);
        const height = Math.abs(y - sampleDrag.y);
        place.screenX = (x + sampleDrag.x) / 2;
        place.screenY = (y + sampleDrag.y) / 2;
        place.sampleRegion = normalizeRegion({ shape,
          width: (shape === 'circle' ? Math.max(width, height * 9 / 16) : width) / scale,
          height: height / verticalScale });
        paintSampling();
      } else moveSampleCenter(x, y);
    };
    sampleCanvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || running || working) return;
      event.preventDefault();
      const bounds = sampleCanvas.getBoundingClientRect();
      const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
      const hit = sampleMarkerAt(x, y, bounds.width, bounds.height);
      if (hit) {
        selected = hit;
        renderFixtures();
        renderAxes();
        paintSampling();
      }
      if (!fixtures[selected]) return;
      sampleDrag = { id: event.pointerId, x, y, moved: false };
      sampleCanvas.setPointerCapture(event.pointerId);
    });
    sampleCanvas.addEventListener('pointermove', event => {
      if (sampleDrag?.id !== event.pointerId) return;
      const bounds = sampleCanvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      if (!sampleDrag.moved && ((x - sampleDrag.x) * bounds.width) ** 2 + ((y - sampleDrag.y) * bounds.height) ** 2 < 9) return;
      sampleDrag.moved = true;
      pointerSample(event);
    });
    sampleCanvas.addEventListener('pointerup', event => {
      if (sampleDrag?.id !== event.pointerId) return;
      if (sampleDrag.moved) pointerSample(event);
      sampleDrag = undefined;
      save();
      renderAxes();
      paintSampling();
    });
    sampleCanvas.addEventListener('pointercancel', () => { sampleDrag = undefined; save(); renderAxes(); });
    sampleCanvas.addEventListener('keydown', event => {
      const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!offset || !fixtures[selected] || running || working) return;
      event.preventDefault();
      const position = screenPosition(fixtureWorld(fixtures[selected]), displayPlacement());
      const step = event.shiftKey ? .05 : .01;
      moveSampleCenter(position.x + offset[0] * step, position.y + offset[1] * step);
      save();
      renderAxes();
    });

    function renderAxes() {
      axes.replaceChildren();
      sampleControls.replaceChildren();
      const place = fixtures[selected];
      if (!place) return;
      const roomLabel = node('label', 'lifx-room-slider');
      const roomSelect = node('select');
      roomSelect.setAttribute('aria-label', 'Apartment room for selected light');
      for (const roomOption of roomLayout.rooms) {
        const option = node('option', '', roomOption.name);
        option.value = roomOption.id;
        roomSelect.append(option);
      }
      roomSelect.value = place.roomId;
      roomSelect.disabled = running || working;
      roomSelect.addEventListener('change', () => {
        place.roomId = roomSelect.value;
        if (place.roomId === 'hall') place.hallLayoutVersion = 1;
        save();
        renderFixtures();
        renderAxes();
        paint();
      });
      roomLabel.append(node('span', '', 'Apartment room'), roomSelect);
      axes.append(roomLabel);
      const selectedRoom = roomLayout.rooms.find(({ id }) => id === place.roomId);
      const selectedBulb = bulbs.find((bulb) => bulb.id === selected);
      const isH6076 = (selectedBulb?.provider === 'Govee' && selectedBulb?.sku === 'H6076') ||
        (place.provider === 'Govee' && place.sku === 'H6076');
      const coordinateLabels = [['roomX', 'Left to right'], ['roomY', selectedRoom?.living ? 'Distance from TV' : 'Front to back'],
        ['z', isH6076 ? 'Base height' : 'Height']];
      for (const [axis, title] of coordinateLabels) {
        const label = node('label', 'lifx-room-slider');
        const field = node('input');
        field.type = 'range';
        field.min = '0';
        field.max = '100';
        field.value = String((axis === 'z' ? place.z : place[axis]) * 100);
        field.disabled = running;
        const distance = () => axis === 'z' ? (place.z * dimensions.z / METERS_PER_FOOT).toFixed(2) + ' ft'
          : `${Math.round((axis === 'roomX' ? place.roomX : place.roomY) * 100)}%`;
        const measure = node('output', '', distance());
        field.addEventListener('input', () => {
          if (axis === 'z') place.z = Number(field.value) / 100;
          else place[axis] = Number(field.value) / 100;
          measure.textContent = distance();
          paint();
        });
        field.addEventListener('change', () => { save(); renderFixtures(); });
        label.append(node('span', '', title), field, measure);
        axes.append(label);
      }
      if (mode.value !== 'screen') return;
      if (isH6076) {
        const segmentedSettings = node('div', 'lifx-room-toolbar');
        place.screenProfile = 'govee-h6076-segmented';
        place.segmentZones = 7;
        place.segmentFirst = place.segmentFirst === 'top' ? 'top' : 'bottom';
        const first = node('select');
        first.setAttribute('aria-label', 'First H6076 segment position');
        for (const [value, label] of [['bottom', 'First LED: bottom (assumed)'], ['top', 'First LED: top']]) {
          const option = node('option', '', label);
          option.value = value;
          first.append(option);
        }
        first.value = place.segmentFirst;
        first.disabled = running || working;
        first.addEventListener('change', () => { place.segmentFirst = first.value; save(); paintSampling(); });
        segmentedSettings.append(node('span', 'widget-caption', 'One lamp · 7 color segments'), first);
        sampleControls.append(node('div', 'widget-caption', 'H6076 multicolor screen sync · 7 segments · 84 LEDs'), segmentedSettings,
          node('div', 'widget-caption', 'Each vertical screen band maps to its matching section of the lamp.'));
      }
      const shape = node('select');
      shape.setAttribute('aria-label', 'Sampling shape');
      for (const [value, title] of [['box', 'Box'], ['circle', 'Circle']]) {
        const option = node('option', '', title);
        option.value = value;
        shape.append(option);
      }
      shape.value = fixtureRegion(place).shape;
      shape.disabled = running || working;
      shape.addEventListener('change', () => {
        place.sampleRegion = normalizeRegion({ ...fixtureRegion(place), shape: shape.value });
        save();
        renderAxes();
        paintSampling();
      });
      sampleControls.append(shape);
      const gestureMode = node('div', 'lifx-room-toolbar');
      const moveRegion = action('Move region', () => { drawRegion = false; renderAxes(); });
      const draw = action('Draw region', () => { drawRegion = true; renderAxes(); sampleCanvas.focus(); });
      moveRegion.setAttribute('aria-pressed', String(!drawRegion));
      draw.setAttribute('aria-pressed', String(drawRegion));
      moveRegion.disabled = draw.disabled = running || working;
      gestureMode.append(moveRegion, draw);
      sampleControls.append(gestureMode);
      for (const [key, title] of [['width', 'Sampling width'], ['height', 'Sampling height']]) {
        const label = node('label', 'lifx-room-slider');
        const slider = node('input');
        slider.type = 'range';
        slider.min = 2;
        slider.max = fixtureRegion(place).shape === 'circle' && key === 'height' ? 178 : 100;
        slider.value = Math.round(fixtureRegion(place)[key] * 100);
        slider.setAttribute('aria-label', title);
        slider.disabled = running || working || (shape.value === 'circle' && key === 'height');
        const output = node('output', '', slider.value + '%');
        slider.addEventListener('input', () => {
          place.sampleRegion = normalizeRegion({ ...fixtureRegion(place), [key]: Number(slider.value) / 100 });
          output.textContent = slider.value + '%';
          if (shape.value === 'circle') {
            const height = sampleControls.querySelector('[aria-label="Sampling height"]');
            if (height) {
              height.value = Math.round(place.sampleRegion.height * 100);
              height.parentElement.querySelector('output').textContent = height.value + '%';
            }
          }
          paintSampling();
        });
        slider.addEventListener('change', save);
        label.append(node('span', '', title), slider, output);
        sampleControls.append(label);
      }
      const manual = Number.isFinite(place.screenX) && Number.isFinite(place.screenY);
      const picker = node('label');
      const override = node('input');
      override.type = 'checkbox';
      override.checked = manual;
      override.disabled = running || working;
      picker.append(override, document.createTextNode(' Set this light’s screen position manually'));
      sampleControls.append(picker);
      override.addEventListener('change', () => {
        if (override.checked) {
          const { left, right, bottom, top } = displayPlacement();
          const world = fixtureWorld(place);
          place.screenX = clamp((world.x - left) / (right - left), 0, 1);
          place.screenY = clamp((top - world.z) / (top - bottom), 0, 1);
        } else {
          delete place.screenX;
          delete place.screenY;
        }
        save();
        renderAxes();
        paintSampling();
      });
      if (!manual) return;
      for (const [key, title] of [['screenX', 'From screen left'], ['screenY', 'From screen top']]) {
        const label = node('label', 'lifx-room-slider');
        const slider = node('input');
        slider.type = 'range';
        slider.min = 0;
        slider.max = 100;
        slider.value = Math.round(place[key] * 100);
        slider.disabled = running || working;
        const value = node('output', '', `${slider.value}%`);
        slider.addEventListener('input', () => { value.textContent = `${slider.value}%`; place[key] = Number(slider.value) / 100; paintSampling(); });
        slider.addEventListener('change', () => { place[key] = Number(slider.value) / 100; save(); });
        label.append(node('span', '', title), slider, value);
        slider.setAttribute('aria-label', title);
        sampleControls.append(label);
      }
    }

    const makeRenameControl = (id, currentName) => {
      const wrap = node('span', 'lifx-room-rename');
      const rename = action('✎', () => { field.hidden = save.hidden = false; field.focus(); field.select(); });
      rename.title = `Rename ${currentName || 'light'}`;
      rename.setAttribute('aria-label', `Rename ${currentName || 'light'}`);
      const field = node('input');
      field.type = 'text';
      field.maxLength = 48;
      field.value = currentName || '';
      field.hidden = true;
      field.setAttribute('aria-label', `New name for ${currentName || 'light'}`);
      const save = action('Save', () => void finish());
      save.hidden = true;
      const finish = async () => {
        const name = field.value.trim();
        if (!name) { field.value = currentName || ''; return; }
        save.disabled = true;
        try {
          const renamed = await api.setLifxName({ id, name });
          window.dispatchEvent(new CustomEvent('afterglow-lifx-name', { detail: renamed }));
          field.hidden = save.hidden = true;
        } catch (reason) { status.textContent = error(reason); }
        finally { save.disabled = false; }
      };
      field.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); void finish(); }
        if (event.key === 'Escape') { field.value = currentName || ''; field.hidden = save.hidden = true; }
      });
      wrap.append(rename, field, save);
      return wrap;
    };

    const onLightName = (event) => {
      if (!room.isConnected) { window.removeEventListener('afterglow-lifx-name', onLightName); return; }
      const { id, name } = event.detail || {};
      if (typeof id !== 'string' || typeof name !== 'string') return;
      bulbs = bulbs.map((bulb) => bulb.id === id ? { ...bulb, label: name } : bulb);
      if (fixtures[id]) fixtures[id].label = name;
      save();
      renderFixtures(); renderAxes(); paint();
    };
    window.addEventListener('afterglow-lifx-name', onLightName);

    function renderFixtures() {
      points.replaceChildren();
      sampleSwatches.clear();
      let migratedH6076 = false;
      for (const [id, place] of Object.entries(fixtures)) {
        const bulb = bulbs.find((item) => item.id === id);
        const isH6076 = (bulb?.provider === 'Govee' && bulb?.sku === 'H6076') ||
          (place.provider === 'Govee' && place.sku === 'H6076');
        if (isH6076 && (place.screenProfile !== 'govee-h6076-segmented' || place.segmentZones !== 7)) {
          const preset = tallLampScreenPreset(fixtureWorld(place), displayPlacement());
          if (!Number.isFinite(place.screenX)) place.screenX = preset.screenX;
          if (!Number.isFinite(place.screenY)) place.screenY = preset.screenY;
          if (!place.sampleRegion) place.sampleRegion = preset.sampleRegion;
          place.screenProfile = 'govee-h6076-segmented';
          place.segmentZones = 7;
          place.segmentFirst = place.segmentFirst === 'top' ? 'top' : 'bottom';
          delete place.segmentTransport;
          migratedH6076 = true;
        }
      }
      if (migratedH6076) save();
      const known = new Map(bulbs.map(({id,label}) => [id,label]));
      for (const [id, place] of Object.entries(fixtures)) {
        const row = node('div', 'lifx-room-fixture');
        const label = known.get(id) || place.label || 'Offline light';
        const choose = action(label, () => {
          selected = id; renderFixtures(); renderAxes(); paint();
        });
        choose.setAttribute('aria-pressed', String(selected === id));
        choose.title = `${label} · ${roomLayout.rooms.find(({ id: roomId }) => roomId === place.roomId)?.name || 'Living room'}`;
        if (place.provider === 'Govee' && place.sku === 'H6076') choose.title += ' · H6076 floor lamp, 1.363 m tall with a 0.2 × 0.2 m base';
        const includeLabel = node('label', 'lifx-room-include');
        const include = node('input');
        include.type = 'checkbox';
        include.checked = place.includeInEffect !== false;
        include.disabled = running || working;
        include.setAttribute('aria-label', `Include ${label} in active effect`);
        include.addEventListener('change', () => {
          place.includeInEffect = include.checked;
          save();
          renderFixtures();
          updateControls();
          if (!Object.values(fixtures).some((fixture) => fixture.includeInEffect !== false)) {
            status.textContent = 'Enable at least one light to run an effect.';
          }
        });
        includeLabel.append(include, node('span', '', 'Effect'));
        const remove = action('Remove', () => {
          delete fixtures[id];
          if (selected === id) selected = Object.keys(fixtures)[0] || '';
          save(); renderFixtures(); renderAxes(); paint();
        });
        remove.disabled = running;
        const swatch = node('span', 'lifx-room-sample');
        swatch.hidden = true;
        swatch.title = 'Color sampled from the screen';
        sampleSwatches.set(id, swatch);
        row.append(choose, makeRenameControl(id, label), includeLabel, swatch, remove);
        points.append(row);
      }
      for (const bulb of bulbs.filter(({id}) => !Object.hasOwn(fixtures, id))) {
        const add = action('Place ' + bulb.label, () => {
          const part = Object.keys(fixtures).length;
          const place = roomLayout.normalizeFixture({ label: bulb.label, provider: bulb.provider, sku: bulb.sku, roomId: 'living-room',
            roomX: [ .2, .8, .5 ][part % 3], roomY: .30 + .15 * (part % 4), z: bulb.provider === 'Govee' && bulb.sku === 'H6076' ? 0 : .5 });
          if (bulb.provider === 'Govee' && bulb.sku === 'H6076') {
            Object.assign(place, tallLampScreenPreset(fixtureWorld(place), displayPlacement()), {
              screenProfile: 'govee-h6076-segmented', segmentZones: 7, segmentFirst: 'bottom' });
          }
          fixtures[bulb.id] = place;
          selected = bulb.id; save(); renderFixtures(); renderAxes(); paint();
        });
        add.disabled = running || Object.keys(fixtures).length >= 16;
        points.append(add, makeRenameControl(bulb.id, bulb.label));
      }
      updateControls();
    }

    async function discover(refresh = false) {
      discoverBtn.disabled = true;
      try {
        const result = await api.fetchWidget('lifx', { refresh });
        bulbs = (result?.lights || []).filter((bulb) => bulb?.id !== 'monster-neon');
        if (!running) status.textContent = bulbs.length ? 'Place lights, then choose an effect.' : 'No LAN lights found.';
        renderFixtures(); renderAxes(); paint();
      } catch (reason) { status.textContent = error(reason); }
      finally { discoverBtn.disabled = false; }
    }

    async function start() {
      if (working || !api?.startLifxRoom) return;
      save();
      working = true;
      updateControls();
      try {
        const placed = Object.entries(fixtures).filter(([, place]) => !isMusicMode() ||
          (place.includeInEffect !== false && validMusicChannel(place[musicField()]))).map(([id, place]) => ({ id, ...place,
          label: bulbs.find((bulb) => bulb.id === id)?.label || place.label || '',
          musicChannel: place[musicField()],
          visualReverb: place.visualReverb?.[place[musicField()]] === true,
          visualTrigger: place.visualTrigger?.[place[musicField()]],
          ...roomLayout.fixtureWorldPosition(place), z: place.z, sampleRegion: fixtureRegion(place), screenProfile: place.screenProfile,
          segmentZones: place.segmentZones, segmentFirst: place.segmentFirst }));
        const hasH6076 = placed.some((fixture) => fixture.sku === 'H6076' && fixture.includeInEffect !== false);
        const selectedCaptureMethod = hasH6076 && ['screen', 'concert'].includes(mode.value) &&
          ['frame', 'stream', 'frame60', 'thumbnail'].includes(captureMethod.value)
        ? 'stream60' : captureMethod.value;
        if (selectedCaptureMethod !== captureMethod.value) {
          captureMethod.value = selectedCaptureMethod;
          state.captureMethod = selectedCaptureMethod;
          save();
        }
        const started = await api.startLifxRoom({
          roomId: widget.id, mode: mode.value, theme: theme.value, displayId: display.value, fixtures: placed,
          roomHeight: dimensions.z,
          screenPlacement: displayPlacement(),
          samplingArea: Number(samplingArea.value), screenDefault: screenDefault.checked,
          captureMethod: selectedCaptureMethod,
          concertStyle: concertStyle.value,
          lightLeadMs: Number(lead.value),
          strength: Number(intensity.value) / 100, minimum: Number(minimum.value), tempo: Number(tempo.value),
        });
        if (!room.isConnected) {
          await api.stopLifxRoom(widget.id);
          return;
        }
        running = !started || started.roomId === widget.id;
        if (!running) throw new Error(started?.audioError?.message || 'The effect stopped before capture was ready.');
        status.textContent = isMusicMode() ? 'Listening for drums and notes.' : 'Effect active on included placed lights.';
      } catch (reason) {
        status.textContent = error(reason);
      } finally {
        working = false;
        renderFixtures(); renderAxes();
      }
    }

    async function stop() {
      if (working) return;
      save();
      working = true;
      updateControls();
      try {
        await api.stopLifxRoom(widget.id);
        running = false;
        status.textContent = 'Effect stopped.';
      } catch (reason) { status.textContent = error(reason); }
      finally { working = false; renderFixtures(); renderAxes(); }
    }

    function updateControls() {
      const compactMusic = mode.value === 'stem-lights';
      mainPanel.classList.toggle('lifx-room-compact-music', compactMusic);
      if (compactMusic && devicePanel.parentNode !== mapView) mapView.append(devicePanel);
      if (!compactMusic && devicePanel.parentNode !== controlPanel) controlPanel.prepend(devicePanel);
      const displayEffect = ['screen', 'concert'].includes(mode.value);
      const stemUses = value => mode.value === 'stem-lights' && Object.values(fixtures).some(place =>
        place.includeInEffect !== false && validMusicChannel(place.stemChannel) && place.stemColor === value);
      display.hidden = !displayEffect && !stemUses('screen');
      captureMethod.hidden = !displayEffect;
      defaultLabel.hidden = mode.value !== 'screen';
      screenDefault.disabled = running || working;
      captureMethod.disabled = running || working || (mode.value === 'screen' && screenDefault.checked);
      samplingLabel.hidden = mode.value !== 'screen';
      sampleView.hidden = mode.value !== 'screen';
      samplingArea.disabled = working || (mode.value === 'screen' && screenDefault.checked);
      concertStyle.hidden = mode.value !== 'concert';
      concertStyle.disabled = running || working;
      tvEditor.hidden = mode.value !== 'screen';
      for (const input of tvEditor.querySelectorAll('input')) input.disabled = running || working;
      audio.hidden = !['audio', 'visualizer'].includes(mode.value);
      timing.hidden = audio.hidden && !isMusicMode();
      tempo.hidden = ['audio', 'visualizer', 'instruments', 'stem-lights', 'screen'].includes(mode.value);
      updateMusicMappings();
      mode.disabled = running || working;
      theme.disabled = running || working || ['screen', 'concert', 'instruments'].includes(mode.value);
      theme.hidden = mode.value === 'stem-lights' && !stemUses('theme');
      theme.title = ['screen', 'concert'].includes(mode.value) ? 'Uses colors from the screen'
        : isMusicMode() ? 'Uses drum colors and detected notes' : 'Color theme';
      display.disabled = intensity.disabled = minimum.disabled = tempo.disabled = running || working;
      startBtn.disabled = working || running || !api?.startLifxRoom || !Object.values(fixtures).some((place) => place.includeInEffect !== false) ||
        (!display.hidden && !display.value) || (isMusicMode() &&
          !Object.values(fixtures).some(place => place.includeInEffect !== false && validMusicChannel(place[musicField()])));
      if (!running && Object.keys(fixtures).length && !Object.values(fixtures).some((place) => place.includeInEffect !== false)) {
        status.textContent = 'Enable at least one light to run an effect.';
      }
      stopBtn.disabled = working || !running;
    }

    async function update() {
      if (!room.isConnected) {
        clearInterval(updateTimer);
        clearInterval(concertPoll);
        window.removeEventListener('afterglow-light-segments', redrawSegments);
        window.removeEventListener('afterglow-canvas-zoom', redrawZoom);
        window.removeEventListener('afterglow-widget-zoom', redrawZoom);
        resize.disconnect();
        finishMapPan();
        window.removeEventListener('mousemove', moveMapPan, true);
        window.removeEventListener('mouseup', finishMapPan, true);
        window.removeEventListener('blur', finishMapPan);
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerup', release);
        canvas.removeEventListener('pointercancel', release);
        window.removeEventListener('blur', release);
        if (running && !['screen', 'concert'].includes(mode.value)) void stop();
        return;
      }
      if (!api?.getLifxRoomStatus || working || polling || isCanvasInteracting()) return;
      polling = true;
      try {
        const result = await api.getLifxRoomStatus();
        if (working || isCanvasInteracting()) return;
        const wasRunning = running;
        running = result.roomId === widget.id;
        if (!running && result.audioError?.roomId === widget.id) status.textContent = result.audioError.message;
        if (wasRunning !== running) { renderFixtures(); renderAxes(); }
        for (const [id, swatch] of sampleSwatches) {
          const sample = running ? result.samples?.[id] : undefined;
          swatch.hidden = !sample;
          if (sample) {
            const value = sample.brightness / 100;
            const lightness = value * (1 - sample.saturation / 200);
            const saturation = lightness > 0 && lightness < 1 ? (value - lightness) / Math.min(lightness, 1 - lightness) : 0;
            const color = `hsl(${sample.hue} ${saturation * 100}% ${lightness * 100}%)`;
            if (swatch.dataset.color !== color) {
              swatch.dataset.color = color;
              swatch.style.backgroundColor = color;
            }
          }
        }
        paintSampling();
        if (running) {
          const timing = Number.isFinite(result.frameIntervalMs) ? result.captureMode === 'stream'
            ? ` · ${result.frameIntervalMs} ms between samples (${result.captureProducer === 'frame' ? 'frame-driven' : 'stream polling'})`
            : ` · ${result.frameIntervalMs} ms between frames, ${result.captureMs} ms capture (${result.captureMode === 'fallback' ? 'snapshot fallback' : 'snapshots'})` : '';
          const outputTiming = Number.isFinite(result.bulbIntervalMs)
            ? result.segmentedIds?.length ? ` · ${result.bulbIntervalMs} ms between changed color sends`
              : ` · ${result.bulbIntervalMs} ms between changed bulb colors` : '';
          const lightName = (id) => bulbs.find((light) => light.id === id)?.label || id;
          const activeLabels = (result.eligibleIds || []).map(lightName).join(', ');
          const segmentedLabels = (result.segmentedIds || []).map(lightName).join(', ');
          const failedLabels = (result.failedIds || []).map(lightName).join(', ');
          const failedNote = failedLabels ? ` · no response: ${failedLabels}` : '';
          const segmentSends = (result.segmentedIds || []).map((id) => {
            const age = result.segmentSendAges?.[id];
            return lightName(id) + (Number.isFinite(age) ? ' (' + Math.round(age) + ' ms ago)' : ' (no send yet)');
          }).join(', ');
          const deliveryNote = segmentedLabels ? ' · Last LAN send: ' + segmentSends + ' · lamp receipt unconfirmed' : '';
          const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
          const currentNote = isMusicMode() && notes[result.musicNote];
          const waitingForMix = ['audio', 'visualizer', 'instruments', 'stem-lights'].includes(result.mode) && !result.stemLighting?.ready;
          const message = waitingForMix ? result.stemLighting?.error || 'Starting synchronized audio…' : result.error ? result.error + failedNote
            : (modes[result.mode] || 'Effect') + ' active · ' + result.updating + ' lights';
          status.title = [activeLabels, segmentedLabels ? 'H6076: ' + segmentedLabels : '',
            timing, outputTiming, deliveryNote, currentNote ? 'Note ' + currentNote : ''].filter(Boolean).join(' ');
          if (status.textContent !== message) status.textContent = message;
          if (!document.hidden && canvas.getClientRects().length) {
            const current = await api.fetchWidget('lifx').catch(() => null);
            if (current?.lights && !working && !isCanvasInteracting()) {
              const lights = current.lights.filter((light) => light?.id !== 'monster-neon');
              const changed = lights.some((light) => {
                if (!Object.hasOwn(fixtures, light.id)) return false;
                const previous = bulbs.find(({ id }) => id === light.id);
                return !previous || previous.power !== light.power || previous.hue !== light.hue ||
                  previous.saturation !== light.saturation || previous.label !== light.label;
              }) || bulbs.some(({ id }) => Object.hasOwn(fixtures, id) && !lights.some((light) => light.id === id));
              bulbs = lights;
              if (changed) paint();
            }
          }
        } else {
          if (wasRunning) status.textContent = result.error || 'Effect stopped.';
          if (plan.value === 'concert' && !document.hidden && canvas.getClientRects().length) {
            const current = await api.fetchWidget?.('lifx').catch(() => null);
            if (current?.lights) {
              bulbs = current.lights.filter(light => light?.id !== 'monster-neon');
              paint(true);
            }
          }
        }
      } catch (reason) { status.textContent = error(reason); }
      finally { polling = false; }
    }

    mode.addEventListener('change', () => { state.mode = mode.value; save(); updateControls(); renderAxes(); paint(); });
    display.addEventListener('change', () => { state.displayId = display.value; save(); updateControls(); });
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
    updateConcertPolling();
    updateTimer = setInterval(() => void update(), 950);
    if (api?.fetchWidget) void discover();
  }

  return { registry, render };
})();
