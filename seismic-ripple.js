'use strict';

window.createSeismicRipple = (layer, workspace) => {
  const canvas = document.createElement('canvas');
  canvas.className = 'seismic-ripple';
  const ctx = canvas.getContext('2d');
  const pulses = [];
  const profiles = [
    { name: 'fault', speed: .29, count: 4, gap: 22, distortion: .10 },
    { name: 'echo', speed: .37, count: 3, gap: 36, distortion: .025 },
    { name: 'interference', speed: .33, count: 5, gap: 17, distortion: .065 },
  ];
  let sequence = 0;
  let frame;
  let reflections = 0;

  function emit(x, y, soft, seedRadius = 0) {
    const profile = profiles[sequence % profiles.length];
    const hue = [275,315,195][sequence++ % 3];
    canvas.dataset.profile = profile.name;
    if (!canvas.isConnected) {
      reflections = 0;
      canvas.dataset.reflections = '0';
      layer.append(canvas);
    }
    pulses.push({ x, y, profile, hue, soft, seedRadius, start: performance.now(), impacts: new Map() });
    if (pulses.length > 6) pulses.shift();
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function wave(x, y, radius, hue, alpha, time, distortion, start = 0, sweep = Math.PI * 2) {
    const gradient = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    const phase = hue * Math.PI / 180 + time / 480;
    gradient.addColorStop(0, `hsl(${302 + 20 * Math.sin(phase)} 100% 65%)`);
    gradient.addColorStop(.5, `hsl(${254 + 22 * Math.sin(phase + 1.5)} 100% 72%)`);
    gradient.addColorStop(1, `hsl(${195 + 16 * Math.sin(phase + 3)} 100% 64%)`);
    ctx.beginPath();
    for (let step = 0; step <= 96; step++) {
      const angle = start + sweep * step / 96;
      const r = radius * (1 + distortion * (Math.sin(angle * 7 + time / 290) + .52 * Math.cos(angle * 13 - time / 170)));
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = alpha * .25;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  function draw(now) {
    frame = undefined;
    if (!ctx || !canvas.isConnected) return clear();
    const field = workspace.getBoundingClientRect();
    const scale = Math.min(1.5, devicePixelRatio || 1);
    const width = Math.max(1, Math.round(field.width * scale));
    const height = Math.max(1, Math.round(field.height * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, field.width, field.height);
    const cards = [...workspace.querySelectorAll('.widget:not([hidden]):not(.leaving)')];
    for (let index = pulses.length - 1; index >= 0; index--) {
      const pulse = pulses[index];
      const age = now - pulse.start;
      if (age > 2700) { pulses.splice(index, 1); continue; }
      const {x, y, profile, hue} = pulse;
      const front = pulse.seedRadius + age * profile.speed;
      const alpha = Math.min(1, age / 90) * Math.max(0, 1 - age / 2450) * (pulse.soft ? .56 : 1);
      for (let ring = 0; ring < profile.count; ring++) {
        const radius = front - profile.gap * ring;
        if (radius > 2) wave(x, y, radius, hue + age * .16 + ring * 29, alpha / (1 + ring * .44), age + ring * 210, profile.distortion);
      }
      for (const card of cards) {
        if (pulse.impacts.has(card)) continue;
        const box = card.getBoundingClientRect();
        const left = box.left - field.left, right = box.right - field.left;
        const top = box.top - field.top, bottom = box.bottom - field.top;
        if (x >= left && x <= right && y >= top && y <= bottom) continue;
        const edgeX = Math.max(left, Math.min(right, x));
        const edgeY = Math.max(top, Math.min(bottom, y));
        const distance = Math.hypot(edgeX - x, edgeY - y);
        if (distance > front || front - distance > 45) continue;
        pulse.impacts.set(card, { x: edgeX, y: edgeY, angle: Math.atan2(y - edgeY, x - edgeX), time: now });
        canvas.dataset.reflections = String(++reflections);
      }
      for (const impact of pulse.impacts.values()) {
        const elapsed = now - impact.time;
        if (elapsed > 850) continue;
        const strength = Math.min(1, elapsed / 45) * (1 - elapsed / 850) * (pulse.soft ? .5 : .9);
        wave(impact.x, impact.y, 5 + elapsed * .22, hue + 145 + elapsed * .2, strength, age, .08, impact.angle - 1.26, 2.52);
        if (elapsed > 85) wave(impact.x, impact.y, 3 + (elapsed - 85) * .17, hue + 215, strength * .45, age, .03, impact.angle - 1.42, 2.84);
      }
    }
    ctx.globalAlpha = 1;
    if (pulses.length) frame = requestAnimationFrame(draw);
    else canvas.remove();
  }

  function clear() {
    if (frame) cancelAnimationFrame(frame);
    frame = undefined;
    pulses.length = 0;
    canvas.remove();
  }
  return { emit, clear };
};
