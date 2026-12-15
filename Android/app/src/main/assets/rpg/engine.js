'use strict';

// Deterministic, renderer-independent first slice for Afterglow: Descend.
(() => {
  const WIDTH = 40;
  const HEIGHT = 24;
  const MAX_PLAYER_LEVEL = 30;
  const DIRECTIONS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);

  function createRng(seed) {
    let state = (Number(seed) >>> 0) || 0x6d2b79f5;
    return {
      next() { state = (state + 0x6d2b79f5) >>> 0; let value = state; value = Math.imul(value ^ (value >>> 15), value | 1); value ^= value + Math.imul(value ^ (value >>> 7), value | 61); return ((value ^ (value >>> 14)) >>> 0) / 4294967296; },
      int(min, max) { return min + Math.floor(this.next() * (max - min + 1)); },
      getState() { return state; },
    };
  }

  function generateMap(seed) {
    const rng = createRng(seed);
    const cells = Array.from({ length: HEIGHT }, () => Array(WIDTH).fill('#'));
    const rooms = [];
    let shortcutGate = null;
    for (let attempt = 0; attempt < 80 && rooms.length < 7; attempt += 1) {
      const room = { x: rng.int(2, WIDTH - 10), y: rng.int(2, HEIGHT - 8), w: rng.int(5, 8), h: rng.int(4, 6) };
      if (rooms.some((other) => room.x <= other.x + other.w + 1 && room.x + room.w + 1 >= other.x && room.y <= other.y + other.h + 1 && room.y + room.h + 1 >= other.y)) continue;
      rooms.push(room);
      for (let y = room.y; y < room.y + room.h; y += 1) for (let x = room.x; x < room.x + room.w; x += 1) cells[y][x] = '.';
    }
    // Link the rooms into a main route, then add cross-connections so the floor
    // has loops and alternate approaches instead of one corridor-shaped path.
    for (let i = 1; i < rooms.length; i += 1) {
      const a = rooms[i - 1], b = rooms[i];
      let x = Math.floor(a.x + a.w / 2), y = Math.floor(a.y + a.h / 2);
      const tx = Math.floor(b.x + b.w / 2), ty = Math.floor(b.y + b.h / 2);
      while (x !== tx) { cells[y][x] = '.'; x += Math.sign(tx - x); }
      while (y !== ty) { cells[y][x] = '.'; y += Math.sign(ty - y); }
      cells[y][x] = '.';
    }
    const carveLink = (a, b, horizontalFirst, gated = false) => {
      let x = Math.floor(a.x + a.w / 2), y = Math.floor(a.y + a.h / 2);
      const tx = Math.floor(b.x + b.w / 2), ty = Math.floor(b.y + b.h / 2), path = [];
      const mark = () => { if (cells[y][x] === '#') path.push({ x, y }); cells[y][x] = '.'; };
      const carveX = () => { while (x !== tx) { mark(); x += Math.sign(tx - x); } };
      const carveY = () => { while (y !== ty) { mark(); y += Math.sign(ty - y); } };
      if (horizontalFirst) { carveX(); carveY(); } else { carveY(); carveX(); }
      mark();
      if (gated && path.length > 6) {
        const gate = path[Math.floor(path.length * .55)];
        cells[gate.y][gate.x] = '#'; return gate;
      }
      return null;
    };
    if (rooms.length >= 4) {
      const first = rng.int(0, rooms.length - 3), second = rng.int(first + 2, rooms.length - 1);
      carveLink(rooms[first], rooms[second], rng.int(0, 1) === 0);
    }
    if (rooms.length >= 6 && rng.int(0, 1)) {
      shortcutGate = carveLink(rooms[0], rooms[rooms.length - 2], rng.int(0, 1) === 0, true);
    }
    if (rooms.length < 2) {
      // Bounded fallback: a small guaranteed route if the random layout is unusually unlucky.
      const fallback = [{ x: 3, y: 7, w: 7, h: 5 }, { x: 28, y: 12, w: 7, h: 5 }];
      rooms.splice(0, rooms.length, ...fallback);
      for (const room of fallback) for (let y = room.y; y < room.y + room.h; y += 1) for (let x = room.x; x < room.x + room.w; x += 1) cells[y][x] = '.';
      let x = 6, y = 9;
      while (x !== 31) { cells[y][x] = '.'; x += Math.sign(31 - x); }
      while (y !== 14) { cells[y][x] = '.'; y += Math.sign(14 - y); }
      cells[y][x] = '.';
    }
    const center = (room) => ({ x: Math.floor(room.x + room.w / 2), y: Math.floor(room.y + room.h / 2) });
    const start = center(rooms[0]), exit = center(rooms[rooms.length - 1]);
    cells[exit.y][exit.x] = '>';
    return { width: WIDTH, height: HEIGHT, cells, start, exit, rooms, ...(shortcutGate ? { shortcutGate } : {}) };
  }
  function dressDungeonRooms(map, floorNumber, occupied) {
    const roomStyles = [
      { theme: 'archive', palette: ['#252f35', '#29353b', '#222c32'], props: ['bookshelf', 'tableMug', 'rug', 'chandelier'] },
      { theme: 'barracks', palette: ['#332f2b', '#39332e', '#2f2c28'], props: ['bed', 'weaponrack', 'chest', 'lantern'] },
      { theme: 'crypt', palette: ['#343136', '#3a353b', '#302d33'], props: ['sarcophagus', 'candle', 'bones', 'rug'] },
      { theme: 'sanctum', palette: ['#30383a', '#363f40', '#2c3436'], props: ['altar', 'candle', 'rug', 'chandelier'] },
      { theme: 'storehouse', palette: ['#373329', '#3d382e', '#332f27'], props: ['crate', 'tableMug', 'lantern', 'rug'] },
      { theme: 'observatory', palette: ['#2c3440', '#323b48', '#28303b'], props: ['chandelier', 'tableMug', 'altar', 'rug'] },
      { theme: 'throne', palette: ['#3d3032', '#443538', '#392c2e'], props: ['throne', 'rug', 'brazier', 'chandelier'] },
    ];
    const blocked = new Set(occupied), decorations = [];
    const rooms = (map.rooms ?? []).map((room, index) => {
      const style = roomStyles[(index + floorNumber - 1) % roomStyles.length];
      const cells = [];
      for (let y = room.y + 1; y < room.y + room.h - 1; y += 1) for (let x = room.x + 1; x < room.x + room.w - 1; x += 1) {
        const key = `${x},${y}`;
        if (map.cells[y]?.[x] === '.' && !blocked.has(key) && !(x === map.start.x && y === map.start.y) && !(x === map.exit.x && y === map.exit.y)) cells.push({ x, y, key });
      }
      cells.sort((a, b) => ((a.x * 17 + a.y * 31 + index * 13) % 37) - ((b.x * 17 + b.y * 31 + index * 13) % 37));
      const chosen = cells.slice(0, Math.min(4, Math.max(2, Math.floor(cells.length * .55))));
      for (const [propIndex, point] of chosen.entries()) {
        const kind = style.props[propIndex % style.props.length];
        decorations.push({ kind, x: point.x, y: point.y }); blocked.add(point.key);
      }
      return { ...room, theme: style.theme, palette: style.palette };
    });
    return { rooms, decorations };
  }

  const content = () => window.AfterglowRpgContent;
  const floorSeed = (seed, floor) => (seed + Math.imul(floor, 0x9e3779b9)) >>> 0;
  function placeEnemy(map, rng, id, type, occupied) {
    for (let attempt = 0; attempt < map.width * map.height; attempt += 1) {
      const x = rng.int(1, map.width - 2), y = rng.int(1, map.height - 2);
      if (map.cells[y][x] === '.' && !occupied.has(`${x},${y}`) && Math.abs(x - map.start.x) + Math.abs(y - map.start.y) >= 8 && Math.abs(x - map.exit.x) + Math.abs(y - map.exit.y) >= 2) {
        const definition = content().enemies[type];
        occupied.add(`${x},${y}`);
        const hp = Math.ceil(definition.hp * 1.3);
        return { id, type, x, y, hp, maxHp: hp, intent: 'idle', alerted: false };
      }
    }
    return null;
  }
  function placeHiddenCache(map, rng, features, items, floorNumber) {
    const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]], candidates = [];
    for (let y = 2; y < map.height - 2; y += 1) for (let x = 2; x < map.width - 2; x += 1) {
      if (map.cells[y][x] !== '.') continue;
      for (const [dx, dy] of directions) {
        const door = { x: x + dx, y: y + dy }, px = -dy, py = dx;
        const room = [[2, 0], [2, 1], [3, 0], [3, 1]].map(([depth, side]) => ({ x: door.x + dx * depth + px * side, y: door.y + dy * depth + py * side }));
        if (Math.abs(x - map.start.x) + Math.abs(y - map.start.y) < 6 || Math.abs(x - map.exit.x) + Math.abs(y - map.exit.y) < 4) continue;
        if (map.cells[door.y]?.[door.x] !== '#' || features.some((feature) => feature.x === door.x && feature.y === door.y) || room.some((point) => map.cells[point.y]?.[point.x] !== '#')) continue;
        const roomKeys = new Set(room.map((point) => `${point.x},${point.y}`));
        const sealed = room.every((point) => directions.every(([sx, sy]) => {
          const nx = point.x + sx, ny = point.y + sy, key = `${nx},${ny}`;
          return key === `${door.x},${door.y}` || roomKeys.has(key) || map.cells[ny]?.[nx] === '#';
        }));
        if (!sealed) continue;
        candidates.push({ x: door.x, y: door.y, room });
      }
    }
    if (!candidates.length) return;
    const cache = candidates[rng.int(0, candidates.length - 1)];
    for (const point of cache.room) map.cells[point.y][point.x] = '.';
    const reward = floorNumber === 1 ? 'chain-shirt' : floorNumber === 2 ? 'frost-ring' : 'band-of-mending';
    features.push({ id: `hidden-cache-${floorNumber}`, x: cache.x, y: cache.y, glyph: '', secretDoor: true, opened: false, secretRoom: cache.room, cacheItemId: reward });
    const treasure = cache.room[0];
    items.push({ id: `hidden-cache-loot-${floorNumber}`, x: treasure.x, y: treasure.y, definitionId: reward, quantity: 1, hidden: true });
  }
  function createFloor(seed, floorNumber, rng, chapter = null) {
    const chapterIndex = chapter ? content().campaign.chapters.findIndex((entry) => entry.id === chapter.id) + 1 : 0;
    const chapterSeed = (seed + Math.imul(chapterIndex, 0x6d2b79f5)) >>> 0;
    const map = generateMap(floorSeed(chapterSeed, floorNumber));
    const occupied = new Set([`${map.start.x},${map.start.y}`, `${map.exit.x},${map.exit.y}`]);
    const enemies = [];
    const types = floorNumber === 1 ? ['rat', 'skeleton', 'slime', 'rat', 'skeleton'] :
      floorNumber === 2 ? ['archer', 'mage', 'skeleton', 'slime', 'archer'] : ['guardian', 'guardian', 'mage', 'archer', 'guardian'];
    const count = floorNumber === 3 ? 4 : 5;
    const regionIndex = chapter ? content().campaign.regions.findIndex((region) => region.id === chapter.region) : -1;
    const enemyThemes = [
      { rat: 'Cinder crawler', skeleton: 'Ashbound sentinel', slime: 'Ember ooze', archer: 'Ashen outrider', mage: 'Cinder adept', guardian: 'Archive guardian' },
      { rat: 'Echoing scavenger', skeleton: 'Dunamantic thrall', slime: 'Unstable mote', archer: 'Coastline marksman', mage: 'Chronal adept', guardian: 'Beacon guardian' },
      { rat: 'Ruidian scavenger', skeleton: 'Redglass sentinel', slime: 'Lunar ooze', archer: 'Moonlit hunter', mage: 'Rift seer', guardian: 'Ruidian construct' },
      { rat: 'Crypt scavenger', skeleton: 'Beacon acolyte', slime: 'Radiant ooze', archer: 'Temple bowman', mage: 'Warding sage', guardian: 'Amber guardian' },
      { rat: 'Volcanic crawler', skeleton: 'Cinderbound dead', slime: 'Molten ooze', archer: 'Isle sharpshooter', mage: 'Ashen oracle', guardian: 'Reef-forged sentinel' },
    ][regionIndex] ?? {};
    for (let index = 0; index < count; index += 1) {
      const type = types[index];
      const enemy = placeEnemy(map, rng, `f${floorNumber}-e${index + 1}`, type, occupied);
      if (enemy) {
        if (chapter) {
          const definition = content().enemies[type], scale = (1 + Math.max(0, regionIndex) * .14) * 1.3;
          enemy.name = enemyThemes[type] ?? definition.name;
          enemy.hp = enemy.maxHp = Math.ceil(definition.hp * scale);
          enemy.damageBonus = Math.max(0, regionIndex);
        }
        enemies.push(enemy);
      }
    }
    if (floorNumber === 3) {
      const boss = placeEnemy(map, rng, chapter ? `campaign-${chapter.id}-boss` : 'hollow-king', 'boss', occupied);
      if (boss) {
        if (chapter) {
          boss.name = chapter.boss;
          boss.hp = boss.maxHp = Math.ceil((100 + chapterIndex * 28) * 1.25);
          boss.damageBonus = chapterIndex * 2;
          boss.chapterId = chapter.id;
        }
        enemies.push(boss);
      }
    }
    const items = [];
    for (let index = 0; index < 2; index += 1) {
      const item = placeEnemy(map, rng, `f${floorNumber}-loot${index + 1}`, 'rat', occupied);
      if (item) items.push({ id: item.id, x: item.x, y: item.y, definitionId: index === 0 ? 'small-potion' : 'mana-potion', quantity: 1 });
    }
    const features = [], dungeonMarks = floorNumber === 1 ? ['🔥', '🚪', '▥', '💧', '🕯️'] : floorNumber === 2 ? ['🕯️', '🚪', '▥', '🪦', '🔥'] : ['🔥', '🪦', '▥', '🕯️'];
    if (map.shortcutGate) features.push({ id: `shortcut-${floorNumber}`, ...map.shortcutGate, glyph: '▥', shortcutGate: true, opened: false });
    for (const glyph of dungeonMarks) {
      const point = placeEnemy(map, rng, `f${floorNumber}-mark-${features.length}`, 'rat', occupied);
      if (point) features.push({ x: point.x, y: point.y, glyph, color: '#e6c989' });
    }
    const inscriptionPoint = placeEnemy(map, rng, `f${floorNumber}-inscription`, 'rat', occupied);
    if (inscriptionPoint) {
      const fragments = chapter?.loreFragments ?? ['The Hollow King wore a crown before the descent swallowed his name.', 'A warm spring flows beneath the oldest stones. The water tastes of iron.', 'Someone carved the words “the ember remembers” into the stair below.'];
      features.push({ id: `inscription-${floorNumber}`, x: inscriptionPoint.x, y: inscriptionPoint.y, glyph: '📜', name: 'Weathered inscription', lore: fragments[floorNumber - 1], read: false });
    }
    placeHiddenCache(map, rng, features, items, floorNumber);
    const dressing = dressDungeonRooms(map, floorNumber, occupied);
    return { id: `floor-${floorNumber}`, seed: floorSeed(seed, floorNumber), map: { ...map, rooms: dressing.rooms }, rooms: dressing.rooms, decorations: dressing.decorations, enemies, items, features, discovered: [] };
  }
  function createTown(seed) {
    const width = 24, height = 16;
    const cells = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => x === 0 || y === 0 || x === width - 1 || y === height - 1 ? '#' : '.'));
    // The six market buildings have open interiors and a clear doorway onto
    // the street. Props are floor dressing, never collision, so they cannot
    // trap a visitor or hide an unreachable service.
    const buildings = [
      { x: 2, y: 2, w: 6, h: 4 }, { x: 9, y: 2, w: 6, h: 4 }, { x: 16, y: 2, w: 6, h: 4 },
      { x: 2, y: 10, w: 6, h: 4 }, { x: 9, y: 10, w: 6, h: 4 }, { x: 16, y: 10, w: 6, h: 4 },
    ];
    for (const building of buildings) for (let y = building.y; y < building.y + building.h; y += 1) {
      for (let x = building.x; x < building.x + building.w; x += 1) {
        const edge = x === building.x || y === building.y || x === building.x + building.w - 1 || y === building.y + building.h - 1;
        cells[y][x] = edge ? '#' : '.';
      }
    }
    const doors = buildings.map((building, index) => ({
      x: building.x + Math.floor(building.w / 2),
      y: index < 3 ? building.y + building.h - 1 : building.y,
    }));
    for (const door of doors) cells[door.y][door.x] = '.';
    const rooms = [
      { id: 'tavern', x: 3, y: 3, w: 4, h: 2, palette: ['#49382f', '#514035', '#45352d'] },
      { id: 'stables', x: 10, y: 3, w: 4, h: 2, palette: ['#493c2c', '#514330', '#453a2a'] },
      { id: 'inn', x: 17, y: 3, w: 4, h: 2, palette: ['#3e3c39', '#46413c', '#3b3835'] },
      { id: 'garden', x: 3, y: 11, w: 4, h: 2, palette: ['#304235', '#35483a', '#2d3e33'] },
      { id: 'shrine', x: 10, y: 11, w: 4, h: 2, palette: ['#344448', '#394b4e', '#304044'] },
      { id: 'homes', x: 17, y: 11, w: 4, h: 2, palette: ['#454039', '#4b453d', '#403b35'] },
    ];
    const decorations = [
      { kind: 'rug', x: 5, y: 4 }, { kind: 'hearth', x: 3, y: 3 }, { kind: 'table', x: 4, y: 3 }, { kind: 'mug', x: 4, y: 3 }, { kind: 'chair', x: 6, y: 3 }, { kind: 'chandelier', x: 5, y: 3 },
      { kind: 'hay', x: 10, y: 4 }, { kind: 'trough', x: 12, y: 4 }, { kind: 'stall', x: 13, y: 3 }, { kind: 'lantern', x: 11, y: 3 },
      { kind: 'rug', x: 19, y: 4 }, { kind: 'bed', x: 20, y: 3 }, { kind: 'chest', x: 21, y: 4 }, { kind: 'chandelier', x: 18, y: 3 },
      { kind: 'planter', x: 3, y: 12 }, { kind: 'planter', x: 6, y: 12 }, { kind: 'bench', x: 4, y: 11 }, { kind: 'rug', x: 5, y: 12 },
      { kind: 'rug', x: 11, y: 12 }, { kind: 'altar', x: 12, y: 11 }, { kind: 'candle', x: 13, y: 12 }, { kind: 'chandelier', x: 11, y: 11 },
      { kind: 'table', x: 18, y: 11 }, { kind: 'mug', x: 18, y: 11 }, { kind: 'rug', x: 20, y: 12 }, { kind: 'hearth', x: 21, y: 11 },
    ];
    const windows = buildings.map((building, index) => ({ x: building.x + (index % 2 ? 1 : building.w - 2), y: index < 3 ? building.y : building.y + building.h - 1 }));
    const gate = { x: 21, y: 8 }; cells[gate.y][gate.x] = '>';
    return { id: 'wayfarer-rest', seed: seed >>> 0, rooms, decorations, windows, doors, map: { width, height, cells, start: { x: 3, y: 8 }, exit: gate }, enemies: [], items: [], discovered: [],
      features: [{ x: 3, y: 3, glyph: '🔥', color: '#f3a36f' }, { x: 11, y: 3, glyph: '🐴', color: '#c6b89b' }, { x: 19, y: 3, glyph: '🏠', color: '#b9c5d1' },
        { x: 4, y: 12, glyph: '🌳', color: '#8fc896' }, { x: 11, y: 12, glyph: '⛲', color: '#81c9d5' }, { x: 19, y: 12, glyph: '🏘️', color: '#b9c5d1' }],
      actors: [{ id: 'merchant', name: content().merchant.name, x: 8, y: 8, glyph: '🧑‍🌾' }, { id: 'healer', name: 'Wayfarer shrine', x: 13, y: 8, glyph: '✨' }, { id: 'quest', name: 'Descent notice', x: 17, y: 8, glyph: '📜' }] };
  }
  function ensureTown(session) {
    if (session.town?.rooms) return session.town;
    const previous = session.town, town = createTown(session.seed);
    town.discovered = previous?.discovered ?? [];
    session.town = town;
    if (session.location === 'town' && town.map.cells[session.player.y]?.[session.player.x] !== '.' && town.map.cells[session.player.y]?.[session.player.x] !== '>') {
      Object.assign(session.player, town.map.start);
    }
    return town;
  }
  function createWorld(seed, regionId = 'whispering-wilds') {
    const width = 36, height = 22;
    // Give each region its own stable map roll. A save can revisit the same
    // region and see the same terrain, while the five campaign regions differ.
    let regionHash = 2166136261;
    for (const char of regionId) regionHash = Math.imul(regionHash ^ char.charCodeAt(0), 16777619) >>> 0;
    const worldSeed = (seed ^ 0x73ab19d5 ^ regionHash) >>> 0, rng = createRng(worldSeed);
    const cells = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => x === 0 || y === 0 || x === width - 1 || y === height - 1 ? '#' : '.'));
    const terrain = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return 'm';
      const roll = rng.int(0, 99);
      const biome = regionId === 'marquet' ? [9, 34, 42] : regionId === 'shattered-teeth' ? [18, 39, 66] : regionId === 'wildemount' ? [27, 42, 66] : regionId === 'issyldra' ? [24, 56, 63] : [38, 51, 59];
      if (roll < biome[0]) return 'f';
      if (roll < biome[1]) return 'm';
      if (roll < biome[2]) return 'w';
      return 'g';
    }));
    for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
      if (terrain[y][x] !== 'g') cells[y][x] = '#';
    }
    const carve = (x, y, type = 'r') => { cells[y][x] = '.'; terrain[y][x] = type; };
    // A river crosses the wilds at one old stone bridge; trails connect the
    // town gate, northern grove, caravan camp, and forgotten temple.
    for (let y = 1; y < height - 1; y += 1) { cells[y][18] = '#'; terrain[y][18] = 'w'; }
    for (let x = 2; x <= 33; x += 1) carve(x, 10);
    for (let y = 4; y <= 10; y += 1) carve(22, y);
    for (let x = 22; x <= 28; x += 1) carve(x, 4);
    for (let x = 28; x <= 33; x += 1) carve(x, 10);
    for (let y = 4; y <= 10; y += 1) carve(28, y);
    // A second, quieter trail loops behind the main road to a regional relic.
    for (let y = 10; y <= 16; y += 1) { carve(12, y); carve(17, y); }
    for (let x = 12; x <= 17; x += 1) carve(x, 16);
    const townGate = { x: 2, y: 10 }; cells[townGate.y][townGate.x] = '>';
    const map = { width, height, cells, start: { x: 3, y: 10 }, exit: townGate };
    const region = content().campaign.regions.find((entry) => entry.id === regionId);
    const companions = content().campaign.companions.filter((entry) => entry.region === regionId)
      .map((entry) => ({ id: `companion-${entry.id}`, name: entry.name, companionId: entry.id, unlockAfter: entry.unlockAfter ?? 0, x: entry.x, y: entry.y, glyph: entry.glyph }));
    const siteName = regionId === 'whispering-wilds' ? 'Forgotten Temple' : region?.subtitle ?? 'Campaign site';
    const siteGlyph = ({ taldorei: '🏛️', wildemount: '🌀', marquet: '🌙', issyldra: '✨', 'shattered-teeth': '🌋' })[regionId] ?? '🏛️';
    const bridgeGlyph = ({ marquet: '⛺', 'shattered-teeth': '🌉' })[regionId] ?? '🌉';
    const world = { id: regionId === 'whispering-wilds' ? 'whispering-wilds' : `exandria-${regionId}`, regionId, regionName: region?.name ?? 'Whispering Wilds', seed: worldSeed, map, terrain,
      enemies: [], items: [], discovered: [], visitedSites: [],
      features: [{ x: 18, y: 10, glyph: bridgeGlyph, color: '#dcc18c' }],
      actors: [
        { id: 'town-gate', name: 'Wayfarer’s Rest', x: townGate.x, y: townGate.y, glyph: '🏠' },
        { id: 'campaign-guide', name: region ? `${region.name} envoy` : 'Wayfinder', x: 30, y: 10, glyph: '🧭' },
        { id: 'forgotten-temple', name: siteName, regionId, x: 33, y: 10, glyph: siteGlyph },
        ...(region ? [{ id: 'regional-landmark', name: region.landmark, regionId, x: 14, y: 16, glyph: '✦' }] : []),
        { id: 'whispering-grove', name: 'Whispering Grove', x: 22, y: 4, glyph: '🌳' },
        { id: 'missing-merchant', name: 'Missing Merchant', x: 28, y: 4, glyph: '🧑‍🌾' },
        ...companions,
      ] };
    const occupied = new Set(world.actors.map((actor) => `${actor.x},${actor.y}`));
    for (let index = 0; index < 4; index += 1) {
      const enemy = placeEnemy(map, rng, `wild-wolf-${index + 1}`, 'wolf', occupied);
      if (enemy) world.enemies.push(enemy);
    }
    return world;
  }
  function createSession(seed = 1, appearance) {
    const normalizedSeed = Number(seed) >>> 0;
    const rng = createRng(normalizedSeed ^ 0xa511e9b3);
    const floors = [1, 2, 3].map((number) => createFloor(normalizedSeed, number, rng));
    const town = createTown(normalizedSeed);
    const world = createWorld(normalizedSeed);
    const attributes = { str: 10, dex: 10, int: 10, vit: 10 };
    let character;
    if (appearance) {
      const valid = (options, value, fallback) => Object.hasOwn(options, value) ? value : fallback;
      character = {
        name: typeof appearance.name === 'string' ? appearance.name.trim().slice(0, 24) || 'Wayfarer' : 'Wayfarer',
        classId: valid(content().characterClasses, appearance.classId, 'fighter'),
        color: valid(content().characterColors, appearance.color, 'teal'),
        head: valid(content().characterHeads, appearance.head, 'helmet'),
      };
      for (const [key, bonus] of Object.entries(content().characterClasses[character.classId].attributes)) attributes[key] += bonus;
    }
    return {
      schemaVersion: 1, contentVersion: content().version, sessionId: `descend-${normalizedSeed.toString(16)}`,
      seed: normalizedSeed, rngState: rng.getState(), turn: 0, itemCounter: 0, activeFloor: 0, floors, town, world, location: 'town', lastRunResult: null, commandLog: [],
      player: { ...town.map.start, hp: 100, maxHp: 100, mana: 40, maxMana: 40, level: 1, xp: 0,
        attributes, ...(character ? { character } : {}), speed: 1, gold: 10, inventory: [], equipment: {}, cooldowns: {},
        effects: [], recoverable: [], perkPoints: 0, attributePoints: 0, perks: {}, skills: [], specialization: null, masteryPoints: 0, masteries: {} },
      combatPacingVersion: 1,
      campaign: { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], metCompanions: [], companionConversations: [], party: [], bonds: {}, bondCompleted: [], ending: null, discoveries: [], worldDiscoveries: { 'whispering-wilds': [] }, followerPositions: {} },
      quest: { id: content().quest.id, active: false, completed: false, stage: 0, weaponRewardClaimed: false },
      sideQuests: [{ id: 'temple-site', active: true, completed: false }, { id: content().sideQuest.id, active: false, completed: false }, { id: content().weaponQuest.id, active: false, completed: false, progress: 0 }], status: 'town',
      log: ['Welcome to Wayfarer’s Rest. Speak to Mara and read the descent notice.'],
    };
  }

  function hasLineOfSight(map, x0, y0, x1, y1) {
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1, error = dx + dy;
    while (x0 !== x1 || y0 !== y1) {
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x0 += sx; }
      if (twice <= dx) { error += dx; y0 += sy; }
      if (x0 === x1 && y0 === y1) return true;
      if (map.cells[y0]?.[x0] === '#') return false;
    }
    return true;
  }

  function openWorldGround(session) {
    const world = session.world;
    if (!session.projectedWorld || !world) return;
    if (!world.freeTerrain) {
      const { map } = world;
      for (let y = 1; y < map.height - 1; y += 1) {
        for (let x = 1; x < map.width - 1; x += 1) if (map.cells[y][x] === '#') map.cells[y][x] = '.';
      }
      world.freeTerrain = true;
    }
    const find = content().worldThemes[world.regionId]?.find;
    const id = `field-find:${world.regionId}`;
    if (find && !session.campaign?.fieldFinds?.includes(world.regionId) && !world.items.some(item => item.id === id)) {
      const [x, y, definitionId, note] = find;
      world.items.push({ id, x, y, definitionId, quantity: 1, note });
    }
  }
  function rememberFieldFind(session, item) {
    if (!session.projectedWorld || session.location !== 'world' || item.id !== `field-find:${session.world.regionId}`) return;
    const found = session.campaign.fieldFinds ??= [];
    if (!found.includes(session.world.regionId)) found.push(session.world.regionId);
    if (item.note) addLog(session, item.note);
  }
  function useOpenTerrain(session) {
    session.projectedWorld = true;
    openWorldGround(session);
  }
  const activeFloor = (session) => session.location === 'town' ? ensureTown(session) : session.location === 'world' ? session.world : session.floors[session.activeFloor];
  function syncWorldCompanions(session) {
    const world = session.world;
    if (!world) return;
    const completed = session.campaign?.completed?.length ?? 0, recruited = new Set(session.campaign?.recruited ?? []);
    world.actors = world.actors.filter((actor) => {
      if (!actor.companionId) return true;
      const definition = content().campaign.companions.find((entry) => entry.id === actor.companionId);
      return (actor.unlockAfter ?? definition?.unlockAfter ?? 0) <= completed && !recruited.has(actor.companionId);
    });
    const present = new Set(world.actors.map((actor) => actor.companionId).filter(Boolean));
    for (const companion of content().campaign.companions) {
      if (companion.region !== world.regionId || (companion.unlockAfter ?? 0) > completed || recruited.has(companion.id) || present.has(companion.id)) continue;
      world.actors.push({ id: `companion-${companion.id}`, name: companion.name, companionId: companion.id, unlockAfter: companion.unlockAfter ?? 0, x: companion.x, y: companion.y, glyph: companion.glyph });
    }
  }
  function ensureWorld(session) {
    if (!session.world || session.world.regionId !== (session.campaign?.regionId ?? 'whispering-wilds')) session.world = createWorld(session.seed, session.campaign?.regionId ?? 'whispering-wilds');
    openWorldGround(session);
    syncWorldCompanions(session);
    restoreWorldDiscovery(session, session.world);
    return session.world;
  }
  function restoreWorldDiscovery(session, world) {
    const saved = session.campaign.worldDiscoveries ??= {};
    if (!saved[world.regionId] && session.world?.regionId === world.regionId) saved[world.regionId] = [...(world.discovered ?? [])];
    world.discovered = [...new Set([...(saved[world.regionId] ?? []), ...(world.discovered ?? [])])];
    saved[world.regionId] = world.discovered;
  }
  function nearTownActor(session, actorId) {
    const actor = session.town?.actors.find((entry) => entry.id === actorId);
    return Boolean(actor && Math.abs(actor.x - session.player.x) + Math.abs(actor.y - session.player.y) <= 1);
  }
  function followerFloorKey(session) { return `${session.location}:${activeFloor(session).id}`; }
  function placeFollowersNearPlayer(session, ids = session.campaign.party) {
    const floor = activeFloor(session), map = floor.map, state = session.campaign.followerPositions ??= {};
    const used = new Set();
    for (const id of ids) {
      if (!session.campaign.party.includes(id)) continue;
      const spots = [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
      const point = spots.map(([dx, dy]) => ({ x: session.player.x + dx, y: session.player.y + dy }))
        .find(({ x, y }) => ['.', '>'].includes(map.cells[y]?.[x]) && !floor.enemies.some((enemy) => enemy.x === x && enemy.y === y) && !used.has(`${x},${y}`));
      const fallback = point ?? { x: session.player.x, y: session.player.y };
      state[id] = { map: followerFloorKey(session), x: fallback.x, y: fallback.y }; used.add(`${fallback.x},${fallback.y}`);
    }
    for (const id of Object.keys(state)) if (!session.campaign.party.includes(id)) delete state[id];
  }
  function pathBetween(map, start, target, blocked) {
    const from = `${start.x},${start.y}`, to = `${target.x},${target.y}`, queue = [from], previous = new Map([[from, null]]);
    for (let cursor = 0; cursor < queue.length && !previous.has(to); cursor += 1) {
      const [x, y] = queue[cursor].split(',').map(Number);
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if (!['.', ...(key === to ? ['>'] : [])].includes(map.cells[ny]?.[nx]) || previous.has(key) || blocked(nx, ny)) continue;
        previous.set(key, queue[cursor]); queue.push(key);
      }
    }
    if (!previous.has(to)) return [];
    const path = [];
    for (let key = to; key !== from; key = previous.get(key)) path.push(key.split(',').map(Number));
    return path.reverse();
  }
  function movePartyFollowers(session, origin, events) {
    if (!events.some((event) => event.type === 'move' && event.entityId === 'player') || !session.campaign.party.length) return;
    const floor = activeFloor(session), mapKey = followerFloorKey(session), states = session.campaign.followerPositions ??= {};
    let leaderTarget = { x: origin.x, y: origin.y };
    const occupied = new Set([...floor.enemies.map((enemy) => `${enemy.x},${enemy.y}`), `${session.player.x},${session.player.y}`]);
    for (const id of session.campaign.party) {
      const companion = content().campaign.companions.find((entry) => entry.id === id); if (!companion) continue;
      let state = states[id];
      if (!state || state.map !== mapKey) { state = states[id] = { map: mapKey, x: origin.x, y: origin.y }; }
      const start = { x: state.x, y: state.y };
      const path = pathBetween(floor.map, start, leaderTarget, (x, y) => occupied.has(`${x},${y}`));
      const steps = Math.min(Math.max(1, companion.followSpeed ?? 1), path.length);
      if (!steps) { leaderTarget = start; occupied.add(`${start.x},${start.y}`); continue; }
      const [x, y] = path[steps - 1]; state.x = x; state.y = y;
      events.push({ type: 'move', entityId: `companion-${id}`, companionId: id, fromX: start.x, fromY: start.y, x, y });
      leaderTarget = start; occupied.add(`${x},${y}`);
    }
  }
  function visibleCells(session, radius = 8) {
    const result = new Set();
    const { x, y } = session.player;
    const floor = activeFloor(session), map = floor.map;
    if (session.location === 'town') radius = Math.max(radius, 32);
    if (session.location === 'world') radius = Math.max(radius, 18);
    for (let cy = Math.max(0, y - radius); cy <= Math.min(map.height - 1, y + radius); cy += 1) for (let cx = Math.max(0, x - radius); cx <= Math.min(map.width - 1, x + radius); cx += 1) {
      if ((cx - x) ** 2 + (cy - y) ** 2 <= radius ** 2 && hasLineOfSight(map, x, y, cx, cy)) result.add(`${cx},${cy}`);
    }
    floor.discovered = [...new Set([...floor.discovered, ...result])];
    if (session.location === 'world') {
      session.campaign.worldDiscoveries ??= {};
      session.campaign.worldDiscoveries[session.world.regionId] = [...floor.discovered];
    }
    return result;
  }
  function pathTo(session, targetX, targetY, limit) {
    const floor = activeFloor(session), map = floor.map;
    limit = Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, map.width * map.height)) : map.width * map.height;
    if (!Number.isInteger(targetX) || !Number.isInteger(targetY) || !['.', '>'].includes(map.cells[targetY]?.[targetX]) ||
      floor.enemies.some((enemy) => enemy.x === targetX && enemy.y === targetY)) return [];
    const start = `${session.player.x},${session.player.y}`, target = `${targetX},${targetY}`;
    const queue = [start], previous = new Map([[start, null]]);
    for (let cursor = 0; cursor < queue.length && queue.length <= limit; cursor += 1) {
      const [x, y] = queue[cursor].split(',').map(Number);
      if (queue[cursor] === target) break;
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if (!['.', ...(key === target ? ['>'] : [])].includes(map.cells[ny]?.[nx]) || previous.has(key) || floor.enemies.some((enemy) => enemy.x === nx && enemy.y === ny)) continue;
        previous.set(key, queue[cursor]); queue.push(key);
      }
    }
    if (!previous.has(target)) return [];
    const steps = [];
    for (let key = target; key !== start; key = previous.get(key)) steps.push(key.split(',').map(Number));
    return steps.reverse();
  }
  function roll(session, min, max) {
    const rng = createRng(session.rngState); const value = rng.int(min, max); session.rngState = rng.getState(); return value;
  }
  function addLog(session, line) { session.log.unshift(line); session.log.length = Math.min(session.log.length, 80); }
  function recordCommand(session, command) {
    const fields = { move: ['dx', 'dy', 'sprint', 'slow', 'pathStep'], cast: ['abilityId', 'targetId', 'dx', 'dy'], equip: ['itemId'], use: ['itemId'], party: ['companionId', 'join'], 'campaign-start': ['chapterId'],
      allocate: ['attribute'], perk: ['perk'], learn: ['skillId'], specialize: ['specialization'], mastery: ['masteryId'], recruit: ['companionId'], 'companion-talk': ['companionId'], interact: ['target'], buy: ['itemId'], sell: ['itemId'], craft: ['itemId'] }[command.type] ?? [];
    const entry = { type: command.type };
    for (const key of fields) if (command[key] !== undefined) entry[key] = command[key];
    session.commandLog ??= []; session.commandLog.push(entry);
    if (session.commandLog.length > 2000) { session.commandLog.shift(); session.commandLogTruncated = true; }
  }
  function equipmentBonus(session, field) {
    return Object.values(session.player.equipment).reduce((sum, id) => sum + (content().items.find((item) => item.id === id)?.[field] ?? 0), 0);
  }
  function awardXp(session, amount) {
    const player = session.player; player.xp += amount;
    while (player.level < MAX_PLAYER_LEVEL && player.xp >= player.level * 100) {
      player.xp -= player.level * 100; player.level += 1; player.attributePoints += 3; player.perkPoints += 1;
      player.maxHp += 8; player.maxMana += 4; player.hp = player.maxHp; player.mana = player.maxMana;
      let message = `Level ${player.level}! Gain 3 attribute points and a talent point.`;
      if (player.level >= 10 && player.level % 5 === 0) { player.masteryPoints = (player.masteryPoints ?? 0) + 1; message += ' A mastery point is ready.'; }
      if (player.level === 10 && !player.specialization) message += ' Choose a specialization in Talent paths.';
      addLog(session, message);
    }
    if (player.level >= MAX_PLAYER_LEVEL) player.xp = 0;
  }
  function addItem(session, definitionId, quantity = 1) {
    const definition = content().items.find((item) => item.id === definitionId);
    if (!definition || session.player.inventory.length >= 24) return false;
    const existing = definition.stack && session.player.inventory.find((item) => item.definitionId === definitionId && item.quantity < 99);
    if (existing && existing.quantity + quantity <= 99) existing.quantity += quantity;
    else if (session.player.inventory.length < 24) { session.player.inventory.push({ id: `${session.seed}-${session.itemCounter++}`, definitionId, quantity: Math.min(quantity, 99) }); }
    else return false;
    return true;
  }
  function currentChapter(session) { return content().campaign.chapters.find((chapter) => chapter.id === session.campaign?.chapterId) ?? null; }
  function unlockedRegions(session) {
    const count = session.quest?.completed ? (session.campaign?.completed?.length ?? 0) + 1 : 0;
    return ['whispering-wilds', ...content().campaign.regions.slice(0, count).map((region) => region.id)];
  }
  function startCampaignChapter(session, chapter) {
    const index = content().campaign.chapters.findIndex((entry) => entry.id === chapter.id);
    const rng = createRng((session.seed ^ Math.imul(index + 1, 0x9e3779b9) ^ 0xa511e9b3) >>> 0);
    session.campaign.chapterId = chapter.id; session.campaign.stage = 0;
    session.campaign.regionId = chapter.region;
    session.floors = [1, 2, 3].map((number) => createFloor(session.seed, number, rng, chapter));
    session.activeFloor = 0; session.status = 'town'; session.location = 'town';
    session.player.x = session.town.map.start.x; session.player.y = session.town.map.start.y;
    addLog(session, `Campaign chapter begins: ${chapter.title}. ${chapter.premise}`);
  }
  function completeCampaignChapter(session, chapter, floor, enemy) {
    if (!chapter || session.campaign.chapterId !== chapter.id || session.campaign.completed.includes(chapter.id)) return;
    session.campaign.completed.push(chapter.id); session.campaign.chapterId = null;
    session.player.gold += chapter.rewardGold; awardXp(session, chapter.rewardXp);
    if (!addItem(session, chapter.rewardItem)) floor.items.push({ id: `campaign-${chapter.id}-reward`, x: enemy.x, y: enemy.y, definitionId: chapter.rewardItem, quantity: 1 });
    addLog(session, `Chapter complete: ${chapter.title}. ${chapter.rewardGold} gold, ${chapter.rewardXp} XP, and ${content().items.find((item) => item.id === chapter.rewardItem)?.name} earned.`);
  }
  function killEnemy(session, enemy, events) {
    const floor = activeFloor(session), definition = content().enemies[enemy.type];
    floor.enemies = floor.enemies.filter((entry) => entry.id !== enemy.id);
    session.player.gold += roll(session, definition.gold[0], definition.gold[1]);
    awardXp(session, definition.xp);
    addLog(session, `${enemy.name ?? definition.name} falls. +${definition.xp} XP.`);
    if (roll(session, 0, 99) < 70) {
      const pool = enemy.type === 'boss' ? ['king-signet', 'greater-potion'] : ['small-potion', 'mana-potion', 'rusty-sword', 'leather-cap', 'travel-coat', 'patched-trousers', 'trail-boots'];
      const itemId = pool[roll(session, 0, pool.length - 1)];
      if (addItem(session, itemId)) addLog(session, `Found ${content().items.find((item) => item.id === itemId).name}.`);
      else floor.items.push({ id: `loot-${session.turn}-${enemy.id}`, x: enemy.x, y: enemy.y, definitionId: itemId, quantity: 1 });
    }
    if (enemy.type === 'boss' && session.quest.active && !session.quest.completed) {
      session.quest.completed = true; session.quest.stage = content().quest.stages.length; session.player.gold += content().quest.rewardGold; awardXp(session, content().quest.rewardXp);
      const rewardItem = content().items.find((item) => item.id === content().quest.rewardItem);
      if (rewardItem && !session.quest.weaponRewardClaimed) {
        if (addItem(session, rewardItem.id)) addLog(session, `Mythic reward acquired: ${rewardItem.name}.`);
        else floor.items.push({ id: `quest-${session.turn}-dawnrender`, x: enemy.x, y: enemy.y, definitionId: rewardItem.id, quantity: 1 });
        session.quest.weaponRewardClaimed = true;
      }
      addLog(session, `Quest complete: ${content().quest.name}. +${content().quest.rewardGold} gold and ${content().quest.rewardXp} XP.`);
    }
    if (enemy.type === 'boss' && enemy.chapterId) {
      const chapter = content().campaign.chapters.find((entry) => entry.id === enemy.chapterId);
      completeCampaignChapter(session, chapter, floor, enemy);
      events.push({ type: 'chapter', chapterId: enemy.chapterId });
    }
    if (['archer', 'mage'].includes(enemy.type)) {
      const hunt = session.sideQuests?.find((entry) => entry.id === content().weaponQuest.id);
      if (hunt?.active && !hunt.completed) {
        hunt.progress = (hunt.progress ?? 0) + 1;
        addLog(session, `${content().weaponQuest.name}: ${hunt.progress}/${content().weaponQuest.required} ranged foes defeated.`);
        if (hunt.progress >= content().weaponQuest.required) {
          hunt.completed = true; session.player.gold += content().weaponQuest.rewardGold; awardXp(session, content().weaponQuest.rewardXp);
          const reward = content().items.find((item) => item.id === content().weaponQuest.rewardItem);
          if (reward && addItem(session, reward.id)) addLog(session, `Mythic reward acquired: ${reward.name}.`);
          else if (reward) floor.items.push({ id: `quest-${session.turn}-moonstring`, x: enemy.x, y: enemy.y, definitionId: reward.id, quantity: 1 });
          addLog(session, `Quest complete: ${content().weaponQuest.name}. +${content().weaponQuest.rewardGold} gold and ${content().weaponQuest.rewardXp} XP.`);
        }
      }
    }
    events.push({ type: 'death', entityId: enemy.id });
  }
  function attribute(session, key) { return Math.min(100, session.player.attributes[key] + equipmentBonus(session, key)); }
  const SPECIALIZATIONS = Object.freeze({
    vanguard: { name: 'Vanguard', description: 'Front-line force: stronger weapon strikes and better damage reduction.' },
    warden: { name: 'Warden', description: 'Mobile hunter: sharper critical hits and faster movement.' },
    arcanist: { name: 'Arcanist', description: 'Battle mage: stronger spells and a deeper mana reserve.' },
  });
  const MASTERY_PATHS = Object.freeze({
    vanguard: [
      { id: 'ironhide', name: 'Ironhide', description: 'Reduce incoming damage by 4% per rank.' },
      { id: 'heavyhand', name: 'Heavy Hand', description: 'Deal 2 more base weapon damage per rank.' },
      { id: 'hardy', name: 'Hardy', description: 'Gain 12 maximum health per rank.' },
    ],
    warden: [
      { id: 'deadeye', name: 'Deadeye', description: 'Gain 3 percentage points of critical chance per rank.' },
      { id: 'pathfinder', name: 'Pathfinder', description: 'Gain 1 tile of base movement per rank, up to the speed cap.' },
      { id: 'fieldMedic', name: 'Field Medic', description: 'Healing is 10% stronger per rank.' },
    ],
    arcanist: [
      { id: 'elementalist', name: 'Elementalist', description: 'Deal 7% more spell damage per rank.' },
      { id: 'channeler', name: 'Channeler', description: 'Gain 8 maximum mana per rank.' },
      { id: 'spellweaver', name: 'Spellweaver', description: 'Spell status effects are 8% more likely per rank.' },
    ],
  });
  function masteryRank(session, id) { return session.player.masteries?.[id] ?? 0; }
  function masteryAvailable(session, id) {
    const path = MASTERY_PATHS[session.player.specialization] ?? [];
    return path.some((entry) => entry.id === id) && masteryRank(session, id) < 3 && session.player.masteryPoints > 0;
  }
  function movementSpeed(session) { return Math.max(1, Math.min(5, 1 + equipmentBonus(session, 'speed') + (session.player.specialization === 'warden' ? masteryRank(session, 'pathfinder') : 0))); }
  function playerDamage(session) {
    const vanguardBonus = session.player.specialization === 'vanguard' ? 2 + masteryRank(session, 'heavyhand') * 2 : 0;
    return Math.max(1, 4 + Math.floor(attribute(session, 'str') * .5) + equipmentBonus(session, 'attack') + (session.player.perks?.power ?? 0) * 2 + vanguardBonus);
  }
  function unlockedAbilities(session) {
    const learned = new Set(session.player.skills ?? []);
    const equipped = Object.values(session.player.equipment ?? {});
    return content().abilities.filter((ability) =>
      (!content().talentTree.some((skill) => skill.ability === ability.id) || learned.has(ability.id)) &&
      (!ability.requiresItem || equipped.includes(ability.requiresItem)));
  }
  function skillStatus(session, skill) {
    const player = session.player;
    if (player.skills?.includes(skill.id)) return 'learned';
    if (player.perkPoints < 1) return 'Need a talent point';
    if (player.level < skill.level) return `Requires level ${skill.level}`;
    if (skill.specialization && player.specialization !== skill.specialization) return player.specialization ? `Requires ${SPECIALIZATIONS[skill.specialization].name}` : 'Choose a specialization at level 10';
    if (skill.requires && !unlockedAbilities(session).some((ability) => ability.id === skill.requires)) return `Requires ${content().abilities.find((ability) => ability.id === skill.requires)?.name ?? skill.requires}`;
    return 'available';
  }
  function armorMitigation(session) { const armor = Math.max(0, equipmentBonus(session, 'defense')); const base = Math.min(.75, armor / (armor + 20)); return Math.min(.8, base + (session.player.specialization === 'vanguard' ? .04 + masteryRank(session, 'ironhide') * .04 : 0)); }
  function applyStatus(target, type, duration, power = 2) {
    target.effects ??= [];
    const existing = target.effects.find((effect) => effect.type === type);
    if (existing) { existing.duration = Math.min(5, Math.max(existing.duration, duration)); existing.power = Math.min(9, Math.max(existing.power, power)); }
    else if (target.effects.length < 8) target.effects.push({ type, duration: Math.min(5, duration), power: Math.min(9, power) });
  }
  function returnToTown(session, events) {
    const player = session.player;
    session.status = 'town'; session.location = 'town'; session.lastRunResult = 'dead';
    for (const item of player.inventory.splice(Math.ceil(player.inventory.length / 2))) {
      if (player.recoverable.length < 24) player.recoverable.push(item);
      else addLog(session, `${content().items.find((definition) => definition.id === item.definitionId)?.name ?? 'An item'} was lost beyond recovery.`);
    }
    player.hp = Math.max(1, Math.floor(player.maxHp / 2)); player.mana = Math.floor(player.maxMana / 2);
    player.gold = Math.floor(player.gold * .75); player.x = session.town.map.start.x; player.y = session.town.map.start.y;
    addLog(session, 'You return to town after falling. Half your pack is recoverable at the shrine.');
    events.push({ type: 'death', entityId: 'player' });
  }
  function damageEnemy(session, enemy, raw, events) {
    const definition = content().enemies[enemy.type];
    const damage = Math.max(1, Math.floor(raw - definition.defense));
    enemy.hp = Math.max(0, enemy.hp - damage);
    if (enemy.type === 'boss' && enemy.hp <= enemy.maxHp / 2 && (enemy.phase ?? 1) === 1) {
      enemy.phase = 2; addLog(session, `${enemy.name ?? 'The Hollow King'} cracks open and gathers strength for a heavier strike.`);
      events.push({ type: 'phase', entityId: enemy.id, phase: 2 });
    }
    events.push({ type: 'damage', targetId: enemy.id, amount: damage });
    addLog(session, `${enemy.name ?? definition.name} takes ${damage} damage.`);
    if (enemy.hp === 0) killEnemy(session, enemy, events);
  }
  function companionTurn(session, events) {
    const floor = activeFloor(session), player = session.player, chapter = currentChapter(session);
    const mapKey = followerFloorKey(session);
    const roomAt = (x, y) => (floor.map.rooms ?? []).findIndex((room) =>
      x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h);
    for (const id of session.campaign?.party ?? []) {
      const companion = content().campaign.companions.find((entry) => entry.id === id);
      if (!companion) continue;
      if (companion.heal && player.hp < player.maxHp * .72) {
        const amount = Math.min(companion.heal, player.maxHp - player.hp);
        player.hp += amount; events.push({ type: 'heal', entityId: 'player', sourceId: companion.id, amount });
        addLog(session, `${companion.name} restores ${amount} health.`);
      }
      // Companions fight from their actual trailing position, never from the
      // player's location. This prevents an ally left behind in another room
      // from magically hitting an enemy the player can see.
      const follower = session.campaign.followerPositions?.[id];
      const origin = follower?.map === mapKey ? follower : player;
      const originRoom = roomAt(origin.x, origin.y);
      const targets = floor.enemies.filter((enemy) => {
        const distance = Math.abs(enemy.x - origin.x) + Math.abs(enemy.y - origin.y);
        if (distance > companion.range || !hasLineOfSight(floor.map, origin.x, origin.y, enemy.x, enemy.y)) return false;
        const targetRoom = roomAt(enemy.x, enemy.y);
        // If both actors are inside rooms, require the same room. Open doors
        // and corridors still allow normal targeting when one is in a passage.
        return originRoom < 0 || targetRoom < 0 || originRoom === targetRoom;
      }).sort((a, b) => Math.abs(a.x - origin.x) + Math.abs(a.y - origin.y) - Math.abs(b.x - origin.x) - Math.abs(b.y - origin.y));
      const target = targets[0];
      if (!target) continue;
      const chapterIndex = chapter ? content().campaign.chapters.findIndex((entry) => entry.id === chapter.id) + 1 : 0;
      const damage = Math.max(2, Math.floor((companion.damage + Math.floor(player.level / 5) + chapterIndex) * .65));
      damageEnemy(session, target, damage, events);
      addLog(session, `${companion.name} hits ${target.name ?? content().enemies[target.type].name} for ${damage}.`);
      events.push({ type: 'companion-attack', sourceId: companion.id, targetId: target.id, amount: damage });
    }
  }
  function advanceCompanionStories(session, events) {
    if (!events.some((event) => ['damage', 'telegraph'].includes(event.type))) return;
    const campaign = session.campaign;
    for (const id of campaign.party) {
      if (campaign.bondCompleted.includes(id)) continue;
      campaign.bonds[id] = Math.min(content().campaign.bondGoal, (campaign.bonds[id] ?? 0) + 1);
      if (campaign.bonds[id] < content().campaign.bondGoal) continue;
      const companion = content().campaign.companions.find((entry) => entry.id === id);
      campaign.bondCompleted.push(id); session.player.gold += 50; awardXp(session, 150);
      addLog(session, `${companion.name} personal quest complete: ${companion.personalQuest}. The two of you trust one another more. +50 gold · +150 XP.`);
      events.push({ type: 'companion-quest', companionId: id });
    }
  }
  function enemyTurn(session, events) {
    const floor = activeFloor(session), map = floor.map, player = session.player;
    companionTurn(session, events);
    const ordered = [...floor.enemies].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    for (const enemy of ordered) {
      if (!floor.enemies.includes(enemy)) continue;
      const definition = content().enemies[enemy.type];
      let skip = false;
      enemy.effects ??= [];
      for (const effect of enemy.effects) {
        if (['burn', 'poison', 'bleed'].includes(effect.type)) {
          enemy.hp = Math.max(0, enemy.hp - effect.power);
          events.push({ type: 'status', entityId: enemy.id, status: effect.type, amount: effect.power });
          if (enemy.hp === 0) { killEnemy(session, enemy, events); skip = true; break; }
        }
        if (effect.type === 'freeze' || effect.type === 'stun') skip = true;
        effect.duration -= 1;
      }
      enemy.effects = enemy.effects.filter((effect) => effect.duration > 0);
      if (skip) continue;
      const distance = Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y);
      const sight = distance <= 8 && hasLineOfSight(map, enemy.x, enemy.y, player.x, player.y);
      if (sight && distance <= 7) enemy.alerted = true;
      if (!enemy.alerted) continue;
      if (distance <= (definition.range ?? 1) && sight) {
        if (enemy.intent !== 'windup') {
          enemy.intent = 'windup'; addLog(session, `${enemy.name ?? definition.name} telegraphs an attack.`);
          events.push({ type: 'telegraph', entityId: enemy.id }); continue;
        }
        const defense = Math.min(.75, armorMitigation(session) + (player.effects.some((effect) => effect.type === 'ward') ? .2 : 0) + (player.perks?.bulwark ?? 0) * .05);
        const phaseBonus = enemy.type === 'boss' && enemy.phase === 2 ? 4 : 0;
        const damage = Math.max(1, Math.floor((definition.damage + (enemy.damageBonus ?? 0) + phaseBonus + roll(session, 0, 2)) * (1 - defense)));
        player.hp = Math.max(0, player.hp - damage);
        enemy.intent = 'idle';
        addLog(session, `${enemy.name ?? definition.name} hits you for ${damage}.`); events.push({ type: 'damage', targetId: 'player', sourceId: enemy.id, amount: damage });
        if (definition.status && roll(session, 0, 99) < (definition.statusChance ?? 20)) {
          applyStatus(player, definition.status, 2, 2);
          addLog(session, `You are afflicted with ${definition.status}.`); events.push({ type: 'status', entityId: 'player', status: definition.status });
        }
        if (player.hp === 0) {
          returnToTown(session, events); break;
        }
        continue;
      }
      if (distance > 1) {
        if (enemy.effects.some((effect) => effect.type === 'slow') && session.turn % 2 === 0) continue;
        const start = `${enemy.x},${enemy.y}`, target = `${player.x},${player.y}`;
        const queue = [start], previous = new Map([[start, null]]);
        for (let cursor = 0; cursor < queue.length && !previous.has(target); cursor += 1) {
          const [x, y] = queue[cursor].split(',').map(Number);
          for (const [dx, dy] of DIRECTIONS) {
            const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
            if ((map.cells[ny]?.[nx] !== '.' && key !== target) || previous.has(key) ||
              floor.enemies.some((other) => other !== enemy && other.x === nx && other.y === ny)) continue;
            previous.set(key, queue[cursor]); queue.push(key);
          }
        }
        if (previous.has(target)) {
          let key = target;
          while (previous.get(key) && previous.get(key) !== start) key = previous.get(key);
          const [nx, ny] = key.split(',').map(Number);
          enemy.x = nx; enemy.y = ny; enemy.intent = 'pursue'; events.push({ type: 'move', entityId: enemy.id });
        }
      }
    }
    player.effects = player.effects.filter((effect) => {
      if (['burn', 'poison', 'bleed'].includes(effect.type)) {
        player.hp = Math.max(0, player.hp - effect.power);
        events.push({ type: 'status', entityId: 'player', status: effect.type, amount: effect.power });
      }
      effect.duration -= 1; return effect.duration > 0;
    });
    if (player.hp === 0 && session.status === 'playing') returnToTown(session, events);
    for (const key of Object.keys(player.cooldowns)) player.cooldowns[key] = Math.max(0, player.cooldowns[key] - 1);
    advanceCompanionStories(session, events);
  }
  function transition(session, events) {
    const floor = activeFloor(session);
    if (floor.enemies.some((enemy) => enemy.type === 'boss')) { addLog(session, `${floor.enemies.find((enemy) => enemy.type === 'boss')?.name ?? 'The Hollow King'} bars the stairs.`); return false; }
    if (session.activeFloor >= 2) {
      session.location = 'town'; session.status = 'town'; session.lastRunResult = 'won';
      session.player.x = session.town.map.start.x; session.player.y = session.town.map.start.y;
      addLog(session, session.campaign.chapterId ? 'You return from the campaign expedition. The road home is open.' : 'You escape the descent with the Hollow King’s signet. Mara will buy your salvage.'); events.push({ type: 'victory' }); return true;
    }
    session.activeFloor += 1;
    const next = activeFloor(session); session.player.x = next.map.start.x; session.player.y = next.map.start.y;
    addLog(session, `You descend to floor ${session.activeFloor + 1}.`);
    if (session.campaign.chapterId) {
      const chapter = currentChapter(session);
      if (chapter) { session.campaign.stage = Math.max(session.campaign.stage, session.activeFloor + 1); addLog(session, `${chapter.title}: ${chapter.stages[Math.min(2, session.campaign.stage - 1)]}.`); }
    }
    if (session.quest.active && !session.quest.completed) { session.quest.stage = Math.max(session.quest.stage ?? 1, session.activeFloor + 2); addLog(session, `Main quest step: ${content().quest.stages[session.quest.stage - 1]}.`); }
    events.push({ type: 'transition', floor: session.activeFloor + 1 });
    return true;
  }
  function act(session, command) {
    if (!session || !['playing', 'town'].includes(session.status) || !command || !['move', 'wait', 'cast', 'use', 'equip', 'allocate', 'perk', 'learn', 'specialize', 'mastery', 'recruit', 'companion-talk', 'interact', 'buy', 'sell', 'craft', 'recover', 'party', 'campaign-start'].includes(command.type)) return { valid: false, events: [] };
    if ((session.combatPacingVersion ?? 0) < 1) {
      for (const floor of [...(session.floors ?? []), session.world].filter(Boolean)) for (const enemy of floor.enemies ?? []) {
        const ratio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
        enemy.maxHp = Math.ceil((enemy.maxHp ?? content().enemies[enemy.type]?.hp ?? 1) * 1.3); enemy.hp = Math.max(1, Math.ceil(enemy.maxHp * ratio));
      }
      session.combatPacingVersion = 1;
    }
    session.campaign.discoveries ??= [];
    const player = session.player, floor = activeFloor(session), map = floor.map, events = [];
    const moveOrigin = { x: player.x, y: player.y, map: followerFloorKey(session) };
    let freeAction = false;
    session.campaign.metCompanions ??= []; session.campaign.companionConversations ??= []; session.campaign.followerPositions ??= {};
    if (command.type === 'cast' && session.location === 'town') return { valid: false, events };
    if (session.location !== 'town' && player.effects.some((effect) => effect.type === 'freeze' || effect.type === 'stun')) {
      session.turn += 1; recordCommand(session, command); addLog(session, 'You cannot act while stunned.'); enemyTurn(session, events); visibleCells(session);
      return { valid: true, events: [{ type: 'status', entityId: 'player', status: 'stun' }, ...events] };
    }
    if (command.type === 'move') {
      const direction = DIRECTIONS.find(([x, y]) => x === command.dx && y === command.dy);
      if (!direction) return { valid: false, events };
      const maxSteps = command.pathStep === true || command.slow === true ? 1 : movementSpeed(session) + (command.sprint === true ? 1 : 0);
      for (let step = 0; step < maxSteps; step += 1) {
        const nx = player.x + direction[0], ny = player.y + direction[1];
        const enemy = floor.enemies.find((entry) => entry.x === nx && entry.y === ny);
        if (enemy) {
          const critical = roll(session, 0, 99) < Math.min(35, Math.max(2, 5 + Math.floor((attribute(session, 'dex') - 10) / 2) + (player.perks?.precision ?? 0) * 3));
          damageEnemy(session, enemy, (playerDamage(session) + roll(session, 0, 2)) * (critical ? 1.5 : 1), events);
          if (critical) { addLog(session, 'Critical hit!'); events.push({ type: 'critical', targetId: enemy.id }); }
          if (enemy.hp > 0 && equipmentBonus(session, 'fire') > 0 && roll(session, 0, 99) < 25) applyStatus(enemy.effects ??= [], 'burn', 2, equipmentBonus(session, 'fire'));
          break;
        }
        const tile = map.cells[ny]?.[nx];
        if (tile !== '.' && tile !== '>') {
          if (step === 0) return { valid: false, events };
          break;
        }
        player.x = nx; player.y = ny; events.push({ type: 'move', entityId: 'player' });
        const lootIndex = floor.items.findIndex((item) => item.x === nx && item.y === ny);
        if (lootIndex >= 0) {
          const [loot] = floor.items.splice(lootIndex, 1);
          if (addItem(session, loot.definitionId, loot.quantity)) {
            rememberFieldFind(session, loot);
            addLog(session, `Picked up ${content().items.find((item) => item.id === loot.definitionId)?.name ?? 'an item'}.`);
            events.push({ type: 'loot', itemId: loot.definitionId, x: loot.x, y: loot.y });
          }
          else { floor.items.push(loot); addLog(session, 'Your pack is full.'); }
        }
        if (tile === '>') {
          if (session.location === 'town') {
            ensureWorld(session);
            session.location = 'world'; session.status = 'playing'; session.player.x = session.world.map.start.x; session.player.y = session.world.map.start.y;
            addLog(session, 'You leave Wayfarer’s Rest for the Whispering Wilds.'); events.push({ type: 'transition', location: 'world' });
          } else if (session.location === 'dungeon') transition(session, events);
          break;
        }
      }
    } else if (command.type === 'wait') {
      // A deliberate wait is a valid turn.
    } else if (command.type === 'equip') {
      const item = player.inventory.find((entry) => entry.id === command.itemId);
      const definition = content().items.find((entry) => entry.id === item?.definitionId);
      if (!definition || definition.slot === 'consumable') return { valid: false, events };
      let slot = definition.slot;
      if (slot === 'ring1' || slot === 'ring2') slot = !player.equipment.ring1 ? 'ring1' : !player.equipment.ring2 ? 'ring2' : slot;
      const old = player.equipment[slot]; player.equipment[slot] = definition.id;
      player.inventory = player.inventory.filter((entry) => entry.id !== item.id);
      if (old) addItem(session, old);
      if (definition.hp) { player.maxHp = Math.max(1, player.maxHp + definition.hp); player.hp = Math.min(player.hp, player.maxHp); }
      if (definition.manaMax) { player.maxMana = Math.max(0, player.maxMana + definition.manaMax); player.mana = Math.min(player.mana, player.maxMana); }
      addLog(session, `Equipped ${definition.name}.`); events.push({ type: 'equip', itemId: definition.id });
    } else if (command.type === 'allocate') {
      if (player.attributePoints < 1 || !Object.hasOwn(player.attributes, command.attribute) || player.attributes[command.attribute] >= 100) return { valid: false, events };
      player.attributes[command.attribute] += 1; player.attributePoints -= 1;
      if (command.attribute === 'vit') { player.maxHp += 5; player.hp = Math.min(player.maxHp, player.hp + 5); }
      if (command.attribute === 'int') { player.maxMana += 2; player.mana = Math.min(player.maxMana, player.mana + 2); }
      freeAction = true; addLog(session, `${command.attribute.toUpperCase()} increased.`); events.push({ type: 'attribute', attribute: command.attribute });
    } else if (command.type === 'perk') {
      if (player.perkPoints < 1 || !['power', 'focus', 'bulwark', 'precision'].includes(command.perk)) return { valid: false, events };
      player.perkPoints -= 1; player.perks ??= {}; player.perks[command.perk] = (player.perks[command.perk] ?? 0) + 1;
      if (command.perk === 'focus') { player.maxMana += 10; player.mana = Math.min(player.maxMana, player.mana + 10); }
      freeAction = true; addLog(session, `Perk acquired: ${command.perk}.`); events.push({ type: 'perk', perk: command.perk });
    } else if (command.type === 'learn') {
      const skill = content().talentTree.find((entry) => entry.id === command.skillId);
      if (!skill || skillStatus(session, skill) !== 'available') return { valid: false, events };
      player.skills ??= []; player.skills.push(skill.id); player.perkPoints -= 1;
      if (skill.passive === 'health') { player.maxHp += 20; player.hp += 20; }
      freeAction = true; addLog(session, `${skill.branch} talent learned: ${skill.name}.`);
      events.push({ type: 'skill', skillId: skill.id, abilityId: skill.ability });
    } else if (command.type === 'specialize') {
      if (player.level < 10 || player.specialization || !Object.hasOwn(SPECIALIZATIONS, command.specialization)) return { valid: false, events };
      player.specialization = command.specialization;
      if (command.specialization === 'arcanist') { player.maxMana += 12; player.mana = Math.min(player.maxMana, player.mana + 12); }
      addLog(session, `${SPECIALIZATIONS[command.specialization].name} path chosen. New specialization talents are now available.`);
      events.push({ type: 'specialization', specialization: command.specialization }); freeAction = true;
    } else if (command.type === 'mastery') {
      const path = MASTERY_PATHS[player.specialization] ?? [];
      const mastery = path.find((entry) => entry.id === command.masteryId);
      if (!mastery || !masteryAvailable(session, mastery.id)) return { valid: false, events };
      player.masteries ??= {}; player.masteries[mastery.id] = masteryRank(session, mastery.id) + 1; player.masteryPoints -= 1;
      if (mastery.id === 'hardy') { player.maxHp += 12; player.hp += 12; }
      if (mastery.id === 'channeler') { player.maxMana += 8; player.mana += 8; }
      addLog(session, `${mastery.name} mastery increased to rank ${player.masteries[mastery.id]}.`);
      events.push({ type: 'mastery', masteryId: mastery.id, rank: player.masteries[mastery.id] }); freeAction = true;
    } else if (command.type === 'use') {
      const index = player.inventory.findIndex((entry) => entry.id === command.itemId), item = player.inventory[index];
      const definition = content().items.find((entry) => entry.id === item?.definitionId);
      if (!definition || definition.slot !== 'consumable' || (player.hp === player.maxHp && definition.heal) || (player.mana === player.maxMana && definition.mana)) return { valid: false, events };
      const healingBonus = (player.skills?.includes('fieldcraft') ? 1.25 : 1) * (player.specialization === 'warden' ? 1 + masteryRank(session, 'fieldMedic') * .1 : 1);
      player.hp = Math.min(player.maxHp, player.hp + Math.floor((definition.heal ?? 0) * healingBonus)); player.mana = Math.min(player.maxMana, player.mana + (definition.mana ?? 0));
      item.quantity -= 1; if (!item.quantity) player.inventory.splice(index, 1);
      addLog(session, `Used ${definition.name}.`); events.push({ type: 'heal', entityId: 'player' });
    } else if (command.type === 'cast') {
      const ability = unlockedAbilities(session).find((entry) => entry.id === command.abilityId);
      if (!ability || player.mana < ability.mana || (player.cooldowns[ability.id] ?? 0) > 0) return { valid: false, events };
      const targets = floor.enemies.filter((enemy) => Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y) <= ability.range && hasLineOfSight(map, player.x, player.y, enemy.x, enemy.y));
      const target = command.targetId ? targets.find((enemy) => enemy.id === command.targetId) ?? null : targets.length === 1 ? targets[0] : null;
      if (ability.damage && !target) return { valid: false, events };
      if (ability.heal && player.hp === player.maxHp) return { valid: false, events };
      if (ability.move) {
        const dx = Math.sign(command.dx), dy = Math.sign(command.dy);
        if (!dx && !dy || dx && dy) return { valid: false, events };
        let x = player.x, y = player.y, moved = false;
        for (let step = 0; step < ability.range; step += 1) {
          const nx = x + dx, ny = y + dy;
          if (map.cells[ny]?.[nx] !== '.' || floor.enemies.some((enemy) => enemy.x === nx && enemy.y === ny)) break;
          x = nx; y = ny; moved = true;
        }
        if (!moved) return { valid: false, events };
        player.x = x; player.y = y; events.push({ type: 'move', entityId: 'player' });
      }
      player.mana -= ability.mana; player.cooldowns[ability.id] = ability.cooldown + 1;
      if (ability.damage) {
        const hits = ability.radius ? floor.enemies.filter((enemy) => Math.abs(enemy.x - target.x) + Math.abs(enemy.y - target.y) <= ability.radius) : [target];
        for (const enemy of hits) {
          const isSpell = ability.type !== 'physical';
          const spellBonus = (isSpell && player.skills?.includes('spellcraft') ? 1.25 : 1) * (isSpell && player.specialization === 'arcanist' ? 1.1 + masteryRank(session, 'elementalist') * .07 : 1);
          const specWeaponBonus = !isSpell && player.specialization === 'vanguard' ? 1.12 : 1;
          const raw = Math.floor((playerDamage(session) * ability.damage + attribute(session, 'int') * .4) * spellBonus * specWeaponBonus) + roll(session, 0, 2);
          const critical = roll(session, 0, 99) < Math.min(45, Math.max(2, 5 + Math.floor((attribute(session, 'dex') - 10) / 2) + (player.perks?.precision ?? 0) * 3 + (player.specialization === 'warden' ? 5 + masteryRank(session, 'deadeye') * 3 : 0)));
          damageEnemy(session, enemy, critical ? Math.floor(raw * 1.5) : raw, events);
          const statusBonus = player.specialization === 'arcanist' && isSpell ? masteryRank(session, 'spellweaver') * 8 : 0;
          if (ability.status && enemy.hp > 0 && roll(session, 0, 99) < Math.min(95, (ability.statusChance ?? 35) + statusBonus)) applyStatus(enemy, ability.status, 2, 2);
        }
      }
      if (ability.heal) { const bonus = (player.skills?.includes('fieldcraft') ? 1.25 : 1) * (player.specialization === 'warden' ? 1 + masteryRank(session, 'fieldMedic') * .1 : 1); player.hp = Math.min(player.maxHp, player.hp + Math.floor(ability.heal * bonus)); events.push({ type: 'heal', entityId: 'player' }); }
      if (ability.defense) player.effects.push({ type: 'ward', value: ability.defense, duration: ability.duration });
      addLog(session, `${ability.name}.`); events.push({ type: 'cast', abilityId: ability.id });
    } else if (command.type === 'party') {
      const companionId = command.companionId;
      if (!session.campaign.recruited.includes(companionId)) return { valid: false, events, message: 'You have not recruited that companion.' };
      const inParty = session.campaign.party.includes(companionId);
      if (command.join === false || inParty) session.campaign.party = session.campaign.party.filter((id) => id !== companionId);
      else if (session.campaign.party.length < content().campaign.partyLimit) session.campaign.party.push(companionId);
      else return { valid: false, events, message: `Your active party is full (${content().campaign.partyLimit}). Dismiss someone first.` };
      const companion = content().campaign.companions.find((entry) => entry.id === companionId);
      if (inParty || command.join === false) delete session.campaign.followerPositions[companionId];
      else placeFollowersNearPlayer(session, [companionId]);
      addLog(session, inParty || command.join === false ? `${companion.name} waits at camp.` : `${companion.name} joins your active party.`);
      events.push({ type: 'party', companionId, joined: !(inParty || command.join === false) }); freeAction = true;
    } else if (command.type === 'recruit') {
      const companion = content().campaign.companions.find((entry) => entry.id === command.companionId);
      if (!companion || !session.campaign.metCompanions.includes(companion.id) || !session.campaign.companionConversations.includes(companion.id) || session.campaign.recruited.includes(companion.id)) return { valid: false, events };
      session.campaign.recruited.push(companion.id); session.campaign.bonds[companion.id] ??= 0;
      const joined = session.campaign.party.length < content().campaign.partyLimit;
      if (joined) session.campaign.party.push(companion.id);
      const actor = floor.actors?.find((entry) => entry.companionId === companion.id);
      session.campaign.followerPositions[companion.id] = { map: followerFloorKey(session), x: actor?.x ?? player.x, y: actor?.y ?? player.y };
      const message = joined ? `${companion.name} agrees to travel with you and joins the company.` : `${companion.name} agrees to travel with you, but waits at camp because your party is full.`;
      addLog(session, message); events.push({ type: 'recruit', companionId: companion.id, joined, message }); freeAction = true;
    } else if (command.type === 'campaign-start') {
      const chapter = content().campaign.chapters.find((entry) => entry.id === command.chapterId);
      if (session.location !== 'town' || !session.quest.completed || session.campaign.chapterId || !chapter || chapter !== content().campaign.chapters.find((entry) => !session.campaign.completed.includes(entry.id))) return { valid: false, events };
      startCampaignChapter(session, chapter); addLog(session, `Campaign briefing accepted: ${chapter.title}.`); events.push({ type: 'panel', panel: 'quest' }); freeAction = true;
    } else if (command.type === 'companion-talk') {
      const companion = content().campaign.companions.find((entry) => entry.id === command.companionId);
      if (!companion || !session.campaign.metCompanions.includes(companion.id)) return { valid: false, events };
      session.campaign.companionConversations ??= [];
      if (session.campaign.recruited.includes(companion.id)) {
        const bond = session.campaign.bondCompleted.includes(companion.id) ? 'personal quest complete' : `bond ${session.campaign.bonds[companion.id] ?? 0}/${content().campaign.bondGoal}`;
        const message = `${companion.name}: “${companion.dialogue}” · ${companion.personalQuest} · ${bond}.`;
        addLog(session, message); events.push({ type: 'interaction', targetId: `companion-${companion.id}`, x: player.x, y: player.y, message });
        events.push({ type: 'panel', panel: 'companion-chat', companionId: companion.id }); freeAction = true;
      } else {
        if (!session.campaign.companionConversations.includes(companion.id)) session.campaign.companionConversations.push(companion.id);
        const message = `${companion.name} tells you about “${companion.personalQuest}.” You agree to travel together and learn what the road brings.`;
        addLog(session, message); events.push({ type: 'interaction', targetId: `companion-${companion.id}`, x: player.x, y: player.y, message });
        events.push({ type: 'panel', panel: 'companion-invite', companionId: companion.id }); freeAction = true;
      }
    } else if (command.type === 'interact') {
      if (typeof command.target === 'string' && command.target.startsWith('ending:')) {
        const ending = content().campaign.endings.find((entry) => entry.id === command.target.slice('ending:'.length));
        if (!ending || session.location !== 'town' || session.campaign.completed.length !== content().campaign.chapters.length) return { valid: false, events };
        if (session.campaign.ending) return { valid: false, events, message: 'Your company has already chosen the ember’s fate.' };
        session.campaign.ending = ending.id; const message = `Ending chosen · ${ending.title}. ${ending.description}`;
        addLog(session, message); events.push({ type: 'interaction', targetId: 'campaign-ending', x: player.x, y: player.y, message });
        recordCommand(session, command); visibleCells(session); return { valid: true, events };
      }
      if (typeof command.target === 'string' && command.target.startsWith('region:')) {
        const regionId = command.target.slice('region:'.length);
        if (!unlockedRegions(session).includes(regionId)) return { valid: false, events, message: 'That road is not open yet.' };
        session.campaign.regionId = regionId; session.world = createWorld(session.seed, regionId);
        openWorldGround(session);
        restoreWorldDiscovery(session, session.world);
        syncWorldCompanions(session);
        session.location = 'world'; session.status = 'playing'; player.x = session.world.map.start.x; player.y = session.world.map.start.y;
        placeFollowersNearPlayer(session);
        const region = content().campaign.regions.find((entry) => entry.id === regionId);
        const name = region?.name ?? 'Whispering Wilds';
        addLog(session, `You travel to ${name}.`); events.push({ type: 'transition', location: 'world', regionId });
        recordCommand(session, command); visibleCells(session); return { valid: true, events };
      }
      const nearbyItem = floor.items.find((entry) => entry.id === command.target && !entry.hidden);
      if (nearbyItem) {
        if (Math.abs(nearbyItem.x - player.x) + Math.abs(nearbyItem.y - player.y) > 1) return { valid: false, events, message: 'Move beside the item first.' };
        if (!addItem(session, nearbyItem.definitionId, nearbyItem.quantity)) return { valid: false, events, message: 'Your pack is full.' };
        floor.items.splice(floor.items.indexOf(nearbyItem), 1);
        rememberFieldFind(session, nearbyItem);
        const itemName = content().items.find((entry) => entry.id === nearbyItem.definitionId)?.name ?? 'item';
        addLog(session, `Collected ${itemName}.`); events.push({ type: 'loot', targetId: nearbyItem.id, itemId: nearbyItem.definitionId, x: nearbyItem.x, y: nearbyItem.y });
      } else if (typeof command.target === 'string' && command.target.startsWith('feature:')) {
        const index = Number(command.target.slice('feature:'.length)), feature = floor.features?.[index];
        if (!Number.isSafeInteger(index) || !feature || Math.abs(feature.x - player.x) + Math.abs(feature.y - player.y) > 1) return { valid: false, events, message: 'Move beside the landmark first.' };
        if (feature.shortcutGate) {
          if (feature.opened) return { valid: false, events, message: 'The shortcut gate is already open.' };
          feature.opened = true; map.cells[feature.y][feature.x] = '.';
          const message = 'The old gate lurches aside. The marked loop is now open as a shortcut between the connected passages.';
          addLog(session, message); events.push({ type: 'interaction', targetId: feature.id, x: feature.x, y: feature.y, message }); freeAction = true;
          recordCommand(session, command); visibleCells(session); return { valid: true, events };
        }
        if (feature.secretDoor) {
          if (feature.opened) return { valid: false, events, message: 'The hidden passage is already open.' };
          feature.opened = true; map.cells[feature.y][feature.x] = '.';
          for (const point of feature.secretRoom) map.cells[point.y][point.x] = '.';
          const reward = floor.items.find((item) => item.id === `hidden-cache-loot-${session.activeFloor + 1}`);
          if (reward) reward.hidden = false;
          const message = 'You find a seam in the stone. It shifts open, revealing a forgotten cache.';
          addLog(session, message); events.push({ type: 'interaction', targetId: feature.id, x: feature.x, y: feature.y, message });
          events.push({ type: 'discovery', site: feature.id, x: feature.x, y: feature.y }); freeAction = true;
          recordCommand(session, command); visibleCells(session); return { valid: true, events };
        }
        if (feature.lore) {
          const firstRead = !feature.read; feature.read = true;
          const message = firstRead ? `You decipher the inscription. ${feature.lore} (+15 XP)` : `You have already recorded this inscription: “${feature.lore}”`;
          if (firstRead) awardXp(session, 15);
          addLog(session, message); events.push({ type: 'interaction', targetId: feature.id, x: feature.x, y: feature.y, message });
          if (firstRead) events.push({ type: 'discovery', site: feature.id, x: feature.x, y: feature.y });
          freeAction = true; recordCommand(session, command); visibleCells(session); return { valid: true, events };
        }
        const lockedDoor = ['🚪', '🏠', '🏘️'].includes(feature.glyph);
        const name = feature.name ?? ({ '🔥': 'Wayfarer’s fire', '🐴': 'Stable', '🏠': 'Town house', '🌳': 'Old tree', '⛲': 'Town fountain', '🏘️': 'Market homes', '🌉': 'Old bridge' })[feature.glyph] ?? 'Landmark';
        const message = lockedDoor ? 'Locked. The door will not open.' : `You inspect ${name}.`;
        addLog(session, message); events.push({ type: 'interaction', targetId: `feature:${index}`, x: feature.x, y: feature.y, message, locked: lockedDoor }); freeAction = true;
      } else if (session.location === 'dungeon' && command.target === 'stairs' && Math.abs(map.exit.x - player.x) + Math.abs(map.exit.y - player.y) <= 1) {
        const boss = floor.enemies.find((enemy) => enemy.type === 'boss');
        if (boss) {
          const message = `${boss.name ?? 'The Hollow King'} bars the stairs.`; addLog(session, message);
          events.push({ type: 'interaction', targetId: 'stairs', x: map.exit.x, y: map.exit.y, message }); freeAction = true;
        } else transition(session, events);
      } else if (session.location === 'world') {
        const actor = floor.actors?.find((entry) => entry.id === command.target);
        if (!actor || Math.abs(actor.x - player.x) + Math.abs(actor.y - player.y) > 1) return { valid: false, events };
        if (actor.id === 'town-gate') {
          session.location = 'town'; session.status = 'town'; player.x = session.town.map.start.x; player.y = session.town.map.start.y;
          addLog(session, 'You return to Wayfarer’s Rest.'); events.push({ type: 'transition', location: 'town' });
        } else if (actor.id === 'campaign-guide') {
          const chapter = currentChapter(session);
          if (!chapter) { addLog(session, 'The envoy asks you to visit the Wayfarer’s Rest quest board.'); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message: 'No expedition is active. Check the quest board.' }); }
          else if (session.world.regionId !== chapter.region) return { valid: false, events, message: 'This envoy is waiting for a different expedition.' };
          else {
            session.campaign.stage = Math.max(session.campaign.stage, 1);
            addLog(session, `${chapter.stages[0]}. ${chapter.premise}`);
            events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message: `${chapter.title} · ${chapter.premise}` });
          }
          freeAction = true;
        } else if (actor.id === 'forgotten-temple') {
          const chapter = currentChapter(session);
          if (chapter) {
            const region = content().campaign.regions.find((entry) => entry.id === chapter.region);
            if (session.world.regionId !== chapter.region) return { valid: false, events, message: `The expedition begins in ${region?.name ?? chapter.region}. Travel there first.` };
            if (session.campaign.stage < 1) return { valid: false, events, message: `Speak with the ${region?.name ?? ''} envoy first.` };
            session.campaign.stage = Math.max(session.campaign.stage, 2);
            addLog(session, `${chapter.stages[1]}.`);
          }
          const quest = session.sideQuests.find((entry) => entry.id === 'temple-site');
          if (!chapter && session.world.regionId === 'whispering-wilds' && quest && !quest.completed) { quest.completed = true; player.gold += 20; awardXp(session, 35); addLog(session, 'The temple entrance is found. Quest reward: 20 gold and 35 XP.'); }
          session.location = 'dungeon'; session.status = 'playing'; player.x = session.floors[session.activeFloor].map.start.x; player.y = session.floors[session.activeFloor].map.start.y;
          if (chapter) addLog(session, `You enter ${chapter.title}, floor 1 of 3.`);
          else if (session.quest.active && !session.quest.completed) { session.quest.stage = Math.max(session.quest.stage ?? 1, 2); addLog(session, `Main quest step: ${content().quest.stages[1]}.`); }
          addLog(session, `You enter floor ${session.activeFloor + 1}.`); events.push({ type: 'transition', floor: session.activeFloor + 1 });
        } else if (actor.id === 'whispering-grove') {
          const siteKey = `${session.world.regionId}:whispering-grove`, firstVisit = !session.campaign.discoveries.includes(siteKey);
          if (firstVisit) { session.campaign.discoveries.push(siteKey); if (!floor.visitedSites.includes(actor.id)) floor.visitedSites.push(actor.id); addLog(session, 'You discover the Whispering Grove. Its old stones mark a safe rest point.'); }
          events.push({ type: firstVisit ? 'discovery' : 'interaction', site: actor.id, x: actor.x, y: actor.y, message: firstVisit ? 'You discover the Whispering Grove. Its old stones mark a safe rest point.' : 'The grove is quiet now.' }); freeAction = true;
        } else if (actor.id === 'regional-landmark') {
          const region = content().campaign.regions.find((entry) => entry.id === actor.regionId), siteKey = `${actor.regionId}:regional-landmark`;
          const firstVisit = !session.campaign.discoveries.includes(siteKey);
          if (firstVisit) {
            session.campaign.discoveries.push(siteKey); floor.visitedSites.push(siteKey);
            session.player.gold += 35; awardXp(session, 60);
            if (region?.relicItem && !addItem(session, region.relicItem)) floor.items.push({ id: `regional-relic-${actor.regionId}`, x: actor.x, y: actor.y, definitionId: region.relicItem, quantity: 1 });
            const message = `You discover ${region?.landmark ?? actor.name}, a landmark overlooking ${region?.subtitle ?? 'the region'}. ${region?.landmarkLore ?? 'An old inscription marks the road.'} +35 gold · +60 XP · ${content().items.find((item) => item.id === region?.relicItem)?.name ?? 'a relic'}.`;
            addLog(session, message); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message });
            events.push({ type: 'discovery', site: siteKey, x: actor.x, y: actor.y });
          } else {
            const message = `${region?.landmark ?? actor.name} · ${region?.subtitle ?? 'Regional landmark'}. ${region?.landmarkLore ?? 'An old inscription marks the road.'} Its relic has already been claimed.`;
            addLog(session, message); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message });
          }
          freeAction = true;
        } else if (actor.id === 'missing-merchant') {
          const quest = session.sideQuests.find((entry) => entry.id === 'missing-merchant');
          if (!quest?.active) return { valid: false, events, message: 'Ask at the town quest board first.' };
          if (!quest.completed) { quest.completed = true; player.gold += content().sideQuest.rewardGold; awardXp(session, content().sideQuest.rewardXp); addLog(session, 'You guide the missing merchant home. Reward: 45 gold and 60 XP.'); }
          events.push({ type: 'quest', questId: quest.id }); freeAction = true;
        } else if (actor.companionId) {
          const companion = content().campaign.companions.find((entry) => entry.id === actor.companionId);
          if (!companion) return { valid: false, events };
          if (!session.campaign.metCompanions.includes(companion.id)) {
            session.campaign.metCompanions.push(companion.id);
            const message = `Friendly · ${companion.name}. They introduce themself: “${companion.dialogue}”`;
            addLog(session, message); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message });
          } else if (!session.campaign.recruited.includes(companion.id)) {
            const talked = session.campaign.companionConversations.includes(companion.id);
            const message = talked ? `${companion.name} is ready to discuss traveling together.` : `${companion.name} has more to say about “${companion.personalQuest}.”`;
            addLog(session, message); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message });
            events.push({ type: 'panel', panel: talked ? 'companion-invite' : 'companion', companionId: companion.id });
          } else {
            const joined = session.campaign.party.includes(companion.id);
            const message = joined ? `Friendly · ${companion.name} is travelling with you.` : `Friendly · ${companion.name} is waiting at camp. Manage your company in Character.`;
            addLog(session, message); events.push({ type: 'interaction', targetId: actor.id, x: actor.x, y: actor.y, message });
          }
          freeAction = true;
        }
      } else if (session.location === 'town') {
        const actor = floor.actors.find((entry) => entry.id === command.target);
        if (actor) {
          if (Math.abs(actor.x - player.x) + Math.abs(actor.y - player.y) > 1) return { valid: false, events, message: `Move next to ${actor.name} first.` };
          if (actor.id === 'merchant') { recordCommand(session, command); events.push({ type: 'panel', panel: 'merchant' }); return { valid: false, events }; }
          else if (actor.id === 'quest') {
            if (session.quest.completed) {
              let chapter = currentChapter(session);
              if (!chapter) chapter = content().campaign.chapters.find((entry) => !session.campaign.completed.includes(entry.id));
              if (!chapter) addLog(session, 'The Cinder Concord is complete. Your company’s story is yours to continue.');
              else if (!session.campaign.chapterId) {
                const regionName = content().campaign.regions.find((entry) => entry.id === chapter.region)?.name ?? chapter.region;
                events.push({ type: 'panel', panel: 'campaign-briefing', chapterId: chapter.id, message: `Campaign briefing: ${chapter.title}. Travel to ${regionName} and enter its marked site.` });
                return { valid: false, events };
              } else addLog(session, `Campaign briefing: ${chapter.title} is already active.`);
            } else {
              const alreadyAccepted = session.quest.active;
              session.quest.active = true; session.quest.stage = Math.max(session.quest.stage ?? 0, 1);
              const sideQuest = session.sideQuests.find((entry) => entry.id === 'missing-merchant'); if (sideQuest) sideQuest.active = true;
              const weaponQuest = session.sideQuests.find((entry) => entry.id === content().weaponQuest.id); if (weaponQuest) weaponQuest.active = true;
              if (!alreadyAccepted) {
                addLog(session, `Quest accepted: ${content().quest.name}.`); addLog(session, `Side quest accepted: ${content().sideQuest.name}.`);
                addLog(session, `Weapon quest accepted: ${content().weaponQuest.name}.`);
              }
            }
            recordCommand(session, command); events.push({ type: 'panel', panel: 'quest' }); return { valid: true, events };
          }
          recordCommand(session, command); events.push({ type: 'panel', panel: 'recovery' }); return { valid: false, events };
        }
        if (command.target === 'gate' && Math.abs(map.exit.x - player.x) + Math.abs(map.exit.y - player.y) <= 1) {
          ensureWorld(session);
          session.location = 'world'; session.status = 'playing'; player.x = session.world.map.start.x; player.y = session.world.map.start.y;
          addLog(session, 'You leave Wayfarer’s Rest for the Whispering Wilds.'); events.push({ type: 'transition', location: 'world' });
        } else return { valid: false, events, message: 'Move next to an exit or town service.' };
      } else return { valid: false, events };
    } else if (command.type === 'buy') {
      if (session.location !== 'town' || !nearTownActor(session, 'merchant')) return { valid: false, events };
      const definition = content().items.find((item) => item.id === command.itemId && content().merchant.stock.includes(item.id));
      if (!definition || player.gold < definition.value || !addItem(session, definition.id)) return { valid: false, events };
      player.gold -= definition.value; addLog(session, `Bought ${definition.name} for ${definition.value} gold.`); events.push({ type: 'buy', itemId: definition.id });
    } else if (command.type === 'sell') {
      if (session.location !== 'town' || !nearTownActor(session, 'merchant')) return { valid: false, events };
      const index = player.inventory.findIndex((item) => item.id === command.itemId), item = player.inventory[index];
      const definition = content().items.find((entry) => entry.id === item?.definitionId);
      if (!definition) return { valid: false, events };
      const quantity = item.quantity > 1 ? 1 : item.quantity; item.quantity -= quantity; if (!item.quantity) player.inventory.splice(index, 1);
      const price = Math.max(1, Math.floor(definition.value / 2)); player.gold += price * quantity;
      addLog(session, `Sold ${definition.name} for ${price * quantity} gold.`); events.push({ type: 'sell', itemId: definition.id });
    } else if (command.type === 'craft') {
      if (session.location !== 'town' || !nearTownActor(session, 'merchant')) return { valid: false, events };
      const recipes = { 'iron-sword': { cost: 15, consumes: 'rusty-sword' }, 'greater-potion': { cost: 10, consumes: 'small-potion', count: 2 }, emberblade: { cost: 20, consumes: 'iron-sword' } };
      const recipe = recipes[command.itemId], ingredientIndex = recipe && player.inventory.findIndex((item) => item.definitionId === recipe.consumes && item.quantity >= (recipe.count ?? 1));
      if (!recipe || ingredientIndex < 0 || player.gold < recipe.cost) return { valid: false, events };
      const outputStack = player.inventory.find((item) => item.definitionId === command.itemId && item.quantity < 99);
      const ingredient = player.inventory[ingredientIndex], ingredientRemoved = ingredient.quantity === (recipe.count ?? 1);
      if (!outputStack && player.inventory.length >= 24 && !ingredientRemoved) return { valid: false, events };
      ingredient.quantity -= recipe.count ?? 1; if (!ingredient.quantity) player.inventory.splice(ingredientIndex, 1);
      player.gold -= recipe.cost;
      if (!addItem(session, command.itemId)) throw new Error('Crafting capacity changed unexpectedly.');
      addLog(session, `Crafted ${content().items.find((item) => item.id === command.itemId).name}.`); events.push({ type: 'craft', itemId: command.itemId });
    } else if (command.type === 'recover') {
      if (session.location !== 'town' || !nearTownActor(session, 'healer')) return { valid: false, events };
      const cost = player.hp < player.maxHp || player.mana < player.maxMana ? 10 : 0;
      if (player.gold < cost) return { valid: false, events };
      player.gold -= cost; player.hp = player.maxHp; player.mana = player.maxMana;
      while (player.recoverable.length && player.inventory.length < 24) player.inventory.push(player.recoverable.shift());
      addLog(session, 'The shrine restores your health and mana.'); events.push({ type: 'heal', entityId: 'player' });
    }
    if (followerFloorKey(session) !== moveOrigin.map) placeFollowersNearPlayer(session);
    else if (command.type === 'move') movePartyFollowers(session, moveOrigin, events);
    if (freeAction) { recordCommand(session, command); visibleCells(session); return { valid: true, events }; }
    session.turn += 1;
    recordCommand(session, command);
    if (session.status === 'playing' && session.location !== 'town') enemyTurn(session, events);
    const visible = visibleCells(session);
    return session.projectedWorld ? { valid: true, events, visible } : { valid: true, events };
  }

  function replay(seed, commands, character, projected = false) {
    const session = createSession(seed, character);
    if (projected) useOpenTerrain(session);
    for (const command of commands) {
      const result = act(session, command);
      if (!result.valid && !result.events.some((event) => event.type === 'panel')) throw new Error('Replay command is no longer valid.');
    }
    return session;
  }
  window.AfterglowRpgEngine = Object.freeze({ createSession, act, replay, visibleCells, generateMap, createRng, activeFloor, pathBetween, useOpenTerrain, playerDamage, attribute, movementSpeed, pathTo, content, skillStatus, unlockedAbilities, unlockedRegions, maxPlayerLevel: MAX_PLAYER_LEVEL, specializations: SPECIALIZATIONS, masteryPaths: MASTERY_PATHS, masteryRank, masteryAvailable, xpToNextLevel: (level) => level * 100 });
})();
