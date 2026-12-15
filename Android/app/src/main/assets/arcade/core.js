'use strict';

globalThis.AfterglowArcade = (() => {
  const W = 640, H = 360, STEP = 1 / 60;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const modes = new Map();

  function random(state) {
    state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
    return state.seed / 4294967296;
  }

  function register(definition) {
    if (modes.has(definition.id)) throw new Error('Duplicate arcade mode: ' + definition.id);
    modes.set(definition.id, Object.freeze(definition));
  }

  function create(id, seed = 42, rule) {
    const mode = modes.get(id);
    return { mode, state: { seed: seed >>> 0, time: 0, result: '', ...mode.start(seed >>> 0, rule) } };
  }

  function step(run, held = new Set(), actions = [], steering) {
    if (run.state.result) return;
    run.state.time += STEP;
    run.mode.update(run.state, held, actions, steering);
  }

  const axis = (keys, a, b) => Number(keys.has(b)) - Number(keys.has(a));

  function box(ctx, color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function dot(ctx, color, x, y, r) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function line(ctx, color, width, points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }

  function label(ctx, value, x, y, size = 16, color = '#f6f8ff', align = 'left') {
    ctx.fillStyle = color;
    ctx.font = '600 ' + size + 'px system-ui';
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  }

  return { W, H, STEP, modes, register, create, step, clamp, distance, random, axis, box, dot, line, label };
})();
