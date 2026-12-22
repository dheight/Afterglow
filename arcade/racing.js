'use strict';

(() => {
  const { W, H, STEP, register, clamp, axis, box, dot, line, label, random } = globalThis.AfterglowArcade;
  const TAU = Math.PI * 2;
  const GATES = 12;
  const configs = [
    { id: 'street', title: 'Midnight Circuit', view: 'top', surface: 'street', goal: 34, color: '#92eeff', phase: .25 },
    { id: 'cockpit', title: 'Night Shift', view: 'cockpit', surface: 'street', goal: 35, color: '#ffb977', phase: 1.55 },
    { id: 'chase', title: 'Causeway Sprint', view: 'chase', surface: 'street', goal: 36, color: '#ff91a9', phase: .85 },
    { id: 'rally', title: 'Copper Ridge Rally', view: 'chase', surface: 'dirt', goal: 42, color: '#ffd171' },
    { id: 'water', title: 'Breaker Bay', view: 'chase', surface: 'water', goal: 43, color: '#69f3ce' },
  ];

  function generateCourse(config, seed) {
    const rng = { seed: seed ^ 0x9e3779b9 };
    return {
      phase: (config.phase ?? .25) + random(rng) * 2,
      width: 204 + random(rng) * 24,
      height: 100 + random(rng) * 16,
      warp: (config.surface === 'dirt' ? 21 : 9) + random(rng) * 9,
      gateDirection: seed === 42 || random(rng) < .5 ? 1 : -1,
    };
  }

  function course(track, t, lateral = 0) {
    const { phase, warp, width, height } = track;
    return {
      x: 320 + (width + lateral) * Math.sin(t) + warp * Math.sin(t * 3 + phase),
      y: 178 + (height + lateral) * Math.cos(t) + 14 * Math.sin(t * 2 + phase),
    };
  }

  function gate(config, track, index) {
    if (config.surface === 'street' || index % GATES === 0) return 0;
    return track.gateDirection * (index % 2 ? 1 : -1) * (config.surface === 'water' ? 21 : 11);
  }

  const gateWidth = { street: 39, dirt: 20, water: 13 };

  function update(config, state, keys) {
    const { surface } = config;
    const lateral = axis(keys, 'left', 'right');
    const boost = keys.has('action') && state.charge > .02 && keys.has('up');
    const rough = Math.abs(state.lane) > 39;
    const limit = rough ? .29 : boost ? .83 : surface === 'street' ? .57 : .53;
    state.speed += ((keys.has('up') ? limit : keys.has('down') ? 0 : state.speed * .94) - state.speed) * STEP * (keys.has('down') ? 6 : 2);
    state.charge = clamp(state.charge + (boost ? -.38 : .075) * STEP, 0, 1);
    const drift = surface === 'dirt' ? Math.sin(state.progress * 5) * 11 : 0;
    const surf = surface === 'water' ? Math.sin(state.time * 4 + state.progress * 6) * 19 : 0;
    const steering = lateral * (state.speed > .05 ? 56 : 25) + drift + surf;
    state.slip += (steering - state.slip) * STEP * (surface === 'dirt' ? 4 : 10);
    state.lane = clamp(state.lane + state.slip * STEP, -60, 60);
    state.progress += state.speed * STEP;
    const target = state.next * TAU / GATES;
    if (state.progress >= target) {
      if (Math.abs(state.lane - gate(config, state.track, state.next)) <= gateWidth[surface]) {
        state.next++;
      } else {
        state.progress = target - .045;
        state.speed *= .38;
        state.missed = state.time + 1.2;
      }
    }
    if (state.next > GATES * 2) state.result = 'Finished in ' + state.time.toFixed(2) + ' s';
    else if (state.time >= config.goal) state.result = 'Time expired. Gates cleared ' + (state.next - 1) + '/' + GATES * 2;
  }

  function top(config, state, ctx) {
    const point = (t, lane) => Object.values(course(state.track, t, lane));
    const outline = Array.from({ length: 129 }, (_, i) => point(i * TAU / 128, 0));
    box(ctx, '#101f2c', 0, 0, W, H);
    for (let x = 12; x < W; x += 22) {
      for (let y = 12; y < H; y += 22) dot(ctx, '#223643', x, y, 1);
    }
    line(ctx, '#96b1ba', 55, outline);
    line(ctx, '#344352', 50, outline);
    for (let i = 0; i < 48; i++) {
      line(ctx, '#a8a19c', 1.5, [point(i * TAU / 48), point((i + .42) * TAU / 48)]);
    }
    const target = state.next * TAU / GATES;
    line(ctx, config.color, 4, [point(target, -37), point(target, 37)]);
    const rival = course(state.track, Math.min(TAU * 2, state.time * TAU * 2 / (config.goal - 8)), -13);
    dot(ctx, '#ff826c', rival.x, rival.y, 7);
    const player = course(state.track, state.progress, state.lane * .63);
    const ahead = course(state.track, state.progress + .02, state.lane * .63);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(Math.atan2(ahead.y - player.y, ahead.x - player.x));
    box(ctx, config.color, -10, -5, 20, 10);
    box(ctx, '#0b2636', 1, -4, 4, 8);
    ctx.restore();
  }

  function polygon(ctx, fill, points) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }

  function perspective(config, state, ctx) {
    const water = config.surface === 'water', dirt = config.surface === 'dirt';
    const horizon = 108;
    box(ctx, water ? '#0f334f' : dirt ? '#492835' : '#141a34', 0, 0, W, H);
    dot(ctx, water ? '#b7f0eb' : '#f4b492', 492, 73, 31);
    polygon(ctx, water ? '#15485b' : '#28243f', [[0, horizon], [79, 77], [138, 94], [228, 61], [326, 104], [422, 82], [540, 106], [640, 73], [640, horizon]]);
    box(ctx, water ? '#14586c' : dirt ? '#634133' : '#252934', 0, horizon, W, H - horizon);
    const start = course(state.track, state.progress);
    const forward = course(state.track, state.progress + .001);
    const heading = Math.atan2(forward.y - start.y, forward.x - start.x);
    function project(delta, lane) {
      const point = course(state.track, state.progress + delta);
      const side = -(point.x - start.x) * Math.sin(heading) + (point.y - start.y) * Math.cos(heading);
      const depth = 1 / (1 + delta * 12);
      return [W / 2 + (side * .82 + lane - state.lane) * 3.2 * depth, horizon + depth * 304];
    }
    for (let i = 35; i >= 0; i--) {
      const near = .022 + i * .03, far = near + .031;
      const striped = Math.floor((state.progress + near) * 28) % 2;
      polygon(ctx, water ? striped ? '#187187' : '#19667e' : dirt ? striped ? '#a36746' : '#936041' : striped ? '#46526a' : '#3e4960',
        [project(near, -42), project(far, -42), project(far, 42), project(near, 42)]);
      if (striped || water) {
        line(ctx, water ? '#57aab2' : '#ede2c3', 2, [project(near, -42), project(far, -42)]);
        line(ctx, water ? '#57aab2' : '#ede2c3', 2, [project(near, 42), project(far, 42)]);
      }
    }
    const delta = state.next * TAU / GATES - state.progress;
    if (delta > 0 && delta < 1.08) {
      const center = gate(config, state.track, state.next);
      const width = gateWidth[config.surface];
      const [x1, y] = project(delta, center - width);
      const [x2] = project(delta, center + width);
      const height = 35 / (1 + delta * 5);
      line(ctx, config.color, 3, [[x1, y], [x1, y - height], [x2, y - height], [x2, y]]);
    }
    if (config.view === 'cockpit') {
      polygon(ctx, '#172033', [[0, H], [108, 305], [264, 321], [376, 321], [532, 305], [W, H]]);
      line(ctx, config.color, 3, [[108, 305], [264, 321], [376, 321], [532, 305]]);
      dot(ctx, '#0d1626', 320, 352, 29);
      label(ctx, Math.round(state.speed * 245), 320, 354, 17, config.color, 'center');
    } else {
      const wobble = water ? Math.sin(state.time * 4) * 5 : 0;
      const x = 320 + state.slip * .25, y = 302 + wobble;
      if (water) line(ctx, '#b1e6e3', 3, [[x - 21, y + 36], [x, y + 10], [x + 21, y + 36]]);
      polygon(ctx, config.color, [[x - 24, y + 17], [x - 16, y - 9], [x, y - 19], [x + 16, y - 9], [x + 24, y + 17]]);
      box(ctx, '#172033', x - 12, y - 5, 24, 11);
    }
  }

  for (const config of configs) {
    const view = { top: 'Top-down street racing', cockpit: 'First-person street racing', chase: 'Third-person racing' }[config.view];
    register({
      ...config, group: 'Racing', generatedCourse: true,
      description: config.surface === 'water' ? 'Watercraft slalom. Read the swell and clear every buoy gate.' :
        config.surface === 'dirt' ? 'Dirt rally. Allow for steering lag and line up each gate.' : view + '. Clear two laps before time runs out.',
      controls: '↑ accelerate · ↓ brake · ← → steer · Space boost',
      start: seed => ({ track: generateCourse(config, seed), progress: 0, next: 1, lane: 0, speed: 0, slip: 0, charge: 1, missed: 0 }),
      update: (state, keys) => update(config, state, keys),
      draw(ctx, state) {
        (config.view === 'top' ? top : perspective)(config, state, ctx);
        box(ctx, '#101827', 12, 10, 245, 43);
        label(ctx, 'LAP ' + Math.min(2, Math.ceil(state.next / GATES)) + '/2  ·  ' + Math.max(0, config.goal - state.time).toFixed(1) + ' s', 22, 29);
        box(ctx, '#324357', 22, 38, 224, 5);
        box(ctx, config.color, 22, 38, 224 * state.charge, 5);
        label(ctx, Math.min(state.next - 1, GATES * 2) + '/' + GATES * 2 + ' gates', W - 17, 30, 16, '#ffffff', 'right');
        if (state.missed > state.time) label(ctx, 'Line up with the gate', 320, 87, 17, '#ffe6a1', 'center');
      },
    });
  }
})();
