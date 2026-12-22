'use strict';

(() => {
  const { W, H, STEP, register, clamp, distance, axis, box, dot, line, label, random } = globalThis.AfterglowArcade;
  const courts = [
    { id: 'soccer', title: 'Floodlit Five', sport: 'Soccer', floor: '#255947', color: '#d7f9a1', gate: 57, drag: .65, shot: 375 },
    { id: 'hockey', title: 'Blue Line', sport: 'Ice hockey', floor: '#315571', color: '#9eeaff', gate: 42, drag: .2, shot: 485 },
    { id: 'basketball', title: 'Glass Court', sport: 'Basketball', floor: '#694333', color: '#ffbc69', gate: 32, drag: 1.05, shot: 410 },
  ];

  function move(body, x, y, speed) {
    const scale = STEP * speed / Math.max(1, Math.hypot(x, y));
    body.x = clamp(body.x + x * scale, 27, 613);
    body.y = clamp(body.y + y * scale, 63, 329);
  }

  function serve(s) {
    s.ball = { x: 320, y: 192, vx: 0, vy: 0 };
    s.player = { x: 145, y: 192, aimX: 1, aimY: 0 };
    s.rival = { x: 495, y: 192 };
  }

  function strike(ball, x, y, speed) {
    const length = Math.hypot(x, y) || 1;
    ball.vx = x / length * speed;
    ball.vy = y / length * speed;
  }

  function court(config, s, keys, actions) {
    const { player, rival, ball } = s;
    const x = axis(keys, 'left', 'right'), y = axis(keys, 'up', 'down');
    if (x || y) [player.aimX, player.aimY] = [x, y];
    move(player, x, y, 198);
    move(rival, ball.x - rival.x, ball.y - rival.y, 119);
    if (distance(rival, ball) < 22 && s.time >= s.rivalShot) {
      strike(ball, 21 - ball.x, 192 - ball.y, 275);
      s.rivalShot = s.time + .55;
    }
    if (distance(player, ball) < 29 && actions.includes('action')) {
      if (config.id === 'basketball') strike(ball, 619 - ball.x, 192 - ball.y, config.shot);
      else strike(ball, player.aimX, player.aimY, config.shot);
    } else if (distance(player, ball) < 19) {
      ball.x = player.x + player.aimX * 18;
      ball.y = player.y + player.aimY * 18;
    }
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    ball.vx *= 1 - config.drag * STEP;
    ball.vy *= 1 - config.drag * STEP;
    if (ball.y < 58 || ball.y > 334) {
      ball.y = clamp(ball.y, 58, 334);
      ball.vy *= -.86;
    }
    if (ball.x < 20 || ball.x > 620) {
      if (Math.abs(ball.y - 192) < config.gate) {
        const value = config.id === 'basketball' ? 2 : 1;
        if (ball.x > 620) s.score += value;
        else s.against += value;
        serve(s);
      } else {
        ball.x = clamp(ball.x, 20, 620);
        ball.vx *= -.8;
      }
    }
    const target = config.id === 'basketball' ? 6 : 3;
    if (s.score >= target || s.against >= target || s.time >= 75) {
      s.result = (s.score > s.against ? 'You win' : s.score < s.against ? 'Rival wins' : 'Draw') + ' · ' + s.score + '–' + s.against;
    }
  }

  for (const config of courts) {
    register({
      ...config, group: 'Sports',
      description: config.sport + ' against a computer rival. ' + (config.id === 'basketball' ? 'Get close to the ball and shoot toward the right hoop.' : 'Shoot into the right goal.'),
      controls: 'Arrows move · Space shoots when close',
      start() {
        const s = { score: 0, against: 0, rivalShot: 0 };
        serve(s);
        return s;
      },
      update: (s, keys, actions) => court(config, s, keys, actions),
      draw(ctx, s) {
        box(ctx, '#101c29', 0, 0, W, H);
        box(ctx, config.floor, 20, 54, 600, 284);
        ctx.strokeStyle = '#ffffff66';
        ctx.lineWidth = 2;
        ctx.strokeRect(20, 54, 600, 284);
        line(ctx, '#ffffff77', 2, [[320, 54], [320, 338]]);
        dot(ctx, '#ffffff55', 320, 192, 33);
        dot(ctx, config.floor, 320, 192, 31);
        box(ctx, '#ff946c', 12, 192 - config.gate, 8, config.gate * 2);
        box(ctx, config.color, 620, 192 - config.gate, 8, config.gate * 2);
        dot(ctx, config.color, s.player.x, s.player.y, 12);
        dot(ctx, '#ff946c', s.rival.x, s.rival.y, 12);
        dot(ctx, config.id === 'hockey' ? '#101519' : '#fff4e3', s.ball.x, s.ball.y, 6);
        label(ctx, s.score + '  /  ' + s.against, 320, 36, 24, '#ffffff', 'center');
        label(ctx, Math.max(0, Math.ceil(75 - s.time)) + ' s', 605, 36, 15, '#ffffff', 'right');
      },
    });
  }

  const nets = [
    { id: 'tennis', title: 'Baseline Open', sport: 'Tennis', floor: '#36604e', color: '#dbf786', height: .45, speed: 260 },
    { id: 'volleyball', title: 'Harbor Volleyball', sport: 'Volleyball', floor: '#866347', color: '#ffe290', height: 1.1, speed: 221 },
    { id: 'table-tennis', title: 'Spin Room', sport: 'Table tennis', floor: '#295178', color: '#89e9ff', height: .23, speed: 334 },
  ];

  function netServe(s, direction) {
    s.ball = { x: direction < 0 ? 517 : 123, y: 176, vx: direction, vy: 36, age: 0 };
  }

  for (const config of nets) {
    register({
      ...config, group: 'Sports',
      description: config.sport + ' singles. Track the ball and time a return. First to five.',
      controls: '↑ ↓ cover the court · Space returns · ← → change return angle',
      start() {
        const s = { y: 180, rivalY: 180, score: 0, against: 0, rally: 0 };
        netServe(s, -config.speed);
        return s;
      },
      update(s, keys, actions) {
        const { ball } = s;
        s.y = clamp(s.y + axis(keys, 'up', 'down') * 230 * STEP, 70, 312);
        s.rivalY += clamp(ball.y - s.rivalY, -STEP * 135, STEP * 135);
        ball.x += ball.vx * STEP;
        ball.y += ball.vy * STEP;
        ball.age += STEP;
        if (ball.y < 65 || ball.y > 320) {
          ball.y = clamp(ball.y, 65, 320);
          ball.vy *= -1;
        }
        if (ball.vx < 0 && Math.abs(ball.x - 94) < 27 && Math.abs(ball.y - s.y) < 32 && actions.includes('action')) {
          ball.vx = Math.min(430, config.speed + 20 * ++s.rally);
          ball.vy = (ball.y - s.y) * 4 + axis(keys, 'left', 'right') * 140;
          ball.age = 0;
        }
        if (ball.vx > 0 && ball.x >= 540 && ball.x < 555 && Math.abs(ball.y - s.rivalY) < Math.max(13, 33 - 3 * s.rally)) {
          ball.vx = -Math.min(390, config.speed + 10 * s.rally);
          ball.vy = (random(s) - .5) * 245;
          ball.age = 0;
        }
        if (ball.x < 26 || ball.x > 614) {
          if (ball.x < 26) s.against++;
          else s.score++;
          s.rally = 0;
          netServe(s, -config.speed);
        }
        if (s.score === 5 || s.against === 5) s.result = (s.score === 5 ? 'Match won' : 'Match lost') + ' · ' + s.score + '–' + s.against;
      },
      draw(ctx, s) {
        box(ctx, '#101c29', 0, 0, W, H);
        box(ctx, config.floor, 49, 53, 542, 279);
        ctx.strokeStyle = '#edf8f4aa';
        ctx.strokeRect(49, 53, 542, 279);
        line(ctx, '#edf8f4', 3, [[320, 53], [320, 332]]);
        line(ctx, '#edf8f488', 1, [[49, 192], [591, 192]]);
        box(ctx, config.color, 89, s.y - 26, 10, 52);
        box(ctx, '#ff9b87', 535, s.rivalY - 26, 10, 52);
        const { ball } = s;
        dot(ctx, '#101c2977', ball.x, ball.y, 7);
        dot(ctx, '#fff7dc', ball.x, ball.y - Math.abs(Math.sin(ball.age * 5)) * 21 * config.height, 7);
        label(ctx, s.score + '  /  ' + s.against, 320, 36, 24, '#ffffff', 'center');
        label(ctx, 'Rally ' + s.rally, 605, 36, 15, '#ffffff', 'right');
      },
    });
  }

  const precision = [
    { id: 'golf', title: 'Seacliff Links', sport: 'Golf', target: '#bff598', floor: '#265242', rate: 1.25, aim: 25, power: .66, goal: 20, shots: 4 },
    { id: 'bowling', title: 'After Hours Lanes', sport: 'Bowling', target: '#f8d4a5', floor: '#6c4736', rate: 1.55, aim: 21, power: .83, goal: 24, shots: 3 },
    { id: 'archery', title: 'Windward Range', sport: 'Archery', target: '#ffda71', floor: '#334a5e', rate: 1.45, aim: 39, power: .72, goal: 29, shots: 5 },
    { id: 'baseball', title: 'Long Ball', sport: 'Baseball batting', target: '#ff9b7c', floor: '#395846', rate: 2.4, aim: 14, power: .88, goal: 21, shots: 5 },
    { id: 'cricket', title: 'Boundary Club', sport: 'Cricket batting', target: '#c4e89a', floor: '#425b38', rate: 2, aim: 30, power: .76, goal: 20, shots: 6 },
  ];

  const meter = (config, s) => (1 - Math.cos(s.time * config.rate * Math.PI)) / 2;
  const wind = (config, s) => Math.sin(s.time * .65 + s.shots * 1.9) * config.aim;

  for (const config of precision) {
    register({
      ...config, group: 'Sports',
      description: config.sport + ' accuracy challenge. Reach ' + config.goal + ' points in ' + config.shots + ' attempts.',
      controls: '← → aim · Space acts when the meter reaches the marked zone',
      start: () => ({ aim: 0, shots: 0, score: 0, flight: null, last: null }),
      update(s, keys, actions) {
        if (s.flight) {
          if (s.time - s.flight.start < .65) return;
          s.last = s.flight;
          s.flight = null;
          s.score += s.last.points;
          if (s.shots === config.shots) s.result = (s.score >= config.goal ? 'Target reached' : 'Challenge finished') + ' · ' + s.score + ' points';
          return;
        }
        s.aim = clamp(s.aim + axis(keys, 'left', 'right') * STEP * 68, -130, 130);
        if (!actions.includes('action')) return;
        const miss = s.aim + wind(config, s);
        const powerError = meter(config, s) - config.power;
        const points = clamp(Math.round(10 - Math.hypot(miss / 10, powerError * 31)), 0, 10);
        s.flight = { miss, powerError, points, start: s.time };
        s.shots++;
      },
      draw(ctx, s) {
        box(ctx, config.floor, 0, 0, W, H);
        ctx.fillStyle = '#19273599';
        ctx.beginPath();
        ctx.moveTo(254, 86);
        ctx.lineTo(386, 86);
        ctx.lineTo(555, 290);
        ctx.lineTo(85, 290);
        ctx.fill();
        if (config.id === 'bowling') {
          for (let row = 0; row < 4; row++) {
            for (let pin = 0; pin <= row; pin++) {
              dot(ctx, s.last && row * (row + 1) / 2 + pin < s.last.points ? '#403a40' : '#fff5dc',
                320 + (pin - row / 2) * 21, 78 + row * 15, 7);
            }
          }
        } else {
          for (let ring = 4; ring >= 1; ring--) dot(ctx, ring % 2 ? config.target : '#18283b', 320, 108, ring * 12);
          if (s.last) dot(ctx, '#ffffff', 320 + s.last.miss, 108 - s.last.powerError * 120, 4);
        }
        line(ctx, '#ffffff77', 2, [[320, 271], [320 + s.aim, 108]]);
        dot(ctx, config.target, 320 + s.aim + wind(config, s), 108, 5);
        if (s.flight) {
          const t = clamp((s.time - s.flight.start) / .65, 0, 1);
          dot(ctx, '#ffffff', 320 + s.flight.miss * t, 271 - (163 + s.flight.powerError * 120) * t, 9 - t * 5);
        }
        label(ctx, s.score + ' / ' + config.goal + ' pts', 20, 31, 21);
        label(ctx, s.shots + ' / ' + config.shots + ' attempts', 620, 31, 17, '#ffffff', 'right');
        if (s.last) label(ctx, '+' + s.last.points, 620, 274, 21, config.target, 'right');
        box(ctx, '#14202c', 120, 315, 400, 19);
        box(ctx, config.target, 120 + (config.power - .055) * 400, 315, 44, 19);
        box(ctx, '#ffffff', 118 + meter(config, s) * 400, 309, 4, 31);
      },
    });
  }

  register({
    id: 'sprint', title: 'Backstretch', group: 'Sports',
    description: 'Track sprint against a pace runner. Alternate strides and keep your rhythm.',
    controls: 'Alternate ← and → to stride',
    start: () => ({ position: 0, pace: 0, rival: 0, last: '', strideTime: -1 }),
    update(s, _keys, actions) {
      for (const action of actions) {
        if (!['left', 'right'].includes(action) || s.last === action || s.time - s.strideTime < .085) continue;
        s.last = action;
        s.strideTime = s.time;
        s.pace = Math.min(13, s.pace + 2.4);
      }
      s.pace = Math.max(0, s.pace - STEP * 7);
      s.position += s.pace * STEP;
      s.rival = Math.max(0, s.time - .42) * 10.1;
      if (s.position >= 100 || s.rival >= 100) s.result = (s.position >= 100 ? 'You win' : 'Pace runner wins') + ' · ' + s.time.toFixed(2) + ' s';
    },
    draw(ctx, s) {
      box(ctx, '#182a38', 0, 0, W, H);
      box(ctx, '#8f5149', 40, 85, 560, 200);
      for (let i = 0; i < 5; i++) line(ctx, '#ffc5a4', 2, [[40, 85 + 50 * i], [600, 85 + 50 * i]]);
      line(ctx, '#ffffff', 4, [[584, 85], [584, 285]]);
      dot(ctx, '#affbe2', 55 + Math.min(100, s.position) * 5.29, 159, 12);
      dot(ctx, '#ffdb94', 55 + Math.min(100, s.rival) * 5.29, 209, 12);
      label(ctx, Math.min(100, s.position).toFixed(1) + ' m', 40, 48, 23);
      label(ctx, s.time.toFixed(2) + ' s', 600, 48, 23, '#ffffff', 'right');
    },
  });
})();
