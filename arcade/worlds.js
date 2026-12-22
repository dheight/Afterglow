'use strict';

(() => {
  const { W, H, STEP, register, clamp, distance, random, box, dot, line, label } = globalThis.AfterglowArcade;
  const cols = 14, rows = 8, size = 36, left = 68, top = 46;
  const directions = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const at = (map, x, y) => map[y]?.[x] ?? '#';
  const position = (x, y) => ({ x, y });
  const cell = (p) => [left + (p.x + .5) * size, top + (p.y + .5) * size];
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const adjacent = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

  function find(map, symbol) {
    return map.flatMap((row, y) => Array.from(row, (value, x) => value === symbol ? position(x, y) : null).filter(Boolean));
  }

  function board(ctx, map, colors) {
    box(ctx, '#101b2a', 0, 0, W, H);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const tile = at(map, x, y);
        box(ctx, colors[tile] ?? colors['.'], left + x * size, top + y * size, size - 1, size - 1);
      }
    }
  }

  function piece(ctx, point, color, mark) {
    const [x, y] = cell(point);
    dot(ctx, '#101b2a', x, y, 14);
    dot(ctx, color, x, y, 12);
    label(ctx, mark, x, y + 4.5, 12, '#142235', 'center');
  }

  function targetFromClick(command) {
    return position(Math.floor((command.x - left) / size), Math.floor((command.y - top) / size));
  }

  function travel(actor, direction) {
    return position(actor.x + direction[0], actor.y + direction[1]);
  }

  const explorations = [
    {
      id: 'adventure', title: 'Beacon of Alder Isle', description: 'Find the brass key, unlock the ruins, and relight the beacon.',
      map: [
        '##############',
        '#P..#...~..#B#',
        '#.#.#.#.~.##D#',
        '#.#...#......#',
        '#.###.#####.##',
        '#...~.......##',
        '#K..~.####...#',
        '##############',
      ],
      colors: { '.': '#294a42', '#': '#1b3033', '~': '#25586e', D: '#875c3e' },
    },
    {
      id: 'rpg', title: 'Ashglass Vault', description: 'Fight by walking into enemies. Level up, find a potion, and defeat the vault guardian.',
      map: [
        '##############',
        '#P...#......B#',
        '#.E..#...###.#',
        '#.#.....E#...#',
        '#.##.###.#.#.#',
        '#....#H..#E..#',
        '#..E.........#',
        '##############',
      ],
      colors: { '.': '#3e3c51', '#': '#242b3c' },
    },
    {
      id: 'puzzle', title: 'Freight Relay', description: 'Push both crates onto the yellow loading pads. Restart to recover a stuck crate.',
      map: [
        '##############',
        '#............#',
        '#.P.C.....G..#',
        '#....##......#',
        '#............#',
        '#...C....G...#',
        '#............#',
        '##############',
      ],
      colors: { '.': '#31495b', '#': '#202c3d', G: '#a38449' },
    },
  ];

  function explore(config, s, actions) {
    for (const action of actions) {
      if (action === 'action' && s.potion && s.hp < s.maxHp) {
        s.potion = false;
        s.hp = Math.min(s.maxHp, s.hp + 5);
        s.message = 'Potion used';
        continue;
      }
      const direction = directions[action];
      if (!direction) continue;
      const next = travel(s.player, direction);
      const tile = at(config.map, next.x, next.y);
      if ('#~'.includes(tile)) continue;
      if (tile === 'D' && !s.key) {
        s.message = 'A brass key fits this lock';
        continue;
      }
      const crate = s.crates.find((p) => same(p, next));
      if (crate) {
        const destination = travel(crate, direction);
        if (at(config.map, destination.x, destination.y) === '#' || s.crates.some(p => same(p, destination))) continue;
        Object.assign(crate, destination);
      }
      const enemy = s.enemies.find((p) => p.hp > 0 && same(p, next));
      if (enemy) {
        enemy.hp -= s.level + 1;
        if (enemy.hp <= 0) {
          s.xp += enemy.boss ? 3 : 1;
          if (s.xp % 2 === 0) {
            s.level++;
            s.maxHp += 2;
            s.hp = s.maxHp;
          }
          s.message = enemy.boss ? 'The guardian falls' : 'Enemy defeated';
          if (enemy.boss) s.result = 'Vault cleared · Level ' + s.level;
        } else {
          s.hp -= enemy.boss ? 3 : 1;
          s.message = enemy.boss ? 'The guardian strikes back' : 'Enemy trades blows';
          if (s.hp <= 0) s.result = 'You fell in the vault';
        }
      } else {
        s.player = next;
        if (tile === 'K') { s.key = true; s.message = 'Brass key found'; }
        if (tile === 'H' && !s.foundPotion) { s.potion = s.foundPotion = true; s.message = 'Potion found'; }
        if (tile === 'B' && config.id === 'adventure') s.result = 'Beacon restored';
        if (s.crates.length && s.crates.every(p => at(config.map, p.x, p.y) === 'G')) s.result = 'Cargo loaded';
      }
      s.turn++;
      if (s.result) break;
    }
  }

  for (const config of explorations) {
    register({
      ...config, group: 'Worlds',
      controls: config.id === 'rpg' ? 'Arrows move or attack · Space drinks a potion' : 'Arrows move',
      start: () => ({
        player: find(config.map, 'P')[0], crates: find(config.map, 'C'), key: false, foundPotion: false, potion: false,
        enemies: config.id === 'rpg' ? [...find(config.map, 'E').map(p => ({ ...p, hp: 4 })), ...find(config.map, 'B').map(p => ({ ...p, hp: 15, boss: true }))] : [],
        hp: 12, maxHp: 12, level: 1, xp: 0, turn: 0, message: '',
      }),
      update: (s, _keys, actions) => explore(config, s, actions),
      draw(ctx, s) {
        board(ctx, config.map, config.colors);
        if (config.id === 'adventure') {
          if (!s.key) piece(ctx, find(config.map, 'K')[0], '#ffe283', 'K');
          piece(ctx, find(config.map, 'B')[0], '#ffcb83', 'B');
        }
        if (config.id === 'rpg' && !s.foundPotion) piece(ctx, find(config.map, 'H')[0], '#a4f599', '+');
        for (const p of s.crates) piece(ctx, p, '#edbc8a', 'C');
        for (const enemy of s.enemies) if (enemy.hp > 0) piece(ctx, enemy, '#ff987e', enemy.boss ? 'B' : '!');
        piece(ctx, s.player, '#8debe3', '◆');
        label(ctx, config.id === 'rpg' ? 'HP ' + s.hp + '/' + s.maxHp + '  ·  Level ' + s.level + '  ·  Potion ' + Number(s.potion) : 'Moves ' + s.turn, left, 30);
        if (s.message) label(ctx, s.message, W - left, 30, 15, '#ffdfa7', 'right');
      },
    });
  }

  const tacticsMap = [
    '..............',
    '..........#...',
    '..P..##...E...',
    '.....#.....#..',
    '..P..#..G.....',
    '.......#..E...',
    '..P....#......',
    '..............',
  ];

  function scoutRoute(foe, allies, foes) {
    const key = ({ x, y }) => y * cols + x;
    const open = [{ tile: foe, first: null }];
    const blocked = new Set([...allies, ...foes].filter(p => p.hp > 0).map(key));
    for (const { tile, first } of open) {
      if (first && allies.some(p => adjacent(tile, p))) return first;
      for (const direction of Object.values(directions)) {
        const next = travel(tile, direction);
        if (at(tacticsMap, next.x, next.y) === '#' || blocked.has(key(next))) continue;
        blocked.add(key(next));
        open.push({ tile: next, first: first ?? next });
      }
    }
    return null;
  }

  register({
    id: 'tactics', title: 'Relay Command', group: 'Worlds',
    description: 'Turn-based strategy. Lead three scouts to capture the relay or clear the enemy force.',
    controls: 'Click a scout, then an adjacent tile or enemy · Space waits',
    start: () => ({
      allies: find(tacticsMap, 'P').map(p => ({ ...p, hp: 4 })),
      foes: find(tacticsMap, 'E').map(p => ({ ...p, hp: 4 })),
      selected: 0, turn: 1, hold: 0, relay: find(tacticsMap, 'G')[0],
    }),
    update(s, _keys, actions) {
      for (const command of actions) {
        const selected = s.allies[s.selected];
        if (command.type === 'click') {
          const tile = targetFromClick(command);
          const ally = s.allies.findIndex(p => p.hp > 0 && same(p, tile));
          if (ally >= 0) { s.selected = ally; continue; }
          if (!selected?.hp || !adjacent(tile, selected) || at(tacticsMap, tile.x, tile.y) === '#') continue;
          const foe = s.foes.find(p => p.hp > 0 && same(p, tile));
          if (foe) foe.hp = Math.max(0, foe.hp - 2);
          else Object.assign(selected, tile);
        } else if (command !== 'action') continue;
        for (const foe of s.foes.filter(p => p.hp > 0)) {
          const living = s.allies.filter(p => p.hp > 0);
          if (!living.length) break;
          const enemy = living.find(p => adjacent(foe, p));
          if (enemy) { enemy.hp--; continue; }
          const next = scoutRoute(foe, living, s.foes);
          if (next) Object.assign(foe, next);
        }
        s.turn++;
        s.hold = s.allies.some(p => p.hp > 0 && same(p, s.relay)) ? s.hold + 1 : 0;
        if (!s.allies.some(p => p.hp > 0)) s.result = 'Patrol defeated';
        else if (!s.foes.some(p => p.hp > 0) || s.hold >= 3) s.result = 'Relay secured';
        if (!s.allies[s.selected]?.hp) s.selected = s.allies.findIndex(p => p.hp > 0);
        if (s.result) break;
      }
    },
    draw(ctx, s) {
      board(ctx, tacticsMap, { '.': '#2e4655', '#': '#192b38', G: '#947d51' });
      if (s.allies[s.selected]?.hp) dot(ctx, '#fff4c1', ...cell(s.allies[s.selected]), 17);
      for (const p of s.allies) if (p.hp > 0) piece(ctx, p, '#96eee3', p.hp);
      for (const p of s.foes) if (p.hp > 0) piece(ctx, p, '#ff9a88', p.hp);
      label(ctx, 'Turn ' + s.turn, left, 30);
      label(ctx, 'Hold relay ' + s.hold + '/3 turns', W - left, 30, 16, '#ffdc9d', 'right');
    },
  });

  const route = [
    ...Array.from({ length: 5 }, (_, x) => position(x, 2)),
    position(4, 3), position(4, 4), position(4, 5),
    ...Array.from({ length: 5 }, (_, x) => position(x + 5, 5)),
    position(9, 4), position(9, 3), position(9, 2),
    ...Array.from({ length: 4 }, (_, x) => position(x + 10, 2)),
  ];
  const towerMap = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => route.some(p => p.x === x && p.y === y) ? '=' : '.').join(''));

  register({
    id: 'defense', title: 'Switchback Defense', group: 'Worlds',
    description: 'Protect the depot through four waves. Towers cost 20 and upgrades cost 15.',
    controls: 'Click grass to build · Click a tower to upgrade · Space starts a wave',
    start: () => ({ gold: 65, hp: 8, wave: 0, queue: 0, spawn: 0, towers: [], enemies: [], message: 'Build, then press Space' }),
    update(s, _keys, actions) {
      for (const command of actions) {
        if (command === 'action' && !s.queue && !s.enemies.length && s.wave < 4) {
          s.queue = 5 + ++s.wave * 2;
          s.spawn = s.time;
          s.message = '';
        }
        if (command.type !== 'click') continue;
        const tile = targetFromClick(command);
        if (at(towerMap, tile.x, tile.y) !== '.') continue;
        const existing = s.towers.find(p => same(p, tile));
        if (existing?.level === 2) continue;
        const price = existing ? 15 : 20;
        if (s.gold < price) { s.message = 'Need ' + price + ' credits'; continue; }
        s.gold -= price;
        s.message = existing ? 'Tower upgraded' : 'Tower built';
        if (existing) existing.level++;
        else s.towers.push({ ...tile, level: 1, ready: 0, beam: null });
      }
      if (s.queue && s.spawn <= s.time) {
        s.queue--;
        s.spawn = s.time + .56;
        s.enemies.push({ progress: 0, hp: 2 + s.wave, ...route[0] });
      }
      for (const enemy of s.enemies) {
        enemy.progress += STEP * (1.46 + .16 * s.wave);
        const index = Math.floor(enemy.progress);
        if (index >= route.length - 1) { enemy.escaped = true; s.hp--; continue; }
        const fraction = enemy.progress - index;
        enemy.x = route[index].x + (route[index + 1].x - route[index].x) * fraction;
        enemy.y = route[index].y + (route[index + 1].y - route[index].y) * fraction;
      }
      for (const tower of s.towers) {
        if (tower.ready > s.time) continue;
        const target = s.enemies.find(enemy => !enemy.escaped && enemy.hp > 0 && distance(enemy, tower) <= 2.5 + .35 * tower.level);
        if (!target) continue;
        target.hp -= tower.level;
        tower.ready = s.time + .47;
        tower.beam = { x: target.x, y: target.y };
        if (target.hp <= 0) s.gold += 5;
      }
      s.enemies = s.enemies.filter(enemy => !enemy.escaped && enemy.hp > 0);
      if (s.hp <= 0) s.result = 'Depot lost on wave ' + s.wave;
      else if (s.wave === 4 && !s.queue && !s.enemies.length) s.result = 'Depot held · ' + s.hp + ' integrity';
    },
    draw(ctx, s) {
      board(ctx, towerMap, { '.': '#294d44', '=': '#7a624b' });
      for (const tower of s.towers) {
        if (tower.beam && tower.ready - s.time > .34) line(ctx, '#e5f498', 3, [cell(tower), cell(tower.beam)]);
        piece(ctx, tower, '#a4ede0', tower.level);
      }
      for (const enemy of s.enemies) piece(ctx, enemy, '#ff987f', enemy.hp);
      label(ctx, 'Wave ' + s.wave + '/4  ·  Depot ' + Math.max(0, s.hp) + '  ·  Credits ' + s.gold, left, 30);
      label(ctx, s.message || (!s.queue && !s.enemies.length ? 'Press Space for the next wave' : ''), W - left, 350, 14, '#ffe1a7', 'right');
    },
  });

  register({
    id: 'survival', title: 'Ion Garden', group: 'Worlds',
    description: 'Survive 45 seconds and gather 12 energy cells. A pulse clears nearby drones.',
    controls: 'Arrows move · Space pulses when charged',
    start: () => ({ player: position(320, 180), charge: 1, hp: 3, pickups: 0, next: 0, drones: [], cells: [], invincible: 0 }),
    update(s, keys, actions) {
      const player = s.player;
      for (const key of keys) {
        const direction = directions[key];
        if (!direction) continue;
        player.x = clamp(player.x + direction[0] * 168 * STEP, 12, W - 12);
        player.y = clamp(player.y + direction[1] * 168 * STEP, 44, H - 12);
      }
      if (s.time >= s.next) {
        s.next = s.time + Math.max(.33, 1.1 - s.time / 70);
        s.drones.push(position(random(s) < .5 ? 0 : W, 45 + random(s) * 300));
        if (s.cells.length < 5) s.cells.push(position(25 + random(s) * 590, 60 + random(s) * 270));
      }
      if (actions.includes('action') && s.charge >= 1) {
        s.charge = 0;
        s.drones = s.drones.filter(drone => distance(player, drone) > 103);
      }
      s.charge = Math.min(1, s.charge + STEP / 5);
      for (const drone of s.drones) {
        const scale = STEP * (56 + s.time * .73) / Math.max(1, distance(drone, player));
        drone.x += (player.x - drone.x) * scale;
        drone.y += (player.y - drone.y) * scale;
      }
      if (s.invincible <= s.time && s.drones.some(drone => distance(drone, player) < 19)) {
        s.hp--;
        s.invincible = s.time + 1.4;
      }
      s.cells = s.cells.filter(point => {
        if (distance(player, point) > 21) return true;
        s.pickups++;
        return false;
      });
      if (!s.hp) s.result = 'Suit depleted · ' + s.pickups + ' cells';
      else if (s.time >= 45) s.result = (s.pickups >= 12 ? 'Extraction successful' : 'Cell quota missed') + ' · ' + s.pickups + ' cells';
    },
    draw(ctx, s) {
      box(ctx, '#182538', 0, 0, W, H);
      for (let x = 20; x < W; x += 30) {
        for (let y = 55; y < H; y += 30) dot(ctx, '#394858', x, y, 1);
      }
      for (const point of s.cells) dot(ctx, '#ffe68f', point.x, point.y, 6);
      for (const drone of s.drones) dot(ctx, '#ff8e9a', drone.x, drone.y, 9);
      if (s.charge < .13) {
        ctx.strokeStyle = '#9aeef8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.player.x, s.player.y, 15 + s.charge / .13 * 100, 0, Math.PI * 2);
        ctx.stroke();
      }
      dot(ctx, s.invincible > s.time ? '#ffffff' : '#9aeef8', s.player.x, s.player.y, 11);
      label(ctx, 'Suit ' + s.hp + '  ·  Cells ' + s.pickups + '/12', 16, 29);
      label(ctx, Math.max(0, 45 - s.time).toFixed(1) + ' s', W - 16, 29, 16, '#ffffff', 'right');
      box(ctx, '#36546b', 249, 19, 142, 7);
      box(ctx, '#9aeef8', 249, 19, 142 * s.charge, 7);
    },
  });
})();
