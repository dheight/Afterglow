'use strict';

(() => {
  const { STEP, register, clamp, axis } = globalThis.AfterglowArcade;
  const { point, cuboid, camera, character, hud, palettes, distance } = globalThis.AfterglowGame3D;
  const tiles = {
    fighter: [[0, 0, 0, 16, 12], [-7, 3, 2, 6, 4], [7, 3, -2, 6, 4], [0, 5.2, 1, 5, 4]],
    platform: [[0, 0, 0, 13, 10], [1, 1.2, 10, 7, 7], [-4, 2.4, 18, 9, 7], [4, 4, 25, 9, 6],
      [1, 5.4, 34, 8, 9], [-3, 6.2, 45, 7, 8], [2, 7.8, 55, 12, 8]],
  };

  function actor(x, z) {
    return { ...point(x, 0, z), vx: 0, vy: 0, vz: 0, grounded: true, damage: 0, lives: 3, ready: 0 };
  }

  function land(route, p) {
    const before = p.y;
    p.vy -= STEP * 26;
    p.x += p.vx * STEP;
    p.z += p.vz * STEP;
    p.y += p.vy * STEP;
    p.grounded = false;
    for (const [x, y, z, w, d] of route.ledges) {
      if (before < y || p.y > y || Math.abs(p.x - x) > w / 2 || Math.abs(p.z - z) > d / 2) continue;
      p.vy = 0;
      p.y = y;
      p.grounded = true;
      break;
    }
  }

  function knock(attacker, target, s) {
    const dx = target.x - attacker.x, dz = target.z - attacker.z;
    const gap = Math.max(.5, Math.hypot(dx, dz));
    if (gap > 3.4 || Math.abs(attacker.y - target.y) > 2.7 || attacker.ready > s.time) return;
    attacker.ready = s.time + .46;
    target.damage += 16;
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
      controls: fighter ? 'WASD or arrows move · Space jump · E or click strikes' : 'WASD or arrows move · Space jumps · walk into prisms',
      gameInput: true,
      start() {
        const route = { ...palettes[fighter ? 6 : 4], ledges: tiles[fighter ? 'fighter' : 'platform'] };
        return { route, car: actor(fighter ? -4 : 0, 0), rival: actor(4, 0), collected: 0,
          prisms: route.ledges.slice(1, 6).map(([x, y, z]) => ({ ...point(x, y + .8, z), found: false })) };
      },
      update(s, keys, actions) {
        const p = s.car, rival = s.rival;
        const x = axis(keys, 'strafeLeft', 'strafeRight') || axis(keys, 'left', 'right');
        const z = axis(keys, 'down', 'up');
        const blend = p.grounded ? .22 : .092;
        p.vx += (x * 8.8 - p.vx) * blend;
        p.vz += (z * 8.8 - p.vz) * blend;
        if (actions.includes('action') && p.grounded) p.vy = 11.8;
        if (fighter) {
          if (keys.has('interact') || actions.some(action => action.type === 'click')) knock(p, rival, s);
          const aiX = clamp(p.x, -5, 5) - rival.x, aiZ = clamp(p.z, -4, 4) - rival.z;
          rival.vx += (clamp(aiX * 2.6, -5.5, 5.5) - rival.vx) * (rival.grounded ? .15 : .045);
          rival.vz += (clamp(aiZ * 2.6, -5.5, 5.5) - rival.vz) * (rival.grounded ? .15 : .045);
          if (rival.grounded && p.y > rival.y + 1.5 && Math.abs(aiX) < 5) rival.vy = 11;
          knock(rival, p, s);
          land(s.route, rival);
          for (const [entry, spawn] of [[p, -4], [rival, 4]]) if (entry.y < -9) {
            const stocks = entry.lives - 1;
            Object.assign(entry, actor(spawn, 0), { lives: stocks });
            if (!stocks) s.result = entry === p ? 'Match lost' : 'Match won';
          }
        }
        land(s.route, p);
        if (!fighter) {
          if (p.y < -11) Object.assign(p, actor(0, 0));
          for (const item of s.prisms) if (!item.found && Math.abs(item.y - p.y) < 2 && distance(item, p) < 2) {
            item.found = true;
            s.collected++;
          }
          if (p.z > 54 && p.y >= 7.6 && s.collected === s.prisms.length) s.result = 'Observatory reached';
        }
      },
      scene: {
        atmosphere: route => route,
        buildWorld(route, face) {
          for (const [x, y, z, w, d] of route.ledges) {
            cuboid(face, x, y - 1.8, z, w, 1.8, d, route.wall, route.ground);
            cuboid(face, x, y - .045, z, w * .91, .05, d * .91, route.floor);
          }
        },
        view({ car }) {
          return fighter ? camera(point(0, 14, -19), 0, .52, 1.05) :
            camera(point(car.x * .65, Math.max(7.5, car.y + 7.5), car.z - 12), 0, .37, 1);
        },
        buildVehicles(s, face) {
          character(face, s.car, '#8af1dc');
          if (fighter) character(face, s.rival, '#e384ad');
          else for (const p of s.prisms) if (!p.found) cuboid(face, p.x, p.y, p.z, .6, .75, .6, '#fbd88f', '#c38462');
        },
      },
      draw(ctx, s, colors = {}) {
        hud(ctx, colors, fighter ? 'Stocks ' + s.car.lives + '  /  ' + s.rival.lives : 'Prisms ' + s.collected + '/5',
          fighter ? 'You ' + s.car.damage + '% · Rival ' + s.rival.damage + '%' : 'Head for the observatory beyond the last garden');
      },
    });
  }
})();
