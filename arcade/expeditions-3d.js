'use strict';

(() => {
  const { W, H, STEP, register, clamp, axis, label, line } = globalThis.AfterglowArcade;
  const { point, distance, turn, heading, bearing, cuboid, field, room, move, clearShot, camera, character, hud, palettes } = globalThis.AfterglowGame3D;
  const games = [
    { id: 'ember-vault', title: 'Ember Vault', group: 'Shooter', description: 'Keep moving through a sealed arcology. Recover three security seals and clear the sentinel patrol before reaching the lift.', ammo: 18, damage: 40, rate: .28, enemies: 7 },
    { id: 'blue-relay', title: 'Blue Relay', group: 'Shooter', description: 'An energy shield recharges between fights. Disable the relay guardians, then restore two signal towers.', ammo: 12, damage: 34, rate: .38, enemies: 5, shield: true },
    { id: 'quiet-grid', title: 'Quiet Grid', group: 'Shooter', description: 'Clear a short urban training route. Use cover, manage a small magazine, and capture two uplinks to extract.', ammo: 8, damage: 32, rate: .23, enemies: 5, drill: true },
    globalThis.AfterglowLongWatch,
    { id: 'winter-vow', title: 'Winter Vow', group: 'Role-playing', description: 'Accept an oath at the waystone, defeat the ridge warden, and return its sigil. Choose a ward or healing draught before leaving.', damage: 28, rate: .5, enemies: 4, quest: true },
    { id: 'dust-accord', title: 'Dust Accord', group: 'Role-playing', description: 'Choose whether to power the trading post or the clinic. Bring a salvage cell to your chosen faction for a different ending.', ammo: 9, damage: 36, rate: .4, enemies: 4, faction: true },
    { id: 'violet-engine', title: 'Violet Engine', group: 'Role-playing', description: 'Fight from an overhead view, dash between packs, and earn a damage upgrade from dropped shards before challenging the engine keeper.', damage: 27, rate: .37, enemies: 10, arpg: true },
  ];

  function findOpenSpawn(route, enemy, occupied) {
    const clear = (x, z) => !route.walls.some(w => Math.abs(w.x - x) < w.w / 2 + 1.1 &&
      Math.abs(w.z - z) < w.d / 2 + 1.1) && Math.hypot(x, z - 1) >= 9 &&
      occupied.every(other => distance(other, { x, z }) >= 2.2);
    if (clear(enemy.x, enemy.z)) return;
    let best, bestDistance = Infinity;
    for (let z = -6; z <= 78; z += 2) for (let x = -32; x <= 32; x += 2) {
      const gap = (x - enemy.x) ** 2 + (z - enemy.z) ** 2;
      if (gap >= bestDistance || !clear(x, z)) continue;
      best = { x, z };
      bestDistance = gap;
    }
    if (best) Object.assign(enemy, best);
  }

  function create(config, index, seed) {
    const markers = config.quest ? [point(0, 0, 7), point(0, 0, 65)] :
      config.faction ? [point(-7, 0, 8), point(7, 0, 8), point(0, 0, 58)] :
      Array.from({ length: config.shield || config.drill ? 2 : 3 }, (_, i) => point(i === 1 ? 7 : 0, 0, 13 + i * 18));
    const route = room(palettes[index], seed % 17, [...markers, point(0, 0, 74)]);
    route.walls = route.walls.filter(w => route.features.every(p => distance(w, p) > 6));
    const enemies = Array.from({ length: config.enemies }, (_, i) => ({
      ...point((i % 3 - 1) * 5.6, 0, 22 + i * (43 / config.enemies)), hp: i === config.enemies - 1 ? 100 : 55,
      next: 1 + i * .37, hitAt: -9, boss: i === config.enemies - 1,
    }));
    const occupied = [];
    for (const enemy of enemies) { findOpenSpawn(route, enemy, occupied); occupied.push(enemy); }
    return { route, car: { ...point(0, 0, 1), yaw: 0, pitch: 0, s: 0 }, enemies, markers: markers.map(p => ({ ...p, used: false })),
      health: 100, shield: config.shield ? 60 : 0, magazine: config.ammo ?? 0, reserve: (config.ammo ?? 0) * 5,
      cool: 0, reload: 0, noticeUntil: 0, notice: '', nextSkill: 0, damaged: -9, faction: '', oath: '',
      shards: 0, drops: [], cleared: 0, flashUntil: 0, hitUntil: 0 };
  }

  function inform(s, notice) {
    s.notice = notice;
    s.noticeUntil = s.time + 2;
  }

  function interact(config, s, actions) {
    const p = s.car;
    if (!actions.includes('interact') && !actions.includes('skill')) return;
    const index = s.markers.findIndex(node => distance(node, p) < 4.5);
    const node = s.markers[index];
    if (!node || node.used) return;
    if (config.quest) {
      if (!index && !s.oath) {
        s.oath = actions.includes('skill') ? 'Ward' : 'Draught';
        if (s.oath === 'Ward') s.shield = 40;
        inform(s, s.oath + ' taken. Find the warden north of the waystone.');
      } else if (!index && s.enemies.at(-1).hp <= 0) s.result = 'Oath fulfilled · ' + s.oath;
      else if (index) inform(s, 'Bring the warden sigil back to the first waystone');
      return;
    }
    if (config.faction && index < 2) {
      s.faction = index ? 'Clinic' : 'Trading Post';
      inform(s, s.faction + ' selected. Recover the cell to the north.');
      if (s.markers[2].used) s.result = 'Power restored · ' + s.faction;
      return;
    }
    if (!actions.includes('interact')) return;
    node.used = true;
    if (config.faction && index === 2) inform(s, 'Cell recovered. Return to a faction beacon.');
    else inform(s, 'Station secured');
  }

  function update(config, s, keys, actions, aim) {
    const p = s.car;
    const advance = axis(keys, 'down', 'up');
    const strafe = axis(keys, 'strafeLeft', 'strafeRight');
    if (config.arpg) {
      const sideways = strafe || axis(keys, 'left', 'right');
      move(s.route, p, sideways * 15 * STEP, advance * 15 * STEP);
      if (sideways || advance) p.yaw = Math.atan2(sideways, advance);
    } else {
      p.yaw += axis(keys, 'left', 'right') * STEP * 2.25 + (aim?.lookX ?? 0) * .007;
      p.pitch = clamp(p.pitch + (aim?.lookY ?? 0) * .005, -.65, .65);
      const pace = keys.has('sprint') ? 20 : config.id === 'ember-vault' ? 18 : 13;
      const next = bearing(p, p.yaw, advance * pace * STEP, strafe * pace * STEP);
      move(s.route, p, next.x - p.x, next.z - p.z);
    }
    interact(config, s, actions);
    if (!s.oath && config.quest && actions.includes('skill') && p.z > 11) inform(s, 'Choose an oath at the first waystone');
    if (actions.includes('skill') && s.time >= s.nextSkill) {
      if (config.arpg) {
        const dash = bearing(p, p.yaw, 7);
        for (let i = 0; i < 5; i++) move(s.route, p, (dash.x - p.x) * .24, (dash.z - p.z) * .24);
        s.nextSkill = s.time + 2.5;
      } else if (config.quest && s.oath === 'Draught' && p.z > 12 && s.health < 85) {
        s.health = Math.min(100, s.health + 35);
        s.nextSkill = s.time + 12;
      }
    }
    if (s.reload && s.reload <= s.time) {
      const amount = Math.min(config.ammo - s.magazine, s.reserve);
      s.magazine += amount;
      s.reserve -= amount;
      s.reload = 0;
    }
    if (config.ammo && actions.includes('reload') && s.reserve && s.magazine < config.ammo && !s.reload) s.reload = s.time + .86;
    const striking = keys.has('action') || actions.some(action => action.type === 'click');
    if (striking && s.cool <= s.time && !s.reload) {
      if (!config.ammo || s.magazine) {
        if (config.ammo) s.magazine--;
        s.cool = s.time + config.rate;
        s.flashUntil = s.time + .12;
        let target, closest = config.arpg ? 7 : config.quest ? 4.5 : 46;
        for (const enemy of s.enemies) {
          const gap = distance(p, enemy);
          if (enemy.hp <= 0 || gap > closest || !clearShot(s.route, p, enemy)) continue;
          if (!config.arpg && Math.abs(turn(heading(p, enemy) - p.yaw)) > (config.quest ? 1.25 : .07 + 1 / (gap + 2))) continue;
          if (!config.arpg && !config.quest && Math.abs(p.pitch + Math.atan2(-.35, gap)) > .13 + .65 / (gap + 1)) continue;
          target = enemy;
          closest = gap;
        }
        if (target) {
          target.hp -= config.damage + (config.arpg ? Math.floor(s.shards / 3) * 11 : 0);
          target.hitAt = s.time;
          s.hitUntil = s.time + .16;
          if (target.hp <= 0) {
            s.cleared++;
            if (config.arpg) s.drops.push({ ...target });
            if (config.id === 'ember-vault') s.reserve += 2;
          }
        }
      } else if (s.reserve) s.reload = s.time + .86;
    }
    if (config.shield && s.time - s.damaged > 3.2) s.shield = Math.min(60, s.shield + STEP * 21);
    for (const enemy of s.enemies) {
      if (enemy.hp <= 0) continue;
      const gap = distance(p, enemy);
      if (gap > 24) continue;
      const ranged = config.shield || config.drill || config.faction;
      const range = ranged ? (config.drill ? 17 : 12) : 2.5;
      if (gap > range * .8) {
        const advance = (enemy.boss ? 4.5 : 3.4) * STEP / Math.max(1, gap);
        move(s.route, enemy, (p.x - enemy.x) * advance, (p.z - enemy.z) * advance);
      }
      if (gap < range && s.time >= enemy.next && clearShot(s.route, enemy, p)) {
        enemy.next = s.time + (ranged ? 1.4 : .95);
        s.damaged = s.time;
        const hit = enemy.boss ? 9 : 5;
        s.health -= Math.max(0, hit - s.shield);
        s.shield = Math.max(0, s.shield - hit);
      }
    }
    s.drops = s.drops.filter(drop => {
      if (distance(p, drop) > 3.3) return true;
      s.shards++;
      s.health = Math.min(100, s.health + 10);
      if (s.shards % 3 === 0) inform(s, 'Damage upgraded');
      return false;
    });
    if (config.arpg && s.cleared === s.enemies.length) s.result = 'Engine silenced · ' + s.shards + ' shards';
    if (!config.arpg && !config.quest && !config.faction && distance(p, s.route.features.at(-1)) < 4.5) {
      const ready = s.markers.every(marker => marker.used) && s.cleared === s.enemies.length;
      if (ready) s.result = 'Sector secured';
      else inform(s, 'Secure the remaining objectives');
    }
    if (s.health <= 0) s.result = 'Run ended · Restart to retry';
  }

  function scene(config) {
    return {
      atmosphere: route => route,
      buildWorld: field,
      view({ car }) {
        if (config.arpg) return camera(point(car.x, 19, car.z - 13), 0, .88, 1.05);
        return camera(point(car.x, 1.65, car.z), car.yaw, car.pitch);
      },
      buildVehicles(s, face) {
        if (config.arpg) character(face, s.car, '#8af1dc');
        else {
          const p = bearing(s.car, s.car.yaw, 1.4, .52);
          cuboid(face, p.x, 1.17 - s.car.pitch * 1.4, p.z, .32, .25, .33,
            s.flashUntil > s.time ? '#f7b271' : '#6e7b89', '#333943');
        }
        for (const enemy of s.enemies) if (enemy.hp > 0) {
          const hit = s.time - enemy.hitAt < .12;
          character(face, enemy, hit ? '#fff0bd' : enemy.boss ? '#f4b072' : '#d8778f', '#4f394a');
        }
        for (const drop of s.drops) cuboid(face, drop.x, .15, drop.z, .6, .7, .6, '#fbd88f');
        for (const node of s.markers) if (!node.used) cuboid(face, node.x, 3.5, node.z, .8, .8, .8, '#8af1dc');
      },
    };
  }

  for (const [index, config] of games.entries()) {
    if (config === globalThis.AfterglowLongWatch) {
      register(config);
      continue;
    }
    register({
      ...config, gameInput: true, mouseLook: !config.arpg, scene: scene(config),
      controls: config.arpg ? 'WASD move · Space / click attacks · Q dash · walk over shards' :
        'WASD move · ← → or right-drag aims · Space / left click attacks · E interact' +
          (config.ammo ? ' · R reload · Shift sprint' : ' · Q ward choice / draught'),
      start: seed => create(config, index, seed),
      update: (state, keys, actions, aim) => update(config, state, keys, actions, aim),
      draw(ctx, s, colors = {}) {
        const items = s.markers.filter(marker => marker.used).length;
        const detail = config.quest ? (s.oath ? s.oath + ' · ' + (s.enemies.at(-1).hp > 0 ? 'Find the warden' : 'Return to the waystone') : 'At the waystone, E chooses draught · Q chooses ward') :
          config.faction ? (s.faction || 'Choose a faction beacon') + (s.markers[2].used ? ' · Cell recovered' : ' · Find the salvage cell') :
          config.arpg ? 'Shards ' + s.shards + ' · Foes ' + (s.enemies.length - s.cleared) :
          'Stations ' + items + '/' + s.markers.length + ' · Foes ' + (s.enemies.length - s.cleared);
        hud(ctx, colors, 'Health ' + Math.max(0, Math.ceil(s.health)) + (config.shield || s.shield ? '  ·  Shield ' + Math.ceil(s.shield) : ''), detail);
        if (!config.arpg) {
          const reticle = s.hitUntil > s.time ? '#ffd596' : '#e1f0e4';
          line(ctx, reticle, 1, [[W / 2 - 6, 168], [W / 2 + 6, 168]]);
          line(ctx, reticle, 1, [[W / 2, 162], [W / 2, 174]]);
        }
        if (config.ammo) label(ctx, s.reload ? 'Reloading' : s.magazine + ' / ' + s.reserve, W - 18, H - 19, 17, '#f7efd8', 'right');
        if (s.noticeUntil > s.time) label(ctx, s.notice, W / 2, 91, 16, '#ffd596', 'center');
      },
    });
  }
})();
