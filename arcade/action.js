'use strict';

(() => {
  const { W, H, STEP, register, clamp, axis, box, dot, label } = globalThis.AfterglowArcade;
  const platforms = [
    [0, 323, 144], [174, 286, 96], [297, 248, 90], [426, 286, 87], [542, 238, 98],
  ];
  const stars = [{ x: 222, y: 254 }, { x: 341, y: 216 }, { x: 469, y: 254 }];

  register({
    id: 'platform', title: 'Cloudline Courier', group: 'Arcade',
    description: 'Precision platforming. Pick up three parcels and reach the far landing.',
    controls: '← → run · Space jumps',
    start: () => ({ x: 40, y: 323, vy: 0, onGround: true, cargo: [false, false, false], falls: 0 }),
    update(s, keys, actions) {
      if (s.onGround && actions.includes('action')) { s.vy = -365; s.onGround = false; }
      s.x = clamp(s.x + axis(keys, 'left', 'right') * 190 * STEP, 10, 630);
      const oldY = s.y;
      s.vy += STEP * 880;
      s.y += STEP * s.vy;
      s.onGround = false;
      const landing = platforms.find(([x, y, width]) => s.x >= x && s.x <= x + width && oldY <= y && s.y >= y);
      if (landing) {
        s.y = landing[1];
        s.vy = 0;
        s.onGround = true;
      }
      for (const [i, star] of stars.entries()) {
        if (Math.hypot(s.x - star.x, s.y - 16 - star.y) < 30) s.cargo[i] = true;
      }
      if (s.y > H + 25) {
        s.falls++;
        Object.assign(s, { x: 40, y: 323, vy: 0, onGround: true });
      }
      if (s.onGround && s.x > 594 && s.cargo.every(Boolean)) s.result = 'Delivery complete · ' + s.falls + ' falls';
    },
    draw(ctx, s) {
      box(ctx, '#243756', 0, 0, W, H);
      dot(ctx, '#f4dca7', 523, 76, 34);
      for (let i = 0; i < 7; i++) box(ctx, '#7799a84d', 16 + i * 105, 133 + Math.sin(i * 3) * 33, 76, 7);
      for (const [x, y, width] of platforms) {
        box(ctx, '#3b556c', x, y, width, 24);
        box(ctx, '#8fd6cf', x, y, width, 4);
      }
      for (const [i, star] of stars.entries()) if (!s.cargo[i]) box(ctx, '#ffd782', star.x - 8, star.y - 8, 16, 16);
      box(ctx, '#9fe5e5', s.x - 9, s.y - 26, 18, 25);
      box(ctx, '#f0ba86', 602, 200, 6, 38);
      box(ctx, '#f0ba86', 602, 201, 25, 14);
      label(ctx, 'PARCELS ' + s.cargo.filter(Boolean).length + '/3', 18, 30);
    },
  });

  const lanes = ['left', 'up', 'down', 'right'];
  const beats = [0, 2, 1, 3, 2, 0, 3, 1, 1, 2, 3, 0, 3, 2, 0, 1, 2, 3, 1, 0, 2, 2, 0, 3];
  const beatAt = (index) => 2 + index * .58 - Math.floor(index / 8) * .08;
  const laneColor = ['#79e5da', '#f4b87c', '#e6a7ff', '#a3c8ff'];

  register({
    id: 'rhythm', title: 'Signal Sync', group: 'Arcade',
    description: 'Visual rhythm. Match each falling note as it crosses the line. Reach 18 hits.',
    controls: '← ↑ ↓ → match the four lanes',
    start: () => ({ index: 0, score: 0, combo: 0, best: 0, message: 'Get ready' }),
    update(s, _keys, actions) {
      while (s.index < beats.length && s.time - beatAt(s.index) > .15) {
        s.combo = 0;
        s.index++;
        s.message = 'Miss';
      }
      for (const action of actions) {
        if (!lanes.includes(action) || s.index >= beats.length || Math.abs(s.time - beatAt(s.index)) > .15) continue;
        if (action === lanes[beats[s.index++]]) {
          s.score++;
          s.best = Math.max(s.best, ++s.combo);
          s.message = 'Hit';
        } else {
          s.combo = 0;
          s.message = 'Wrong lane';
        }
      }
      if (s.index === beats.length) s.result = (s.score >= 18 ? 'Signal locked' : 'Signal lost') + ' · ' + s.score + '/' + beats.length;
    },
    draw(ctx, s) {
      box(ctx, '#172438', 0, 0, W, H);
      for (let lane = 0; lane < lanes.length; lane++) {
        const x = 143 + lane * 90;
        box(ctx, '#293b52', x, 46, 83, 271);
        label(ctx, ['←', '↑', '↓', '→'][lane], x + 41, 338, 23, laneColor[lane], 'center');
      }
      box(ctx, '#f5ebc7', 143, 286, 353, 4);
      for (let i = s.index; i < beats.length; i++) {
        const y = 288 - (beatAt(i) - s.time) * 210;
        if (y < 48) break;
        const lane = beats[i];
        box(ctx, laneColor[lane], 156 + lane * 90, y - 6, 56, 12);
      }
      label(ctx, 'HITS ' + s.score + '/' + beats.length, 18, 30);
      label(ctx, s.message, 320, 30, 16, '#f5ebc7', 'center');
      label(ctx, 'BEST COMBO ' + s.best, 622, 30, 16, '#ffffff', 'right');
    },
  });
})();
