'use strict';

window.AfterglowArcadeWidget = (() => {
  const { W, H, STEP, modes, create, step, box, label, clamp } = window.AfterglowArcade;
  // Publish games individually once their mechanics and content stand on their own.
  const publishedModes = ['cinder-span', 'lantern-pass', 'tidewire', 'long-watch', 'glassline-courier'];
  const forecasts = {
    Day: { dark: 0, rain: 0 },
    Dusk: { dark: .44, rain: .12 },
    Night: { dark: 1, rain: .3 },
  };

  function atlasView({ x, y, z, yaw, pitch, distance }) {
    const horizontal = Math.cos(pitch) * distance;
    return { camera: { x: x - Math.sin(yaw) * horizontal, y: y + Math.sin(pitch) * distance,
      z: z - Math.cos(yaw) * horizontal }, yaw, pitch, roll: 0, zoom: .84 };
  }

  function atlasOverview({ points }) {
    const xs = points.map(p => p.x), zs = points.map(p => p.z);
    const left = Math.min(...xs), right = Math.max(...xs), back = Math.min(...zs), front = Math.max(...zs);
    return { x: (left + right) / 2, z: (back + front) / 2, y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
      yaw: .45, pitch: 1.16, distance: Math.max(100, Math.hypot(right - left, front - back) * 1.25) };
  }

  function atlasStop(markers, index, region) {
    const point = markers[index];
    const a = markers[Math.max(0, index - 1)];
    const b = markers[Math.min(markers.length - 1, index + 1)];
    return { x: point.x, y: point.y + 1, z: point.z,
      yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: region ? .52 : .27, distance: region ? 27 : 14 };
  }
  const type = 'prototype-arcade';
  const registry = {
    [type]: { title: 'Prototype Arcade', icon: '✦', caption: 'Play 3D racing, action, strategy, and adventure', category: 'Games', width: 760, height: 590 },
  };
  const bindings = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Space: 'action', KeyC: 'camera',
    ShiftLeft: 'boost', KeyF: 'freeRide', KeyM: 'music', KeyG: 'ghost', KeyR: 'recover', KeyH: 'racePanel',
  };
  const gameBindings = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'strafeLeft', KeyD: 'strafeRight',
    Space: 'action', KeyE: 'interact', KeyQ: 'skill', KeyR: 'reload', ShiftLeft: 'sprint',
  };
  const survivalBindings = { KeyI: 'pack', KeyM: 'map', KeyC: 'crouch', KeyO: 'equip', KeyL: 'torch', KeyF: 'fire',
    KeyQ: 'skill', KeyP: 'boil', KeyB: 'craftBandage', KeyV: 'melee', Digit1: 'eat', Digit2: 'drink', Digit3: 'bandage',
    BracketLeft: 'previousItem', BracketRight: 'nextItem', KeyX: 'drop', Digit4: 'aid',
    KeyY: 'filter', KeyZ: 'rest', KeyT: 'tradeAid', KeyU: 'charge', KeyJ: 'routePlan', KeyK: 'lure',
    KeyH: 'hotDrink', KeyN: 'tarp', KeyG: 'fieldReport', Enter: 'useItem', ShiftRight: 'sprint' };
  const parkourBindings = { KeyC: 'skill', KeyM: 'map', KeyG: 'ghost', KeyH: 'splits', KeyT: 'retry', KeyV: 'comfort', KeyL: 'lamp',
    ShiftRight: 'sprint' };
  const validCourierTrail = trail => Array.isArray(trail) && trail.length >= 2 && trail.length <= 600 &&
    trail.every(frame => Array.isArray(frame) && frame.length === 3 && frame.every(Number.isFinite));
  const parkourRecordKey = state => state.canal ? 'parkourCanalCourse' : state.inspection ? 'parkourInspectionCourse' :
    state.night ? 'parkourNightCourse' : state.reverse ? 'parkourReturnCourse' :
    state.fragile ? 'parkourFragileCourse' : 'parkourCityCourse';
  const extractionKey = (state, exit) => state.kit === 'standard' ? exit : state.kit + '/' + exit;

  function raceMusic(window, water) {
    const Audio = window.AudioContext;
    if (!Audio) return null;
    const context = new Audio();
    const rate = 16000, beat = 60 / (water ? 102 : 146);
    const song = context.createBuffer(1, Math.round(16 * beat * rate), rate);
    const samples = song.getChannelData(0);
    const notes = water ? [0, 4, 7, 12, 7, 4, 2, 4, -3, 0, 4, 7, 4, 0, 2, 0] :
      [0, 0, 7, 3, 0, 10, 7, 3, -2, -2, 5, 2, -2, 7, 5, 2];
    for (let i = 0; i < samples.length; i++) {
      const step = i / (rate * beat);
      const pulse = step * 2 % 1;
      const phase = step % 1;
      const pitch = 55 * 2 ** (notes[Math.floor(step)] / 12);
      const bass = Math.sin(2 * Math.PI * pitch * i / rate) * Math.sin(Math.PI * pulse) * (1 - pulse);
      const kick = Math.sin(2 * Math.PI * (27 * phase + 2 * (1 - Math.exp(-18 * phase)))) * (1 - phase) ** 15;
      samples[i] = .11 * bass + (water ? .025 : .07) * kick;
    }
    const source = context.createBufferSource();
    source.buffer = song;
    source.loop = true;
    source.connect(context.destination);
    source.start();
    return context;
  }

  function raceTone(context, type) {
    if (context?.state !== 'running') return;
    const oscillator = context.createOscillator(), amp = context.createGain();
    const now = context.currentTime, end = now + .22;
    const [first, last] = { gate: [510, 860], missed: [302, 175], lap: [440, 690],
      launch: [320, 820], reset: [370, 245], finish: [600, 1000], brace: [290, 520] }[type];
    oscillator.type = type === 'missed' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(first, now);
    oscillator.frequency.exponentialRampToValueAtTime(last, end);
    amp.gain.setValueAtTime(.054, now);
    amp.gain.exponentialRampToValueAtTime(.001, end);
    oscillator.connect(amp).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(end);
  }

  const feedbackTones = {
    vault: [244, 430, .10], checkpoint: [440, 710, .17], impact: [132, 63, .14],
    roll: [157, 245, .11], latch: [282, 185, .10], sighting: [518, 677, .14], finish: [490, 820, .23],
  };
  function feedbackTone(context, cue) {
    const pattern = feedbackTones[cue];
    if (!pattern || context?.state !== 'running') return;
    const [start, end, duration] = pattern;
    const oscillator = context.createOscillator(), gain = context.createGain();
    const now = context.currentTime;
    oscillator.type = cue === 'impact' || cue === 'latch' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(.001, now);
    gain.gain.exponentialRampToValueAtTime(.052, now + .016);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function render(content, widget, { node, button, save, isWidgetViewed }) {
    const root = node('section', 'prototype-arcade');
    const toolbar = node('div', 'prototype-arcade-bar');
    const picker = node('select', 'prototype-arcade-picker');
    picker.setAttribute('aria-label', 'Prototype game');
    for (const id of publishedModes) {
      const mode = modes.get(id);
      let group = Array.from(picker.children).find(option => option.label === mode.group);
      if (!group) {
        group = node('optgroup');
        group.label = mode.group;
        picker.append(group);
      }
      const option = node('option', '', mode.sport ? mode.sport + ' · ' + mode.title : mode.title);
      option.value = mode.id;
      group.append(option);
    }
    const play = button('Play');
    play.title = 'Press Space when the game is focused';
    const restart = button('Restart');
    const newCourse = button('New course');
    const atlasButton = button('Atlas');
    atlasButton.setAttribute('aria-expanded', 'false');
    const rules = node('select', 'prototype-arcade-rule');
    rules.setAttribute('aria-label', 'Race rules');
    const description = node('p', 'prototype-arcade-description');
    const controls = node('p', 'prototype-arcade-controls');
    const stateLabel = node('output', 'prototype-arcade-status');
    stateLabel.setAttribute('aria-live', 'polite');
    toolbar.append(picker, rules, play, restart, newCourse, atlasButton);
    const atlasBar = node('div', 'prototype-arcade-atlas-bar');
    atlasBar.hidden = true;
    const overview = button('Overview');
    const destinations = node('select', 'prototype-arcade-picker');
    destinations.setAttribute('aria-label', 'Atlas destination');
    const forecast = node('select', 'prototype-arcade-rule');
    forecast.setAttribute('aria-label', 'Forecast preview');
    for (const name of Object.keys(forecasts)) forecast.append(node('option', '', name));
    const flyover = button('Flyover');
    const previousStop = button('Previous');
    const nextStop = button('Next');
    previousStop.setAttribute('aria-label', 'Previous atlas stop');
    nextStop.setAttribute('aria-label', 'Next atlas stop');
    const coursePosition = node('input');
    Object.assign(coursePosition, { type: 'range', min: '0', max: '1000', value: '0' });
    coursePosition.setAttribute('aria-label', 'Flyover position');
    const practiceHere = button('Practice here');
    practiceHere.classList.add('prototype-arcade-atlas-practice');
    const planExit = button('Plan extraction');
    planExit.classList.add('prototype-arcade-atlas-plan');
    atlasBar.append(overview, destinations, forecast, previousStop, nextStop, practiceHere, planExit, flyover, coursePosition);
    const stage = node('div', 'prototype-arcade-stage');
    const renderWidths = [960, 800, 640, 512, 416, 320];
    let world = node('canvas', 'prototype-arcade-world');
    world.width = renderWidths[0];
    world.height = world.width * H / W;
    world.setAttribute('aria-hidden', 'true');
    const canvas = node('canvas', 'prototype-arcade-hud');
    canvas.tabIndex = 0;
    stage.append(world, canvas);
    root.append(toolbar, description, atlasBar, stage, controls, stateLabel);
    content.replaceChildren(root);

    const held = new Map();
    const actions = [];
    let frameId, frameWindow, previous, pending = 0, playing = false, run;
    let mouseMode = false, mouseSteer = 0, mouseButtons = 0;
    let lockDocument, mouseLocked = false;
    const capturesMouse = () => run.mode.parkourInput || run.mode.survivalInput;
    let lookX = 0, lookY = 0;
    let spaceStarted = false;
    let music, musicEnabled = false, musicProfile, musicTail;
    let feedbackAudio, feedbackTail, feedbackEnabled = Boolean(widget.extra?.firstPersonSound);
    let padWatch, padHeld = [];
    const ctx = canvas.getContext('2d');
    let graphics = window.AfterglowRaceRenderer.create(world);
    let contextLost = false;
    const defaults = { accent: '#8fbcbb', ground: '#121925', surface: '#252f40', shade: '#192230',
      tint: '#2f4852', line: '#46566c', ink: '#eceff4' };
    let colors = defaults, owner, theme;
    let resolution = 0, measured = 0, measuredTime = 0, lateFrames = 0, stableWindows = 0, slowWindows = 0;
    let atlas, atlasFrame, atlasWindow, drag;

    function stopAtlasFrame() {
      if (atlasFrame !== undefined) atlasWindow.cancelAnimationFrame(atlasFrame);
      atlasFrame = undefined;
    }

    function closeAtlas() {
      if (!atlas) return;
      stopAtlasFrame();
      const pointer = drag?.id;
      atlas = drag = undefined;
      if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
      atlasBar.hidden = true;
      canvas.classList.remove('prototype-arcade-atlas');
      atlasButton.setAttribute('aria-expanded', 'false');
      controls.textContent = run.mode.controls;
      canvas.setAttribute('aria-label', run.mode.title + '. ' + run.mode.controls);
    }

    function openAtlas() {
      if (atlasButton.disabled || atlasButton.hidden) return;
      pause('Atlas');
      const data = run.mode.scene.atlas(run.state);
      const home = atlasOverview(data);
      atlas = { ...data, home, camera: home, target: home, hits: [] };
      practiceHere.hidden = !data.markers.some(marker => marker.practiceRule);
      practiceHere.disabled = true;
      planExit.hidden = !data.region;
      planExit.disabled = true;
      if (!data.region && !data.gates) {
        const heights = data.sample ? Array.from({ length: 65 }, (_, i) => data.sample(i / 64).y) : data.points.map(p => p.y);
        const low = Math.min(...heights), span = Math.max(1, Math.max(...heights) - low);
        atlas.profile = heights.map(y => (y - low) / span);
      }
      destinations.replaceChildren(node('option', '', 'Choose a landmark'));
      atlas.markers.forEach(marker => destinations.append(node('option', '', marker.name)));
      forecast.hidden = !atlas.region;
      forecast.value = 'Day';
      coursePosition.hidden = !atlas.sample;
      flyover.textContent = atlas.sample ? 'Flyover' : 'Tour';
      coursePosition.value = '0';
      atlasBar.hidden = false;
      atlasButton.setAttribute('aria-expanded', 'true');
      canvas.classList.add('prototype-arcade-atlas');
      controls.textContent = 'Drag to orbit · Scroll to zoom · Select a landmark · Space to play';
      canvas.setAttribute('aria-label', run.mode.title + ' atlas. ' + controls.textContent);
      canvas.focus({ preventScroll: true });
      paint();
    }

    function animateAtlas() {
      if (atlasFrame !== undefined) return;
      atlasWindow = canvas.ownerDocument.defaultView;
      atlasFrame = atlasWindow.requestAnimationFrame(now => {
        atlasFrame = undefined;
        if (!atlas || !root.isConnected || contextLost) return;
        if (!isWidgetViewed(canvas)) {
          stopFlyover();
          atlas.previous = undefined;
          return;
        }
        if (atlas.flight) {
          atlas.flight.start ??= now;
          const progress = clamp(atlas.flight.from + (now - atlas.flight.start) / (atlas.sample ? 16000 : atlas.markers.length * 2500), 0, 1);
          if (atlas.sample) setFlightPosition(progress);
          else setTourPosition(progress);
          atlas.previewTime = (now - atlas.flight.start) / 1000;
          if (progress === 1) stopFlyover();
        }
        const elapsed = Math.min(50, now - (atlas.previous ?? now - 16));
        atlas.previous = now;
        const amount = atlasWindow.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1 - Math.exp(-elapsed / 85);
        let moving = false;
        const camera = {};
        for (const [key, target] of Object.entries(atlas.target)) {
          const delta = target - atlas.camera[key];
          camera[key] = Math.abs(delta) < .02 ? target : atlas.camera[key] + delta * amount;
          moving ||= camera[key] !== target;
        }
        atlas.camera = camera;
        paint();
        if (moving || atlas.flight) animateAtlas();
        else atlas.previous = undefined;
      });
    }

    function stopFlyover() {
      atlas.flight = undefined;
      flyover.textContent = atlas.sample ? 'Flyover' : 'Tour';
    }

    function nearYaw(yaw) {
      return yaw + Math.PI * 2 * Math.round((atlas.camera.yaw - yaw) / (Math.PI * 2));
    }

    function setTourPosition(progress) {
      const position = progress * (atlas.markers.length - 1);
      const index = Math.floor(position);
      const from = atlasStop(atlas.markers, index, atlas.region);
      const to = atlasStop(atlas.markers, Math.min(index + 1, atlas.markers.length - 1), atlas.region);
      const fraction = position - index;
      const eased = fraction * fraction * (3 - 2 * fraction);
      const yawDelta = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
      atlas.target = { ...from, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased,
        z: from.z + (to.z - from.z) * eased, yaw: nearYaw(from.yaw + yawDelta * eased),
        distance: from.distance + Math.sin(fraction * Math.PI) * (atlas.region ? 24 : 9) };
      atlas.selected = Math.round(position);
      destinations.selectedIndex = atlas.selected + 1;
    }

    function setFlightPosition(progress) {
      const p = atlas.sample(progress);
      const ahead = atlas.sample((progress + .012) % 1);
      const bend = Math.atan2(Math.sin(ahead.yaw - p.yaw), Math.cos(ahead.yaw - p.yaw));
      atlas.target = { x: p.x, y: p.y, z: p.z, yaw: nearYaw(p.yaw + bend * .35),
        pitch: .34 + clamp((ahead.y - p.y) * .028, -.1, .14), distance: 23 + Math.abs(bend) * 7 };
      coursePosition.value = String(Math.round(progress * 1000));
      const index = atlas.markers.findLastIndex(marker => marker.progress <= progress);
      if (atlas.flight || atlas.selected === undefined) {
        atlas.selected = Math.max(0, index);
        destinations.selectedIndex = atlas.selected + 1;
      }
    }

    function focusMarker(index) {
      stopFlyover();
      const point = atlas.markers[index];
      atlas.selected = index;
      destinations.selectedIndex = index + 1;
      if (atlas.sample) setFlightPosition(point.progress);
      else {
        const stop = atlasStop(atlas.markers, index, atlas.region);
        atlas.target = { ...stop, yaw: atlas.region ? atlas.camera.yaw : nearYaw(stop.yaw) };
      }
      animateAtlas();
    }

    function paintAtlas() {
      ctx.clearRect(0, 0, W, H);
      if (contextLost) return;
      practiceHere.disabled = !atlas.markers[atlas.selected]?.practiceRule || Boolean(atlas.flight);
      const marker = atlas.markers[atlas.selected];
      planExit.disabled = !atlas.region || !marker || Boolean(atlas.flight);
      planExit.textContent = marker?.extractionPlan ? 'Plan extraction' :
        marker?.id && marker.id === run.state.waypoint ? 'Clear waypoint' : 'Track landmark';
      const state = { ...run.state, time: atlas.previewTime ?? run.state.time,
        atlasForecast: atlas.region ? forecasts[forecast.value] : undefined };
      graphics.draw(run.mode.scene, state, colors,
        { view: atlasView(atlas.camera), overview: atlas.camera.distance > 45 });
      const project = p => graphics.project(p)?.map((value, i) => value * (i ? H : W));
      function routeLine(points, color, width, lift) {
        ctx.beginPath();
        let visible = false;
        for (const point of points) {
          const at = project({ ...point, y: point.y + lift });
          if (at && at[0] > -W && at[0] < W * 2 && at[1] > -H && at[1] < H * 2) {
            if (visible) ctx.lineTo(...at);
            else ctx.moveTo(...at);
            visible = true;
          } else visible = false;
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
      if (atlas.river) {
        routeLine(atlas.river, '#89bbcf', 1.5, .45);
        if (atlas.approach?.length) routeLine(atlas.approach, colors.accent, 2, .7);
      } else {
        routeLine(atlas.points, colors.ground, 4, .45);
        routeLine(atlas.points, colors.accent, 1.8, .45);
      }
      for (const edge of atlas.edges ?? []) routeLine(edge, colors.ink, 1, .24);
      for (const gate of atlas.gates ?? []) routeLine(gate.posts, colors.accent, 2, 1);
      if (atlas.surveyAge !== undefined) {
        ctx.globalAlpha = clamp(1 - atlas.surveyAge / 50, .26, 1);
        for (const threat of atlas.survey) {
          const at = project({ ...threat, y: threat.y + 1 });
          if (!at) continue;
          const [x, y] = at;
          ctx.beginPath();
          ctx.moveTo(x, y - 4);
          ctx.lineTo(x + 4, y);
          ctx.lineTo(x, y + 4);
          ctx.lineTo(x - 4, y);
          ctx.closePath();
          ctx.fillStyle = '#d87e6a';
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      atlas.hits = [];
      atlas.markers.forEach((point, index) => {
        const at = project({ ...point, y: point.y + 2.4 });
        if (!at) return;
        const [x, y] = at;
        if (x < 12 || x > W - 12 || y < 44 || y > H - 12) return;
        const radius = atlas.selected === index ? 9 : 6;
        ctx.beginPath();
        for (let side = 0; side < 6; side++) {
          const angle = side * Math.PI / 3;
          ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
        }
        ctx.closePath();
        ctx.fillStyle = colors.ground;
        ctx.fill();
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
        atlas.hits.push({ x, y, index });
      });
      const stop = atlas.markers[atlas.selected];
      const name = stop?.name ?? run.mode.title;
      const detail = stop ? atlas.gates ? 'Gate opening · ' + atlas.gates[atlas.selected].halfWidth * 2 + ' m' :
        atlas.region ? forecast.value + ' forecast' : Math.round(stop.y) + ' m elevation' :
        atlas.surveyAge !== undefined ? 'Survey · ' + Math.floor(atlas.surveyAge) + ' s ago' :
          atlas.markers.length + (atlas.gates ? ' buoy gates' : ' stops');
      ctx.font = '600 15px system-ui';
      box(ctx, colors.ground, 12, 12, Math.max(159, ctx.measureText(name).width + 24), 47);
      label(ctx, name, 23, 31, 15, colors.ink);
      label(ctx, detail, 23, 49, 11, colors.accent);
      if (atlas.profile) {
        const left = 22, top = H - 48, width = 145, height = 22;
        const progress = atlas.sample ? Number(coursePosition.value) / 1000 : stop?.progress;
        box(ctx, colors.ground, 12, top - 4, width + 20, height + 20);
        ctx.beginPath();
        atlas.profile.forEach((value, index) => ctx.lineTo(left + index / (atlas.profile.length - 1) * width,
          top + height - value * height));
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (progress !== undefined) box(ctx, colors.ink, left + width * progress, top, 1, height + 2);
        label(ctx, 'Route elevation', left, top + height + 12, 10, colors.ink);
      }
      const northX = W - 30 - Math.sin(atlas.camera.yaw) * 11;
      const northY = 30 - Math.cos(atlas.camera.yaw) * 11;
      ctx.beginPath();
      ctx.arc(W - 30, 30, 17, 0, Math.PI * 2);
      ctx.fillStyle = colors.ground;
      ctx.fill();
      label(ctx, 'N', northX, northY + 3, 10, colors.accent, 'center');
    }

    function readPad() {
      let pad;
      try {
        const devices = canvas.ownerDocument.defaultView?.navigator.getGamepads?.();
        pad = Array.from(devices ?? []).find(device => device?.connected && device.mapping === 'standard');
      } catch { /* Controller access can be disabled by the host. */ }
      const pressed = pad ? pad.buttons.map(button => button.pressed) : [];
      const rising = pressed.map((value, index) => value && !padHeld[index]);
      padHeld = pressed;
      return { pad, pressed, rising };
    }

    const supportsPad = () => run && (run.mode.courseRecords || run.mode.survivalInput || run.mode.parkourInput);
    function watchPausedPad() {
      if (padWatch !== undefined || playing || play.disabled || !supportsPad() || canvas.ownerDocument.activeElement !== canvas) return;
      padWatch = setTimeout(() => {
        padWatch = undefined;
        if (playing || play.disabled || !supportsPad() || !root.isConnected || !isWidgetViewed(canvas) ||
            canvas.ownerDocument.activeElement !== canvas) return;
        if (readPad().rising[9]) start();
        if (!playing) watchPausedPad();
      }, 70);
    }

    function stopPadWatch() {
      clearTimeout(padWatch);
      padWatch = undefined;
    }

    function measureFrame(elapsed) {
      measured++;
      measuredTime += elapsed;
      if (elapsed >= .024) lateFrames++;
      if (measured < 24) return;
      const interval = measuredTime / measured;
      const late = lateFrames;
      measured = measuredTime = lateFrames = 0;
      if (interval > .019) {
        stableWindows = 0;
        if ((++slowWindows >= 2 || late >= 8) && resolution < renderWidths.length - 1) {
          resolution++;
          slowWindows = 0;
        }
      } else {
        slowWindows = 0;
        stableWindows = interval < .0185 && late <= 1 ? stableWindows + 1 : 0;
        if (resolution && stableWindows >= 8) {
          resolution--;
          stableWindows = 0;
        }
      }
      const width = renderWidths[resolution];
      if (world.width !== width) {
        world.width = width;
        world.height = width * H / W;
      }
    }

    function paint() {
      const doc = canvas.ownerDocument;
      const dpr = Math.min(2, doc.defaultView.devicePixelRatio || 1);
      if (root.isConnected && (owner !== doc || theme !== doc.body.dataset.theme)) {
        owner = doc;
        theme = doc.body.dataset.theme;
        // The widget card fades its own CSS variables after the body theme changes.
        // Read the new palette from the body so the cached WebGL colors update immediately.
        const style = doc.defaultView.getComputedStyle(doc.body);
        colors = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
          [key, style.getPropertyValue('--' + key).trim() || fallback]));
      }
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      if (atlas) { paintAtlas(); return; }
      if (!contextLost) graphics?.draw(run.mode.scene, run.state, colors);
      run.mode.draw(ctx, run.state, colors);
      if (run.state.result) {
        box(ctx, colors.ground, 0, 144, W, 72);
        label(ctx, run.state.result, W / 2, 188, 24, colors.ink, 'center');
      }
    }

    function pause(message = 'Paused', letCueFinish = false) {
      playing = false;
      mouseLocked = false;
      if (lockDocument?.pointerLockElement === canvas) lockDocument.exitPointerLock();
      if (frameId !== undefined) frameWindow.cancelAnimationFrame(frameId);
      frameId = previous = undefined;
      pending = 0;
      measured = measuredTime = lateFrames = stableWindows = slowWindows = 0;
      held.clear();
      mouseButtons = 0;
      mouseMode = false;
      lookX = lookY = 0;
      spaceStarted = false;
      clearTimeout(musicTail);
      if (music && letCueFinish) musicTail = setTimeout(() => { void music?.suspend().catch(() => {}); }, 240);
      else if (music) void music.suspend().catch(() => {});
      clearTimeout(feedbackTail);
      if (feedbackAudio && run.state.result && capturesMouse()) {
        feedbackTail = setTimeout(() => { void feedbackAudio?.suspend().catch(() => {}); }, 250);
      } else if (feedbackAudio) void feedbackAudio.suspend().catch(() => {});
      actions.length = 0;
      play.textContent = run.state.result ? run.state.cup ? 'Next round' : 'Play again' : run.state.time ? 'Resume' : 'Play';
      play.disabled = !graphics || contextLost || run.state.cup?.scores.length === 3;
      stateLabel.textContent = contextLost ? 'Restoring the 3D renderer…' :
        graphics ? run.state.result || message : '3D rendering requires WebGL 2.';
      if (graphics && !contextLost && !play.disabled) watchPausedPad();
    }

    let courierView, survivalRoutePlan;
    function reset(id) {
      closeAtlas();
      if (run?.mode.parkourInput) {
        const { steadyCamera, showMap, showSplits, ghostHidden } = run.state;
        courierView = { steadyCamera, showMap, showSplits, ghostHidden };
      }
      if (run?.mode.survivalInput) survivalRoutePlan = run.state.routePlan;
      if (run) pause();
      const mode = modes.get(id);
      if (run?.mode.id !== id) {
        resolution = id === 'tidewire' ? 1 : 0;
        const width = renderWidths[resolution];
        if (world.width !== width) {
          world.width = width;
          world.height = width * H / W;
        }
      }
      const savedSeed = widget.extra?.raceSeeds?.[id] ??
        (id === 'lantern-pass' ? widget.extra?.arcadeCourseSeed : undefined);
      const seed = Number.isInteger(savedSeed) ? savedSeed : 42;
      const options = mode.rules;
      const selected = widget.extra?.raceRules?.[id];
      const rule = options && Object.hasOwn(options, selected) ? selected : 'standard';
      const savedCup = widget.extra?.raceCups?.[id];
      const cup = rule === 'cup' ? { base: Number.isInteger(savedCup?.base) ? savedCup.base : seed,
        scores: Array.isArray(savedCup?.scores) ? savedCup.scores.filter(Number.isFinite).slice(0, 3) : [] } : null;
      const courseSeed = cup ? (cup.base + Math.min(2, cup.scores.length)) >>> 0 : seed;
      run = create(id, courseSeed, rule);
      if (mode.survivalInput) {
        run.state.extractionLog = run.state.route.extractionSites.map(site => {
          const name = run.state.route.byId[site].name;
          const record = widget.extra?.survivalRecords?.[extractionKey(run.state, name)];
          return { name,
            best: Number.isFinite(record?.best) && record.best > 0 ? record.best : undefined,
            quiet: Number.isFinite(record?.quiet) && record.quiet > 0,
            completions: Number.isSafeInteger(record?.completions) && record.completions >= 0 ? record.completions : 0 };
        });
      }
      if (mode.parkourInput && courierView) Object.assign(run.state, courierView);
      if (mode.survivalInput && survivalRoutePlan !== undefined) run.state.routePlan = survivalRoutePlan;
      if (run.state.drill) {
        const record = widget.extra?.parkourDrills?.[run.state.drill];
        const best = record?.time ?? record;
        if (Number.isFinite(best) && best > 0) {
          run.state.drillBest = best;
          if (validCourierTrail(record?.trail)) {
            run.state.ghost = record.trail;
            run.state.drillGhostTime = Number.isFinite(record.cleanTime) && record.cleanTime >= best ? record.cleanTime : best;
          }
        }
      }
      const delivery = widget.extra?.[parkourRecordKey(run.state)];
      if (mode.parkourInput && Number.isFinite(delivery?.cleanBest) && delivery.cleanBest > 0) {
        run.state.cleanBest = delivery.cleanBest;
      }
      if (mode.parkourInput && Number.isSafeInteger(delivery?.bestChain)) run.state.courseChain = delivery.bestChain;
      if (run.state.fragile && Number.isFinite(delivery?.integrity) && delivery.integrity > 0 && delivery.integrity <= 100) {
        run.state.bestIntegrity = delivery.integrity;
      }
      if (mode.parkourInput && !run.state.practice && Number.isFinite(delivery?.best) && delivery.best > 0) {
        run.state.bestDelivery = delivery.best;
        const { splits, trail } = delivery;
        if (Array.isArray(splits) && splits.length === run.state.route.checkpointCount && splits.every(Number.isFinite)) {
          run.state.bestSplits = splits;
        }
        if (validCourierTrail(trail)) run.state.ghost = trail;
      }
      if (cup) {
        run.state.cup = { ...cup, round: Math.min(2, cup.scores.length), committed: cup.scores.length === 3 };
        if (cup.scores.length === 3) run.state.result = 'Cup complete · ' + cup.scores.reduce((sum, score) => sum + score, 0) + ' pts';
      }
      rules.hidden = !options;
      rules.setAttribute('aria-label', mode.survivalInput ? 'Expedition kit' : mode.parkourInput ? 'Delivery course' : 'Race rules');
      rules.replaceChildren();
      for (const [value, text] of Object.entries(options ?? {})) {
        const option = node('option', '', text);
        option.value = value;
        rules.append(option);
      }
      rules.value = rule;
      if (mode.courseRecords) {
        const circuit = run.state.route.circuit;
        const recordKey = rule === 'standard' ? circuit : rule + '-' + circuit;
        const record = widget.extra?.raceRecords?.[id]?.[recordKey];
        const seconds = record?.time ?? record;
        if (Number.isFinite(seconds) && seconds > 0) run.state.bestTime = seconds;
        if (Array.isArray(record?.splits)) run.state.bestSplits = record.splits;
        if (Array.isArray(record?.wake) && record.wake.length >= 2 &&
            record.wake.length <= 300 && record.wake.every(frame => Array.isArray(frame) &&
              frame.length === 3 && frame.every(Number.isFinite))) run.state.ghost = record.wake;
      }
      picker.value = id;
      description.textContent = run.mode.description;
      atlasButton.hidden = !mode.scene.atlas;
      atlasButton.disabled = !graphics || contextLost;
      controls.textContent = run.mode.controls;
      canvas.setAttribute('aria-label', run.mode.title + '. ' + run.mode.controls);
      restart.disabled = true;
      newCourse.hidden = !(mode.generatedCourse || mode.survivalInput) || Boolean(cup && cup.scores.length < 3);
      newCourse.textContent = cup ? 'New cup' : mode.survivalInput ? 'Next expedition' :
        run.state.route.gates ? 'Next bay' : run.state.route.hover ? 'Next circuit' : 'New course';
      pause(mode.survivalInput ? 'Ready · Expedition ' + seed : !mode.generatedCourse ? 'Ready' :
        run.state.route.hover ? 'Ready · ' + run.state.route.name : 'Ready · Course ' + seed);
      paint();
    }

    function loop(now) {
      try { advanceFrame(now); }
      catch (error) {
        console.error('Arcade frame failed', run?.mode.id, error);
        pause('Game paused after a rendering error. Restart to continue.');
        play.disabled = true;
        restart.disabled = false;
      }
    }

    function advanceFrame(now) {
      frameId = undefined;
      if (!root.isConnected || !isWidgetViewed(canvas)) { pause(); return; }
      if (previous !== undefined) {
        const elapsed = (now - previous) / 1000;
        pending += elapsed > .25 ? STEP : Math.min(.1, elapsed);
        if (elapsed <= .25) {
          measureFrame(elapsed);
        }
      }
      previous = now;
      const inputs = new Set(held.values());
      if (mouseMode) {
        if (mouseButtons & 1) inputs.add('up');
        if (mouseButtons & 2) inputs.add(run.state.route.hover ? 'boost' : 'action');
        if (mouseButtons & 4) inputs.add('action');
      }
      let controller, padAim;
      if (supportsPad()) {
        const { pad, pressed, rising } = readPad();
        if (pad) {
          if (rising[9]) { pause(); return; }
          const axis = index => {
            const value = pad.axes[index] ?? 0;
            return Math.abs(value) > .16 ? Math.sign(value) * (Math.abs(value) - .16) / .84 : 0;
          };
          const queuePad = (button, action) => { if (rising[button] && actions.length < 32) actions.push(action); };
          if (run.mode.survivalInput) {
            padAim = { side: axis(0), forward: -axis(1), yaw: axis(2), pitch: axis(3) };
            if (pad.buttons[7]?.value > .18) inputs.add('action');
            if (pad.buttons[6]?.value > .18) inputs.add('observe');
            if (pressed[4]) inputs.add('sprint');
            for (const [button, action] of [[0, run.state.packOpen ? 'useItem' : 'interact'], [1, 'skill'], [2, 'reload'], [3, 'torch'],
              [5, 'melee'], [8, 'map'], [11, 'lure'], [12, 'eat'], [13, 'drink'], [14, 'bandage'], [15, 'pack']]) queuePad(button, action);
          } else if (run.mode.parkourInput) {
            padAim = { side: axis(0), forward: -axis(1), yaw: axis(2), pitch: axis(3) };
            if (pressed[4] || pressed[10]) inputs.add('sprint');
            if (pressed[1]) inputs.add('skill');
            if (pressed[5]) inputs.add('tuck');
            for (const [button, action] of [[0, 'action'], [1, 'skill'], [2, 'interact'], [3, 'reload'],
              [5, 'tuck'], [8, 'map'], [11, 'ghost']]) queuePad(button, action);
          } else {
            const steer = axis(0) || undefined;
            if (pressed[14]) inputs.add('left');
            if (pressed[15]) inputs.add('right');
            const gas = pressed[0] ? 1 : pad.buttons[7]?.value ?? 0;
            const brake = pressed[1] ? 1 : pad.buttons[6]?.value ?? 0;
            if (steer !== undefined || gas > .14 || brake > .14) controller = {
              steer, gas: gas > .14 ? gas : undefined, brake: brake > .14 ? brake : undefined,
            };
            if (pressed[2] || pressed[4]) inputs.add('boost');
            for (const [button, action] of [[3, 'camera'], [5, 'recover'], [8, 'ghost'], [11, 'racePanel']]) queuePad(button, action);
          }
        }
      }
      if (run.mode.mouseLook && (mouseButtons & 1)) inputs.add(run.mode.parkourInput ? 'skill' : 'action');
      if (run.mode.parkourInput && (mouseButtons & 2)) inputs.add('tuck');
      if (run.mode.survivalInput && (mouseButtons & 2)) inputs.add('observe');
      while (pending >= STEP && !run.state.result) {
        const analog = run.mode.mouseLook ? { lookX, lookY, ...padAim } : controller ?? (mouseMode ? mouseSteer : undefined);
        step(run, inputs, actions.splice(0), analog);
        lookX = lookY = 0;
        pending -= STEP;
      }
      const finishingCue = run.state.audioCue === 'finish' && musicEnabled && music?.state === 'running';
      if (run.state.feedbackCue) {
        if (feedbackEnabled) feedbackTone(feedbackAudio, run.state.feedbackCue);
        run.state.feedbackCue = '';
      }
      if (run.state.audioCue) {
        if (musicEnabled) raceTone(music, run.state.audioCue);
        run.state.audioCue = '';
      }
      const { finishTime, bestTime, route } = run.state;
      const { cup } = run.state;
      if (cup && run.state.result && !cup.committed) {
        const points = !Number.isFinite(finishTime) ? 0 : route.gates ? run.state.clearedGates :
          [12, 9, 7, 5, 4, 3, 2, 1][run.state.place - 1] ?? 0;
        cup.committed = true;
        cup.scores = [...cup.scores, points];
        widget.extra = { ...widget.extra, raceCups: { ...widget.extra?.raceCups, [run.mode.id]: {
          base: cup.base, scores: cup.scores,
        } } };
        run.state.result += cup.scores.length === 3 ? ' · Cup complete' : ' · +' + points + ' pts';
        newCourse.hidden = cup.scores.length < 3;
        save();
      }
      if (run.mode.courseRecords && route.rule !== 'practice' && Number.isFinite(finishTime) && finishTime > 0 &&
          (!Number.isFinite(bestTime) || finishTime < bestTime)) {
        const records = widget.extra?.raceRecords;
        const recordKey = route.rule === 'standard' ? route.circuit : route.rule + '-' + route.circuit;
        widget.extra = { ...widget.extra, raceRecords: { ...records, [run.mode.id]: {
          ...records?.[run.mode.id], [recordKey]: { time: finishTime, splits: [...run.state.splits],
            ...(run.state.wake.length >= 2 ? { wake: run.state.wake } : {}),
          },
        } } };
        run.state.bestTime = finishTime;
        save();
      }
      if (run.mode.survivalInput && run.state.exit) {
        const records = widget.extra?.survivalRecords;
        const key = extractionKey(run.state, run.state.exit);
        const previous = records?.[key];
        const priorTime = Number.isFinite(previous?.best) && previous.best > 0 ? previous.best : Infinity;
        const completions = Number.isSafeInteger(previous?.completions) && previous.completions >= 0 ? previous.completions : 0;
        const record = { best: Math.min(priorTime, run.state.time), completions: completions + 1 };
        const quietRun = run.state.alerts === 0 && run.state.shots === 0;
        const priorQuiet = Number.isFinite(previous?.quiet) && previous.quiet > 0 ? previous.quiet : Infinity;
        if (quietRun || Number.isFinite(priorQuiet)) record.quiet = quietRun ? Math.min(priorQuiet, run.state.time) : priorQuiet;
        run.state.extractionRecord = { ...record, improved: run.state.time < priorTime,
          quietRun, quietImproved: quietRun && run.state.time < priorQuiet };
        widget.extra = { ...widget.extra, survivalRecords: { ...records, [key]: record } };
        save();
      }
      if (run.mode.parkourInput && run.state.delivered && !run.state.practice) {
        const s = run.state;
        const key = parkourRecordKey(s);
        const record = { ...widget.extra?.[key] };
        if (s.time < (s.bestDelivery ?? Infinity)) {
          s.bestDelivery = record.best = s.time;
          s.deliveryRecord = true;
          record.splits = s.splits;
          record.trail = s.trail;
        }
        if (s.cleanFinish && s.time < (s.cleanBest ?? Infinity)) {
          s.cleanBest = record.cleanBest = s.time;
          s.cleanRecord = true;
        }
        if (s.cleanFinish && s.bestChain > (s.courseChain ?? 0)) {
          s.courseChain = record.bestChain = s.bestChain;
          s.chainRecord = true;
        }
        if (s.fragile && s.integrity > (s.bestIntegrity ?? 0)) {
          s.bestIntegrity = record.integrity = s.integrity;
          s.integrityRecord = true;
        }
        if (s.deliveryRecord || s.cleanRecord || s.chainRecord || s.integrityRecord) {
          widget.extra = { ...widget.extra, [key]: record };
          save();
        }
      }
      if (run.state.drill && run.state.result && run.state.checkpoint >= run.state.practiceTarget) {
        const s = run.state;
        const faster = s.time < (s.drillBest ?? Infinity);
        const clean = !s.deaths && !s.restores && validCourierTrail(s.trail) && s.time < (s.drillGhostTime ?? Infinity);
        if (faster || clean) {
          if (faster) {
            s.drillBest = s.time;
            s.drillRecord = true;
          }
          widget.extra = { ...widget.extra, parkourDrills: { ...widget.extra?.parkourDrills, [s.drill]: {
            time: s.drillBest, cleanTime: clean ? s.time : s.drillGhostTime, trail: clean ? s.trail : s.ghost,
          } } };
          save();
        }
      }
      paint();
      if (run.state.result) pause(undefined, finishingCue);
      else frameId = frameWindow.requestAnimationFrame(loop);
    }

    function start() {
      if (!graphics || contextLost) return;
      if (run.state.cup?.scores.length === 3) return;
      closeAtlas();
      if (run.state.result) reset(run.mode.id);
      canvas.focus({ preventScroll: true });
      playing = true;
      if (capturesMouse()) captureMouse();
      stopPadWatch();
      frameWindow = canvas.ownerDocument.defaultView;
      play.textContent = 'Pause';
      restart.disabled = false;
      stateLabel.textContent = 'Playing';
      resumeMusic();
      if (capturesMouse() && feedbackEnabled) resumeFeedback();
      frameId = frameWindow.requestAnimationFrame(loop);
    }

    function resumeMusic() {
      clearTimeout(musicTail);
      if (!musicEnabled || !run.state.route.hover) return;
      const profile = Boolean(run.state.route.gates);
      if (music && musicProfile !== profile) {
        void music.close().catch(() => {});
        music = undefined;
      }
      try {
        music ??= raceMusic(canvas.ownerDocument.defaultView, profile);
        musicProfile = profile;
        if (music) void music.resume().catch(() => {});
      } catch { musicEnabled = false; }
    }

    function resumeFeedback() {
      clearTimeout(feedbackTail);
      try {
        const Audio = canvas.ownerDocument.defaultView.AudioContext;
        if (!Audio) return;
        feedbackAudio ??= new Audio();
        void feedbackAudio.resume().catch(() => {});
      } catch {}
    }

    picker.addEventListener('change', () => {
      if (!publishedModes.includes(picker.value)) {
        picker.value = run.mode.id;
        return;
      }
      widget.extra = { ...widget.extra, arcadeMode: picker.value };
      save();
      reset(picker.value);
    });
    rules.addEventListener('change', () => {
      widget.extra = { ...widget.extra, raceRules: { ...widget.extra?.raceRules, [run.mode.id]: rules.value } };
      save();
      reset(run.mode.id);
    });
    practiceHere.addEventListener('click', () => {
      const rule = atlas?.markers[atlas.selected]?.practiceRule;
      if (!rule || atlas.flight || !Object.hasOwn(run.mode.rules, rule)) return;
      rules.value = rule;
      rules.dispatchEvent(new Event('change'));
      start();
    });
    planExit.addEventListener('click', () => {
      const marker = atlas?.markers[atlas.selected];
      if (!marker || atlas.flight || !run.mode.survivalInput) return;
      if (marker.extractionPlan) {
        run.state.routePlan = marker.extractionPlan;
        run.state.waypoint = undefined;
        stateLabel.textContent = 'Extraction plan · ' + marker.name;
      } else {
        run.state.waypoint = run.state.waypoint === marker.id ? undefined : marker.id;
        stateLabel.textContent = run.state.waypoint ? 'Waypoint · ' + marker.name : 'Waypoint cleared';
      }
      atlas.approach = run.mode.scene.atlas(run.state).approach;
      paint();
    });
    play.addEventListener('pointerdown', event => {
      if (playing) event.preventDefault();
    });
    play.addEventListener('click', () => playing ? pause() : start());
    atlasButton.addEventListener('click', () => {
      if (!atlas) { openAtlas(); return; }
      closeAtlas();
      pause();
      paint();
    });
    overview.addEventListener('click', () => {
      stopFlyover();
      atlas.selected = undefined;
      destinations.selectedIndex = 0;
      const yaw = atlas.home.yaw + Math.PI * 2 * Math.round((atlas.camera.yaw - atlas.home.yaw) / (Math.PI * 2));
      atlas.target = { ...atlas.home, yaw };
      animateAtlas();
    });
    destinations.addEventListener('change', () => {
      if (destinations.selectedIndex) focusMarker(destinations.selectedIndex - 1);
      else overview.click();
    });
    previousStop.addEventListener('click', () =>
      focusMarker(((atlas.selected ?? 0) + atlas.markers.length - 1) % atlas.markers.length));
    nextStop.addEventListener('click', () =>
      focusMarker(((atlas.selected ?? -1) + 1) % atlas.markers.length));
    forecast.addEventListener('change', paint);
    coursePosition.addEventListener('input', () => {
      stopFlyover();
      atlas.selected = undefined;
      destinations.selectedIndex = 0;
      setFlightPosition(Number(coursePosition.value) / 1000);
      animateAtlas();
    });
    flyover.addEventListener('click', () => {
      if (atlas.flight) { stopFlyover(); return; }
      const from = atlas.sample ? Number(coursePosition.value) / 1000 :
        (atlas.selected ?? 0) / (atlas.markers.length - 1);
      atlas.flight = { from: from % 1 };
      flyover.textContent = atlas.sample ? 'Pause flyover' : 'Pause tour';
      animateAtlas();
    });
    restart.addEventListener('click', () => {
      reset(run.mode.id);
      start();
    });
    newCourse.addEventListener('click', () => {
      if (run.state.cup) {
        widget.extra = { ...widget.extra, raceCups: { ...widget.extra?.raceCups, [run.mode.id]: {
          base: (run.state.cup.base + 1) >>> 0, scores: [],
        } } };
        save();
        reset(run.mode.id);
        return;
      }
      widget.extra = { ...widget.extra, raceSeeds: {
        ...widget.extra?.raceSeeds, [run.mode.id]: (run.state.seed + 1) >>> 0,
      } };
      save();
      reset(run.mode.id);
    });
    canvas.addEventListener('focus', watchPausedPad);
    canvas.addEventListener('blur', () => {
      if (playing) pause();
      stopPadWatch();
    });
    canvas.addEventListener('keydown', event => {
      if (atlas && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (!['Space', 'Escape', 'ArrowLeft', 'ArrowRight'].includes(event.code)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.code === 'Space' && !event.repeat) { start(); spaceStarted = playing; }
        if (event.code === 'Escape') atlasButton.click();
        if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          stopFlyover();
          atlas.target = { ...atlas.target, yaw: atlas.target.yaw + (event.code === 'ArrowLeft' ? -.14 : .14) };
          animateAtlas();
        }
        return;
      }
      if (event.code === 'F2' && playing && capturesMouse() && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        feedbackEnabled = !feedbackEnabled;
        widget.extra = { ...widget.extra, firstPersonSound: feedbackEnabled };
        save();
        if (feedbackEnabled) resumeFeedback();
        else if (feedbackAudio) void feedbackAudio.suspend().catch(() => {});
        run.state.soundNotice = { enabled: feedbackEnabled, until: run.state.time + 2 };
        return;
      }
      if (run.mode.parkourInput && event.code === 'KeyQ') return;
      if (run.mode.survivalInput && event.code === 'Enter' && !run.state.packOpen) return;
      const action = (run.mode.survivalInput ? survivalBindings[event.code] : undefined) ??
        (run.mode.parkourInput ? parkourBindings[event.code] : undefined) ??
        (run.mode.gameInput ? gameBindings : bindings)[event.code];
      if ((!action && event.code !== 'Escape') || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Space' && (!playing || spaceStarted)) {
        event.preventDefault();
        event.stopPropagation();
        if (!playing && !event.repeat) {
          start();
          spaceStarted = playing;
        }
        return;
      }
      if (action === 'boost' && !run.state.route.hover) return;
      if (action === 'freeRide' && run.state.route.hover) return;
      if (action === 'music' && !run.state.route.hover) return;
      if (action === 'ghost' && !run.mode.courseRecords && !run.mode.parkourInput) return;
      if (action === 'recover' && !run.state.route?.hover && !run.state.route?.gates) return;
      if (action === 'racePanel' && !run.mode.courseRecords) return;
      if (action === 'camera' && !run.mode.cameraControl) return;
      if (action === 'retry' && !event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        reset(run.mode.id);
        start();
        return;
      }
      if (!playing && action === 'racePanel' && !event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        run.state.showRacePanel = !run.state.showRacePanel;
        paint();
        return;
      }
      if (!playing && action === 'splits' && !event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        run.state.showSplits = !run.state.showSplits;
        paint();
        return;
      }
      if (!playing) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') { pause(); return; }
      if (action === 'music') {
        if (event.repeat) return;
        musicEnabled = !musicEnabled;
        if (musicEnabled) resumeMusic();
        else if (music) {
          void music.suspend().catch(() => {});
        }
        return;
      }
      if (!run.mode.gameInput && ['up', 'down', 'left', 'right', 'action'].includes(action)) {
        mouseMode = false;
        mouseButtons = 0;
      }
      if (!event.repeat && !held.has(event.code) && actions.length < 32) actions.push(action);
      held.set(event.code, action);
    });
    canvas.addEventListener('keyup', event => {
      held.delete(event.code);
      if (event.code === 'Space') spaceStarted = false;
    });
    function updatePointer(event) {
      const bounds = canvas.getBoundingClientRect();
      mouseSteer = window.AfterglowArcade.clamp(((event.clientX - bounds.left) / bounds.width - .5) * 5, -1, 1);
      mouseButtons = event.buttons;
    }
    function pointerLockChanged() {
      const locked = lockDocument.pointerLockElement === canvas;
      if (locked && (!playing || !capturesMouse())) {
        lockDocument.exitPointerLock();
        return;
      }
      if (!locked && mouseLocked && playing) pause();
      mouseLocked = locked;
    }
    function captureMouse() {
      const doc = canvas.ownerDocument;
      if (lockDocument !== doc) {
        lockDocument?.removeEventListener('pointerlockchange', pointerLockChanged);
        lockDocument = doc;
        lockDocument.addEventListener('pointerlockchange', pointerLockChanged);
      }
      if (doc.pointerLockElement === canvas) { mouseLocked = true; return; }
      try { void canvas.requestPointerLock?.()?.catch(() => {}); } catch {}
    }
    canvas.addEventListener('pointerdown', event => {
      if (!playing || event.pointerType !== 'mouse') return;
      event.preventDefault();
      if (run.mode.gameInput) {
        if (run.mode.parkourInput && (event.button === 0 || event.button === 2)) {
          mouseButtons = event.buttons;
          if (actions.length < 32) actions.push(event.button === 0 ? 'skill' : 'tuck');
          captureMouse();
          return;
        }
        if (run.mode.mouseLook) {
          mouseButtons = event.buttons;
          if (run.mode.survivalInput && event.button === 0) captureMouse();
          if (!mouseLocked && canvas.hasPointerCapture?.(event.pointerId) === false && event.isTrusted) {
            canvas.setPointerCapture(event.pointerId);
          }
        }
        const bounds = canvas.getBoundingClientRect();
        if (actions.length < 32) actions.push({ type: event.button === 2 ? 'order' : 'click',
          x: (event.clientX - bounds.left) / bounds.width * W,
          y: (event.clientY - bounds.top) / bounds.height * H });
        return;
      }
      mouseMode = true;
      updatePointer(event);
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointerdown', event => {
      if (!atlas || event.button !== 0 || drag) return;
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    });
    canvas.addEventListener('pointermove', event => {
      if (atlas && drag?.id === event.pointerId) {
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        drag = { id: drag.id, x: event.clientX, y: event.clientY, moved: true };
        stopFlyover();
        atlas.target = { ...atlas.target, yaw: atlas.target.yaw - dx * .009,
          pitch: clamp(atlas.target.pitch + dy * .008, .16, 1.48) };
        animateAtlas();
        return;
      }
      if (playing && run.mode.mouseLook && event.pointerType === 'mouse' &&
          (capturesMouse() || (event.buttons & 2) || canvas.ownerDocument.pointerLockElement === canvas)) {
        if (run.mode.parkourInput && event.buttons !== mouseButtons) {
          const pressed = event.buttons & ~mouseButtons;
          if ((pressed & 1) && actions.length < 32) actions.push('skill');
          if ((pressed & 2) && actions.length < 32) actions.push('tuck');
          mouseButtons = event.buttons;
        }
        if (run.mode.survivalInput) mouseButtons = event.buttons;
        lookX = window.AfterglowArcade.clamp(lookX + event.movementX, -150, 150);
        lookY = window.AfterglowArcade.clamp(lookY + event.movementY, -100, 100);
      }
      if (playing && mouseMode && event.pointerType === 'mouse') updatePointer(event);
    });
    canvas.addEventListener('wheel', event => {
      if (!atlas) return;
      event.preventDefault();
      stopFlyover();
      atlas.target = { ...atlas.target, distance: clamp(atlas.target.distance * Math.exp(event.deltaY * .0016),
        9, Math.min(640, atlas.home.distance * 1.4)) };
      animateAtlas();
    }, { passive: false });
    canvas.addEventListener('pointerup', event => {
      mouseButtons = event.buttons;
      if (!atlas || drag?.id !== event.pointerId) return;
      if (!drag.moved) {
        const bounds = canvas.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width * W;
        const y = (event.clientY - bounds.top) / bounds.height * H;
        const hit = atlas.hits.reduce((nearest, marker) => {
          const gap = Math.hypot(marker.x - x, marker.y - y);
          return gap < (nearest?.gap ?? 15) ? { index: marker.index, gap } : nearest;
        }, undefined);
        if (hit) focusMarker(hit.index);
      }
      drag = undefined;
    });
    canvas.addEventListener('lostpointercapture', event => {
      mouseButtons = 0;
      if (drag?.id === event.pointerId) drag = undefined;
    });
    canvas.addEventListener('contextmenu', event => { if (playing) event.preventDefault(); });
    const contextEvents = new AbortController();
    let recoveryTimer, recoveryAttempts = 0;
    function watchContext(canvas3d) {
      canvas3d.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        if (world !== canvas3d) return;
        contextLost = true;
        closeAtlas();
        atlasButton.disabled = true;
        pause();
        restart.disabled = true;
        // Recreate the canvas and its GPU resources together. Old mesh and
        // shader handles cannot be reused after a context loss.
        if (++recoveryAttempts > 2) {
          stateLabel.textContent = '3D renderer stopped after repeated GPU failures. Reopen the widget.';
          return;
        }
        recoveryTimer = setTimeout(() => {
          if (!root.isConnected || contextEvents.signal.aborted) return;
          try {
            graphics?.dispose();
            const replacement = node('canvas', 'prototype-arcade-world');
            replacement.width = renderWidths[resolution];
            replacement.height = replacement.width * H / W;
            replacement.setAttribute('aria-hidden', 'true');
            world.replaceWith(replacement);
            world = replacement;
            graphics = window.AfterglowRaceRenderer.create(world);
            contextLost = !graphics;
            watchContext(world);
            atlasButton.disabled = !graphics;
            pause();
            restart.disabled = !graphics || !run.state.time;
            paint();
            if (graphics) stateLabel.textContent = '3D renderer recovered. Resume when ready.';
          } catch (error) {
            console.error('Arcade GPU recovery failed', error);
            graphics = undefined;
            contextLost = true;
            stateLabel.textContent = '3D renderer recovery failed. Reopen the widget.';
          }
        }, 500);
      }, { signal: contextEvents.signal });
    }
    watchContext(world);

    const initial = widget.extra?.arcadeMode;
    reset(publishedModes.includes(initial) ? initial : publishedModes[0]);
    content.refreshRaceTheme = () => { if (root.isConnected && !playing) paint(); };
    content.disposeRace = () => {
      closeAtlas();
      pause();
      lockDocument?.removeEventListener('pointerlockchange', pointerLockChanged);
      stopPadWatch();
      contextEvents.abort();
      clearTimeout(recoveryTimer);
      if (music) void music.close().catch(() => {});
      clearTimeout(feedbackTail);
      if (feedbackAudio) void feedbackAudio.close().catch(() => {});
      graphics?.dispose();
    };
    requestAnimationFrame(content.refreshRaceTheme);
  }

  return { registry, render };
})();
