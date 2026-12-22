'use strict';

(() => {
  const { STEP, register, clamp, axis } = globalThis.AfterglowArcade;
  const { point, cuboid, camera, character, hud, palettes, distance } = globalThis.AfterglowGame3D;
  const tiles = {
    fighter: [[0, 0, 0, 16, 12], [-7, 3, 2, 6, 4], [7, 3, -2, 6, 4], [0, 5.2, 1, 5, 4]],
    platform: [[0, 0, 0, 13, 10], [1, 1.2, 10, 7, 7], [-4, 2.4, 18, 9, 7], [4, 4, 25, 9, 6],
      [1, 5.4, 34, 8, 9], [-3, 6.2, 45, 7, 8], [2, 7.8, 55, 12, 8]],
  };

  function actor(x, z, y = 0) {
    return { ...point(x, y, z), vx: 0, vy: 0, vz: 0, grounded: true, coyote: 0, jumpBuffer: 0,
      faceX: 0, faceZ: 1, damage: 0, lives: 3, ready: 0, flashUntil: 0 };
  }

  function land(route, p) {
    const before = p.y;
    p.vy -= STEP * 26;
    p.x += p.vx * STEP;
    p.z += p.vz * STEP;
    p.y += p.vy * STEP;
    p.grounded = false;
    for (const [index, [x, y, z, w, d]] of route.ledges.entries()) {
      if (before < y || p.y > y || Math.abs(p.x - x) > w / 2 || Math.abs(p.z - z) > d / 2) continue;
      p.vy = 0;
      p.y = y;
      p.grounded = true;
      return index;
    }
    return -1;
  }

  function knock(attacker, target, s) {
    const dx = target.x - attacker.x, dz = target.z - attacker.z;
    const gap = Math.max(.5, Math.hypot(dx, dz));
    if (gap > 3.4 || Math.abs(attacker.y - target.y) > 2.7 || attacker.ready > s.time ||
        dx * attacker.faceX + dz * attacker.faceZ < gap * .1) return;
    attacker.ready = s.time + .46;
    target.damage += 16;
    target.flashUntil = s.time + .16;
    target.ready = Math.max(target.ready, s.time + .26);
    target.vx += dx / gap * (7 + target.damage * .16);
    target.vz += dz / gap * (7 + target.damage * .16);
    target.vy = 5 + target.damage * .025;
    target.grounded = false;
  }

  for (const fighter of [true, false]) {
    register({
      id: fighter ? 'pinion-ring' : 'cloud-step',
      title: fighter ? 'Pinion Ring' : 'Cloud Step',
      group: fighter ? 'Fighting' : 'Platforming',
      description: fighter ? 'Win a three-stock match. Hits build knockback until a fighter falls off the arena.' :
        'Jump between floating gardens. Collect five prisms and reach the observatory.',
      controls: fighter ? 'WASD or arrows move · Space jump · E or click strikes toward movement' :
        'WASD or arrows move · Space jumps · walk into prisms · R returns to the last checkpoint',
      gameInput: true,
      start() {
        const route = { ...palettes[fighter ? 6 : 4], ledges: tiles[fighter ? 'fighter' : 'platform'], platform: !fighter };
        const car = actor(fighter ? -4 : 0, 0), rival = actor(4, 0);
        car.faceX = fighter ? 1 : 0; car.faceZ = fighter ? 0 : 1;
        rival.faceX = -1; rival.faceZ = 0;
        return { route, car, rival, collected: 0,
          checkpoint: { x: 0, y: 0, z: 0 }, checkpointIndex: 0, notice: '', noticeUntil: 0,
          prisms: route.ledges.slice(1, 6).map(([x, y, z]) => ({ ...point(x, y + .8, z), found: false })) };
      },
      update(s, keys, actions) {
        const p = s.car, rival = s.rival;
        if (!fighter && actions.includes('reload')) {
          Object.assign(p, actor(s.checkpoint.x, s.checkpoint.z, s.checkpoint.y));
          s.notice = 'Checkpoint restored';
          s.noticeUntil = s.time + 2.2;
          return;
        }
        const x = axis(keys, 'strafeLeft', 'strafeRight') || axis(keys, 'left', 'right');
        const z = axis(keys, 'down', 'up');
        const facingLength = Math.hypot(x, z);
        if (facingLength) { p.faceX = x / facingLength; p.faceZ = z / facingLength; }
        const blend = p.grounded ? .22 : .092;
        p.vx += (x * 8.8 - p.vx) * blend;
        p.vz += (z * 8.8 - p.vz) * blend;
        p.coyote = p.grounded ? .1 : Math.max(0, p.coyote - STEP);
        p.jumpBuffer = actions.includes('action') ? .12 : Math.max(0, p.jumpBuffer - STEP);
        if (p.jumpBuffer && p.coyote) {
          p.vy = 11.8;
          p.grounded = false;
          p.coyote = p.jumpBuffer = 0;
        }
        if (fighter) {
          if (keys.has('interact') || actions.some(action => action.type === 'click')) knock(p, rival, s);
          const aiX = clamp(p.x, -5, 5) - rival.x, aiZ = clamp(p.z, -4, 4) - rival.z;
          const aiDistance = Math.hypot(aiX, aiZ), aiLength = aiDistance || 1;
          if (aiDistance > .001) { rival.faceX = aiX / aiLength; rival.faceZ = aiZ / aiLength; }
          rival.vx += (clamp(aiX * 2.6, -5.5, 5.5) - rival.vx) * (rival.grounded ? .15 : .045);
          rival.vz += (clamp(aiZ * 2.6, -5.5, 5.5) - rival.vz) * (rival.grounded ? .15 : .045);
          if (rival.grounded && p.y > rival.y + 1.5 && Math.abs(aiX) < 5) rival.vy = 11;
          knock(rival, p, s);
            land(s.route, rival);
          for (const [entry, spawn, faceX] of [[p, -4, 1], [rival, 4, -1]]) if (entry.y < -9) {
            const stocks = entry.lives - 1;
            Object.assign(entry, actor(spawn, 0), { lives: stocks, faceX, faceZ: 0 });
            if (!stocks) s.result = entry === p ? 'Match lost' : 'Match won';
          }
        }
        const landedIndex = land(s.route, p);
        if (!fighter) {
          if (landedIndex > s.checkpointIndex && [2, 4, 6].includes(landedIndex)) {
            const [x, y, z] = s.route.ledges[landedIndex];
            s.checkpoint = { x, y, z };
            s.checkpointIndex = landedIndex;
            s.notice = 'Garden checkpoint ' + ([2, 4, 6].indexOf(landedIndex) + 1);
            s.noticeUntil = s.time + 2.2;
          }
          if (p.y < -11) {
            Object.assign(p, actor(s.checkpoint.x, s.checkpoint.z, s.checkpoint.y));
            s.notice = 'Back at the last garden checkpoint';
            s.noticeUntil = s.time + 2.2;
          }
          for (const item of s.prisms) if (!item.found && Math.abs(item.y - p.y) < 2 && distance(item, p) < 2) {
            item.found = true;
            s.collected++;
          }
          if (p.z > 54 && Math.abs(p.x - 2) < 1.55 && p.y >= 7.6 && s.collected === s.prisms.length) {
            s.result = 'Observatory reached';
          }
        }
      },
      scene: {
        atmosphere: route => route,
        buildWorld(route, face) {
          for (const [index, [x, y, z, w, d]] of route.ledges.entries()) {
            cuboid(face, x, y - 1.8, z, w, 1.8, d, route.wall, route.ground);
            cuboid(face, x, y - .045, z, w * .91, .05, d * .91, route.floor);
            if (!fighter && [2, 4, 6].includes(index)) {
              cuboid(face, x, y + .012, z, w * .2, .035, d * .72, route.accent);
            }
          }
          if (route.platform) {
            const [, y] = route.ledges.at(-1);
            cuboid(face, .1, y, 53.1, .7, 3.9, .8, route.accent, route.wall);
            cuboid(face, 3.9, y, 53.1, .7, 3.9, .8, route.accent, route.wall);
            cuboid(face, 2, y + 3.9, 53.1, 4.5, .65, .8, route.wall, route.accent);
            cuboid(face, 2, y + 4.8, 53.1, .65, .65, .65, '#8af1dc', route.accent);
          }
        },
        view({ car }) {
          return fighter ? camera(point(0, 14, -19), 0, .52, 1.05) :
            camera(point(car.x * .65, Math.max(7.5, car.y + 7.5), car.z - 12), 0, .37, 1);
        },
        buildVehicles(s, face) {
          character(face, s.car, s.car.flashUntil > s.time ? '#fff0bd' : '#8af1dc');
          if (fighter) {
            const facingMarker = (unit, color) => face(color, [
              point(unit.x + unit.faceX * 1.15, .06, unit.z + unit.faceZ * 1.15),
              point(unit.x - unit.faceX * .45 + unit.faceZ * .42, .06, unit.z - unit.faceZ * .45 - unit.faceX * .42),
              point(unit.x - unit.faceX * .45 - unit.faceZ * .42, .06, unit.z - unit.faceZ * .45 + unit.faceX * .42),
            ]);
            character(face, s.rival, s.rival.flashUntil > s.time ? '#fff0bd' : '#e384ad');
            facingMarker(s.car, '#8af1dc');
            facingMarker(s.rival, '#e384ad');
          }
          else for (const [index, p] of s.prisms.entries()) if (!p.found) {
            const bob = Math.sin(s.time * 2.7 + index * 1.7) * .15;
            cuboid(face, p.x, p.y + bob, p.z, .6, .75, .6, '#fbd88f', '#c38462');
            cuboid(face, p.x, p.y + bob + .42, p.z, .28, .12, .28, '#fff0bd', '#e7aa65');
          }
        },
      },
      draw(ctx, s, colors = {}) {
        hud(ctx, colors, fighter ? 'Stocks ' + s.car.lives + '  /  ' + s.rival.lives : 'Prisms ' + s.collected + '/5',
          fighter ? 'You ' + s.car.damage + '% · Rival ' + s.rival.damage + '%' :
            s.noticeUntil > s.time ? s.notice :
              'Checkpoint ' + ([2, 4, 6].filter(index => index <= s.checkpointIndex).length) + '/3 · Reach the observatory');
      },
    });
  }
})();
