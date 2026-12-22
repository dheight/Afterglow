'use strict';

globalThis.AfterglowLongWatch = (() => {
  const { W, H, STEP, box, dot, line, label, clamp, axis, random } = globalThis.AfterglowArcade;
  const { point, bearing, distance, heading, turn, cuboid, camera, palettes, firstPersonLook, mapHeading } = globalThis.AfterglowGame3D;
  const DAY = 74;
  const CELL = 7;
  const BOUNDS = { minX: -98, maxX: 98, minZ: -21, maxZ: 189, cols: 29, rows: 31 };
  const WEIGHT = { food: .65, water: 1, raw: 1, bandage: .14, cloth: .24, wood: 1.25, match: .08,
    ammo: .14, coat: 1.6, radio: 1.4, battery: .52, fuel: 2.2, medkit: .58, filter: .24, cell: .16, lure: .24, fuse: .38, tarp: 1.73 };
  const NAMES = { food: 'Food', water: 'Water', raw: 'Raw water', bandage: 'Bandage', cloth: 'Cloth', wood: 'Wood',
    match: 'Matches', ammo: 'Rounds', coat: 'Coat', radio: 'Radio', battery: 'Battery', fuel: 'Fuel',
    medkit: 'Medkit', filter: 'Filter', cell: 'Lamp cell', lure: 'Noise lure', fuse: 'Ignition fuse', tarp: 'Packed tarp' };
  const itemActions = { food: 'eat', water: 'drink', bandage: 'bandage', medkit: 'aid', coat: 'equip',
    cell: 'charge', filter: 'filter', lure: 'lure', ammo: 'reload' };
  const areas = [
    ['campsite', 'Trail Camp', 0, 10], ['village', 'Alder Village', -31, 30], ['station', 'Truck Yard', 38, 31],
    ['trader', 'Mill Keeper', 24, 77], ['spring', 'Old Pump', -22, 78], ['relay', 'North Relay', -49, 116],
    ['boathouse', 'Boathouse', 66, 109], ['shelter', 'Ridge Shelter', -26, 164], ['ferry', 'Ferry Landing', 67, 161],
    ['ranger', 'Ranger Cabin', -57, 48], ['workshop', 'Service Workshop', 52, 128],
    ['lookout', 'Survey Post', -16, 112],
    ['depot', 'Maintenance Depot', -73, 123], ['service', 'Service Road', -65, 169],
  ];
  const routePlans = ['Automatic', 'Ridge', 'Ferry', 'Off', 'Service road'];
  const extractionPlans = { shelter: 1, ferry: 2, service: 4 };
  const fieldRanks = ['New arrival', 'Trailwise', 'Field hand', 'Basin guide'];
  const reportSites = ['ranger', 'lookout', 'depot'];
  const loadouts = {
    standard: { name: 'Trail kit', magazine: 3, bag: { food: 1, water: 1, bandage: 1, ammo: 3 } },
    scout: { name: 'Scout kit', magazine: 2, bag: { water: 1, bandage: 1, cloth: 1, lure: 2 } },
    medic: { name: 'Medic kit', magazine: 2, bag: { water: 1, bandage: 2, medkit: 1, filter: 1 } },
    mechanic: { name: 'Mechanic kit', magazine: 1, bag: { water: 1, food: 1, fuse: 1, cell: 1 } },
    storm: { name: 'Storm expedition', magazine: 2, bag: { food: 1, water: 1, bandage: 1, cloth: 2, wood: 1 } },
  };

  function riverCenter(x) { return 62 + 6 * Math.sin(x * .071); }
  function river(z, x) { return Math.abs(z - riverCenter(x)) < 4.1; }
  const bridge = x => Math.abs(x - 5) < 4 || Math.abs(x + 54) < 3.5;
  const ford = x => Math.abs(x - 48) < 3.25;
  const crossings = [
    { x: 5, name: 'Mill Bridge', width: 4 }, { x: -54, name: 'West Bridge', width: 3.5 },
    { x: 48, name: 'Stone Ford', width: 3.25, ford: true },
  ];
  const lerp = (a, b, t) => a + (b - a) * t;

  function rawHeight(x, z) {
    const hills = 1.65 * Math.sin(x * .052) * Math.cos(z * .041) + .95 * Math.sin(z * .105 + x * .021);
    return 2 + hills + Math.max(0, z - 108) * (x < 10 ? .045 : .02) - (river(z, x) ? 1.35 : 0);
  }

  function elevation(route, x, z) {
    const u = clamp((x - BOUNDS.minX) / CELL, 0, BOUNDS.cols - 1.001);
    const v = clamp((z - BOUNDS.minZ) / CELL, 0, BOUNDS.rows - 1.001);
    const ix = Math.floor(u), iz = Math.floor(v), i = iz * BOUNDS.cols + ix;
    return lerp(lerp(route.heights[i], route.heights[i + 1], u - ix),
      lerp(route.heights[i + BOUNDS.cols], route.heights[i + BOUNDS.cols + 1], u - ix), v - iz);
  }

  function waterSurface(route, x) {
    return Math.max(1.1, elevation(route, x, riverCenter(x)) + .32);
  }

  function locate(route, p) {
    p.y = elevation(route, p.x, p.z);
    if (river(p.z, p.x)) {
      if (bridge(p.x)) p.y += .22;
      else if (ford(p.x)) {
        const blend = clamp((3.25 - Math.abs(p.x - 48)) / 1.6, 0, 1) *
          clamp((4.1 - Math.abs(p.z - riverCenter(p.x))) / 1.1, 0, 1);
        p.y = lerp(p.y, Math.max(p.y, waterSurface(route, p.x) + .11), blend);
      }
    }
    return p;
  }

  function newRoute(seed) {
    const rng = { seed: seed ^ 0x41e37d9c };
    const landmarks = areas.map(([id, name, x, z]) => ({ id, name, ...point(x, 0, z) }));
    const byId = Object.fromEntries(landmarks.map(p => [p.id, p]));
    const route = { ...palettes[3], seed, landmarks, byId, walls: [], rooms: [], doors: [], woods: [], deadwood: [],
      forage: [], heights: [], tents: [], extractionSites: ['shelter', 'ferry', 'service'] };
    for (let z = 0; z < BOUNDS.rows; z++) for (let x = 0; x < BOUNDS.cols; x++) {
      route.heights.push(rawHeight(BOUNDS.minX + CELL * x, BOUNDS.minZ + CELL * z));
    }
    const put = (x, z, w, d, h, style) => route.walls.push({
      ...locate(route, point(x, 0, z)), w, d, h, style,
    });
    put(-37, 31, 6.6, 11.3, 4.1, 'house'); put(-25, 32, 6.5, 12, 4.5, 'house');
    put(45, 31, 10, 9, 4.3, 'garage'); put(35, 38, 11, 3, 3, 'garage');
    put(31, 80, 7, 8, 3.4, 'house'); put(58, 109, 7.5, 10, 4.1, 'house');
    put(-34, 164, 8.5, 12, 5.2, 'house'); put(-44, 118, 4, 7, 3.1, 'garage');
    put(-78, 124, 5, 8, 3.1, 'garage');
    for (const p of landmarks) locate(route, p);
    for (const id of ['ranger', 'workshop']) {
      const p = byId[id], w = id === 'ranger' ? 11 : 13, d = 11.8, h = 4.4;
      const room = { ...p, w, d, h };
      const wall = (x, z, width, depth, height = h) => {
        const section = { x, z, y: p.y, w: width, d: depth, h: height, style: 'roomwall' };
        route.walls.push(section);
      };
      wall(p.x - w / 2, p.z, .4, d);
      wall(p.x + w / 2, p.z, .4, d);
      wall(p.x, p.z + d / 2, w, .42);
      const front = p.z - d / 2;
      route.doors.push({ x: p.x, y: p.y, z: front, w: 3.1, d: .22, closed: false,
        openPanel: { x: p.x - 1.45, z: front + 1.55, w: .22, d: 3.1 } });
      const half = (w - 3.1) / 2;
      wall(p.x - (1.55 + half / 2), front, half, .42);
      wall(p.x + (1.55 + half / 2), front, half, .42);
      wall(p.x + w * .22, p.z + d * .21, w * .49, .38, 2.05);
      route.rooms.push(room);
    }
    route.tents.push(locate(route, point(-4, 0, 11)), locate(route, point(-22, 0, 159)));
    for (let i = 0; i < 150; i++) {
      const x = -89 + random(rng) * 178, z = -13 + random(rng) * 193;
      if (Math.abs(x - 5) < 4 || river(z, x) || landmarks.some(p => Math.hypot(x - p.x, z - p.z) < 13)) continue;
      route.woods.push({ ...locate(route, point(x, 0, z)), height: 4.6 + random(rng) * 7.4, kind: i % 6 });
    }
    for (const [x, z] of [[-13, 17], [19, 35], [-42, 52], [44, 85], [-48, 97], [47, 144], [-18, 142]]) {
      route.deadwood.push(locate(route, point(x, 0, z)));
    }
    for (const [x, z] of [[12, 18], [-42, 43], [16, 89], [-61, 108], [48, 137], [30, 157]]) {
      route.forage.push(locate(route, point(x, 0, z)));
    }
    const cacheSites = [[8, 35], [-23, 49], [34, 84], [-65, 89], [-5, 134], [19, 146], [76, 131], [-54, 150]];
    route.fieldCaches = [];
    for (const item of ['water', 'bandage', 'filter']) {
      const index = Math.floor(random(rng) * cacheSites.length);
      const [[x, z]] = cacheSites.splice(index, 1);
      route.fieldCaches.push({ ...locate(route, point(x, 0, z)), item });
    }
    route.reeds = [[-35, 56, 6, 3.4], [-8, 55, 6, 3], [23, 73, 7, 3.5], [54, 55, 6.5, 3.1]]
      .map(([x, z, w, d]) => ({ x, z, w, d }));
    return route;
  }

  function supplies(id, items) { return { id, items }; }

  function start(seed, rule) {
    const route = newRoute(seed);
    const kit = Object.hasOwn(loadouts, rule) ? rule : 'standard';
    const loadout = loadouts[kit];
    const caches = [
      supplies('campsite', { food: 1, water: 1, wood: 2, match: 2, cloth: 2 }),
      supplies('village', { food: 2, coat: 1, cloth: 2, bandage: 1 }),
      supplies('station', { fuel: 1, ammo: 4, water: 1, lure: 1 }),
      supplies('relay', { radio: 1, ammo: 3, bandage: 1 }),
      supplies('boathouse', { fuel: 1, food: 2, match: 2, wood: 2 }),
      supplies('shelter', { water: 1, cloth: 1 }),
      supplies('ranger', { medkit: 1, filter: 2, food: 1 }),
      supplies('workshop', { cell: 2, cloth: 2, ammo: 3, wood: 2, lure: 2 }),
      supplies('depot', { fuse: 1, fuel: 1, water: 1 }),
    ].map(cache => ({ ...cache, ...route.byId[cache.id], opened: false }));
    const rng = { seed };
    const roamers = Array.from({ length: 15 }, (_, i) => {
      const kind = i % 5 === 4 ? 'runner' : 'roamer';
      const x = (i % 2 ? -1 : 1) * (14 + random(rng) * 62);
      const z = 22 + i * 9.3;
      return { ...locate(route, point(x, 0, z)), homeX: x, homeZ: z, yaw: i * 2.399,
        kind, hp: kind === 'runner' ? 47 : 65, alert: 0, hitAt: -10, strikeAt: 0, pace: 0,
        investigateUntil: 0, searchingUntil: 0 };
    });
    const deer = [[-10, 27], [-65, 77], [68, 87], [3, 123], [-12, 149]].map(([x, z], i) => ({
      ...locate(route, point(x, 0, z)), home: point(x, 0, z), yaw: i * 1.23, phase: i * 2.37,
      gait: 0, fleeingUntil: 0, turnAway: 0,
    }));
    for (const cache of caches.filter(cache => cache.id === 'village' || cache.id === 'boathouse')) {
      const item = ['food', 'water', 'cloth', 'bandage'][Math.floor(random(rng) * 4)];
      cache.items[item] = (cache.items[item] ?? 0) + 1;
    }
    return { route, car: { ...locate(route, point(0, 0, 1)), yaw: 0, pitch: 0, s: 0 },
      health: 100, food: 92, water: 91, warmth: 82, fatigue: 100, wet: 0, bleed: 0, illness: 0,
      kit, magazine: loadout.magazine, bag: { ...loadout.bag }, coat: false, crouched: false,
      torch: false, torchCharge: 75, mapOpen: false, packOpen: false, packIndex: 0,
      noiseUntil: 0, noise: 0, eyeHeight: 1.71, dropped: [],
      fires: [], tarps: [], gathered: new Set(), cacheSightings: new Set(), gatheredWood: 0, firesStoked: 0,
      roamers, deer, caches, visited: [], traded: false, keeperAid: false, relayReady: false, restUntil: 0,
      restCount: 0, treated: 0, filtered: 0, flashlightCharges: 0, warmDrinkUntil: 0, routePlan: 0, fieldRank: 0, crouchToggle: false,
      surveyed: false, surveyedThreats: [], fieldReportFiled: false, observation: 0, observations: [],
      luresUsed: 0, decoy: null, visibleThreats: 0, threatUntil: 0,
      shots: 0, kills: 0, alerts: 0, bandaged: 0, crafted: 0, loot: 0, walked: 0, sprinting: false, winded: false, stepPhase: 0,
      reloadAt: 0, attackAt: 0, flashUntil: 0, hurtUntil: 0, message: '', messageUntil: 0, lastHarm: '',
    };
  }

  function weight(s) {
    return Object.entries(s.bag).reduce((mass, [item, amount]) => mass + WEIGHT[item] * amount, 0);
  }
  function tell(s, message, duration = 2.5) {
    s.message = message;
    s.messageUntil = s.time + duration;
  }
  function amount(s, item) { return s.bag[item] ?? 0; }
  function take(s, item, count = 1) {
    if (amount(s, item) < count) return false;
    s.bag[item] -= count;
    return true;
  }
  function add(s, item) {
    if (weight(s) + WEIGHT[item] > 12.01) return false;
    s.bag[item] = amount(s, item) + 1;
    return true;
  }
  function underCover(s, at = s.car) {
    return s.route.rooms.some(p => Math.abs(p.x - at.x) < p.w * .49 && Math.abs(p.z - at.z) < p.d * .49) ||
      ['campsite', 'trader', 'shelter', 'boathouse'].some(id => distance(s.route.byId[id], at) < 7.5) ||
      distance(s.route.byId.lookout, at) < 2.8 || s.tarps.some(tarp => distance(tarp, at) < 2.65);
  }
  function warmFire(s) { return s.fires.find(p => p.until > s.time && distance(p, s.car) < 6); }
  function warmthTarget(s, weather, roof, heat) {
    const base = heat ? 100 : roof ? 81 : s.coat ? 69 : 59;
    const exposure = heat ? 0 : roof ? 4 : weather.dark * 20 + s.wet * .38;
    return Math.min(100, base - exposure + (s.warmDrinkUntil > s.time ? 12 : 0));
  }
  function nearbyWood(s) { return s.route.deadwood.find(p => !s.gathered.has(p) && distance(p, s.car) < 2.8); }
  function nearbyBerries(s) { return s.route.forage.find(p => !s.gathered.has(p) && distance(p, s.car) < 2.8); }
  function nearbyFieldCache(s) { return s.route.fieldCaches.find(p => !s.gathered.has(p) && distance(p, s.car) < 2.8); }
  function urgentFieldCache(s) {
    const item = s.bleed && !amount(s, 'bandage') && !amount(s, 'medkit') ? 'bandage' :
      s.water < 28 && !amount(s, 'water') ? 'water' : undefined;
    if (!item) return;
    for (const cache of s.cacheSightings) {
      if (cache.item === item && !s.gathered.has(cache)) return cache;
    }
  }
  function nearbyTarp(s) { return s.tarps.find(p => distance(p, s.car) < 2.6); }

  function condition(s, time = s.time) {
    const storm = s.kit === 'storm';
    const cycle = ((time + (storm ? 27 : 0)) % DAY) / DAY;
    const dark = clamp((cycle - .48) * 3.5, 0, 1);
    const phase = time * .068 + (storm ? 1.24 : (s.route.seed % 9) * .25);
    const rain = clamp((Math.sin(phase) - (storm ? .12 : .55)) * 2.1, 0, 1);
    return { dark, rain, label: rain > .42 ? 'Rain' : dark > .55 ? 'Night' : 'Daylight' };
  }

  function move(route, p, dx, dz) {
    const blocks = (w, x, z) => Math.abs(w.x - x) * 2 < w.w + .62 && Math.abs(w.z - z) * 2 < w.d + .62;
    const free = (x, z) => x > -96 && x < 96 && z > -19 && z < 187 &&
      !route.walls.some(w => blocks(w, x, z)) && !route.doors.some(w => blocks(w.closed ? w : w.openPanel, x, z));
    if (free(p.x + dx, p.z)) p.x += dx;
    if (free(p.x, p.z + dz)) p.z += dz;
    locate(route, p);
  }

  function sight(route, a, b) {
    const middleX = (a.x + b.x) / 2, middleZ = (a.z + b.z) / 2;
    const dx = b.x - a.x, dz = b.z - a.z;
    const absX = Math.abs(dx), absZ = Math.abs(dz);
    // The segment can miss a wall on either box axis or on the segment's perpendicular axis.
    const blocks = wall => {
      const x = 2 * (wall.x - middleX), z = 2 * (wall.z - middleZ);
      return Math.abs(x) < wall.w + absX && Math.abs(z) < wall.d + absZ &&
        Math.abs(x * dz - z * dx) <= wall.w * absZ + wall.d * absX;
    };
    return !route.walls.some(blocks) && !route.doors.some(door => blocks(door.closed ? door : door.openPanel));
  }

  function nearbyDoor(s) { return s.route.doors.find(door => distance(door, s.car) < 2.45); }

  function useDoor(s) {
    const door = nearbyDoor(s);
    if (!door) return;
    const inDoorway = actor => Math.abs(actor.x - door.x) < door.w / 2 + .4 && Math.abs(actor.z - door.z) < .48;
    if (!door.closed && (inDoorway(s.car) || s.roamers.some(e => e.hp > 0 && inDoorway(e)))) {
      tell(s, 'The doorway is obstructed');
      return;
    }
    door.closed = !door.closed;
    s.feedbackCue = 'latch';
    makeNoise(s, 7, .65, door);
    tell(s, door.closed ? 'Door closed' : 'Door opened');
  }

  function extract(s, place) {
    s.exit = place;
    s.feedbackCue = 'finish';
    s.result = 'Extracted · ' + place;
  }

  function extractionPrompt(s, site) {
    if (site.id === 'shelter') return s.relayReady ? 'Extract at Ridge Shelter' : 'Send a signal at North Relay';
    if (site.id === 'ferry') return amount(s, 'fuel') ? 'Board ferry' : 'Ferry needs fuel';
    if (site.id === 'service') {
      const missing = ['fuse', 'fuel'].filter(item => !amount(s, item)).map(item => NAMES[item].toLowerCase());
      return missing.length ? 'Truck needs ' + missing.join(' and ') : 'Start truck and extract';
    }
    return site.name;
  }

  function nextObjective(s) {
    if (s.waypoint) return s.route.byId[s.waypoint];
    if (s.routePlan === 3) return null;
    const sites = s.route.byId;
    if (s.routePlan === 4 || (s.routePlan === 0 && !s.relayReady && amount(s, 'fuse') && amount(s, 'fuel'))) {
      if (!amount(s, 'fuse')) return nearestDropped(s, 'fuse') ?? sites.depot;
      if (!amount(s, 'fuel')) return nearestFuel(s) ?? sites.service;
      return sites.service;
    }
    const ferry = s.routePlan === 2 || (s.routePlan === 0 && !s.relayReady && amount(s, 'fuel'));
    if (ferry) {
      if (amount(s, 'fuel')) return sites.ferry;
      return nearestFuel(s) ?? sites.ferry;
    }
    if (s.relayReady) return sites.shelter;
    if (!amount(s, 'battery')) return nearestDropped(s, 'battery') ?? sites.trader;
    if (!amount(s, 'radio')) return nearestDropped(s, 'radio') ?? sites.relay;
    return sites.relay;
  }

  function nearestFuel(s) {
    let target, shortest = Infinity;
    for (const source of [...s.caches, ...s.dropped]) {
      if (!(source.items?.fuel || source.item === 'fuel')) continue;
      const crossing = crossingWaypoint(s, source);
      const cost = crossing ? distance(s.car, crossing) + distance(crossing, source) +
        crossingPenalty(s, crossing) : distance(s.car, source);
      if (cost < shortest) { shortest = cost; target = source; }
    }
    return target;
  }

  function nearestDropped(s, item) {
    let target, nearest = Infinity;
    for (const drop of s.dropped) {
      if (drop.item !== item) continue;
      const gap = distance(drop, s.car);
      if (gap < nearest) { nearest = gap; target = drop; }
    }
    return target;
  }

  function crossingPenalty(s, site) {
    if (!site.ford) return 0;
    return 11 + condition(s).rain * 9 + Math.max(0, 60 - s.warmth) * .4;
  }

  function crossingWaypoint(s, target) {
    if (!target) return;
    const startSide = s.car.z - riverCenter(s.car.x);
    const endSide = target.z - riverCenter(target.x);
    if (Math.abs(endSide) < 5) return;
    const underfoot = crossings.find(site => Math.abs(site.x - s.car.x) < site.width);
    if (Math.abs(startSide) < 5) {
      if (underfoot) return { ...underfoot, z: riverCenter(underfoot.x) + Math.sign(endSide) * 5.5 };
      return { x: s.car.x, z: riverCenter(s.car.x) + Math.sign(endSide) * 5.5,
        name: 'Reach the bank' };
    }
    if (startSide * endSide >= 0) return;
    let waypoint, cost = Infinity;
    for (const site of crossings) {
      const center = riverCenter(site.x);
      const entry = { ...site, z: center + Math.sign(startSide) * 5.5 };
      const length = distance(s.car, entry) + distance(entry, target) + crossingPenalty(s, site);
      if (length < cost) { cost = length; waypoint = entry; }
    }
    if (waypoint && distance(s.car, waypoint) <= 3.4 && underfoot?.x === waypoint.x) {
      waypoint.z = riverCenter(waypoint.x) + Math.sign(endSide) * 5.5;
    }
    return waypoint;
  }

  function makeNoise(s, radius, duration, origin = s.car, kind = 'survivor') {
    s.noise = radius;
    s.noiseUntil = s.time + duration;
    s.noiseAt = { x: origin.x, z: origin.z };
    s.noiseKind = kind;
  }

  function throwLure(s) {
    if (s.decoy && s.decoy.impact > s.time) { tell(s, 'Wait for the first lure to land'); return; }
    if (!take(s, 'lure')) { tell(s, 'No noise lure in the pack'); return; }
    const end = { ...s.car };
    for (let i = 0; i < 12; i++) {
      const x = end.x, z = end.z;
      move(s.route, end, Math.sin(s.car.yaw) * 2, Math.cos(s.car.yaw) * 2);
      if (end.x === x && end.z === z) break;
    }
    s.decoy = { start: { ...s.car, y: s.car.y + s.eyeHeight }, end,
      began: s.time, impact: s.time + .48, until: s.time + 5, sounded: false };
    s.luresUsed++;
    tell(s, 'Lure thrown');
  }

  function interact(s) {
    const dropped = s.dropped.findIndex(item => distance(item, s.car) < 2.6);
    if (dropped >= 0) {
      if (add(s, s.dropped[dropped].item)) {
        const [item] = s.dropped.splice(dropped, 1);
        tell(s, 'Picked up · ' + NAMES[item.item]);
      } else tell(s, 'Pack full');
      return;
    }
    const tarp = nearbyTarp(s);
    if (tarp?.water >= 1) {
      if (!add(s, 'raw')) { tell(s, 'Pack full'); return; }
      tarp.water--;
      tell(s, 'Collected rainwater · Purify before drinking');
      return;
    }
    const here = s.route.landmarks.find(p => distance(p, s.car) < 5.8);
    if (!here) {
      const cache = nearbyFieldCache(s);
      if (cache) {
        if (!add(s, cache.item)) { tell(s, 'Pack full'); return; }
        s.gathered.add(cache);
        s.loot++;
        tell(s, 'Field cache · ' + NAMES[cache.item]);
        return;
      }
      const wood = nearbyWood(s);
      const berries = !wood && nearbyBerries(s);
      if (berries) {
        if (!add(s, 'food')) { tell(s, 'Pack full'); return; }
        s.gathered.add(berries);
        s.loot++;
        tell(s, 'Foraged · One food ration');
        return;
      }
      if (!wood) { tell(s, 'Move closer to a landmark or supply'); return; }
      if (!add(s, 'wood')) { tell(s, 'Pack full'); return; }
      s.gathered.add(wood);
      s.gatheredWood++;
      tell(s, 'Gathered · Firewood');
      return;
    }
    if (here.id === 'shelter' && s.relayReady) { extract(s, 'Ridge Shelter'); return; }
    if (here.id === 'relay' && amount(s, 'radio') && amount(s, 'battery')) {
      s.relayReady = true;
      makeNoise(s, 20, 3);
      tell(s, 'Relay answered · Ridge Shelter is open', 4);
      return;
    }
    const cache = s.caches.find(c => c.id === here.id && Object.values(c.items).some(Boolean));
    if (cache) {
      const got = [];
      for (const item of Object.keys(cache.items)) {
        while (cache.items[item] && add(s, item)) {
          got.push(NAMES[item]);
          cache.items[item]--;
          s.loot++;
        }
      }
      cache.opened = true;
      if (got.length) tell(s, 'Taken · ' + [...new Set(got)].join(', '));
      else tell(s, 'Pack full · Use supplies before returning');
      return;
    }
    switch (here.id) {
      case 'spring':
        tell(s, add(s, 'raw') ? 'Raw water collected · P boils it at a fire' : 'Pack full');
        break;
      case 'lookout':
        s.surveyed = true;
        s.surveyedAt = s.time;
        s.surveyedThreats = s.roamers.filter(e => e.hp > 0 && distance(e, here) < 65)
          .map(e => ({ x: e.x, z: e.z }));
        s.mapOpen = true;
        tell(s, 'Survey logged · Roamer positions marked on the map', 4);
        break;
      case 'trader':
        if (!s.traded && take(s, 'food')) {
          add(s, 'battery');
          s.traded = true;
          tell(s, 'Keeper traded a battery for food. The relay cache holds a radio.', 5);
        } else tell(s, s.traded ? 'Keeper · The ridge is dry. The ferry needs fuel.' : 'Keeper · Bring food for a battery.', 5);
        break;
      case 'relay':
        tell(s, 'Relay needs a radio and the keeper’s battery');
        break;
      case 'shelter':
        tell(s, 'Send a signal at North Relay before extracting');
        break;
      case 'ferry':
        if (take(s, 'fuel')) extract(s, 'Ferry Landing');
        else tell(s, 'Bring fuel from the Truck Yard or Boathouse');
        break;
      case 'service':
        if (!amount(s, 'fuse') || !amount(s, 'fuel')) tell(s, 'The truck needs an ignition fuse and fuel from the depot');
        else { take(s, 'fuse'); take(s, 'fuel'); extract(s, 'Service Road'); }
        break;
      default: tell(s, 'Cache searched');
    }
  }

  function fire(s) {
    const active = warmFire(s);
    if (active) {
      if (active.until - s.time > 30) { tell(s, 'The fire still has plenty of fuel'); return; }
      if (!take(s, 'wood')) { tell(s, 'Stoking the fire needs one wood'); return; }
      active.until += active.damp ? 16 : 25;
      s.firesStoked++;
      tell(s, 'Fire stoked · ' + Math.ceil(active.until - s.time) + ' s of warmth');
      return;
    }
    const p = { ...s.car };
    move(s.route, p, Math.sin(p.yaw) * 2.8, Math.cos(p.yaw) * 2.8);
    if (distance(p, s.car) < 1.5 || (river(p.z, p.x) && !bridge(p.x))) {
      tell(s, 'Find a clear, dry spot for a campfire');
      return;
    }
    if (amount(s, 'wood') < 2 || !amount(s, 'match')) { tell(s, 'Campfire needs two wood and one match'); return; }
    take(s, 'wood', 2);
    take(s, 'match');
    const damp = condition(s).rain > .55 && !underCover(s, p);
    s.fires = s.fires.filter(fire => fire.until > s.time);
    s.fires.push({ ...p, damp, until: s.time + (damp ? 24 : 42) });
    s.crafted++;
    tell(s, 'Campfire lit · P boils raw water nearby');
  }

  function pitchTarp(s) {
    const nearby = nearbyTarp(s);
    if (nearby) {
      if (nearby.water >= 1) { tell(s, 'Collect the rainwater before packing the tarp'); return; }
      if (!add(s, 'tarp')) { tell(s, 'Pack full · Make room for the tarp'); return; }
      s.tarps.splice(s.tarps.indexOf(nearby), 1);
      tell(s, 'Tarp packed · N to pitch it again');
      return;
    }
    if (s.tarps.length >= 3) { tell(s, 'Three tarps already pitched'); return; }
    if (underCover(s)) { tell(s, 'Already under cover'); return; }
    const { car } = s;
    const site = { ...car };
    move(s.route, site, Math.sin(car.yaw) * 2.9, Math.cos(car.yaw) * 2.9);
    if (distance(site, car) < 2.7 || river(site.z, site.x) ||
        s.route.walls.some(wall => Math.abs(wall.x - site.x) * 2 < wall.w + 4 &&
          Math.abs(wall.z - site.z) * 2 < wall.d + 4)) {
      tell(s, 'Find clear, dry ground for a tarp');
      return;
    }
    if (!take(s, 'tarp')) {
      if (amount(s, 'wood') < 1 || amount(s, 'cloth') < 2) { tell(s, 'A tarp needs two cloth and one wood'); return; }
      take(s, 'wood');
      take(s, 'cloth', 2);
      s.crafted++;
    }
    s.tarps.push({ ...site, water: 0 });
    tell(s, 'Tarp pitched · Z to rest beneath it');
  }

  function handleAction(s, action) {
    switch (action) {
      case 'interact': interact(s); break;
      case 'map': s.mapOpen = !s.mapOpen; break;
      case 'pack': s.packOpen = !s.packOpen; break;
      case 'lure': throwLure(s); break;
      case 'routePlan':
        if (s.waypoint) {
          s.waypoint = undefined;
          tell(s, 'Waypoint cleared · ' + routePlans[s.routePlan]);
          break;
        }
        s.routePlan = (s.routePlan + 1) % routePlans.length;
        tell(s, 'Navigation · ' + routePlans[s.routePlan]);
        break;
      case 'previousItem':
      case 'nextItem':
      case 'useItem':
      case 'drop': {
        if (!s.packOpen) {
          if (action === 'drop') useDoor(s);
          return;
        }
        const inventory = Object.keys(WEIGHT).filter(item => amount(s, item));
        const index = clamp(s.packIndex, 0, Math.max(0, inventory.length - 1));
        if (action === 'useItem') {
          const item = inventory[index];
          if (!item) break;
          if (Object.hasOwn(itemActions, item)) handleAction(s, itemActions[item]);
          else if (item === 'raw') tell(s, 'Raw water · P boils, Y filters');
          else tell(s, NAMES[item] + ' is used in the field');
        } else if (action !== 'drop') {
          s.packIndex = clamp(index + (action === 'nextItem' ? 1 : -1), 0, Math.max(0, inventory.length - 1));
        }
        else if (s.dropped.length >= 32) tell(s, 'Too many items on the ground');
        else if (inventory[index] && take(s, inventory[index])) {
          const p = bearing(s.car, s.car.yaw, 1.8);
          const item = inventory[index];
          s.dropped.push({ ...locate(s.route, p), item, name: 'Dropped ' + NAMES[item].toLowerCase() });
          tell(s, 'Dropped · ' + NAMES[item]);
        }
        break;
      }
      case 'skill': s.crouchToggle = !s.crouchToggle; break;
      case 'torch': s.torch = !s.torch && s.torchCharge > 0; break;
      case 'charge':
        if (s.torchCharge >= 65) tell(s, 'Lamp charge is already high');
        else if (take(s, 'cell')) {
          s.torchCharge = Math.min(120, s.torchCharge + 65);
          s.flashlightCharges++;
          tell(s, 'Lamp recharged');
        } else tell(s, 'No spare lamp cell');
        break;
      case 'rest':
        if (s.restUntil > s.time) { s.restUntil = 0; tell(s, 'Rest interrupted'); }
        else if (s.bleed) tell(s, 'Stop the bleeding before you rest');
        else if (underCover(s) || warmFire(s)) {
          s.restUntil = s.time + 5;
          s.restCount++;
          tell(s, 'Resting · Move to interrupt', 5);
        } else tell(s, 'Find shelter or a fire before resting');
        break;
      case 'aid':
        if (s.health > 97 && !s.bleed && !s.illness) { tell(s, 'Save the medkit for an injury'); break; }
        if (take(s, 'medkit')) {
          s.bleed = s.illness = 0;
          s.health = Math.min(100, s.health + 38);
          s.treated++;
          tell(s, 'Medkit used');
        } else tell(s, 'No medkit');
        break;
      case 'filter':
        if (!amount(s, 'raw') || !amount(s, 'filter')) tell(s, 'Filtering needs raw water and a filter');
        else {
          take(s, 'raw'); take(s, 'filter'); add(s, 'water');
          s.filtered++;
          tell(s, 'Water filtered');
        }
        break;
      case 'tradeAid':
        if (distance(s.car, s.route.byId.trader) > 5.8) tell(s, 'Visit the Mill Keeper to trade for aid');
        else if (s.keeperAid) tell(s, 'The keeper has no spare medical supplies');
        else if (take(s, 'water')) {
          add(s, 'medkit');
          s.keeperAid = true;
          tell(s, 'Keeper traded a medkit for clean water');
        } else tell(s, 'Keeper · Bring a bottle of clean water');
        break;
      case 'fieldReport': {
        const remaining = reportSites.filter(id => !s.visited.includes(id));
        if (s.fieldReportFiled) tell(s, 'Field report already filed');
        else if (remaining.length) tell(s, 'Field report · Visit ' + remaining.map(id => s.route.byId[id].name).join(', '), 4);
        else if (distance(s.car, s.route.byId.trader) > 5.8) tell(s, 'Field report ready · Return to the Mill Keeper');
        else if (!add(s, 'medkit')) tell(s, 'Pack full · Make room for the report reward');
        else { s.fieldReportFiled = true; tell(s, 'Field report filed · Keeper supplied a medkit'); }
        break;
      }
      case 'fire': fire(s); break;
      case 'tarp': pitchTarp(s); break;
      case 'boil':
        if (!warmFire(s)) tell(s, 'Stand by a lit campfire');
        else if (take(s, 'raw')) { add(s, 'water'); s.crafted++; tell(s, 'Water purified'); }
        else tell(s, 'No raw water to boil');
        break;
      case 'hotDrink':
        if (!warmFire(s)) tell(s, 'Stand by a lit campfire');
        else if (s.warmDrinkUntil > s.time) tell(s, 'Still warmed by the last drink');
        else if (!take(s, 'water')) tell(s, 'A hot drink needs clean water');
        else {
          s.warmDrinkUntil = s.time + 14;
          s.warmth = Math.min(100, s.warmth + 20);
          s.water = Math.min(100, s.water + 33);
          tell(s, 'Hot drink · Warmth for 14 s');
        }
        break;
      case 'craftBandage':
        if (take(s, 'cloth', 2)) { add(s, 'bandage'); s.crafted++; tell(s, 'Bandage made'); }
        else tell(s, 'A bandage needs two cloth');
        break;
      case 'eat':
        if (take(s, 'food')) { s.food = Math.min(100, s.food + 41); tell(s, 'Ate a ration'); }
        else tell(s, 'No food');
        break;
      case 'drink':
        if (take(s, 'water')) { s.water = Math.min(100, s.water + 48); tell(s, 'Drank clean water'); }
        else if (take(s, 'raw')) {
          s.water = Math.min(100, s.water + 33);
          s.illness = 27;
          tell(s, 'Unsafe water · You feel sick');
        } else tell(s, 'No water');
        break;
      case 'bandage':
        if (!s.bleed && s.health >= 96) tell(s, 'Save the bandage for an injury');
        else if (take(s, 'bandage')) {
          s.bleed = 0;
          s.health = Math.min(100, s.health + 12);
          s.bandaged++;
          tell(s, 'Wound treated');
        } else tell(s, 'No bandage');
        break;
      case 'equip':
        if (take(s, 'coat')) { s.coat = true; tell(s, 'Coat equipped'); }
        else tell(s, s.coat ? 'Coat already equipped' : 'No coat in pack');
        break;
      case 'reload':
        if (!s.reloadAt && s.magazine < 4 && amount(s, 'ammo')) s.reloadAt = s.time + 1.2;
        else if (!amount(s, 'ammo')) tell(s, 'No spare rounds');
        break;
    }
  }

  function fight(s, melee) {
    if (s.time < s.attackAt || s.reloadAt) return;
    if (!melee && !s.magazine) {
      handleAction(s, 'reload');
      return;
    }
    s.attackAt = s.time + (melee ? .64 : .48);
    s.flashUntil = s.time + .13;
    makeNoise(s, melee ? 7 : 40, melee ? .8 : 3.1);
    if (!melee) { s.magazine--; s.shots++; }
    let target, closest = melee ? 2.9 : 46;
    for (const e of s.roamers) {
      const gap = distance(e, s.car);
      if (e.hp <= 0 || gap > closest || Math.abs(turn(heading(s.car, e) - s.car.yaw)) > (melee ? 1.05 : .065 + 1.2 / (gap + 1))) continue;
      if (!melee && Math.abs(s.car.pitch + Math.atan2(e.y - s.car.y - .24, gap)) > .17) continue;
      if (!sight(s.route, s.car, e)) continue;
      target = e;
      closest = gap;
    }
    if (!target) return;
    target.hp -= melee ? 28 : 41;
    target.hitAt = s.time;
    target.alert = s.time + 7;
    target.lastSeen = { x: s.car.x, z: s.car.z };
    target.searchingUntil = 0;
    if (target.hp <= 0) s.kills++;
  }

  function updateRoamers(s, weather) {
    const p = s.car;
    const movingNoise = (s.sprinting ? 14 : s.crouched ? 1.2 : p.pace > 0 ? 6 : 0) * (1 - weather.rain * .32);
    s.visibleThreats = 0;
    for (const e of s.roamers) {
      if (e.hp <= 0) continue;
      const gap = distance(e, p);
      const beam = s.torch && gap < 32 && Math.abs(turn(heading(p, e) - p.yaw)) < .58;
      const spill = s.torch ? (beam ? 9 : 2.3) : 0;
      const vision = (s.concealed ? 2.8 : s.crouched ? 5 : 14) * (1 - weather.dark * .52 - weather.rain * .22) + spill;
      const sees = gap < vision && (gap < 3 || Math.abs(turn(heading(e, p) - e.yaw)) < 1.3) && sight(s.route, e, p);
      const contact = gap < movingNoise || sees;
      if (contact) {
        e.alert = s.time + 5.2;
        e.lastSeen = { x: p.x, z: p.z };
        e.searchingUntil = 0;
        e.investigateUntil = 0;
        s.visibleThreats++;
      } else if (s.noiseUntil > s.time && distance(e, s.noiseAt) < s.noise &&
          (e.alert <= s.time || s.noiseKind === 'lure')) {
        e.investigate = s.noiseAt;
        e.investigateUntil = s.time + 4.3;
        if (e.alert > s.time) e.alert = s.time;
      }
      if (!contact && e.alert <= s.time && e.investigateUntil <= s.time && weather.dark > .52) {
        const fire = s.fires.find(candidate => candidate.until > s.time && candidate !== e.checkedFire &&
          distance(candidate, e) < 21 - weather.rain * 8 && sight(s.route, e, candidate));
        if (fire) {
          e.checkedFire = fire;
          e.investigate = fire;
          e.investigateUntil = s.time + 5.4;
        }
      }
      const chase = e.alert > s.time;
      if (chase && !contact && e.lastSeen && distance(e, e.lastSeen) < 1.1 && !e.searchingUntil) {
        e.searchingUntil = s.time + 3.3;
      }
      let target;
      if (contact) target = p;
      else if (chase && e.searchingUntil > s.time) {
        target = { x: e.lastSeen.x + Math.sin(s.time * 2 + e.homeX) * 3,
          z: e.lastSeen.z + Math.cos(s.time * 2 + e.homeZ) * 3 };
      } else if (chase) target = e.lastSeen;
      else if (e.investigateUntil > s.time) target = e.investigate;
      else target = { x: e.homeX + Math.cos(s.time * .25 + e.homeX) * 8,
        z: e.homeZ + Math.sin(s.time * .29 + e.homeZ) * 7 };
      e.pace = chase ? (e.kind === 'runner' ? 7.4 : 4.8) : e.investigateUntil > s.time ? 3.6 : 1.65;
      const direction = heading(e, target);
      const beforeX = e.x, beforeZ = e.z;
      if (distance(e, target) > .65) pursue(s, e, direction);
      else e.yaw = direction;
      const travel = Math.hypot(e.x - beforeX, e.z - beforeZ);
      e.gait = (e.gait ?? 0) + travel * 4.8;
      e.stride = lerp(e.stride ?? 0, Math.min(.45, travel / STEP * .085), .2);
      if (!contact || gap > 1.65 || s.time < e.strikeAt || (!sees && !sight(s.route, e, p))) continue;
      e.strikeAt = s.time + 1.15;
      s.health -= e.kind === 'runner' ? 9 : 12;
      s.bleed = Math.min(3, s.bleed + 1);
      s.hurtUntil = s.time + .4;
      s.feedbackCue = 'impact';
      s.lastHarm = 'Roamer attack';
      if (s.restUntil > s.time) { s.restUntil = 0; tell(s, 'Rest interrupted by danger'); }
    }
    if (s.visibleThreats > 0) {
      if (s.threatUntil <= s.time) s.alerts++;
      s.threatUntil = s.time + 1.25;
    }
  }

  function pursue(s, roamer, direction) {
    const wading = river(roamer.z, roamer.x) && !bridge(roamer.x);
    const step = roamer.pace * STEP * (wading ? (ford(roamer.x) ? .78 : .53) : 1);
    const slide = roamer.detourUntil > s.time && Math.abs(turn(direction - roamer.detourYaw)) > .28;
    const yaw = slide ? roamer.detourYaw : direction;
    let x = roamer.x, z = roamer.z;
    move(s.route, roamer, Math.sin(yaw) * step, Math.cos(yaw) * step);
    if (Math.hypot(roamer.x - x, roamer.z - z) >= step * .4) { roamer.yaw = yaw; return; }

    const side = roamer.detourSide ?? (roamer.homeX < 0 ? 1 : -1);
    x = roamer.x;
    z = roamer.z;
    for (const sign of [side, -side]) {
      const around = direction + sign * Math.PI * .49;
      move(s.route, roamer, Math.sin(around) * step, Math.cos(around) * step);
      if (Math.hypot(roamer.x - x, roamer.z - z) < step * .4) continue;
      roamer.detourYaw = roamer.yaw = around;
      roamer.detourUntil = s.time + .72;
      roamer.detourSide = sign;
      return;
    }
    roamer.yaw = direction;
  }

  function updateDeer(s) {
    const stepRange = s.sprinting ? 20 : s.crouched ? 4 : 11;
    for (const deer of s.deer) {
      const heard = s.noiseUntil > s.time && distance(deer, s.noiseAt) < s.noise;
      const predator = heard ? s.noiseAt : distance(deer, s.car) < stepRange ? s.car : null;
      if (predator && deer.fleeingUntil <= s.time && sight(s.route, deer, predator)) {
        deer.fleeingUntil = s.time + 2.7;
        deer.turnAway = heading(predator, deer);
      }
      const fleeing = s.time < deer.fleeingUntil;
      const orbit = s.time * .28 + deer.phase;
      const target = { x: deer.home.x + Math.cos(orbit) * 6, z: deer.home.z + Math.sin(orbit) * 7 };
      const angle = fleeing ? deer.turnAway : heading(deer, target);
      deer.yaw += turn(angle - deer.yaw) * .09;
      const pace = fleeing ? 11 : distance(deer, target) > .9 ? 1.7 : 0;
      const x = deer.x, z = deer.z;
      if (pace) move(s.route, deer, Math.sin(deer.yaw) * pace * STEP, Math.cos(deer.yaw) * pace * STEP);
      const stride = Math.hypot(deer.x - x, deer.z - z);
      deer.gait += stride * (fleeing ? 1.3 : 2.3);
      if (fleeing && stride < .03) deer.turnAway += .056;
    }
  }

  function observe(s) {
    const { car } = s;
    const limit = s.fieldRank > 0 ? 62 : 49;
    let target, nearest = limit;
    for (const e of s.roamers) {
      if (e.hp <= 0) continue;
      const gap = distance(e, car);
      if (gap >= nearest || Math.abs(turn(heading(car, e) - car.yaw)) > .09 ||
          Math.abs(car.pitch + Math.atan2(e.y - car.y, gap)) > .13 || !sight(s.route, car, e)) continue;
      target = e;
      nearest = gap;
    }
    if (!target) return;
    const marker = s.observations.find(mark => mark.id === target);
    if (marker) Object.assign(marker, { x: target.x, z: target.z, until: s.time + 12 });
    else {
      s.observations.push({ id: target, x: target.x, z: target.z, until: s.time + 12 });
      s.feedbackCue = 'sighting';
      tell(s, 'Roamer sighted · Marked on map', 2);
    }
  }

  function update(s, keys, actions, aim) {
    const p = s.car;
    const weather = condition(s);
    const forward = clamp(axis(keys, 'down', 'up') + (aim?.forward ?? 0), -1, 1);
    const side = clamp(axis(keys, 'strafeLeft', 'strafeRight') + (aim?.side ?? 0), -1, 1);
    firstPersonLook(p, keys, aim);
    for (const action of actions) handleAction(s, action);
    s.crouched = s.crouchToggle || keys.has('crouch');
    const observing = keys.has('observe') && !s.reloadAt && !keys.has('action');
    s.observation = lerp(s.observation, observing ? 1 : 0, .15);
    if (s.result) return;
    if (s.restUntil > s.time) {
      if (forward || side || keys.has('action')) {
        s.restUntil = 0;
        tell(s, 'Rest interrupted');
      } else if (!underCover(s) && !warmFire(s)) {
        s.restUntil = 0;
        tell(s, 'Rest interrupted · Find cover or relight the fire');
      }
    }
    s.eyeHeight = lerp(s.eyeHeight, s.crouched ? 1.24 : 1.71, .17);
    const wading = river(p.z, p.x) && !bridge(p.x);
    const shallow = wading && ford(p.x);
    const depth = wading ? clamp(1 - Math.abs(p.z - riverCenter(p.x)) / 4.1, 0, 1) * (shallow ? .28 : 1) : 0;
    if (s.fatigue <= 5) s.winded = true;
    else if (s.fatigue >= 19) s.winded = false;
    s.sprinting = Boolean(forward || side) && keys.has('sprint') && !observing && !s.crouched && !s.winded && !wading;
    const sprintCost = s.fieldRank >= 1 ? 8 : 9.5;
    const catchingBreath = s.winded && !forward && !side && !wading;
    s.fatigueRate = s.sprinting ? -sprintCost : s.restUntil > s.time ? 29 : catchingBreath ? 20 : s.crouched ? 13 : 8;
    s.fatigue = clamp(s.fatigue + STEP * s.fatigueRate, 0, 100);
    const pace = (s.sprinting ? 15.4 : s.crouched ? 4.2 : 9) * (wading ? .72 - .25 * depth : 1) *
      (1 - weight(s) / 69) * (observing ? .56 : 1);
    const stride = Math.max(1, Math.hypot(forward, side));
    const aimPoint = bearing(p, p.yaw, forward * pace / stride, side * pace / stride);
    const acceleration = forward || side ? .22 : .32;
    p.walkX = lerp(p.walkX ?? 0, aimPoint.x - p.x, acceleration);
    p.walkZ = lerp(p.walkZ ?? 0, aimPoint.z - p.z, acceleration);
    if (Math.abs(p.walkX) < .04) p.walkX = 0;
    if (Math.abs(p.walkZ) < .04) p.walkZ = 0;
    const before = { x: p.x, z: p.z };
    const current = depth * (1.5 + weather.rain * 1.5) * STEP;
    const downstream = riverCenter(p.x + current) - riverCenter(p.x);
    move(s.route, p, p.walkX * STEP + current, p.walkZ * STEP + downstream);
    if (s.waypoint) {
      const target = s.route.byId[s.waypoint];
      if (distance(p, target) < 5.8) {
        s.waypoint = undefined;
        tell(s, 'Reached ' + target.name + ' · Extraction guidance resumed');
      }
    }
    p.pace = distance(before, p) / STEP;
    s.concealed = s.crouched && !s.torch && s.route.reeds.some(reeds =>
      Math.hypot((p.x - reeds.x) / reeds.w, (p.z - reeds.z) / reeds.d) < 1);
    s.walked += p.pace * STEP;
    s.stepPhase += p.pace * STEP * .67;

    for (const spot of s.route.landmarks) if (!s.visited.includes(spot.id) && distance(spot, p) < 15) {
      s.visited.push(spot.id);
      if (s.messageUntil <= s.time) tell(s, 'Discovered · ' + spot.name);
    }
    for (const cache of s.route.fieldCaches) {
      if (!s.cacheSightings.has(cache) && distance(cache, p) < 12 && sight(s.route, p, cache)) s.cacheSightings.add(cache);
    }
    const rank = Math.min(3, Math.floor(s.visited.length / 3));
    if (rank > s.fieldRank) {
      s.fieldRank = rank;
      const unlock = ['Less sprint fatigue', 'Dry faster under cover', 'Recover more health while resting'][rank - 1];
      tell(s, fieldRanks[rank] + ' · ' + unlock, 4);
    }
    if (s.reloadAt && s.time >= s.reloadAt) {
      const count = Math.min(4 - s.magazine, amount(s, 'ammo'));
      if (take(s, 'ammo', count)) s.magazine += count;
      s.reloadAt = 0;
    }
    if (actions.includes('melee')) fight(s, true);
    else if (keys.has('action') || actions.some(action => action.type === 'click')) fight(s, false);
    if (s.decoy && !s.decoy.sounded && s.time >= s.decoy.impact) {
      s.decoy.sounded = true;
      makeNoise(s, 38, 2.8, s.decoy.end, 'lure');
    }
    updateRoamers(s, weather);
    updateDeer(s);
    if (s.observations.some(mark => mark.until <= s.time)) s.observations = s.observations.filter(mark => mark.until > s.time);
    if (observing && s.observation > .9 && Math.floor(s.time * 60 + .01) % 12 === 0) observe(s);

    const roof = underCover(s), heat = warmFire(s);
    if (weather.rain > .3) for (const tarp of s.tarps) {
      tarp.water = Math.min(2, tarp.water + STEP * (weather.rain - .3) * .16);
    }
    s.food = Math.max(0, s.food - STEP * (s.sprinting ? .84 : .47));
    s.water = Math.max(0, s.water - STEP * (s.sprinting ? 1.38 : .66));
    s.wet = clamp(s.wet + STEP * (heat ? -16 : wading ? (shallow ? 8 : 18) : roof ? (s.fieldRank >= 2 ? -8 : -5) :
      weather.rain * (s.coat ? 6.4 : 9) - 2.8), 0, 100);
    const target = warmthTarget(s, weather, roof, heat);
    s.warmth = clamp(s.warmth + (target - s.warmth) * STEP * (heat ? .24 : .055), 0, 100);
    if (s.restUntil > s.time && !s.bleed && s.food > 42 && s.water > 42 && (heat || s.warmth > 60)) {
      s.health = Math.min(100, s.health + STEP * (s.fieldRank >= 3 ? 3.6 : 2.6));
    }
    if (s.torch) {
      s.torchCharge = Math.max(0, s.torchCharge - STEP);
      if (!s.torchCharge) s.torch = false;
    }
    if (s.illness > 0) {
      s.illness = Math.max(0, s.illness - STEP);
      s.water = Math.max(0, s.water - .92 * STEP);
    }
    const threats = [[!s.water, 4, 'Dehydration'], [!s.food, 2, 'Hunger'], [s.warmth < 24, 2.6, 'Exposure'],
      [s.bleed > 0, s.bleed * 1.28, 'Blood loss']];
    for (const [active, loss, reason] of threats) if (active) {
      s.health -= STEP * loss;
      s.lastHarm = reason;
    }
    if (s.health <= 0) s.result = s.lastHarm || 'Run ended';
  }

  function pyramid(face, x, y, z, width, length, height, colors) {
    const tips = [point(x - width, y, z - length), point(x + width, y, z - length),
      point(x + width, y, z + length), point(x - width, y, z + length)];
    const peak = point(x, y + height, z);
    for (let i = 0; i < 4; i++) face(colors[i % colors.length], [tips[i], tips[(i + 1) % 4], peak]);
  }

  function building(face, p) {
    const { x, y, z, w, h, d } = p;
    const garage = p.style === 'garage';
    cuboid(face, x, y - .4, z, w, h + .4, d, garage ? '#7a7f78' : '#8a7e6c', '#555c58',
      garage ? 'concrete' : 'timber');
    if (garage) {
      cuboid(face, x, y + h, z, w + .46, .28, d + .54, '#3c4850', '#626d6a');
    } else {
      const left = x - w * .56, right = x + w * .56, front = z - d * .55, back = z + d * .55;
      const edge = y + h, ridge = edge + 1.6;
      face('#4d5557', [point(left, edge, front), point(x, ridge, front), point(x, ridge, back), point(left, edge, back)]);
      face('#64736a', [point(x, ridge, front), point(right, edge, front), point(right, edge, back), point(x, ridge, back)]);
      face('#71746b', [point(left, edge, front), point(right, edge, front), point(x, ridge, front)]);
      face('#71746b', [point(left, edge, back), point(x, ridge, back), point(right, edge, back)]);
      cuboid(face, x + w * .25, edge, z + 1.2, .84, 2, .85, '#68635b', '#434c50');
    }
    for (const side of [-1, 1]) {
      const front = z + side * (d / 2 + .04);
      cuboid(face, x, y, front, garage ? 3.8 : 1.09, garage ? 2.8 : 2.23, .11, '#3b484c', '#596b69');
      for (const window of [-1, 1]) {
        cuboid(face, x + window * w * .31, y + 1.3, front, 1.11, .93, .12, '#61777d', '#525e64', 'glass');
        cuboid(face, x + window * w * .31, y + 1.3, front + side * .07, .11, .93, .04, '#647678');
      }
    }
  }

  function buildWorld(route, face) {
    const swatches = ['#435545', '#4c604b', '#566750', '#616e54', '#68745a'];
    const colors = route.heights.map((height, index) => {
      const x = BOUNDS.minX + CELL * (index % BOUNDS.cols);
      const z = BOUNDS.minZ + CELL * Math.floor(index / BOUNDS.cols);
      const roadWidth = Math.abs(x - 5);
      if (z < 120 && roadWidth <= 3.5) return '#817967';
      if (z < 122 && roadWidth <= 7) return '#696952';
      const bank = Math.abs(z - riverCenter(x));
      if (bank < 5) return '#746e56';
      if (bank < 8) return '#63634e';
      const variation = 2 + height * .37 + Math.sin(x * .065 + z * .041) * 1.3;
      return swatches[clamp(Math.round(variation), 0, swatches.length - 1)];
    });
    for (let j = 0; j < BOUNDS.rows - 1; j++) for (let i = 0; i < BOUNDS.cols - 1; i++) {
      const x = BOUNDS.minX + CELL * i, z = BOUNDS.minZ + CELL * j;
      const k = j * BOUNDS.cols + i;
      const shade = [colors[k], colors[k + 1], colors[k + BOUNDS.cols + 1], colors[k + BOUNDS.cols]];
      face(shade, [point(x, route.heights[k], z), point(x + CELL, route.heights[k + 1], z),
        point(x + CELL, route.heights[k + BOUNDS.cols + 1], z + CELL), point(x, route.heights[k + BOUNDS.cols], z + CELL)], 'terrain');
    }
    for (let x = -98; x < 98; x += 4) {
      const points = [x, x + 4, x + 4, x].map((along, i) => {
        const center = riverCenter(along);
        const z = center + (i < 2 ? -3.55 : 3.55);
        return point(along, waterSurface(route, along), z);
      });
      face('#456d7a', points, 'water');
    }
    for (const x of [5, -54]) {
      const z = 62 + 6 * Math.sin(x * .071);
      for (let d = -6; d <= 6; d += 1.2) {
        const y = elevation(route, x, z + d) + .05;
        cuboid(face, x, y, z + d, x === 5 ? 7.53 : 6.57, .21, 1.12, '#8d8570', '#726f60');
        if (Math.round(d / 1.2) % 2) for (const side of [-1, 1]) {
          cuboid(face, x + side * (x === 5 ? 3.65 : 3.2), y, z + d, .2, 1.1, .21, '#605f51');
        }
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = 48 + Math.sin(i * 2.8) * 1.28;
      const z = riverCenter(48) + (i - 4) * 1.2;
      cuboid(face, x, Math.max(elevation(route, x, z), waterSurface(route, x)) - .14, z,
        1.95 + i % 3 * .16, .31, .98, '#7f9295', '#5d737b');
    }
    for (const p of route.walls) {
      if (p.style === 'roomwall') cuboid(face, p.x, p.y - .37, p.z, p.w, p.h + .37, p.d, '#8d8273', '#535a59');
      else building(face, p);
    }
    for (const room of route.rooms) {
      const { x, y, z, w, d, h } = room;
      const back = z + d / 2, front = z - d / 2, left = x - w / 2, right = x + w / 2;
      cuboid(face, x, y + h, z, w + .63, .25, d + .66, '#59616b', '#3d4f57');
      for (let col = 0; col < 5; col++) for (let row = 0; row < 6; row++) {
        const x0 = left + w * col / 5, x1 = left + w * (col + 1) / 5;
        const z0 = front + d * row / 6, z1 = front + d * (row + 1) / 6;
        const floor = (x, z) => point(x, elevation(route, x, z) + .035, z);
        face((row + col) % 2 ? '#736f62' : '#8d8476',
          [floor(x0, z0), floor(x1, z0), floor(x1, z1), floor(x0, z1)]);
      }
      cuboid(face, x, y + h - .52, front, 3.54, .53, .65, '#606b65', '#464f54');
      for (const side of [-1, 1]) {
        cuboid(face, x + side * 1.57, y, front, .16, h - .2, .62, '#606b65', '#424952');
        cuboid(face, x + side * (w * .5 - .78), y + 1.1, back - 1.18, .71, .09, 1.9, '#857865', '#545951');
      }
      cuboid(face, x - w * .27, y, back - 1.8, 2.07, .72, 1.5, '#777f69', '#505653');
      cuboid(face, x - w * .27, y + .75, back - 1.9, 2.17, .26, 1.58, '#9c9d88', '#696a5d');
    }
    for (const p of route.woods) {
      const trunk = p.height * .044;
      cuboid(face, p.x, p.y - .24, p.z, trunk, p.height * .88, trunk, '#685747', '#4f4c40', 'timber');
      const shades = p.kind < 3 ? ['#344c3d', '#49634f', '#60765b'] : ['#354e4d', '#4b6658', '#637661'];
      for (let tier = 0; tier < 3; tier++) {
        const y = p.y + p.height * (.23 + tier * .185);
        const radius = p.height * (.235 - tier * .053);
        const rotation = p.kind * 1.05 + tier * .63;
        const branches = Array.from({ length: 8 }, (_, i) => {
          const angle = rotation + i * Math.PI / 4;
          const reach = radius * (i % 2 ? .62 : 1);
          return point(p.x + Math.cos(angle) * reach, y + (i % 2 ? radius * .23 : 0), p.z + Math.sin(angle) * reach);
        });
        const tip = point(p.x + tier * .08, y + p.height * (.38 - tier * .005), p.z - tier * .06);
        const underside = point(p.x, y + radius * .18, p.z);
        for (let i = 0; i < branches.length; i++) {
          const next = branches[(i + 1) % branches.length];
          face(shades[1 + (i + p.kind + tier) % 2], [branches[i], next, tip]);
          face(shades[0], [next, branches[i], underside]);
        }
      }
    }
    for (const reed of route.reeds) for (let i = 0; i < 26; i++) {
      const angle = i * 2.399, radius = Math.sqrt((i + .5) / 26);
      const x = reed.x + Math.cos(angle) * reed.w * radius;
      const z = reed.z + Math.sin(angle) * reed.d * radius;
      const y = elevation(route, x, z), h = 1.25 + i % 4 * .17;
      const color = i % 3 ? '#738a64' : '#9b966e';
      face(color, [point(x - .12, y, z), point(x + .14, y, z), point(x + .24, y + h, z + .13)]);
      face(color, [point(x, y, z - .13), point(x, y, z + .13), point(x + .14, y + h * .74, z + .2)]);
    }
    for (const p of route.tents) {
      const a = point(p.x - 2.5, p.y, p.z - 2.6), b = point(p.x + 2.5, p.y, p.z - 2.6);
      const c = point(p.x + 2.5, p.y, p.z + 2.6), d = point(p.x - 2.5, p.y, p.z + 2.6);
      const peakFront = point(p.x, p.y + 2.65, p.z - 2.6), peakBack = point(p.x, p.y + 2.65, p.z + 2.6);
      face('#776e60', [a, b, peakFront]); face('#6b7563', [a, peakFront, peakBack, d]);
      face('#919880', [peakFront, b, c, peakBack]); face('#747c64', [peakBack, c, d]);
    }
    const lookout = route.byId.lookout;
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      cuboid(face, lookout.x + side * 2.15, lookout.y - .3, lookout.z + end * 2.1, .23, 3.3, .23, '#726357');
    }
    cuboid(face, lookout.x, lookout.y + 2.85, lookout.z, 5.15, .21, 5.1, '#59616b', '#3d4f57');
    for (const side of [-1, 1]) {
      cuboid(face, lookout.x + side * 2.15, lookout.y + 3.06, lookout.z, .14, .8, 4.3, '#756656', '#4b544f', 'timber');
      const x = lookout.x + side * 2.15;
      face('#706253', [point(x, lookout.y + .38, lookout.z - 1.99), point(x, lookout.y + .24, lookout.z - 1.99),
        point(x, lookout.y + 2.72, lookout.z + 1.99), point(x, lookout.y + 2.86, lookout.z + 1.99)], 'timber');
    }
    cuboid(face, lookout.x - 1.9, lookout.y + 3.05, lookout.z - 1.72, .12, 3.4, .12, '#728285');
    cuboid(face, lookout.x, lookout.y + .47, lookout.z + 1.72, 3.3, .64, .92, '#827b60', '#535a59');
    const truck = route.byId.service;
    cuboid(face, truck.x + 2.95, truck.y + .45, truck.z + 1.6, 2.38, .74, 4.3, '#7a8570', '#53645d');
    cuboid(face, truck.x + 2.95, truck.y + 1.16, truck.z + 2.75, 2.19, 1.14, 1.62, '#8a9894', '#64706d');
    for (const side of [-1, 1]) for (const axle of [-1.4, 1.45]) {
      cuboid(face, truck.x + 2.95 + side * 1.02, truck.y, truck.z + 1.6 + axle, .63, .69, .82, '#485252');
    }
    for (const spot of route.landmarks) {
      cuboid(face, spot.x - 2.7, spot.y, spot.z - 2.2, .22, 3.2, .22, '#625c55');
      cuboid(face, spot.x - 2.7, spot.y + 2.55, spot.z - 2.2, 1.85, .68, .22, '#a2a48c', '#5a6666');
    }
    const relay = route.byId.relay;
    for (const side of [-1, 1]) cuboid(face, relay.x + side * 1.28, relay.y, relay.z + 6, .54, 16, .54, '#6d747b', '#45535e');
    for (let i = 1; i < 7; i++) cuboid(face, relay.x, relay.y + i * 2.2, relay.z + 6, 3.15, .2, .4, '#7f8382');
    const dock = route.byId.ferry;
    cuboid(face, dock.x + 7, dock.y - .23, dock.z + 3, 8.8, .5, 13, '#8f8572', '#63625a');
    cuboid(face, dock.x + 15, dock.y - .1, dock.z + 3, 5.9, 2.1, 13.2, '#4f6b76', '#364e5d');
    cuboid(face, dock.x + 15, dock.y + 2, dock.z + 5.4, 3.7, 2.1, 4.8, '#a3a79c', '#68757a');
    cuboid(face, dock.x + 15, dock.y + 3.01, dock.z + 5.4, 3.74, .65, 4.84, '#486272', '#3a515f', 'glass');
    cuboid(face, dock.x + 15, dock.y + 4.1, dock.z + 5.4, 4.02, .22, 5.06, '#707f7f', '#566164');
  }

  function animatedPerson(face, actor, time, color, aggression, detailed) {
    const phase = actor.gait ?? 0, stride = actor.stride ?? 0;
    const swing = Math.sin(phase) * stride;
    const bounce = Math.abs(swing) * .16;
    const headSway = .03 * Math.sin(time * 2 + actor.z) + swing * .13;
    for (const side of [-1, 1]) {
      const foot = bearing(actor, actor.yaw, swing * side, side * .23);
      const lift = Math.max(0, Math.cos(phase) * side) * stride * .54;
      cuboid(face, foot.x, actor.y + lift, foot.z, .31, .79 - lift + bounce, .31, '#4c5353', '#393f47');
      const arm = bearing(actor, actor.yaw, aggression ? .43 - swing * side * .32 : -swing * side, side * .46);
      const sleeve = actor.y + .64 + bounce + (aggression ? .3 : .09);
      cuboid(face, arm.x, sleeve, arm.z, .24, .63, .24, color, '#494c55');
      if (detailed) {
        const toe = bearing(foot, actor.yaw, .10);
        cuboid(face, toe.x, actor.y + lift, toe.z, .33, .16, .44, '#41464d', '#303a42');
        cuboid(face, arm.x, sleeve - .12, arm.z, .17, .16, .19, '#b8a58d', '#685d57');
      }
    }
    cuboid(face, actor.x, actor.y + .74 + bounce, actor.z, .82, .74, .52, color, '#424a50');
    const skull = bearing(actor, actor.yaw, headSway);
    cuboid(face, skull.x, actor.y + 1.48 + bounce, skull.z, .53, .48, .49, '#cdbb9e', '#8c8175');
    cuboid(face, skull.x, actor.y + 1.88 + bounce, skull.z, .59, .17, .6, aggression ? '#836252' : '#67726a', '#666a64');
    if (detailed) {
      const pack = bearing(actor, actor.yaw, -.29);
      cuboid(face, pack.x, actor.y + .87 + bounce, pack.z, .47, .51, .27, '#716d61', '#4b5555');
    }
  }

  function buildVehicles(s, face) {
    const lookout = s.route.byId.lookout;
    if (distance(lookout, s.car) < 110) {
      const x = lookout.x - 1.9, y = lookout.y + 6.29, z = lookout.z - 1.72;
      const length = 1.12 + condition(s).rain * .55;
      const flutter = Math.sin(s.time * 6.8) * .17;
      face('#d99870', [point(x, y, z), point(x + length, y - .02 + flutter, z - .48),
        point(x + length, y - .25 + flutter, z - .56), point(x, y - .42, z - .07)]);
    }
    for (const door of s.route.doors) {
      if (distance(door, s.car) > 75) continue;
      const { x, z, w, d } = door.closed ? door : door.openPanel;
      cuboid(face, x, door.y - .2, z, w, 3.72, d, '#788477', '#53605a');
      cuboid(face, door.closed ? x + 1.21 : x + .14, door.y + 1.42, door.closed ? z - .15 : z + 1.21,
        .16, .13, .13, '#c7b68f');
    }
    for (const cache of s.route.fieldCaches) {
      if (distance(cache, s.car) > 48) continue;
      const empty = s.gathered.has(cache);
      cuboid(face, cache.x, cache.y + .03, cache.z, .8, .25, .55, '#786b54', '#535a59');
      if (!empty) cuboid(face, cache.x, cache.y + .27, cache.z, .72, .12, .46, '#d99870', '#a68460');
    }
    for (const tarp of s.tarps) {
      if (distance(tarp, s.car) > 65) continue;
      const at = (side, lift, forward) => bearing({ ...tarp, y: tarp.y + lift }, tarp.yaw, forward, side);
      for (const forward of [-1.68, 1.68]) {
        const pole = at(0, 0, forward);
        cuboid(face, pole.x, pole.y - .32, pole.z, .14, 2.77, .14, '#827762');
      }
      for (const side of [-1, 1]) {
        face('#839c83', [at(0, 2.45, -1.78), at(0, 2.45, 1.78), at(side * 2.06, 1.84, 1.78),
          at(side * 2.06, 1.84, -1.78)]);
      }
      const collector = at(1.55, 0, 1.42);
      cuboid(face, collector.x, collector.y + .02, collector.z, .53, .41, .52,
        tarp.water >= 1 ? '#7eafbd' : '#6a7775', '#535a59');
    }
    for (const bush of s.route.forage) {
      if (distance(bush, s.car) > 48) continue;
      pyramid(face, bush.x, bush.y, bush.z, .62, .55, .71, ['#5c7964', '#809775']);
      if (s.gathered.has(bush)) continue;
      for (const side of [-1, 1]) cuboid(face, bush.x + side * .32, bush.y + .32, bush.z - .16,
        .16, .18, .16, '#d8778f', '#a96071');
    }
    const { car, route } = s;
    for (const c of s.caches) {
      cuboid(face, c.x, c.y + .025, c.z, 1.55, .92, 1.17, c.opened ? '#716b58' : '#bca478', '#5f5e58');
      cuboid(face, c.x, c.y + .81, c.z, 1.67, .15, 1.27, '#80725c', '#a2a38e');
      if (!c.opened) cuboid(face, c.x, c.y + .45, c.z - .61, .34, .24, .1, '#e1d7b5', '#898872');
    }
    for (const item of s.dropped) {
      if (distance(item, car) > 75) continue;
      cuboid(face, item.x, item.y + .03, item.z, .43, .29, .39, '#d2bd94', '#756e63');
    }
    for (const wood of route.deadwood) {
      if (s.gathered.has(wood) || distance(wood, car) > 70) continue;
      cuboid(face, wood.x, wood.y + .07, wood.z, 1.19, .23, .41, '#937350', '#caa678');
      cuboid(face, wood.x + .16, wood.y + .11, wood.z + .23, .83, .18, .28, '#735746', '#b5946a');
    }
    if (s.decoy && s.time < s.decoy.until) {
      const decoy = s.decoy;
      const t = clamp((s.time - decoy.began) / (decoy.impact - decoy.began), 0, 1);
      const p = point(lerp(decoy.start.x, decoy.end.x, t),
        lerp(decoy.start.y, decoy.end.y + .13, t) + Math.sin(t * Math.PI) * 3.4,
        lerp(decoy.start.z, decoy.end.z, t));
      cuboid(face, p.x, p.y, p.z, .25, .18, .25, '#d6b06c', '#676951');
    }
    for (const e of s.roamers) {
      const gap = distance(e, car);
      if (gap > 105) continue;
      if (e.hp <= 0) {
        cuboid(face, e.x, e.y + .035, e.z, .68, .26, 1.63, '#6c625a', '#4e5554');
        continue;
      }
      const pursuit = e.alert > s.time;
      const color = s.time - e.hitAt < .18 ? '#f1ba9e' : e.kind === 'runner' ? '#a37463' : '#848477';
      if (gap > 58) {
        const bob = Math.abs(Math.sin(e.gait ?? 0)) * (e.stride ?? 0) * .12;
        cuboid(face, e.x, e.y + .3 + bob, e.z, .8, 1.22, .54, color, '#4c5353');
        cuboid(face, e.x, e.y + 1.48 + bob, e.z, .51, .44, .51, '#cdbb9e', '#8c8175');
      } else animatedPerson(face, e, s.time, color, pursuit, gap < 33);
    }
    for (const deer of s.deer) {
      if (distance(deer, car) > 65) continue;
      const fleeing = s.time < deer.fleeingUntil;
      const step = Math.sin(deer.gait) * (fleeing ? .33 : .16);
      const at = (side, forward, lift) => ({ ...bearing(deer, deer.yaw, forward, side), y: deer.y + lift });
      const hide = '#9f7f62', flank = '#796552', leg = '#645646';
      const body = [at(-.29, -.74, .92), at(.29, -.74, .92), at(.25, .74, 1.22), at(-.25, .74, 1.22)];
      const spine = [at(-.23, -.78, 1.46), at(.23, -.78, 1.46), at(.23, .67, 1.62), at(-.23, .67, 1.62)];
      face(hide, spine);
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        face(flank, [body[i], body[next], spine[next], spine[i]]);
      }
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const hoof = at(side * .2, end * .53 + step * end * side, .05);
        const hip = at(side * .23, end * .58, 1.05);
        face(leg, [hoof, bearing(hoof, deer.yaw, 0, .13), bearing(hip, deer.yaw, 0, .12), hip]);
        face(flank, [hoof, bearing(hoof, deer.yaw, .10), bearing(hip, deer.yaw, .11), hip]);
      }
      const muzzle = at(0, 1.1, fleeing ? 1.73 : 1.52);
      cuboid(face, muzzle.x, muzzle.y, muzzle.z, .31, .29, .31, hide, flank);
      for (const side of [-1, 1]) {
        face(flank, [at(side * .18, .48, 1.23), at(side * .15, .98, muzzle.y - deer.y),
          at(side * .15, .96, muzzle.y - deer.y + .2), at(side * .22, .44, 1.55)]);
        const ear = at(side * .3, .96, 2.05);
        face(hide, [muzzle, ear, at(side * .15, 1.11, 1.9)]);
      }
    }
    const keeper = route.byId.trader;
    const keeperGap = distance(keeper, car);
    if (keeperGap < 105) animatedPerson(face, { ...keeper, yaw: heading(keeper, car) }, s.time, '#9ebbaf', false, keeperGap < 33);
    for (const fire of s.fires) {
      if (fire.until <= s.time) continue;
      cuboid(face, fire.x, fire.y, fire.z, 1.27, .19, .96, '#5c5145');
      const flicker = Math.sin(s.time * 32 + fire.x) * .17 + .75;
      pyramid(face, fire.x, fire.y + .16, fire.z, .46, .41, flicker, ['#ed8959', '#d6b06c', '#df7253']);
      pyramid(face, fire.x, fire.y + .29, fire.z, .23, .22, flicker * .73, ['#ebbc7b', '#f7e6cd']);
    }
    if (s.relayReady) {
      const relay = route.byId.relay;
      const glow = (Math.floor(s.time * 2) % 3) ? '#58b6a9' : '#f7e6cd';
      cuboid(face, relay.x, relay.y + 15.8, relay.z + 6, .68, .8, .65, glow, '#45726c');
    }
    buildSurvivor(s, face);
  }

  function buildSurvivor(s, face) {
    const { car } = s;
    const view = survivalView(s);
    const stride = Math.sin(s.stepPhase) * Math.min(.15, (car.pace ?? 0) * .022);
    const jacket = '#a4824d', lining = '#614f37';
    const glove = '#67574b', leather = '#362e27';
    const bodyFace = (color, polygon, surface) => face(color, polygon.map(p =>
      bearing(point(car.x, car.y + p.y, car.z), car.yaw, p.z, p.x)), surface);
    const hips = s.eyeHeight * .46;
    cuboid(bodyFace, 0, hips, .02, .44, .29, .28, jacket, lining);
    cuboid(bodyFace, 0, hips + .06, .17, .14, .16, .06, '#74654f', leather);
    for (const side of [-1, 1]) {
      const step = stride * side;
      const lift = Math.max(0, step) * .45;
      cuboid(bodyFace, side * .14, lift + .16, .15 + step, .17, hips - lift, .25, '#50594e', '#353a37');
      cuboid(bodyFace, side * .14, lift + .03, .42 + step, .19, .17, .49, '#82634a', leather);
      cuboid(bodyFace, side * .14, lift + .01, .43 + step, .2, .045, .51, leather);
      cuboid(bodyFace, side * .14, lift + .195, .41 + step, .15, .018, .06, '#b79972', glove);
    }

    const recoil = clamp((s.flashUntil - s.time) / .13, 0, 1);
    const reload = s.reloadAt ? Math.sin(Math.PI * clamp((s.reloadAt - s.time) / 1.2, 0, 1)) : 0;
    const glance = clamp((view.pitch - .42) / .43, 0, 1);
    const rigFace = (color, polygon, surface) => face(color, polygon.map(p => {
      const up = p.y + stride * .16 + recoil * .047 - reload * .15 - s.observation * .13 - glance * .07;
      const forward = p.z - recoil * .09;
      return bearing(point(view.camera.x, view.camera.y + up * view.cosPitch - forward * view.sinPitch,
        view.camera.z), view.yaw, forward * view.cosPitch + up * view.sinPitch, p.x + reload * .08 + glance * .25);
    }), surface);
    const sleeve = (side, wrist) => (color, polygon, surface) => rigFace(color, polygon.map(p => {
      const shoulder = clamp((wrist - p.z) / .42, 0, 1);
      return point(p.x + side * shoulder * .18, p.y - shoulder * .095, p.z);
    }), surface);
    const rightSleeve = sleeve(1, .61);
    cuboid(rightSleeve, .31, -.38, .41, .18, .19, .43, jacket, lining);
    cuboid(rightSleeve, .31, -.363, .586, .16, .16, .105, '#c19c60', lining);
    cuboid(rigFace, .30, -.35, .63, .13, .13, .17, glove, leather);
    const leftSleeve = sleeve(-1, .67 - reload * .08);
    cuboid(leftSleeve, .14 + reload * .12, -.399, .47 - reload * .08, .17, .18, .43, jacket, lining);
    cuboid(leftSleeve, .15 + reload * .12, -.383, .653 - reload * .08, .15, .15, .083, '#c19c60', lining);
    cuboid(rigFace, .16 + reload * .12, -.37, .72 - reload * .11, .13, .095, .18, glove, leather);
    cuboid(rigFace, .25, -.33, .64, .074, .13, .09, leather);
    cuboid(rigFace, .25, -.253, .78, .115, .085, .34, '#657781', '#353f49');
    cuboid(rigFace, .25, -.237, 1.02, .052, .052, .31, '#71818a', '#353f49');
    cuboid(rigFace, .25, -.184, 1.12, .028, .035, .035, '#87969a', '#353f49');
    if (recoil > 0) pyramid(rigFace, .25, -.25, 1.24, .12, .13, .13, ['#f4b072', '#f7e6cd']);
  }

  function survivalView(s) {
    const { car } = s;
    const y = car.y + s.eyeHeight + Math.sin(s.stepPhase) * Math.min(.035, (car.pace ?? 0) * .003);
    return camera(point(car.x, y, car.z), car.yaw, car.pitch, 1 + s.observation * .59);
  }

  function buildEffects(s, face) {
    const { rain } = condition(s);
    const p = s.car;
    const speed = Math.hypot(p.walkX ?? 0, p.walkZ ?? 0);
    if (speed > 1 && river(p.z, p.x) && !bridge(p.x)) {
      for (let i = 0; i < 6; i++) {
        const age = (s.time * 1.95 + i / 6) % 1;
        const center = point(p.x - p.walkX * age * .23 - age * .25, 0, p.z - p.walkZ * age * .23);
        if (!river(center.z, center.x) || bridge(center.x)) continue;
        const radius = .22 + age * .86;
        const at = (x, z) => point(center.x + x * radius, waterSurface(s.route, center.x + x * radius) + .065,
          center.z + z * radius);
        face('#cde2df', (1 - age) * Math.min(.61, speed * .09),
          [at(-1,-1), at(1,-1), at(1,1), at(-1,1)], 'ring');
      }
    }
    if (Math.abs(s.car.z - riverCenter(s.car.x)) < 35) {
      const segment = Math.floor(s.car.x / 8) * 8;
      for (let i = 0; i < 12; i++) {
        const x = clamp(segment - 28 + (i * 5.5 + s.time * 2.1) % 62, -97, 96);
        if (bridge(x)) continue;
        const z = riverCenter(x) + Math.sin(i * 2.3) * 2.4;
        const y = waterSurface(s.route, x) + .06;
        const endY = waterSurface(s.route, x + 1.7) + .06;
        const endZ = z + riverCenter(x + 1.7) - riverCenter(x);
        face('#b2d0d2', .24, [point(x, y, z), point(x, y, z + .19),
          point(x + 1.7, endY, endZ + .19), point(x + 1.7, endY, endZ)]);
      }
    }
    for (const fire of s.fires) {
      if (fire.until <= s.time || distance(fire, s.car) > 70) continue;
      const yaw = s.car.yaw;
      for (let i = 0; i < 9; i++) {
        const age = (s.time * .55 + i / 9) % 1;
        const wind = age * age * (1.9 + rain * 2.5);
        const center = point(fire.x + wind + Math.sin(i * 4.8 + age * 3) * age * .61,
          fire.y + .55 + age * 4.2, fire.z - wind * .55);
        const radius = .2 + age * .86;
        const at = (side, up) => bearing({ ...center, y: center.y + up }, yaw, 0, side);
        face('#b6b3aa', .39 * (1 - age), [at(-radius,-radius),at(radius,-radius),at(radius,radius),at(-radius,radius)], 'dust');
      }
      if (distance(fire, s.car) < 24) for (let i = 0; i < 7; i++) {
        const t = (s.time * 1.7 + i / 7) % 1;
        const ember = bearing({ ...fire, y: fire.y + .36 + t * 1.5 }, yaw, 0, Math.sin(i + t * 3) * .34);
        const left = bearing(ember, yaw, 0, -.07), right = bearing(ember, yaw, 0, .07);
        face('#f5b168', .74 * (1 - t), [left, right, { ...right, y: right.y + .14 }, { ...left, y: left.y + .14 }], 'streak');
      }
    }
    if (rain < .2 || underCover(s)) return;
    const { camera: eye, yaw } = survivalView(s);
    for (let i = 0; i < Math.floor(rain * 32); i++) {
      const lane = (i * 6.157) % 19 - 9.5;
      const z = 3 + i * 8.22 % 23;
      const p = bearing({ ...eye, y: eye.y + 10 - ((s.time * 15 + i * 2.223) % 16) }, yaw, z, lane);
      const end = bearing({ ...p, y: p.y - .88 }, yaw, .13, .12);
      const width = q => bearing(q, yaw, 0, .055);
      face('#b9d1df', .42, [p, width(p), width(end), end], 'streak');
    }
    for (let i = 0; i < Math.ceil(rain * 11); i++) {
      const x = Math.floor(eye.x / 4) * 4 + (i * 7.17 % 19) - 9.5;
      const z = Math.floor(eye.z / 4) * 4 + (i * 11.27 % 19) - 9.5;
      if (underCover(s, point(x, 0, z))) continue;
      const age = (s.time * 2.8 + i * .38) % 1;
      const radius = .13 + age * .39;
      const water = river(z, x) && !bridge(x);
      const corner = (side, ahead) => {
        const px = x + side * radius, pz = z + ahead * radius;
        return point(px, (water ? waterSurface(s.route, px) : elevation(s.route, px, pz)) + .038, pz);
      };
      face(water ? '#cce9e9' : '#b8c9c0', rain * (1 - age) * .63,
        [corner(-1,-1), corner(1,-1), corner(1,1), corner(-1,1)], 'ring');
    }
  }

  function gauge(ctx, colors, name, value, x, y) {
    label(ctx, name + ' ' + Math.max(0, Math.ceil(value)), x, y, 12, colors.ink ?? '#eef4ec');
    box(ctx, colors.line ?? '#394d50', x, y + 5, 72, 3);
    box(ctx, value < 25 ? '#e38491' : colors.accent ?? '#9de7cf', x, y + 5, 72 * clamp(value / 100, 0, 1), 3);
  }
  function drawMap(ctx, s, colors, supply) {
    const plot = p => [404 + (p.x + 98) * 1.04, 295 - (p.z + 21) * 1.04];
    box(ctx, colors.ground ?? '#192720', 391, 61, 242, 250);
    label(ctx, 'Region map · N ↑', 403, 79, 13, colors.ink ?? '#e4ebe0');
    const path = Array.from({ length: 49 }, (_, i) => {
      const x = -98 + i * 4;
      return plot({ x, z: riverCenter(x) });
    });
    line(ctx, '#7eafbd', 1.5, path);
    const targets = s.relayReady ? ['shelter', 'ferry', 'lookout', 'service'] :
      ['trader', 'relay', 'ferry', 'ranger', 'workshop', 'lookout', 'depot', 'service'];
    const labels = [];
    for (const site of s.route.landmarks) {
      const seen = s.visited.includes(site.id);
      if (!seen && site.id !== s.waypoint && !targets.includes(site.id)) continue;
      const [x, y] = plot(site);
      dot(ctx, seen ? '#ddd0a3' : '#7eafbd', x, y, seen ? 2.3 : 1.8);
      const width = site.name.length * 4.9;
      const left = clamp(x + 3, 397, 627 - width);
      const top = [y - 4, y + 12, y - 16].find(baseline => baseline >= 86 && baseline <= 291 &&
        !labels.some(box => left < box.left + box.width + 2 && left + width + 2 > box.left &&
          Math.abs(baseline - box.baseline) < 10));
      if (top !== undefined) {
        labels.push({ left, width, baseline: top });
        label(ctx, site.name, left, top, 9, seen ? colors.ink ?? '#e6e9df' : '#b5c9d1');
      }
    }
    const objective = nextObjective(s);
    const crossing = crossingWaypoint(s, objective);
    for (const site of crossings) {
      const z = riverCenter(site.x);
      line(ctx, site.ford ? '#a6c0bd' : '#e2c69e', site.ford ? 1.2 : 2,
        [plot({ x: site.x, z: z - 4.2 }), plot({ x: site.x, z: z + 4.2 })]);
    }
    if (objective) {
      const path = crossing ? [s.car, crossing, objective] : [s.car, objective];
      line(ctx, '#baa986', 1, path.map(plot));
      if (crossing) dot(ctx, '#f4d6ac', ...plot(crossing), 2.7);
    }
    for (const tarp of s.tarps) dot(ctx, '#839c83', ...plot(tarp), 2.6);
    for (const cache of s.cacheSightings) {
      if (s.gathered.has(cache)) continue;
      const [x, y] = plot(cache);
      dot(ctx, cache === supply ? '#ffe0ad' : '#d99870', x, y, cache === supply ? 3.8 : 2.5);
      if (cache === supply) label(ctx, NAMES[cache.item], clamp(x + 5, 400, 584), clamp(y - 5, 89, 293), 10, '#ffe0ad');
    }
    if (s.surveyed) {
      const age = Math.max(0, s.time - (s.surveyedAt ?? 0));
      const alpha = clamp(1 - age / 50, .26, 1);
      ctx.globalAlpha = alpha;
      for (const threat of s.surveyedThreats) dot(ctx, '#d87e6a', ...plot(threat), 2);
      ctx.globalAlpha = 1;
      label(ctx, 'Survey · ' + Math.floor(age) + ' s ago', 403, 303, 10, colors.ink ?? '#e4ebe0');
      label(ctx, 'In 20 s · ' + condition(s, s.time + 20).label, 621, 79, 10, colors.ink ?? '#e4ebe0', 'right');
    }
    for (const mark of s.observations) {
      const [x, y] = plot(mark);
      line(ctx, '#f5a379', 1, [[x - 2.6, y], [x, y - 2.6], [x + 2.6, y], [x, y + 2.6], [x - 2.6, y]]);
    }
    if (!s.fieldReportFiled) {
      const reported = reportSites.filter(id => s.visited.includes(id)).length;
      label(ctx, 'G · Field report ' + reported + '/3', 621, 303, 10, colors.ink ?? '#e4ebe0', 'right');
    }
    if (objective) {
      const [x, y] = plot(objective);
      line(ctx, '#ffe0ad', 1.4, [[x, y - 4], [x + 4, y], [x, y + 4], [x - 4, y], [x, y - 4]]);
    }
    const [x, y] = plot(s.car);
    mapHeading(ctx, colors.accent ?? '#8af1dc', x, y, s.car.yaw);
    const fuel = Boolean(amount(s, 'fuel'));
    const ridge = s.relayReady ? 'Open' : amount(s, 'radio') && amount(s, 'battery') ? 'Call relay' : 'Needs kit';
    const exits = [
      ['Ridge', ridge, s.relayReady],
      ['Ferry', fuel ? 'Ready' : 'Needs fuel', fuel],
      ['Road', fuel && amount(s, 'fuse') ? 'Ready' : 'Needs parts', fuel && amount(s, 'fuse')],
    ];
    box(ctx, colors.ground ?? '#192720', 391, 312, 242, 35);
    exits.forEach(([name, status, ready], index) => {
      const center = 431 + index * 80;
      label(ctx, name, center, 326, 11, colors.ink ?? '#e4ebe0', 'center');
      label(ctx, status, center, 340, 10, ready ? colors.accent ?? '#8af1dc' : '#d8b992', 'center');
    });
  }

  function draw(ctx, s, colors = {}) {
    const { car } = s;
    const weather = condition(s);
    const sheltered = underCover(s), fire = warmFire(s);
    const warmthChange = warmthTarget(s, weather, sheltered, fire) - s.warmth;
    const ink = colors.ink ?? '#ecefe6', accent = colors.accent ?? '#a7d697', ground = colors.ground ?? '#1d2a26';
    ctx.clearRect(0, 0, W, H);
    if (s.hurtUntil > s.time && !s.result) {
      const opacity = clamp((s.hurtUntil - s.time) * .72, 0, .27);
      const flash = 'rgba(133,40,46,' + opacity.toFixed(3) + ')';
      box(ctx, flash, 0, 0, W, 15);
      box(ctx, flash, 0, H - 15, W, 15);
      box(ctx, flash, 0, 15, 13, H - 30);
      box(ctx, flash, W - 13, 15, 13, H - 30);
    }
    const headingText = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][((Math.round(car.yaw / (Math.PI / 4)) % 8) + 8) % 8];
    box(ctx, ground, 10, 10, 620, 46);
    label(ctx, 'Long Watch  ·  ' + weather.label + '  ·  ' + headingText, 17, 25, 13, ink);
    const flags = [s.concealed ? 'In reeds' : s.crouched && 'Crouched', s.bleed && 'Bleeding ×' + s.bleed,
      s.illness && 'Sick', s.wet > 40 && (fire ? 'Drying' : s.wet >= 75 ? 'Soaked' : 'Wet'),
      sheltered && 'Sheltered', s.restUntil > s.time && 'Rest ' + Math.ceil(s.restUntil - s.time) + ' s',
      s.warmDrinkUntil > s.time && 'Warm drink',
      s.torch && 'Lamp ' + Math.ceil(s.torchCharge) + ' s'].filter(Boolean);
    if (s.winded) flags.push('Winded · ' + Math.max(0, (19 - s.fatigue) / s.fatigueRate).toFixed(1) + ' s');
    label(ctx, flags.join('  ·  '), 620, 25, 12, s.bleed || s.illness ? '#f6adac' : accent, 'right');
    const warmthLabel = 'Warmth' + (warmthChange > 4 ? ' ↑' : warmthChange < -4 ? ' ↓' : '');
    [['Health', s.health], ['Food', s.food], ['Water', s.water], [warmthLabel, s.warmth], ['Stamina', s.fatigue]]
      .forEach(([name, value], i) => gauge(ctx, colors, name, value, 17 + i * 122, 42));
    line(ctx, ink, 1, [[W / 2 - 4, 168], [W / 2 + 4, 168]]);
    line(ctx, ink, 1, [[W / 2, 164], [W / 2, 172]]);
    if (!s.result && s.observation > .65) label(ctx, 'Observing · release right click to lower',
      W / 2, 196, 12, accent, 'center');
    label(ctx, s.time < 4 ? loadouts[s.kit].name :
      fieldRanks[s.fieldRank] + ' · ' + s.visited.length + '/' + s.route.landmarks.length + ' sites',
      17, H - 18, 13, ink);
    label(ctx, s.reloadAt ? 'Reloading' : s.magazine + ' / ' + amount(s, 'ammo'),
      W - 15, H - (s.mapOpen ? 4 : 18), s.mapOpen ? 11 : 15, ink, 'right');
    const near = s.route.landmarks.find(p => distance(p, car) < 5.8);
    const item = s.dropped.find(p => distance(p, car) < 2.6);
    const cache = !near && nearbyFieldCache(s);
    const supply = !s.result && urgentFieldCache(s);
    const wood = !near && !cache && nearbyWood(s);
    const berries = !near && !cache && !wood && nearbyBerries(s);
    const tarp = nearbyTarp(s);
    const rainwater = tarp?.water >= 1;
    const door = !s.packOpen && nearbyDoor(s);
    if (!s.result && !s.packOpen && tarp && !door) {
      label(ctx, 'N · Pack tarp', W / 2, 286, 13, accent, 'center');
    }
    if (door && !s.result) label(ctx, door.closed ? 'X · Open door' : 'X · Close door',
      W / 2, 286, 13, accent, 'center');
    if (!s.result && !s.mapOpen && !s.packOpen && !s.bleed && (sheltered || fire)) {
      const actions = [s.restUntil > s.time ? 'Z · End rest' : 'Z · Rest'];
      if (fire && amount(s, 'raw')) actions.push('P · Boil water');
      if (fire && amount(s, 'water') && s.warmDrinkUntil <= s.time) actions.push('H · Hot drink');
      label(ctx, actions.join('   '), W / 2, 262, 12, accent, 'center');
    }
    if ((near || item || cache || wood || berries || rainwater) && !s.result) label(ctx, 'E · ' +
      (item ? 'Pick up ' + NAMES[item.item] : rainwater ? 'Collect rainwater' :
        near ? extractionPrompt(s, near) : (cache ? 'Open cache · ' + NAMES[cache.item] : wood ? 'Gather firewood' : 'Forage berries')),
      W / 2, 309, 15, accent, 'center');
    if (s.messageUntil > s.time && !s.result) label(ctx, s.message, W / 2, 76, 14, '#ffe0ad', 'center');
    if (s.soundNotice?.until > s.time && !s.result) label(ctx, s.soundNotice.enabled ? 'Sound on' : 'Sound off',
      W / 2, 213, 12, accent, 'center');
    if (s.threatUntil > s.time && !s.result) label(ctx, s.visibleThreats ?
      'Detected · ' + s.visibleThreats : 'Breaking contact', W / 2, 118, 13,
    s.visibleThreats ? '#f6adac' : '#ffe0ad', 'center');
    const destination = !s.result && nextObjective(s);
    const crossing = crossingWaypoint(s, destination);
    const objective = crossing ?? destination;
    if (objective) {
      const relative = turn(heading(car, objective) - car.yaw);
      const arrow = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(Math.round(relative * 4 / Math.PI) + 8) % 8];
      const gap = distance(car, objective);
      const remaining = crossing ? ' · ~' + Math.round(gap + distance(crossing, destination)) + ' m to ' + destination.name : '';
      label(ctx, arrow + ' ' + objective.name + ' · ' + Math.round(gap) + ' m' + remaining,
        W / 2, 99, 13, '#ffe0ad', 'center');
    }

    if (s.packOpen) {
      box(ctx, ground, 10, 89, 171, 215);
      label(ctx, 'Pack · ' + weight(s).toFixed(1) + ' / 12 kg', 19, 108, 13, ink);
      const inventory = Object.keys(WEIGHT).filter(item => amount(s, item));
      const spacing = Math.min(10.4, 145 / Math.max(1, inventory.length - 1));
      inventory.forEach((item, i) => {
        const selected = i === Math.min(s.packIndex, inventory.length - 1);
        label(ctx, (selected ? '› ' : '  ') + NAMES[item] + ' ×' + amount(s, item), 19, 125 + i * spacing, 10, selected ? accent : ink);
      });
      label(ctx, Math.ceil(s.wet) + '% wet' + (s.coat ? ' · Wearing coat' : ''), 19, 279, 11, accent);
      label(ctx, '[ ] select · Enter use · X drop', 19, 296, 10, ink);
      if (!s.mapOpen && !s.result && s.extractionLog) {
        box(ctx, ground, 419, 91, 209, 104);
        label(ctx, loadouts[s.kit].name + ' · Extraction history', 428, 111, 12, ink);
        s.extractionLog.forEach((record, index) => {
          const y = 132 + index * 21;
          label(ctx, record.name, 428, y, 11, ink);
          const best = record.best ? record.best.toFixed(1) + ' s · ×' + record.completions + (record.quiet ? ' · Quiet' : '') : '—';
          label(ctx, best, 619, y, 11, accent, 'right');
        });
      }
    }
    if (!s.packOpen && !s.mapOpen && !s.result && s.wet > 37 && s.warmth < 50 &&
        s.messageUntil <= s.time && s.threatUntil <= s.time) {
      label(ctx, 'Wet and cold · Find cover or light a fire', W / 2, 137, 12, '#ffe0ad', 'center');
    }
    if (!s.result && weather.dark > .52 && fire && s.messageUntil <= s.time && s.threatUntil <= s.time) {
      label(ctx, 'Campfire visible in the dark', W / 2, 156, 12, '#ffe0ad', 'center');
    }
    if (!s.result && s.bleed && s.messageUntil <= s.time && !s.mapOpen && !s.packOpen) {
      label(ctx, amount(s, 'bandage') ? '3 · Bandage wounds' : amount(s, 'medkit') ?
        '4 · Use medkit' : 'Bleeding · Find aid or cloth', W / 2, 182, 13, '#f6adac', 'center');
    }
    if (supply && !s.mapOpen && !s.packOpen && !cache && s.messageUntil <= s.time && s.threatUntil <= s.time) {
      label(ctx, NAMES[supply.item] + ' cache marked on map · M', W / 2, 220, 12, '#ffe0ad', 'center');
    }
    if (s.mapOpen) drawMap(ctx, s, colors, supply);
    if (s.result) {
      label(ctx, s.visited.length + '/' + s.route.landmarks.length + ' sites  ·  ' + s.loot +
        ' items found  ·  ' + s.crafted + ' items crafted', W / 2, 249, 15, ink, 'center');
      label(ctx, s.kills + ' roamers defeated  ·  ' + s.shots + ' shots  ·  ' + s.alerts + ' alerts  ·  ' +
        Math.round(s.walked) + ' m travelled',
        W / 2, 274, 15, accent, 'center');
      label(ctx, s.restCount + ' rests  ·  ' + s.treated + ' medkits used  ·  ' + s.luresUsed + ' lures thrown',
        W / 2, 296, 13, ink, 'center');
      label(ctx, s.gatheredWood + ' firewood gathered  ·  ' + s.firesStoked + ' fires stoked', W / 2, 315, 12, ink, 'center');
      if (s.extractionRecord) {
        const record = s.extractionRecord;
        const best = record.improved ? 'New record' : 'Best ' + record.best.toFixed(2) + ' s';
        label(ctx, s.time.toFixed(2) + ' s · ' + best + ' · Extractions ' + record.completions, W / 2, 335, 13, accent, 'center');
        if (record.quietRun) label(ctx, record.quietImproved ? 'New quiet-route best' : 'Quiet extraction',
          W / 2, 229, 13, accent, 'center');
      }
    }
  }

  return {
    id: 'long-watch', title: 'Long Watch', group: 'Survival', gameInput: true, mouseLook: true, survivalInput: true,
    rules: Object.fromEntries(Object.entries(loadouts).map(([key, kit]) => [key, kit.name])),
    description: 'Scavenge the Alder basin, stay warm and quiet, and extract by ridge radio, ferry, or the service road truck.',
    controls: 'WASD move · Mouse look · Right click observe · Shift sprint · Hold C to crouch or Q to toggle · E interact · X door · Space/click fire · V melee · R reload · 1 food · 2 water · 3 bandage · 4 medkit · O coat · F fire · N tarp · P boil · H hot drink · Y filter · B craft bandage · Z rest · T trade aid · G field report · L lamp · U charge · M map · J route · I pack · K lure · F2 sound',
    start, update, draw,
    scene: {
      atmosphere: route => route,
      atlas(s) {
        const points = s.route.landmarks.map(site => locate(s.route, { ...site, extractionPlan: extractionPlans[site.id] }));
        const target = nextObjective(s);
        const crossing = crossingWaypoint(s, target);
        const approach = target ? [s.car, crossing, target].filter(Boolean).map(p => locate(s.route, { ...p })) : [];
        return { points, markers: points, region: true,
          approach,
          surveyAge: s.surveyed ? Math.max(0, s.time - (s.surveyedAt ?? 0)) : undefined,
          survey: s.surveyedThreats.map(p => locate(s.route, { ...p })),
          river: Array.from({ length: 49 }, (_, i) => {
            const x = -98 + i * 4;
            return locate(s.route, point(x, 0, riverCenter(x)));
          }) };
      },
      sky: (route, s) => ({ water: false, daylight: (s.atlasForecast ?? condition(s)).dark < .72,
        variant: route.seed % 3, angle: -.19 }),
      light(s) {
        const { dark, rain } = s.atlasForecast ?? condition(s);
        let fire, nearest = 17;
        for (const candidate of s.fires) {
          const gap = distance(candidate, s.car);
          if (candidate.until <= s.time || gap >= nearest || !sight(s.route, s.car, candidate)) continue;
          nearest = gap;
          fire = { x: candidate.x, y: candidate.y + .54, z: candidate.z,
            strength: (.36 + dark * .36) * (.91 + Math.sin(s.time * 23 + candidate.x) * .09) };
        }
        return { weather: rain, ambient: .93 - dark * .53 - rain * .15,
          sun: .26 - dark * .23 - rain * .035, fogEnd: 330 - dark * 103 - rain * 118,
          fogStart: 54 - rain * 34, azimuth: s.time * .017, torch: s.torch ? 1 : 0, fire };
      },
      nearClip: .2, view: survivalView, buildWorld, buildVehicles, buildEffects, nextObjective, crossingWaypoint,
    },
  };
})();
