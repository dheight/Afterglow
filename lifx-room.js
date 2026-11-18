'use strict';

window.AfterglowLifxRoom = (() => {
  const registry = { 'lifx-room': { title: 'LIFX Room Studio', icon: '◈', caption: 'Place lights in 3D and run spatial effects', width: 560, height: 560, category: 'Smart home' } };
  const modes = { aurora: 'Aurora', pulse: 'Spatial pulse', chase: 'Neon chase', dusk: 'Warm dusk', concert: 'Concert',
    tide: 'Rolling tide', breathe: 'Breathing room', pinwheel: 'Rainbow pinwheel', fireflies: 'Fireflies',
    forest: 'Forest', rose: 'Rose', glacier: 'Glacier', candlelight: 'Candlelight', sunset: 'Sunset', candy: 'Candy pastels',
    complementary: 'Blue / amber', opposing: 'Opposing colors', pastels: 'Pastel spectrum',
    peachmint: 'Peach / mint', lavendercitrus: 'Lavender / citrus', tealcoral: 'Teal / coral',
    purpleorange: 'Purple / orange', berrylime: 'Berry / lime', arcticfire: 'Arctic / fire', tropical: 'Tropical mix',
    spotlight: 'Spotlight sweep', ripple: 'Room ripple', comet: 'Comet orbit', cascade: 'Color cascade',
    embers: 'Warm embers', ocean: 'Deep ocean', ultraviolet: 'Ultraviolet', screen: 'Screen sync',
    audio: 'System audio visualizer', visualizer: 'MilkDrop-inspired music lights' };
  const clamp = (x, lower, upper) => Math.min(upper, Math.max(lower, x));
  const METERS_PER_FOOT = .3048;
  const TV_DIAGONAL_INCHES = 70;
  const MONSTER_ID = 'monster-neon';
  const { screenPosition, normalizeRegion, samplingRegion, hitTestMarker } = window.AfterglowRoomSampling;

  // Trace the supplied plan in its top-down orientation. The TV is on its left exterior wall.
  const livingRoomBounds = { front: .05, back: .43, left: .97, right: .57 };
  const livingRoomOutline = [[0,0],[1,0],[1,1],[0,1]];
  function apartmentToLivingRoom(x, y) {
    const { left, right, back, front } = livingRoomBounds;
    return [(y - left) / (right - left), (x - front) / (back - front)];
  }
  const apartmentOutline = [[.05,.16],[.30,.16],[.30,.03],[.64,.03],[.64,.06],[.96,.06],[.96,.97],[.05,.97]];
  const apartmentRooms = [
    ['Kitchen', .05,.16,.30,.57, '#577f7d'],
    ['Bedroom', .30,.03,.48,.48, '#726298'],
    ['Bedroom', .48,.03,.64,.48, '#726298'],
    ['Bedroom', .64,.06,.96,.47, '#726298'],
    ['Hall', .43,.48,.80,.65, '#587387'],
    ['Utility', .43,.65,.60,.97, '#526e78'],
    ['Bath', .60,.65,.80,.97, '#4c827e'],
    ['Bath', .80,.47,.96,.76, '#4c827e'],
    ['Storage', .80,.76,.96,.97, '#526e78'],
  ];
  const apartmentWalls = [
    [.30,.16,.30,.48], [.48,.03,.48,.48], [.64,.06,.64,.48],
    [.30,.48,.40,.48], [.45,.48,.55,.48], [.60,.48,.69,.48], [.75,.47,.96,.47],
    [.43,.65,.49,.65], [.54,.65,.66,.65], [.71,.65,.80,.65],
    [.43,.65,.43,.97], [.60,.65,.60,.97], [.80,.47,.80,.62], [.80,.68,.80,.97],
    [.80,.76,.96,.76],
  ];

  function render(content, widget, { node, button, save, api, isCanvasInteracting = () => false }) {
    const state = widget.extra ??= {};
    const fixtures = state.fixtures ??= {};
    const dimensions = state.dimensions ??= { x: 8, y: 4, z: 2.5 };
    const tv = state.tv ??= { bottomInches: 24 };
    state.mode = Object.hasOwn(modes, state.mode) ? state.mode : 'aurora';
    const room = node('section', 'lifx-room');
    content.append(room);
    const status = node('p', 'widget-caption lifx-room-status');
    status.setAttribute('role', 'status');
    const error = (reason) => String(reason?.message || 'Request failed.').replace(/^Error invoking remote method .*?: (?:Error: )?/, '');
    let bulbs = [];
    let selected = '';
    let rotation = Math.PI * .18;
    let rearView = state.rearView === true;
    let tilt = .72;
    let drag;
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
    const themeNames = ['aurora', 'dusk', 'embers', 'ocean', 'ultraviolet', 'forest', 'rose', 'glacier', 'candlelight', 'sunset', 'candy',
      'complementary', 'opposing', 'pastels', 'peachmint', 'lavendercitrus', 'tealcoral', 'purpleorange', 'berrylime', 'arcticfire', 'tropical'];
    if (themeNames.includes(state.mode)) {
      if (!themeNames.includes(state.theme)) state.theme = state.mode;
      state.mode = 'breathe';
    }
    for (const [label, values] of [
      ['Screen and audio', ['screen', 'concert', 'audio', 'visualizer']],
      ['Effects', ['spotlight', 'ripple', 'pulse', 'chase', 'comet', 'cascade', 'tide', 'breathe', 'pinwheel', 'fireflies']],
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
    for (const [value, label] of [['frame', 'Capture method: frame-driven stream (experimental)'],
      ['stream', 'Capture method: continuous stream (30 fps target)'], ['thumbnail', 'Capture method: snapshots']]) {
      const option = node('option', '', label);
      option.value = value;
      captureMethod.append(option);
    }
    captureMethod.value = ['stream', 'thumbnail'].includes(state.captureMethod) ? state.captureMethod : 'frame';
    captureMethod.addEventListener('change', () => { state.captureMethod = captureMethod.value; save(); });
    const screenDefault = node('input');
    screenDefault.type = 'checkbox';
    screenDefault.checked = state.screenDefault === true;
    const defaultLabel = node('label', 'lifx-room-sampling');
    defaultLabel.append(screenDefault, node('span', '', 'Default'));
    defaultLabel.title = 'Frame-driven capture, 100% sampling, direct colors without added transitions';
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
    audio.textContent = 'Uses live Windows speaker output';
    audio.setAttribute('aria-label', 'Live Windows speaker output');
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
      rearView = state.rearView = false;
      tilt = .72;
      floorZoom.value = '100';
      floorZoomOutput.textContent = '100%';
      state.floorZoom = 100;
      save();
      paint();
    });
    const mapTools = node('div', 'lifx-room-toolbar');
    const mapView = node('div', 'lifx-room-map-view');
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
      expandedControls.append(points, axes);
      expandedView.showModal();
      closeView.focus();
    });
    expandView.classList.add('lifx-room-expand-trigger');
    expandedView.addEventListener('close', () => {
      expandedView.before(mapView);
      bar.before(points, axes);
      expandView.focus({ preventScroll: true });
    });
    mapTools.append(flipRoom, swapViews, resetView, expandView);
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
    room.append(status, mapView, expandedView, dimensionEditor, discoverBtn, points, axes, bar, display, defaultLabel, captureMethod, samplingLabel, concertStyle, tvEditor, audio, intensityLabel, minimumLabel);

    function displayPlacement() {
      const bottom = tv.bottomInches * .0254 / dimensions.z;
      const diagonalMeters = TV_DIAGONAL_INCHES * .0254;
      const screenHeight = diagonalMeters * 9 / Math.hypot(16, 9) / dimensions.z;
      const halfWidth = diagonalMeters * 8 / Math.hypot(16, 9) / dimensions.x;
      return { left: .5 - halfWidth, right: .5 + halfWidth, bottom, top: bottom + screenHeight };
    }

    function fixtureRegion(place) {
      const explicit = normalizeRegion(place.sampleRegion);
      if (explicit) return explicit;
      const region = samplingRegion(place, displayPlacement());
      return { shape: 'box', width: region.radiusX * 2, height: region.radiusY * 2 };
    }

    function displayedRegion(place) {
      return samplingRegion({ ...place, sampleRegion: fixtureRegion(place) }, displayPlacement(),
        screenDefault.checked ? 1 : Number(samplingArea.value) / 100);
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
        if (id === MONSTER_ID) continue;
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
      ctx.restore();
      ctx.fillStyle = '#e2eaf2';
      ctx.font = '10px system-ui';
      ctx.fillText('Left', 5, 12);
      ctx.textAlign = 'right';
      ctx.fillText('Right', width - 5, 12);
      ctx.textAlign = 'start';
      const place = fixtures[selected];
      if (place && selected !== MONSTER_ID) {
        const region = displayedRegion(place);
        const name = bulbs.find(bulb => bulb.id === selected)?.label || place.label || 'Selected light';
        sampleReadout.textContent = name + ' · ' + Math.round(region.x * 100) + '% left, ' +
          Math.round(region.y * 100) + '% top · ' + Math.round((region.right - region.left) * 100) +
          '% × ' + Math.round((region.bottom - region.top) * 100) + '% sampled';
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

    function paint() {
      paintSampling();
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
      const isApartment = plan.value === 'apartment';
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
      function p(x, y, z) {
        const [u, v] = project(x, y, z);
        return [w / 2 + (u - (minX + maxX) / 2) * zoom, h / 2 + (v - (minY + maxY) / 2) * zoom];
      }
      const apartmentPoint = (x, y, z) => p(...apartmentToLivingRoom(x, y), z);
      if (isApartment) {
        const polygon = (coords) => {
          ctx.beginPath();
          coords.forEach(([x,y], index) => {
            if (index) ctx.lineTo(x,y);
            else ctx.moveTo(x,y);
          });
          ctx.closePath();
        };
        ctx.fillStyle = '#162433';
        polygon(apartmentOutline.map(([x,y]) => apartmentPoint(x,y,0)));
        ctx.fill();
        for (const [label,x1,y1,x2,y2,color] of apartmentRooms) {
          ctx.globalAlpha = .36;
          ctx.fillStyle = color;
          polygon([[x1,y1],[x2,y1],[x2,y2],[x1,y2]].map(([x,y]) => apartmentPoint(x,y,0)));
          ctx.fill();
          ctx.globalAlpha = .92;
          ctx.fillStyle = '#e0e8f3';
          ctx.textAlign = 'center';
          ctx.font = '9px system-ui';
          const [x,y] = apartmentPoint((x1+x2)/2,(y1+y2)/2,0);
          ctx.fillText(label,x,y,Math.max(20, zoom * dimensions.x * (y2 - y1) / Math.abs(livingRoomBounds.right - livingRoomBounds.left) * .9));
        }
        ctx.textAlign = 'start';
        const walls = apartmentOutline.map(([x,y], index) => [x,y,...apartmentOutline[(index+1)%apartmentOutline.length]]);
        for (const [x1,y1,x2,y2] of [...walls,...apartmentWalls]) {
          const low = apartmentPoint(x1,y1,0), high = apartmentPoint(x1,y1,.10);
          const end = apartmentPoint(x2,y2,0), wallTop = apartmentPoint(x2,y2,.10);
          polygon([low,end,wallTop,high]);
          ctx.globalAlpha = .32;
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.globalAlpha = .82;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1;
          line(ctx,high,wallTop);
        }
        ctx.globalAlpha = .76;
        ctx.fillStyle = '#507793';
        ctx.strokeStyle = accent;
        polygon(livingRoomOutline.map(([x, y]) => p(x, y, 0)));
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#e0e8f3';
        ctx.textAlign = 'center';
        ctx.font = '11px system-ui';
        const [labelX, labelY] = p(.5, .5, 0);
        ctx.fillText('Living room', labelX, labelY);
        ctx.font = '9px system-ui';
        ctx.fillText(`${(dimensions.x / METERS_PER_FOOT).toFixed(1)} × ${(dimensions.y / METERS_PER_FOOT).toFixed(1)} ft`, labelX, labelY + 12);
        ctx.textAlign = 'start';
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
      ctx.strokeStyle = '#f95bb3';
      ctx.lineWidth = 2;
      line(ctx, p(left,0,bottom), p(right,0,bottom));
      ctx.globalAlpha = .5;
      line(ctx, p(left,0,bottom), p(left,0,top));
      line(ctx, p(left,0,top), p(right,0,top));
      line(ctx, p(right,0,top), p(right,0,bottom));
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#e0e8f3';
      ctx.font = '10px system-ui';
      for (const [label, y] of [['TV / front', 0], ['Rear', 1]]) {
        const [x, py] = p(.5, y, 0);
        ctx.fillText(label, Math.max(4, Math.min(w - 65, x)), Math.max(12, Math.min(h - 4, py)));
      }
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
      paint();
    });
    const resize = new ResizeObserver(paint);
    resize.observe(canvas);
    resize.observe(sampleCanvas);

    let sampleDrag;
    let drawRegion = false;
    function moveSampleCenter(x, y) {
      const place = fixtures[selected];
      if (!place || selected === MONSTER_ID || running || working) return;
      place.sampleRegion = fixtureRegion(place);
      place.screenX = clamp(x, 0, 1);
      place.screenY = clamp(y, 0, 1);
      paintSampling();
    }
    function sampleMarkerAt(x, y, width, height) {
      const markers = Object.entries(fixtures).filter(([id]) => id !== MONSTER_ID)
        .map(([id, place]) => ({ id, ...displayedRegion(place) }));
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
        const shape = fixtureRegion(place).shape;
        const width = Math.abs(x - sampleDrag.x);
        const height = Math.abs(y - sampleDrag.y);
        place.screenX = (x + sampleDrag.x) / 2;
        place.screenY = (y + sampleDrag.y) / 2;
        place.sampleRegion = normalizeRegion({ shape,
          width: (shape === 'circle' ? Math.max(width, height * 9 / 16) : width) / scale,
          height: height / scale });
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
      if (!fixtures[selected] || selected === MONSTER_ID) return;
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
      const position = screenPosition(fixtures[selected], displayPlacement());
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
      for (const [axis, title] of [['x', 'Left to right'], ['y', 'Distance from TV'], ['z', 'Height']]) {
        const label = node('label', 'lifx-room-slider');
        const field = node('input');
        field.type = 'range';
        field.min = '0';
        field.max = '100';
        field.value = String(place[axis] * 100);
        field.disabled = running;
        const distance = () => (place[axis] * dimensions[axis] / METERS_PER_FOOT).toFixed(2) + ' ft';
        const measure = node('output', '', distance());
        field.addEventListener('input', () => {
          place[axis] = Number(field.value) / 100;
          measure.textContent = distance();
          paint();
        });
        field.addEventListener('change', save);
        label.append(node('span', '', title), field, measure);
        axes.append(label);
      }
      if (mode.value !== 'screen' || selected === MONSTER_ID) return;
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
          place.screenX = clamp((place.x - left) / (right - left), 0, 1);
          place.screenY = clamp((top - place.z) / (top - bottom), 0, 1);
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

    function renderFixtures() {
      points.replaceChildren();
      sampleSwatches.clear();
      const known = new Map(bulbs.map(({id,label}) => [id,label]));
      for (const [id, place] of Object.entries(fixtures)) {
        const row = node('div', 'lifx-room-fixture');
        const label = id === MONSTER_ID ? 'Monster Neon (control disabled)' : known.get(id) || place.label || 'Offline light';
        const choose = action(label, () => {
          selected = id; renderFixtures(); renderAxes(); paint();
        });
        choose.setAttribute('aria-pressed', String(selected === id));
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
        row.append(choose, swatch, remove);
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

    async function start() {
      if (working || !api?.startLifxRoom) return;
      working = true;
      updateControls();
      try {
        const placed = Object.entries(fixtures).map(([id, place]) => ({ id, ...place, sampleRegion: fixtureRegion(place) }));
        const started = await api.startLifxRoom({
          roomId: widget.id, mode: mode.value, theme: theme.value, displayId: display.value, fixtures: placed,
          screenPlacement: displayPlacement(),
          samplingArea: Number(samplingArea.value), screenDefault: screenDefault.checked,
          captureMethod: captureMethod.value,
          concertStyle: concertStyle.value,
          strength: Number(intensity.value) / 100, minimum: Number(minimum.value), tempo: Number(tempo.value),
        });
        if (!room.isConnected) {
          await api.stopLifxRoom(widget.id);
          return;
        }
        running = !started || started.roomId === widget.id;
        if (!running) throw new Error(started?.audioError?.message || 'The effect stopped before capture was ready.');
        status.textContent = 'Effect active on powered-on placed lights.';
      } catch (reason) {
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
        running = false;
        status.textContent = 'Effect stopped.';
      } catch (reason) { status.textContent = error(reason); }
      finally { working = false; renderFixtures(); renderAxes(); }
    }

    function updateControls() {
      display.hidden = !['screen', 'concert'].includes(mode.value);
      captureMethod.hidden = display.hidden;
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
      tempo.hidden = ['audio', 'visualizer', 'screen'].includes(mode.value);
      mode.disabled = running || working;
      theme.disabled = running || working || ['screen', 'concert'].includes(mode.value);
      theme.title = ['screen', 'concert'].includes(mode.value) ? 'Uses colors from the screen' : 'Color theme';
      display.disabled = intensity.disabled = minimum.disabled = tempo.disabled = running || working;
      startBtn.disabled = working || running || !api?.startLifxRoom || !Object.keys(fixtures).some((id) => id !== MONSTER_ID) ||
        (!display.hidden && !display.value);
      stopBtn.disabled = working || !running;
    }

    async function update() {
      if (!room.isConnected) {
        clearInterval(updateTimer);
        resize.disconnect();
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
          const outputTiming = Number.isFinite(result.bulbIntervalMs) ? ` · ${result.bulbIntervalMs} ms between changed bulb colors` : '';
          const message = result.error || `${modes[result.mode]} active · ${result.updating} powered-on light(s)${timing}${outputTiming}.`;
          if (status.textContent !== message) status.textContent = message;
          if (!document.hidden && canvas.getClientRects().length) {
            const current = await api.fetchWidget('lifx').catch(() => null);
            if (current?.lights && !working && !isCanvasInteracting()) {
              const changed = current.lights.some((light) => {
                if (!Object.hasOwn(fixtures, light.id)) return false;
                const previous = bulbs.find(({ id }) => id === light.id);
                return !previous || previous.power !== light.power || previous.hue !== light.hue ||
                  previous.saturation !== light.saturation || previous.label !== light.label;
              }) || bulbs.some(({ id }) => Object.hasOwn(fixtures, id) && !current.lights.some((light) => light.id === id));
              bulbs = current.lights;
              if (changed) paint();
            }
          }
        } else if (wasRunning) {
          status.textContent = result.error || 'Effect stopped.';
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
    updateTimer = setInterval(() => void update(), 950);
    if (api?.fetchWidget) void discover();
  }

  return { registry, render };
})();
