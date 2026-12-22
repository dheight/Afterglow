const assert = require('node:assert/strict');
const { test } = require('node:test');
for (const file of ['core', 'racing', 'racing-3d', 'sports', 'worlds', 'action', 'game-3d', 'survival-3d',
  'expeditions-3d', 'platforms-3d', 'parkour-3d', 'strategy-3d']) require('../arcade/' + file);
const { create, modes, step } = globalThis.AfterglowArcade;
const keys = (...actions) => new Set(actions);
const noKeys = keys();
const tap = (run, action) => step(run, noKeys, [action]);
const click = (run, x, y) => tap(run, { type: 'click', x: 86 + x * 36, y: 64 + y * 36 });

test('Courier inspection checks each unique seal before accepting a delivery', () => {
  const run = create('glassline-courier', 42, 'inspection');
  const { state } = run;
  Object.assign(state.car, state.route.finish);
  step(run);
  assert.equal(state.result, '');
  for (const seal of state.route.seals) {
    Object.assign(state.car, seal, { airPeak: seal.y });
    step(run);
    step(run);
  }
  assert.equal(state.sealsCollected, state.route.seals.length);
  Object.assign(state.car, state.route.finish);
  step(run);
  assert.match(state.result, /^Delivered/);
  assert.equal(state.medal, undefined);
});

test('Long Watch berry patches produce one portable ration each', () => {
  const run = create('long-watch');
  const { state } = run;
  Object.assign(state.car, state.route.forage[0]);
  const food = state.bag.food;
  tap(run, 'interact');
  tap(run, 'interact');
  assert.equal(state.bag.food, food + 1);
  assert.equal(state.loot, 1);
});

test('Long Watch hot drinks consume clean water once and add a temporary warmth buffer', () => {
  const run = create('long-watch');
  const { state } = run;
  state.warmth = 25;
  state.bag.water = 2;
  tap(run, 'hotDrink');
  assert.equal(state.bag.water, 2);
  state.fires.push({ ...state.car, until: 25 });
  tap(run, 'hotDrink');
  tap(run, 'hotDrink');
  assert.equal(state.bag.water, 1);
  assert.ok(state.warmDrinkUntil - state.time > 13.9);
  assert.ok(state.warmth > 45);
});

test('Long Watch campfire lighting uses the nearest visible fire as a local source', () => {
  const run = create('long-watch');
  const { state, mode } = run;
  state.time = 55;
  const near = { x: 3, y: 1, z: 6, until: 65 };
  state.fires = [{ x: 12, y: 1, z: 8, until: 65 }, near];
  const light = mode.scene.light(state);
  assert.equal(light.fire.x, near.x);
  assert.ok(light.fire.strength > .4);
  state.time = 66;
  assert.equal(mode.scene.light(state).fire, undefined);
});

test('Long Watch survey post records a map snapshot of nearby live roamers', () => {
  const run = create('long-watch');
  const { state } = run;
  Object.assign(state.car, state.route.byId.lookout);
  const roamer = state.roamers[0];
  Object.assign(roamer, { x: state.car.x + 20, z: state.car.z, hp: 65 });
  state.roamers = [roamer];
  const surveyedX = roamer.x;
  tap(run, 'interact');
  assert.ok(state.mapOpen);
  assert.equal(state.surveyedThreats.length, 1);
  assert.equal(state.surveyedAt, state.time);
  roamer.x += 3;
  assert.equal(state.surveyedThreats[0].x, surveyedX);
  const atlas = run.mode.scene.atlas(state);
  assert.equal(atlas.survey[0].x, surveyedX);
  assert.ok(Number.isFinite(atlas.survey[0].y));
  assert.equal(atlas.surveyAge, 0);
});

test('Long Watch can still scout the service exit without spending partial repair supplies', () => {
  const run = create('long-watch');
  const { state } = run;
  Object.assign(state.car, state.route.byId.service);
  state.bag.fuse = 1;
  const labels = [];
  const ctx = new Proxy({ fillText: value => labels.push(value) }, { get: (obj, key) => obj[key] ?? (() => {}) });
  run.mode.draw(ctx, state);
  assert.ok(labels.includes('E · Truck needs fuel'));
  tap(run, 'interact');
  assert.equal(state.bag.fuse, 1);
  assert.equal(state.result, '');
  Object.assign(state.car, state.route.byId.depot);
  tap(run, 'interact');
  assert.equal(run.mode.scene.nextObjective(state).id, 'service');
  Object.assign(state.car, state.route.byId.service);
  tap(run, 'interact');
  assert.equal(state.result, 'Extracted · Service Road');
  assert.equal(state.bag.fuel, 0);
});

test('Courier skybridge drill stops at the climb checkpoint with a drill replay', () => {
  const run = create('glassline-courier', 42, 'drill-skybridge');
  assert.equal(run.state.checkpoint, 6);
  Object.assign(run.state.car, { x: 34, y: 4.2, z: 174 });
  step(run);
  assert.match(run.state.result, /^Drill complete/);
  assert.ok(run.state.practice);
  assert.equal(run.state.trail.length, 1);
});

test('Courier zipline carries the runner across the terrace gap to the checkpoint roof', () => {
  const run = create('glassline-courier', 42, 'practice-terrace');
  Object.assign(run.state.car, { x: 4.6, y: 3, z: 150 });
  tap(run, 'interact');
  assert.equal(run.state.zipRides, 1);
  let sparks = 0;
  run.mode.scene.buildEffects(run.state, (_color, alpha, points, style) => {
    if (style !== 'streak') return;
    assert.ok(alpha > 0 && points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    sparks++;
  });
  assert.equal(sparks, 6);
  for (let i = 0; i < 115; i++) step(run);
  assert.ok(run.state.car.grounded);
  assert.equal(run.state.checkpoint, 6);
  assert.equal(run.state.deaths, 0);
});

test('Long Watch river current moves an unbridged survivor downstream', () => {
  const run = create('long-watch');
  const { state } = run;
  state.roamers = [];
  Object.assign(state.car, { x: 22, z: 62 + 6 * Math.sin(22 * .071) });
  for (let i = 0; i < 60; i++) step(run);
  assert.ok(state.car.x > 23 && state.wet > 10);
  Object.assign(state.car, { x: 22, z: 62 + 6 * Math.sin(22 * .071), walkX: 0, walkZ: 4 });
  let wake = 0;
  run.mode.scene.buildEffects(state, (color, _alpha, points, style) => {
    if (color !== '#cde2df' || style !== 'ring') return;
    assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    wake++;
  });
  assert.ok(wake > 0 && wake <= 6);
  Object.assign(state.car, { x: 5, z: 62 + 6 * Math.sin(5 * .071) });
  for (let i = 0; i < 60; i++) step(run);
  assert.equal(state.car.x, 5);
});

test('Long Watch navigation uses the western bridge and guides across both banks', () => {
  const run = create('long-watch');
  const { state, mode } = run;
  const destination = state.route.byId.depot;
  Object.assign(state.car, { x: -53, z: 50 });
  const before = mode.scene.crossingWaypoint(state, destination);
  assert.equal(before.name, 'West Bridge');
  assert.equal(before.x, -54);
  Object.assign(state.car, before);
  const across = mode.scene.crossingWaypoint(state, destination);
  assert.ok(across.z > before.z + 9);
  Object.assign(state.car, across);
  assert.equal(mode.scene.crossingWaypoint(state, destination), undefined);
  Object.assign(state.car, { x: 0, z: 62 });
  const bank = mode.scene.crossingWaypoint(state, destination);
  assert.deepEqual(bank, { x: 0, z: 67.5, name: 'Reach the bank' });
  Object.assign(state.car, { x: 32, z: 49 });
  const beyondFord = { x: 32, z: 86 };
  state.time = 45;
  state.warmth = 90;
  assert.equal(mode.scene.crossingWaypoint(state, beyondFord).name, 'Stone Ford');
  state.warmth = 30;
  assert.equal(mode.scene.crossingWaypoint(state, beyondFord).name, 'Mill Bridge');
});

test('Long Watch stone ford crosses with less wetness and drift than open water', () => {
  const river = create('long-watch'), ford = create('long-watch');
  for (const run of [river, ford]) {
    const x = run === river ? 33 : 48;
    Object.assign(run.state.car, { x, z: 62 + 6 * Math.sin(x * .071) });
    run.state.roamers = [];
    for (let i = 0; i < 60; i++) step(run);
    assert.ok(run.state.car.x > x);
  }
  assert.ok(ford.state.wet < river.state.wet * .55);
  assert.ok(ford.state.car.x - 48 < (river.state.car.x - 33) * .5);
});

test('Long Watch stays winded until stamina recovers enough to sprint again', () => {
  const run = create('long-watch');
  run.state.fatigue = 4.9;
  for (let i = 0; i < 45; i++) step(run, keys('up', 'sprint'));
  assert.equal(run.state.winded, true);
  assert.equal(run.state.sprinting, false);
  for (let i = 0; i < 64; i++) step(run, keys('up', 'sprint'));
  assert.equal(run.state.winded, false);
  assert.equal(run.state.sprinting, true);
});

test('Long Watch recovers from being winded faster when the player stops', () => {
  const resting = create('long-watch'), walking = create('long-watch');
  resting.state.fatigue = walking.state.fatigue = 4;
  for (let i = 0; i < 50; i++) {
    step(resting);
    step(walking, keys('up'));
  }
  assert.equal(resting.state.winded, false);
  assert.equal(walking.state.winded, true);
});

test('Long Watch starting kits provide distinct supplies without sharing inventory between runs', () => {
  const scout = create('long-watch', 42, 'scout');
  const medic = create('long-watch', 42, 'medic');
  const mechanic = create('long-watch', 42, 'mechanic');
  assert.equal(scout.state.bag.lure, 2);
  assert.equal(medic.state.bag.medkit, 1);
  assert.equal(mechanic.state.bag.fuse, 1);
  assert.equal(mechanic.state.magazine, 1);
  scout.state.bag.lure = 0;
  assert.equal(create('long-watch', 42, 'scout').state.bag.lure, 2);
});

test('Long Watch can use a highlighted pack item without changing the inventory hotkeys', () => {
  const run = create('long-watch');
  run.state.food = 30;
  tap(run, 'useItem');
  assert.equal(run.state.bag.food, 1);
  tap(run, 'pack');
  tap(run, 'useItem');
  assert.equal(run.state.bag.food, 0);
  assert.ok(run.state.food > 65);
  const water = run.state.bag.water;
  tap(run, 'drink');
  assert.equal(run.state.bag.water, water - 1);
});

test('Long Watch expedition seeds move field caches and keep the same seed repeatable', () => {
  const first = create('long-watch', 42);
  const copy = create('long-watch', 42);
  const next = create('long-watch', 43);
  assert.deepEqual(first.state.route.fieldCaches, copy.state.route.fieldCaches);
  assert.notDeepEqual(first.state.route.fieldCaches, next.state.route.fieldCaches);
  const cache = first.state.route.fieldCaches[0];
  Object.assign(first.state.car, cache);
  const previous = first.state.bag[cache.item] ?? 0;
  tap(first, 'interact');
  tap(first, 'interact');
  assert.equal(first.state.bag[cache.item], previous + 1);
  assert.ok(first.state.cacheSightings.has(cache));
  const water = copy.state.route.fieldCaches.find(entry => entry.item === 'water');
  copy.state.water = 20;
  copy.state.bag.water = 0;
  copy.state.cacheSightings.add(water);
  const labels = [];
  const ctx = new Proxy({ fillText: value => labels.push(value) }, { get: (obj, key) => obj[key] ?? (() => {}) });
  copy.mode.draw(ctx, copy.state);
  assert.ok(labels.includes('Water cache marked on map · M'));
  copy.state.gathered.add(water);
  labels.length = 0;
  copy.mode.draw(ctx, copy.state);
  assert.ok(!labels.includes('Water cache marked on map · M'));
});

test('Long Watch roamers investigate lit campfires at night without detecting a distant survivor', () => {
  const run = create('long-watch');
  const { state } = run;
  state.route.walls = [];
  state.time = 55;
  const roamer = state.roamers[0];
  state.roamers = [roamer];
  Object.assign(roamer, { x: 35, z: 25 });
  const fire = { x: 42, z: 25, y: 0, until: 75 };
  state.fires.push(fire);
  step(run);
  assert.equal(roamer.investigate, fire);
  assert.equal(state.visibleThreats, 0);
});

test('Long Watch field report requires three sites and can only be redeemed once', () => {
  const run = create('long-watch');
  const { state } = run;
  Object.assign(state.car, state.route.byId.trader);
  tap(run, 'fieldReport');
  assert.equal(state.fieldReportFiled, false);
  state.visited.push('ranger', 'lookout', 'depot');
  tap(run, 'fieldReport');
  tap(run, 'fieldReport');
  assert.equal(state.fieldReportFiled, true);
  assert.equal(state.bag.medkit, 1);
});

test('Long Watch reeds conceal a crouching survivor until they use their lamp', () => {
  const run = create('long-watch');
  const { state } = run;
  Object.assign(state.car, state.route.reeds[0]);
  step(run, keys('crouch'));
  assert.equal(state.concealed, true);
  step(run, keys('crouch'), ['torch']);
  assert.equal(state.concealed, false);
});

test('Long Watch lamp beam exposes a survivor sooner than light spill does', () => {
  const front = create('long-watch'), back = create('long-watch');
  for (const run of [front, back]) {
    const s = run.state;
    s.torch = true;
    s.car.yaw = run === front ? 0 : Math.PI;
    const e = s.roamers[0];
    s.roamers = [e];
    Object.assign(e, { x: s.car.x, z: s.car.z + 16, yaw: Math.PI });
    step(run);
  }
  assert.equal(front.state.visibleThreats, 1);
  assert.equal(back.state.visibleThreats, 0);
});

test('Long Watch observation zoom spots and temporarily maps a distant roamer', () => {
  const run = create('long-watch');
  const s = run.state, roamer = s.roamers[0];
  s.roamers = [roamer];
  s.route.walls = [];
  Object.assign(roamer, { x: s.car.x, z: s.car.z + 32, homeX: s.car.x - 8, homeZ: s.car.z + 32 });
  for (let i = 0; i < 36; i++) step(run, keys('observe'));
  assert.ok(run.mode.scene.view(s).zoom > 1.45);
  assert.equal(s.observations.length, 1);
  for (let i = 0; i < 740; i++) step(run);
  assert.equal(s.observations.length, 0);
  assert.ok(run.mode.scene.view(s).zoom < 1.01);
});

test('Long Watch cabin doors block the doorway only while closed', () => {
  const run = create('long-watch');
  const s = run.state, door = s.route.doors[0];
  s.roamers = [];
  Object.assign(s.car, { x: door.x, z: door.z - 1.1, yaw: 0 });
  tap(run, 'drop');
  assert.equal(door.closed, true);
  for (let i = 0; i < 22; i++) step(run, keys('up'));
  assert.ok(s.car.z < door.z);
  tap(run, 'drop');
  assert.equal(door.closed, false);
  for (let i = 0; i < 22; i++) step(run, keys('up'));
  assert.ok(s.car.z > door.z + 1);
});

test('Long Watch closed doors break line of sight and open doors expose the room', () => {
  const run = create('long-watch');
  const s = run.state, door = s.route.doors[0], roamer = s.roamers[0];
  s.roamers = [roamer];
  Object.assign(s.car, { x: door.x, z: door.z - 1.7 });
  Object.assign(roamer, { x: door.x, z: door.z + 1.7, yaw: Math.PI });
  door.closed = true;
  step(run);
  assert.equal(s.visibleThreats, 0);
  door.closed = false;
  Object.assign(roamer, { x: door.x, z: door.z + 1.7, yaw: Math.PI });
  step(run);
  assert.equal(s.visibleThreats, 1);
});

test('Courier fragile delivery distinguishes hard impacts, rolls, and parcel failure', () => {
  const plain = create('glassline-courier', 42, 'fragile');
  const rolling = create('glassline-courier', 42, 'fragile');
  for (const run of [plain, rolling]) {
    Object.assign(run.state.car, { x: -3.25, z: 72, y: -1.1, airPeak: 1.6, vz: 9, vy: -11, grounded: false });
    step(run, keys('up'), run === rolling ? ['skill'] : []);
  }
  assert.ok(plain.state.integrity < 90);
  assert.equal(rolling.state.integrity, 100);
  for (let i = 0; i < 3; i++) {
    plain.state.car.y = -9;
    step(plain);
  }
  assert.match(plain.state.result, /^Parcel damaged/);
  assert.equal(plain.state.delivered, undefined);
});

test('Long Watch tarp uses field materials and allows sheltered rest', () => {
  const run = create('long-watch');
  const s = run.state;
  s.bag.wood = 1;
  s.bag.cloth = 2;
  tap(run, 'tarp');
  assert.equal(s.tarps.length, 1);
  assert.equal(s.bag.wood, 0);
  assert.equal(s.bag.cloth, 0);
  Object.assign(s.car, s.tarps[0]);
  tap(run, 'rest');
  assert.ok(s.restUntil > s.time);
  Object.assign(s.car, { x: 0, z: 20 });
  s.fires.push({ ...s.car, until: s.time + .05 });
  for (let frame = 0; frame < 5; frame++) step(run);
  assert.equal(s.restUntil, 0);
  assert.match(s.message, /Find cover or relight/);
});

test('Long Watch can pack and repitch a tarp without consuming new materials', () => {
  const run = create('long-watch');
  const s = run.state;
  s.bag.wood = 1;
  s.bag.cloth = 2;
  tap(run, 'tarp');
  Object.assign(s.car, s.tarps[0]);
  s.tarps[0].water = 1;
  tap(run, 'tarp');
  assert.equal(s.tarps.length, 1);
  tap(run, 'interact');
  tap(run, 'tarp');
  assert.equal(s.tarps.length, 0);
  assert.equal(s.bag.tarp, 1);
  Object.assign(s.car, { x: 25, z: 10 });
  tap(run, 'tarp');
  assert.equal(s.tarps.length, 1);
  assert.equal(s.bag.tarp, 0);
  assert.equal(s.crafted, 1);
});

test('Long Watch pitched shelter collects rainwater during a storm', () => {
  const run = create('long-watch', 42, 'storm');
  tap(run, 'tarp');
  const tarp = run.state.tarps[0];
  for (let i = 0; i < 560; i++) step(run);
  assert.ok(tarp.water >= 1);
  Object.assign(run.state.car, tarp);
  tap(run, 'interact');
  tap(run, 'interact');
  assert.equal(run.state.bag.raw, 1);
  assert.ok(tarp.water < 1);
});

test('Courier and Long Watch share first-person aim and Long Watch movement adds no yaw sway', () => {
  const courier = create('glassline-courier');
  const survival = create('long-watch');
  for (const run of [courier, survival]) {
    for (let i = 0; i < 18; i++) step(run, keys('up', 'right'), [], { lookX: 6, lookY: -3, yaw: .2, pitch: .15 });
    const { car } = run.state;
    assert.equal(run.mode.scene.view(run.state).yaw, car.yaw);
  }
  assert.equal(courier.state.car.yaw, survival.state.car.yaw);
  assert.equal(courier.state.car.pitch, survival.state.car.pitch);
  step(survival, keys('crouch'));
  assert.equal(survival.state.crouched, true);
  step(survival);
  assert.equal(survival.state.crouched, false);
});

test('Long Watch exploration unlocks fieldcraft and reduces sprint fatigue', () => {
  const novice = create('long-watch');
  const scout = create('long-watch');
  scout.state.visited = ['village', 'ranger', 'station'];
  for (let i = 0; i < 20; i++) for (const run of [novice, scout]) step(run, keys('up', 'sprint'));
  assert.equal(scout.state.fieldRank, 1);
  assert.equal(novice.state.fieldRank, 0);
  assert.ok(scout.state.fatigue > novice.state.fatigue);
});

function runCourier(rule) {
  const run = create('glassline-courier', 42, rule);
  const inspection = rule === 'inspection';
  const jumps = inspection ? [10.15, 20, 42.9, 69.75, 97, 127, 155, 183.2] :
    [10.15, 20, 35.3, 42.9, 69.75, 97, 117.2, 127, 155, 183.2];
  const lanes = [[27, 39.8, -4.1], [107, 121, 4.8], [137, 151.5, -4.8], [195, 203.1, 40.8]];
  const slides = [[56, 62], [174.7, 181]];
  let jumped = 0, slideIndex = 0, turns = 0;
  for (let frame = 0; frame < 1800 && !run.state.result; frame++) {
    const { car } = run.state;
    const held = keys('up', 'sprint'), actions = [];
    let lookX = 0;
    if (!turns && car.z > 171.7) { turns++; lookX = Math.PI / .01; }
    if (turns === 1 && car.x > 34.7) { turns++; lookX = -Math.PI / .01; }
    if (turns === 1 && car.x > 26) held.add('action');
    if (car.z >= jumps[jumped]) { actions.push('action'); jumped++; }
    const duct = slides.findIndex(([start, end], index) => car.z > start && car.z < end && (!index || turns === 2));
    if (duct >= 0) {
      held.add('skill');
      if (duct === slideIndex) { actions.push('skill'); slideIndex++; }
    }
    const lane = lanes.find(([start, end]) => car.z > start && car.z < end)?.[2] ?? (turns === 2 ? 36 : 0);
    const side = inspection && turns !== 1 ? Math.max(-1, Math.min(1, lane - car.x)) : 0;
    step(run, held, actions, { lookX, side });
  }
  assert.match(run.state.result, /^Delivered/, JSON.stringify(run.state.car));
  assert.equal(run.state.deaths, 0);
  assert.equal(run.state.checkpoint, 7);
  assert.equal(run.state.climbs, 1);
  assert.ok(run.state.vaults >= 1);
  assert.equal(run.state.slides, 2);
  assert.equal(run.state.cleanFinish, true);
  return run.state;
}

test('Glassline Courier can deliver through the vaults, gaps, and duct without a fall', () => {
  const state = runCourier('standard');
  assert.equal(state.medal, 'Gold');
  assert.ok(state.bestChain >= 2);
});

test('Glassline Courier can collect all inspection seals on a continuous clean run', () => {
  const state = runCourier('inspection');
  assert.equal(state.sealsCollected, state.route.seals.length);
  assert.equal(state.medal, undefined);
});

test('Glassline Courier night delivery keeps the route playable with a lower visibility range', () => {
  const night = runCourier('night');
  assert.ok(night.night);
  const mode = modes.get('glassline-courier');
  assert.ok(mode.scene.light(night).fogEnd < 200);
  assert.equal(night.medal, 'Gold');
  const run = create('glassline-courier', 42, 'night');
  tap(run, 'lamp');
  assert.ok(mode.scene.light(run.state).torch > 0);
  const drill = create('glassline-courier', 42, 'drill-night-service');
  assert.ok(mode.scene.light(drill.state).torch > 0);
  const jumps = [35.3, 42.9];
  for (let frame = 0; frame < 300 && !drill.state.result; frame++) {
    const actions = drill.state.car.z >= jumps[0] ? (jumps.shift(), ['action']) : [];
    step(drill, keys('up', 'sprint'), actions);
  }
  assert.match(drill.state.result, /^Drill complete/);
  assert.equal(drill.state.deaths, 0);
});

test('Glassline Courier return route is playable through normal movement without falls', () => {
  const drill = create('glassline-courier', 42, 'drill-return-duct');
  let jumped = false, slid = false;
  for (let frame = 0; frame < 360 && !drill.state.result; frame++) {
    const p = drill.state.car, held = keys('up', 'sprint'), actions = [];
    if (!jumped && p.z < 191) { actions.push('action'); jumped = true; }
    if (p.z < 181.4 && p.z > 175.5) {
      held.add('skill');
      if (!slid) { actions.push('skill'); slid = true; }
    }
    step(drill, held, actions);
  }
  assert.match(drill.state.result, /^Drill complete/);
  assert.equal(drill.state.deaths, 0);
  const run = create('glassline-courier', 42, 'reverse');
  const jumps = [191, 163, 135, 120.8, 105, 77, 48, 38.8, 25, 13.8];
  const slides = new Set();
  let turn = 0, jump = 0;
  for (let frame = 0; frame < 1800 && !run.state.result; frame++) {
    const p = run.state.car, held = keys('up', 'sprint'), actions = [];
    let lookX = 0;
    if (!turn && p.z < 174.6) { turn++; lookX = Math.PI / .01; }
    if (turn === 1 && p.x < 1.8) { turn++; lookX = -Math.PI / .01; }
    if (p.z < jumps[jump]) { actions.push('action'); jump++; }
    if ((!turn && p.z < 181.4 && p.z > 175.5) || (turn === 2 && p.z < 62 && p.z > 56.9)) {
      held.add('skill');
      if (!slides.has(turn)) { actions.push('skill'); slides.add(turn); }
    }
    const lane = turn ? 0 : 36;
    step(run, held, actions, { lookX, side: turn === 1 ? 0 : Math.max(-1, Math.min(1, p.x - lane)) });
  }
  assert.match(run.state.result, /^Delivered/);
  assert.equal(run.state.deaths, 0);
  assert.equal(run.state.checkpoint, 7);
  assert.equal(slides.size, 2);
  assert.ok(run.state.slides >= 1);
});

test('Glassline Courier Canal District completes both aqueduct climbs in a clean run', () => {
  const run = create('glassline-courier', 42, 'canal');
  const jumps = [10.15, 20.8, 46.1, 68.4, 82.1, 89.4, 116.3];
  let turn = 0, jump = 0, slide = false;
  for (let i = 0; i < 1600 && !run.state.result; i++) {
    const p = run.state.car, held = keys('up', 'sprint'), actions = [];
    let lookX = 0;
    if (!turn && p.z > 38.8) { turn++; lookX = Math.PI / .01; }
    if (turn === 1 && p.x > 19.5) { turn++; lookX = -Math.PI / .01; }
    if (turn === 2 && p.z > 105.75) { turn++; lookX = -Math.PI / .01; }
    if (turn === 3 && p.x < -8.6) { turn++; lookX = Math.PI / .01; }
    if (turn === 1 || turn === 3) held.add('action');
    if (p.z >= jumps[jump]) { actions.push('action'); jump++; }
    if (turn === 2 && p.z > 58.3 && p.z < 65.2) {
      held.add('skill');
      if (!slide) { actions.push('skill'); slide = true; }
    }
    step(run, held, actions, { lookX });
  }
  assert.match(run.state.result, /^Delivered/);
  assert.equal(run.state.deaths, 0);
  assert.equal(run.state.climbs, 2);
  assert.equal(run.state.splits.length, 6);
  assert.equal(run.state.medal, 'Gold');
  const practice = create('glassline-courier', 42, 'practice-canal-west');
  assert.equal(practice.state.checkpoint, 5);
  assert.equal(practice.state.canal, true);
  for (const [direction, turnAt, exitX, target] of [['east', 38.8, 19.5, 2], ['west', 105.75, -8.6, 6]]) {
    const drill = create('glassline-courier', 42, 'drill-canal-' + direction);
    const east = direction === 'east';
    const atlas = drill.mode.scene.atlas(drill.state);
    assert.equal(atlas.markers.length, 2);
    assert.equal(atlas.markers.at(-1).name, drill.state.route.stationNames[target]);
    let leg = 0;
    for (let frame = 0; frame < 360 && !drill.state.result; frame++) {
      const p = drill.state.car;
      let lookX = 0;
      if (leg === 0 && p.z > turnAt) { leg++; lookX = (east ? 1 : -1) * Math.PI / .01; }
      if (leg === 1 && (east ? p.x > exitX : p.x < exitX)) { leg++; lookX = (east ? -1 : 1) * Math.PI / .01; }
      step(drill, leg === 1 ? keys('up', 'sprint', 'action') : keys('up', 'sprint'), [], { lookX });
    }
    assert.match(drill.state.result, /^Drill complete/);
    assert.equal(drill.state.deaths, 0);
    assert.equal(drill.state.checkpoint, target);
  }
  let polygons = 0;
  run.mode.scene.buildWorld(run.state.route, (_color, points) => {
    assert.ok(points.every(point => [point.x, point.y, point.z].every(Number.isFinite)));
    polygons++;
  });
  assert.ok(polygons > 1000);
});

test('Glassline Courier practice starts at the selected checkpoint and cannot produce a record', () => {
  const run = create('glassline-courier', 42, 'practice-finish');
  assert.equal(run.state.checkpoint, 2);
  assert.equal(run.state.car.z, 53);
  Object.assign(run.state.car, run.state.route.finish);
  step(run);
  assert.match(run.state.result, /^Practice complete/);
  assert.equal(run.state.cleanFinish, false);
  assert.equal(run.state.medal, undefined);
  assert.equal(run.state.trail.length, 0);
});

test('Glassline Courier steady camera removes roll and zoom and jumping cancels a released slide', () => {
  const run = create('glassline-courier');
  const { state, mode } = run;
  Object.assign(state.car, { vx: 4, vz: 9, slideUntil: .7 });
  step(run, keys('up'), ['action', 'comfort']);
  assert.ok(state.car.vy > 7);
  assert.equal(state.car.slideUntil, 0);
  const view = mode.scene.view(state);
  assert.equal(view.zoom, 1);
  assert.equal(view.roll, 0);
});

test('Glassline Courier can mantle onto a roof and restore the last checkpoint', () => {
  const run = create('glassline-courier');
  Object.assign(run.state.car, { z: 23.94, y: .67, vz: 10, vy: -1.5, grounded: false });
  step(run, keys('up'));
  assert.equal(run.state.mantles, 1);
  assert.equal(run.state.car.y, 1.25);
  for (let frame = 0; frame < 55; frame++) step(run, keys('up'));
  assert.equal(run.state.checkpoint, 1);
  Object.assign(run.state.car, { y: -10 });
  step(run);
  assert.equal(run.state.deaths, 1);
  assert.equal(run.state.car.z, 29);
  assert.equal(run.state.splits.length, 1);
  assert.equal(run.state.notice, 'Restored · Barrier roof');
});

test('Glassline Courier can pull up onto a freight roof outside the skybridge climb', () => {
  const run = create('glassline-courier');
  const p = run.state.car;
  Object.assign(p, { x: -1, z: 103.45, y: 1.35, vz: 3, vy: -.4, grounded: false });
  for (let i = 0; i < 25; i++) step(run, keys('up', 'action'));
  assert.equal(run.state.climbs, 1);
  assert.ok(p.grounded && p.z > 104);
  assert.equal(p.y, 2.4);
});

test('Glassline Courier can run the side wall and kick off back toward the route', () => {
  const run = create('glassline-courier');
  Object.assign(run.state.car, { x: 10.1, z: 43, y: 1.44, vz: 10, vy: -2, grounded: false });
  step(run, keys('up', 'sprint'));
  assert.equal(run.state.wallRuns, 1);
  step(run, keys('up', 'sprint'), ['action']);
  assert.ok(run.state.car.vx < -4 && run.state.car.vy > 6);
  assert.equal(run.state.car.wallUntil, 0);
});

test('Glassline Courier keeps backward-course momentum during a wall kick', () => {
  const run = create('glassline-courier', 42, 'reverse');
  Object.assign(run.state.car, { x: 10.1, z: 45, y: 1.44, vz: -10, vy: -2, grounded: false });
  step(run, keys('up', 'sprint'));
  assert.equal(run.state.wallRuns, 1);
  step(run, keys('up', 'sprint'), ['action']);
  assert.ok(run.state.car.vx < -4 && run.state.car.vz < -10);
});

test('Glassline Courier landing rolls preserve speed and the scaffold catches a short jump', () => {
  const plain = create('glassline-courier');
  const rolling = create('glassline-courier');
  for (const run of [plain, rolling]) {
    Object.assign(run.state.car, { x: -3.25, z: 72, y: -1.1, airPeak: 1.6, vz: 9, vy: -11, grounded: false });
    step(run, keys('up'), run === rolling ? ['skill'] : []);
    assert.equal(run.state.car.y, -1.25);
    assert.ok(run.state.car.grounded);
  }
  assert.equal(rolling.state.rolls, 1);
  assert.ok(rolling.state.car.vz > plain.state.car.vz);
  tap(rolling, 'reload');
  assert.equal(rolling.state.restores, 1);
  assert.equal(rolling.state.deaths, 0);
});

test('Glassline Courier ignores hard-landing penalties on an ordinary jump', () => {
  const run = create('glassline-courier');
  step(run, noKeys, ['action']);
  for (let i = 0; i < 55; i++) step(run);
  assert.ok(run.state.car.grounded);
  assert.equal(run.state.car.landingAt, 0);
  assert.equal(run.state.rolls, 0);
});

test('Glassline Courier hard landing particles are finite and expire quickly', () => {
  const run = create('glassline-courier');
  const s = run.state;
  Object.assign(s.car, { x: -3.25, z: 72, y: -1.1, airPeak: 1.6, vz: 9, vy: -11, grounded: false });
  step(run);
  let particles = 0;
  const check = (_color, alpha, points) => {
    assert.ok(alpha > 0 && alpha <= 1 && points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    particles++;
  };
  run.mode.scene.buildEffects(s, check);
  assert.equal(particles, 7);
  for (let i = 0; i < 26; i++) step(run);
  run.mode.scene.buildEffects(s, check);
  assert.equal(particles, 7);
});

test('Glassline Courier can tuck its legs to clear a low vault without gaining height', () => {
  const plain = create('glassline-courier'), tucked = create('glassline-courier');
  for (const run of [plain, tucked]) {
    Object.assign(run.state.car, { z: 11.15, y: .49, vz: 12, grounded: false });
    const labels = [];
    const ctx = new Proxy({ fillText: value => labels.push(value) }, { get: (obj, key) => obj[key] ?? (() => {}) });
    run.mode.draw(ctx, run.state);
    assert.ok(labels.includes('Right click · Tuck for clearance'));
    step(run, run === tucked ? keys('up', 'tuck') : keys('up'));
  }
  assert.equal(plain.state.car.z, 11.15);
  assert.ok(tucked.state.car.z > 11.25);
  assert.equal(tucked.state.car.y, plain.state.car.y);
});

test('Glassline Courier records an ordered replay and supports map and ghost toggles', () => {
  const run = create('glassline-courier');
  step(run, keys('up'), ['map', 'ghost']);
  for (let frame = 0; frame < 35; frame++) step(run, keys('up'));
  assert.equal(run.state.showMap, true);
  assert.equal(run.state.ghostHidden, true);
  assert.equal(run.state.trail.length, 4);
  assert.ok(run.state.trail.every((frame, i, trail) => !i || frame[2] > trail[i - 1][2]));
});

test('Glassline Courier can climb back to the delivery roof from the lower scaffold', () => {
  const run = create('glassline-courier');
  Object.assign(run.state.car, { x: -3.25, z: 72, y: -1.25 });
  let stage = 0;
  for (let frame = 0; frame < 96; frame++) {
    const p = run.state.car, actions = [];
    let forward = 1;
    if (stage === 0 && p.z > 72.65) { actions.push('action'); stage++; }
    if (stage === 1 && p.z > 74.35) forward = .05;
    if (stage === 1 && p.grounded && p.y > .05) { actions.push('action'); forward = 1; stage++; }
    step(run, noKeys, actions, { forward });
  }
  assert.equal(stage, 2);
  assert.equal(run.state.car.y, 1.75);
  assert.ok(run.state.car.grounded && run.state.car.z > 77);
  assert.equal(run.state.deaths, 0);
});

test('Glassline Courier can reach the final roof by the side catwalk without sprinting', () => {
  const run = create('glassline-courier', 42, 'practice-terminal');
  const p = run.state.car;
  Object.assign(p, { x: 31.2, z: 183, y: 4.2 });
  let phase = 0;
  for (let i = 0; i < 130; i++) {
    const held = keys(), actions = [];
    let forward = p.z < 184.5 ? .6 : 0;
    if (!phase && p.grounded && p.y === 3.5) { phase++; actions.push('action'); }
    if (phase === 1) forward = p.z < 187.15 ? .53 : 0;
    if (phase === 1 && p.grounded && p.y >= 4.14) { phase++; actions.push('action'); }
    if (phase === 2) { forward = .75; held.add('action'); }
    step(run, held, actions, { forward });
  }
  assert.equal(p.y, 5.5);
  assert.ok(p.grounded && p.z > 190);
  assert.equal(run.state.deaths, 0);
});

test('all modes simulate and draw independently with deterministic input', () => {
  assert.equal(modes.size, 42);
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (target, key) => target[key] ?? (() => {}) });
  for (const mode of modes.values()) {
    const first = create(mode.id), second = create(mode.id);
    for (let frame = 0; frame < 400; frame++) {
      const held = keys(frame % 90 < 54 ? 'up' : 'right');
      const actions = frame % 31 === 0 ? ['action'] : frame % 17 === 0 ? ['down'] : [];
      step(first, held, actions);
      step(second, held, actions);
      if (frame % 35 === 0) {
        const before = structuredClone(first.state);
        mode.draw(ctx, first.state);
        assert.deepEqual(first.state, before, mode.id + ' draw mutated state');
      }
    }
    assert.deepEqual(first.state, second.state, mode.id);
  }
});

test('road races finish, and the water course needs steering through the buoy gates', () => {
  for (const id of ['street', 'cockpit', 'chase', 'rally']) {
    const run = create(id);
    for (let frame = 0; frame < 2600 && !run.state.result; frame++) step(run, keys('up'));
    assert.match(run.state.result, /^Finished/, id);
  }
  const run = create('water');
  for (let i = 0; i < 180; i++) step(run, keys('up'));
  assert.ok(run.state.next < 3, 'straight throttle should stall at the slalom');
  const slalom = create('water');
  for (let i = 0; i < 2600 && !slalom.state.result; i++) {
    const s = slalom.state;
    const target = s.next % 12 === 0 ? 0 : s.next % 2 ? 21 : -21;
    const projected = s.lane + s.slip * .09;
    const steer = Math.abs(target - projected) < 2 ? [] : [target > projected ? 'right' : 'left'];
    step(slalom, keys('up', ...steer));
  }
  assert.match(slalom.state.result, /^Finished/);
});

test('each racing seed reproduces its course geometry, with a different course for the next seed', () => {
  for (const mode of modes.values()) {
    if (!mode.generatedCourse || mode.cameraControl) continue;
    const first = create(mode.id, 42), retry = create(mode.id, 42), next = create(mode.id, 43);
    assert.deepEqual(first.state.track, retry.state.track);
    assert.notEqual(first.state.track.width, next.state.track.width);
  }
});

test('3D races can be completed through their normal driving inputs', () => {
  const circle = Math.PI * 2;
  const wrap = (n, length) => (n % length + length) % length;
  for (const [id, seed, finish, rule] of [
    ...[42, 43, 44].map(seed => ['cinder-span', seed, /^Finished/]),
    ['lantern-pass', 42, /^Pass cleared/],
    ...['orchard-dash', 'afterburn-mile', 'tidewire'].map(id => [id, 42, /^Finished/]),
    ['cinder-span', 42, /^Finished/, 'reverse'],
    ['cinder-span', 42, /^Time trial/, 'trial'],
    ['cinder-span', 42, /^Finished/, 'sprint'],
    ['cinder-span', 42, /^Finished/, 'endurance'],
    ['tidewire', 42, /^Finished/, 'reverse'],
    ['tidewire', 42, /^Finished/, 'marathon'],
    ['tidewire', 42, /^Finished/, 'precision'],
    ...[42, 43, 44].map(seed => ['tidewire', seed, /^Finished · Position/, 'regatta']),
  ]) {
    const run = create(id, seed, rule);
    const { route, car } = run.state;
    tap(run, 'camera');
    assert.equal(run.state.cockpit, true);
    for (let frame = 0; frame < 3900 && !run.state.result; frame++) {
      const lead = car.s + 12 + car.speed * .18;
      const forward = route.hover ? wrap(lead, route.length) : Math.max(0, lead);
      const target = route.samples[Math.min(route.count, Math.ceil(forward / route.stride))];
      const bearing = Math.atan2(target.x - car.x, target.z - car.z);
      const error = wrap(bearing - car.yaw + Math.PI, circle) - Math.PI;
      const input = keys();
      if (Math.abs(error) < .34) input.add('up');
      if (car.speed > 55 && Math.abs(error) > .55) input.add('action');
      if (Math.abs(error) < .07 && car.energy > .75 && car.s > 70) input.add('boost');
      if (route.hover) step(run, input, [], Math.max(-1, Math.min(1, error * 4)));
      else step(run, keys('up'), [], -car.lane * .15);
    }
    assert.match(run.state.result, finish, id + ' seed ' + seed);
    assert.ok(run.state.rivals.every(rival => Number.isFinite(rival.s) && rival.s > 100));
    if (id === 'cinder-span') assert.equal(run.state.lapTimes.length, 3);
    if (!route.hover) assert.notDeepEqual(create(id, 43).state.route.samples, route.samples);
    if (id === 'tidewire') assert.equal(run.state.gate, route.gates.length);
    if (rule === 'regatta') {
      assert.equal(run.state.rivals.length, 3);
      assert.ok(run.state.rivals.every(rival => Number.isFinite(rival.finishTime) && rival.gate === route.gates.length));
      assert.equal(run.state.place, 1 + run.state.rivals.filter(rival => rival.finishTime < run.state.finishTime).length);
    }
  }
});

test('the new platform course has reachable objectives', () => {
  const platform = create('cloud-step');
  let ledgeIndex = 0;
  for (let i = 0; i < 1600 && !platform.state.result; i++) {
    const { car, route } = platform.state;
    const landed = route.ledges.findIndex(ledge => car.grounded && ledge[1] === car.y);
    if (landed >= 0) ledgeIndex = landed;
    const [x, , z, width, depth] = route.ledges[ledgeIndex];
    const next = route.ledges[ledgeIndex + 1];
    if (!next) break;
    const tx = car.grounded ? Math.max(x - width / 2 + .9, Math.min(x + width / 2 - .9, next[0])) : next[0];
    const tz = car.grounded ? z + depth / 2 - 1 : next[2] - .8;
    const input = keys();
    if (Math.abs(tx - car.x) > .4) input.add(tx > car.x ? 'strafeRight' : 'strafeLeft');
    if (Math.abs(tz - car.z) > .35) input.add(tz > car.z ? 'up' : 'down');
    const jump = car.grounded && Math.abs(tx - car.x) < .65 && Math.abs(tz - car.z) < .45;
    if (jump) input.add('up');
    step(platform, input, jump ? ['action'] : []);
  }
  assert.equal(platform.state.result, 'Observatory reached');

});

function walkSurvival(run, x, z) {
  const { car } = run.state;
  for (let i = 0; i < 1400 && Math.hypot(x - car.x, z - car.z) > 1.6 && !run.state.result; i++) {
    const input = keys('sprint');
    if (Math.abs(x - car.x) > .7) input.add(x > car.x ? 'strafeRight' : 'strafeLeft');
    if (Math.abs(z - car.z) > .7) input.add(z > car.z ? 'up' : 'down');
    step(run, input);
  }
  assert.ok(Math.hypot(x - car.x, z - car.z) <= 1.6, 'could not reach ' + [x, z]);
}

test('all Long Watch extraction routes are playable through normal controls', () => {
  const routes = [
    ['Ferry Landing', [[0,10,1],[38,31,1],[50,52],[69,91],[69,143],[67,161,1]]],
    ['Ridge Shelter', [[0,10,1],[5,52],[5,76],[24,77,1],[12,85],[-37,97],[-51,108],[-49,116,2],[-26,164,1]]],
    ['Service Road', [[0,10,1],[-31,23],[-31,30],[-31,40],[-46,56],[-54,56],[-54,75],[-68,91],[-73,123,1],[-65,169,1]]],
  ];
  for (const [exit, plan] of routes) {
    const run = create('long-watch');
    for (const [x, z, actions = 0] of plan) {
      walkSurvival(run, x, z);
      for (let i = 0; i < actions; i++) tap(run, 'interact');
    }
    assert.equal(run.state.result, 'Extracted · ' + exit);
    assert.ok(run.state.visited.length >= 4);
    assert.ok(run.state.loot > 5);
  }
});

test('survival loot, crafting, purification, and aid consume real inventory', () => {
  const run = create('long-watch'), s = run.state;
  walkSurvival(run, 0, 10);
  tap(run, 'interact');
  assert.equal(s.bag.wood, 2);
  tap(run, 'craftBandage');
  assert.equal(s.bag.cloth, 0);
  assert.equal(s.bag.bandage, 2);
  tap(run, 'fire');
  assert.equal(s.bag.wood, 0);
  assert.equal(s.fires.length, 1);
  s.bag.raw = 1;
  const clean = s.bag.water;
  tap(run, 'boil');
  assert.equal(s.bag.water, clean + 1);
  assert.equal(s.bag.raw, 0);
  s.bleed = 2; s.health = 60;
  tap(run, 'bandage');
  assert.equal(s.bleed, 0);
  assert.ok(s.health > 60);
  tap(run, 'torch');
  assert.equal(run.mode.scene.light(s).torch, 1);
  assert.equal(s.crafted, 3);
  tap(run, 'pack');
  const food = s.bag.food;
  tap(run, 'drop');
  assert.equal(s.bag.food, food - 1);
  assert.equal(s.dropped.length, 1);
  tap(run, 'interact');
  assert.equal(s.bag.food, food);
  assert.equal(s.dropped.length, 0);
  run.mode.scene.buildWorld(s.route, (_color, points) => {
    assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
  });
});

test('Long Watch cabins can be entered through their doors and support rest and field supplies', () => {
  const run = create('long-watch');
  const s = run.state, spot = s.route.byId.ranger;
  walkSurvival(run, -49, 20);
  walkSurvival(run, spot.x, 39);
  walkSurvival(run, spot.x, spot.z);
  tap(run, 'interact');
  assert.ok(s.bag.medkit && s.bag.filter);
  s.bag.raw = 1;
  tap(run, 'filter');
  assert.equal(s.bag.raw, 0);
  assert.equal(s.filtered, 1);
  s.health = 60;
  s.warmth = 78;
  s.bleed = 1;
  tap(run, 'aid');
  assert.equal(s.bleed, 0);
  assert.ok(s.health > 90);
  s.fatigue = 12;
  tap(run, 'rest');
  for (let tick = 0; tick < 45; tick++) step(run);
  assert.ok(s.fatigue > 29);
  step(run, keys('up'));
  assert.equal(s.restUntil, 0);
  s.torchCharge = 4;
  s.bag.cell = 1;
  tap(run, 'charge');
  assert.ok(s.torchCharge > 65);
  assert.equal(s.bag.cell, 0);
});

test('Long Watch navigation updates with supplies and accepts analog movement and aim', () => {
  const run = create('long-watch');
  const s = run.state;
  const target = () => run.mode.scene.nextObjective(s)?.id;
  assert.equal(target(), 'trader');
  s.bag.battery = 1;
  assert.equal(target(), 'relay');
  s.bag.fuel = 1;
  assert.equal(target(), 'ferry');
  tap(run, 'routePlan');
  assert.equal(target(), 'relay');
  s.relayReady = true;
  assert.equal(target(), 'shelter');
  const start = { ...s.car };
  for (let i = 0; i < 40; i++) step(run, noKeys, [], { forward: .5, yaw: .25, pitch: -.1 });
  assert.ok(s.car.z > start.z + 1 && s.car.yaw > start.yaw && s.car.pitch < start.pitch);
});

test('Long Watch navigation points to extraction equipment dropped from the pack', () => {
  const run = create('long-watch');
  const s = run.state;
  s.bag = { battery: 1 };
  tap(run, 'pack');
  tap(run, 'drop');
  assert.equal(run.mode.scene.nextObjective(s)?.name, 'Dropped battery');
  tap(run, 'interact');
  assert.equal(run.mode.scene.nextObjective(s)?.id, 'relay');
  s.bag = { fuel: 1 };
  tap(run, 'routePlan');
  tap(run, 'routePlan');
  tap(run, 'drop');
  assert.equal(run.mode.scene.nextObjective(s)?.name, 'Dropped fuel');
  Object.assign(s.car, { x: 25, z: 55 });
  s.dropped.length = 0;
  s.caches = [
    { name: 'Across river', x: 25, z: 75, items: { fuel: 1 } },
    { name: 'Same bank', x: 49, z: 55, items: { fuel: 1 } },
  ];
  assert.equal(run.mode.scene.nextObjective(s)?.name, 'Same bank');
  s.waypoint = 'spring';
  assert.equal(run.mode.scene.nextObjective(s)?.id, 'spring');
  Object.assign(s.car, s.route.byId.spring, { walkX: 0, walkZ: 0 });
  step(run);
  assert.equal(s.waypoint, undefined);
  assert.equal(s.routePlan, 2);
});

test('a distant roamer investigates the shot location, then can lose a crouching survivor', () => {
  const run = create('long-watch');
  const { car } = run.state;
  const e = run.state.roamers[0];
  run.state.roamers = [e];
  Object.assign(e, { x: 15, z: 19, yaw: 0 });
  step(run, keys('action'));
  assert.ok(e.investigateUntil > run.state.time);
  const heard = e.investigate;
  tap(run, 'skill');
  step(run, keys('strafeLeft'));
  assert.equal(e.investigate, heard);
  assert.notEqual(car.x, heard.x);
  assert.equal(e.alert, 0);
});

test('a Long Watch lure consumes inventory and redirects a roamer at its landing point', () => {
  const run = create('long-watch');
  const s = run.state;
  const e = s.roamers[0];
  s.roamers = [e];
  Object.assign(e, { x: 15, z: 19, yaw: 0 });
  s.bag.lure = 1;
  tap(run, 'lure');
  assert.equal(s.bag.lure ?? 0, 0);
  assert.equal(s.luresUsed, 1);
  assert.equal(s.decoy.sounded, false);
  for (let i = 0; i < 32; i++) step(run);
  assert.equal(s.noiseKind, 'lure');
  assert.deepEqual([e.investigate.x, e.investigate.z], [s.decoy.end.x, s.decoy.end.z]);
  assert.ok(Math.hypot(s.noiseAt.x - s.car.x, s.noiseAt.z - s.car.z) > 5);
});

test('a Long Watch pursuer tracks the last contact after losing the survivor', () => {
  const run = create('long-watch');
  const { car, roamers } = run.state;
  const roamer = roamers[0];
  run.state.roamers = [roamer];
  Object.assign(roamer, { x: car.x, z: car.z + 2, yaw: Math.PI });
  step(run);
  assert.equal(run.state.visibleThreats, 1);
  const contact = { ...roamer.lastSeen };
  car.x += 45;
  for (let i = 0; i < 22; i++) step(run);
  assert.deepEqual(roamer.lastSeen, contact);
  assert.equal(run.state.visibleThreats, 0);
  assert.ok(Math.abs(roamer.x - contact.x) < 1);
});

test('Long Watch cabin walls block close contact but the doorway admits it', () => {
  const run = create('long-watch');
  const s = run.state;
  const cabin = s.route.rooms[0], doorway = cabin.z - cabin.d / 2;
  const roamer = s.roamers[0];
  s.roamers = [roamer];
  Object.assign(s.car, { x: cabin.x + 3, z: doorway + .78 });
  Object.assign(roamer, { x: s.car.x, z: doorway - .78, yaw: 0 });
  step(run);
  assert.equal(s.visibleThreats, 0);
  assert.equal(s.health, 100);
  s.car.x = cabin.x;
  roamer.x = cabin.x;
  step(run);
  assert.equal(s.visibleThreats, 1);
  assert.ok(s.health < 100);
});

test('Long Watch roamers detour around a blocked route to a noise', () => {
  const run = create('long-watch');
  const s = run.state, roamer = s.roamers[0];
  s.roamers = [roamer];
  s.route.walls = [{ x: 0, z: 9, w: 4, d: .4 }];
  Object.assign(s.car, { x: 35, z: 1 });
  Object.assign(roamer, { x: 0, z: 8.45, yaw: 0 });
  Object.assign(s, { noiseUntil: 4, noiseAt: { x: 0, z: 14 }, noiseKind: 'lure', noise: 30 });
  for (let i = 0; i < 180; i++) step(run);
  assert.ok(roamer.z > 10, 'roamer rounded the end of the wall');
  assert.ok(roamer.z < 15 && Math.abs(roamer.x) < 2);
});

test('Long Watch firewood is gathered once and stoking consumes a log without a match', () => {
  const run = create('long-watch');
  const s = run.state;
  s.roamers = [];
  const source = s.route.deadwood[0];
  walkSurvival(run, source.x, source.z);
  tap(run, 'interact');
  tap(run, 'interact');
  assert.equal(s.gatheredWood, 1);
  assert.equal(s.bag.wood, 1);
  s.bag.wood += 2;
  s.bag.match = 1;
  tap(run, 'fire');
  assert.equal(s.fires.length, 1);
  const fire = s.fires[0];
  s.time = fire.until - 20;
  tap(run, 'fire');
  assert.equal(s.bag.wood, 0);
  assert.equal(s.bag.match, 0);
  assert.ok(fire.until - s.time > 34);
});

test('Long Watch deer tolerate a crouching approach and flee a nearby sprint', () => {
  const run = create('long-watch');
  const s = run.state;
  const deer = s.deer[0];
  s.roamers = [];
  Object.assign(s.car, { x: deer.x, z: deer.z - 7, yaw: 0, pitch: 0 });
  tap(run, 'skill');
  for (let i = 0; i < 15; i++) step(run, keys('up'));
  assert.equal(deer.fleeingUntil, 0);
  tap(run, 'skill');
  step(run, keys('up', 'sprint'));
  assert.ok(deer.fleeingUntil > s.time);
  const gap = Math.hypot(deer.x - s.car.x, deer.z - s.car.z);
  for (let i = 0; i < 60; i++) step(run);
  assert.ok(Math.hypot(deer.x - s.car.x, deer.z - s.car.z) > gap + 6);
});

test('Cinder Span chassis trade initial acceleration against turbo duration', () => {
  const needle = create('cinder-span', 42, 'sprint');
  const breakwater = create('cinder-span', 42, 'endurance');
  for (const run of [needle, breakwater]) {
    run.state.time = run.state.startDelay + .25;
    run.state.rivals.length = 0;
    for (let frame = 0; frame < 27; frame++) step(run, keys('up'));
  }
  assert.ok(needle.state.car.speed > breakwater.state.car.speed);
  for (const run of [needle, breakwater]) {
    run.state.car.s = run.state.route.length;
    for (let frame = 0; frame < 18; frame++) step(run, keys('up', 'boost'));
  }
  assert.ok(needle.state.car.energy < breakwater.state.car.energy);
});

test('strategy recruitment and formation orders change the battlefield', () => {
  for (const id of ['moss-banner', 'signal-siege']) {
    const run = create(id);
    tap(run, 'interact');
    assert.equal(run.state.units.length, 4);
    tap(run, 'action');
    tap(run, { type: 'order', x: 320, y: 146 });
    for (let i = 0; i < 220; i++) step(run);
    assert.ok(run.state.units.some(unit => !unit.team && unit.z > 21));
    assert.ok(run.state.units.some(unit => unit.team));
  }
});

test('first-person combat supports aiming, firing, and reloading', () => {
  const run = create('quiet-grid');
  const initial = run.state.magazine;
  step(run, keys('action'), [], { lookX: 25, lookY: -20 });
  assert.ok(run.state.car.yaw > .1);
  assert.ok(run.state.car.pitch < 0);
  assert.equal(run.state.magazine, initial - 1);
  tap(run, 'reload');
  for (let i = 0; i < 60; i++) step(run);
  assert.equal(run.state.magazine, initial);
  assert.equal(run.state.reserve, initial * 5 - 1);
});

test('hover turbo unlocks on lap two, Space brakes, and rally free ride stops the clock', () => {
  const normal = create('cinder-span'), turbo = create('cinder-span');
  for (const run of [normal, turbo]) run.state.rivals = [];
  for (let i = 0; i < 195; i++) {
    step(normal, keys('up'));
    step(turbo, keys('up', 'boost'));
  }
  assert.deepEqual(normal.state.car, turbo.state.car, 'turbo stays locked on lap one');
  for (const run of [normal, turbo]) {
    run.state.car.s = run.state.route.length;
    run.state.car.speed = 0;
    Object.assign(run.state.car, run.state.route.samples[0]);
  }
  for (let i = 0; i < 36; i++) {
    step(normal, keys('up'));
    step(turbo, keys('up', 'boost'));
  }
  assert.ok(turbo.state.car.speed > normal.state.car.speed);
  assert.ok(turbo.state.car.energy < normal.state.car.energy);
  const speed = turbo.state.car.speed;
  step(turbo, keys('up', 'action', 'boost'));
  assert.ok(turbo.state.car.speed < speed);

  const rally = create('lantern-pass');
  step(rally, keys('up'), ['freeRide']);
  for (let i = 0; i < 1200; i++) step(rally, keys('up'), [], -.15 * rally.state.car.lane);
  assert.equal(rally.state.clock, 15);
  assert.equal(rally.state.result, '');
});

test('race rules change the challenge and practice recovery carries no penalty', () => {
  const standard = create('cinder-span');
  const expert = create('cinder-span', 42, 'expert');
  const practice = create('cinder-span', 42, 'practice');
  assert.ok(expert.state.rivals[0].limit > standard.state.rivals[0].limit);
  assert.equal(practice.state.rivals.length, 0);
  assert.equal(practice.state.startDelay, 0);
  tap(practice, 'recover');
  assert.equal(practice.state.penalty, 0);
  assert.equal(practice.state.recoveries, 1);
  const tide = create('tidewire');
  const rough = create('tidewire', 42, 'rough');
  assert.ok(rough.state.route.swell > tide.state.route.swell);
  tide.state.gate = 2;
  tap(tide, 'recover');
  assert.equal(tide.state.penalty, 3);
  assert.equal(tide.state.gate, 2);
  assert.ok(Math.abs(tide.state.car.s - tide.state.route.gates[1].s) < 2);
  tap(tide, 'recover');
  assert.equal(tide.state.penalty, 3, 'reset cooldown blocks repeated input');
});

test('reverse tracks turn the grid around and Tidewire two-lap gates reuse the real buoys', () => {
  for (const id of ['cinder-span', 'tidewire']) {
    const standard = create(id);
    const reverse = create(id, 42, 'reverse');
    assert.ok(Math.cos(reverse.state.car.yaw - standard.state.car.yaw) < -.97);
    assert.ok(Math.hypot(reverse.state.car.x - standard.state.car.x, reverse.state.car.z - standard.state.car.z) < .01);
  }
  const { state } = create('tidewire', 42, 'marathon');
  assert.equal(state.route.laps, 2);
  assert.equal(state.route.gates.length, 24);
  assert.deepEqual(state.route.gates[12].posts, state.route.gates[0].posts);
  assert.ok(Math.abs(state.route.gates[12].s - state.route.gates[0].s - state.route.length) < .001);
});

test('time trials remove traffic and analog throttle scales acceleration', () => {
  const full = create('cinder-span', 42, 'trial'), partial = create('cinder-span', 42, 'trial');
  assert.equal(full.state.rivals.length, 0);
  const frames = Math.ceil(full.state.startDelay * 60) + 30;
  for (let i = 0; i < frames; i++) {
    step(full, noKeys, [], { gas: 1 });
    step(partial, noKeys, [], { gas: .45 });
  }
  assert.ok(full.state.car.speed > partial.state.car.speed);
  assert.ok(partial.state.car.speed > 0);
  assert.ok(full.state.wake.length > 2);
});

test('hover courses have distinct palettes, wide roads, and an eased chase camera', () => {
  const courses = [42, 43, 44].map(seed => create('cinder-span', seed));
  const { scene } = courses[0].mode;
  assert.equal(new Set(courses.map(({ state }) => scene.atmosphere(state.route, 0).edge)).size, 3);
  assert.ok(courses.every(({ state }) => state.route.samples.every(sample => sample.width >= 15)));
  const run = courses[0];
  const initial = scene.view(run.state);
  run.state.time = run.state.startDelay;
  run.state.car.s = run.state.route.length;
  for (let i = 0; i < 60; i++) step(run, keys('up', 'boost'));
  const boosted = scene.view(run.state);
  assert.ok(boosted.camera.y > run.state.car.y);
  assert.ok(boosted.zoom < initial.zoom);
  assert.notDeepEqual(boosted.camera, initial.camera);
});

test('watercraft can leave the surface and clear every buoy gate', () => {
  const run = create('tidewire', 43);
  const { car, route } = run.state;
  let jumped = false;
  for (let i = 0; i < 2200 && !run.state.result; i++) {
    const gate = route.gates[run.state.gate];
    const lead = (car.s + 10 + car.speed * .16) % route.length;
    const frame = route.samples[Math.ceil(lead / route.stride)];
    const lane = gate && gate.s - car.s < 62 ? gate.lane : 0;
    const x = frame.x + Math.cos(frame.yaw) * lane, z = frame.z - Math.sin(frame.yaw) * lane;
    const angle = Math.atan2(x - car.x, z - car.z) - car.yaw;
    const error = Math.atan2(Math.sin(angle), Math.cos(angle));
    const input = keys();
    if (Math.abs(error) < .44) input.add('up');
    if (car.speed > 55 && Math.abs(error) > .63) input.add('action');
    if (Math.abs(error) > .26) input.add('boost');
    step(run, input, [], Math.max(-1, Math.min(1, error * 4)));
    jumped ||= car.airborne;
  }
  assert.equal(run.state.clearedGates, 12);
  assert.equal(run.state.penalty, 0);
  assert.ok(jumped);
  assert.match(run.state.result, /Gold/);
  assert.equal(run.state.splits.length, 12);
  assert.ok(run.state.cleanLandings > 0);
  assert.ok(run.state.highestJump > .38);
  assert.equal(run.state.bestStreak, 12);
  assert.ok(run.state.wake.length >= 40 && run.state.wake.length <= 300);
  const replay = create('tidewire', 43);
  replay.state.time = 6;
  const countFaces = () => {
    let count = 0;
    replay.mode.scene.buildVehicles(replay.state, (_color, points) => {
      assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
      count++;
    });
    return count;
  };
  const baseCount = countFaces();
  replay.state.ghost = run.state.wake;
  assert.equal(countFaces(), baseCount + 5);
  tap(replay, 'ghost');
  assert.equal(replay.state.ghostHidden, true);
});

test('Tidewire regatta contact briefly slows both riders without adding a gate penalty', () => {
  const run = create('tidewire', 44, 'regatta');
  const { car, rivals } = run.state;
  run.state.time = run.state.startDelay + .2;
  Object.assign(rivals[0], { x: car.x + 1.5, z: car.z, s: car.s, y: car.y });
  step(run, keys('up'));
  assert.ok(car.hit > .6);
  assert.ok(Math.hypot(rivals[0].vx, rivals[0].vz) > 1);
  assert.equal(run.state.penalty, 0);
  for (let i = 0; i < 50; i++) step(run, keys('up'));
  assert.ok(car.hit < .05);
});

test('Tidewire precision gates score against their visible inner edges', () => {
  for (const [rule, expected] of [['standard', true], ['precision', false]]) {
    const run = create('tidewire', 42, rule);
    const { car, route } = run.state;
    const gate = route.gates[0];
    assert.ok(Math.abs(Math.hypot(gate.posts[0].x - gate.posts[1].x, gate.posts[0].z - gate.posts[1].z) -
      gate.halfWidth * 2) < .001);
    const lane = gate.lane + 7;
    Object.assign(car, { s: gate.s - .2, lane, x: gate.x + gate.cos * lane - gate.sin * .2,
      z: gate.z - gate.sin * lane - gate.cos * .2, yaw: Math.atan2(gate.sin, gate.cos), speed: 35,
      vx: gate.sin * 35, vz: gate.cos * 35 });
    step(run, keys('up'));
    assert.deepEqual(run.state.gateOutcomes, [expected]);
  }
});

test('hover hulls do not bob at idle and both games emit bounded, fading effects', () => {
  const hover = create('cinder-span');
  const { car } = hover.state;
  const hull = () => {
    const faces = [];
    hover.mode.scene.buildVehicles(hover.state, (color, polygon) => {
      if (color === '#8af1dc') faces.push(polygon);
    });
    return faces;
  };
  const readyHull = hull();
  hover.state.time = 1;
  assert.deepEqual(hull(), readyHull);
  hover.state.time = hover.state.startDelay + 1;
  hover.state.rivals = [];
  car.speed = 27;
  car.pad = 1.2;
  const water = create('tidewire');
  for (const run of [hover, water]) {
    for (let i = 0; i < 75; i++) step(run, keys('up'));
    assert.ok(run.state.particles.length > 0 && run.state.particles.length <= 92);
    let drawn = 0;
    run.mode.scene.buildEffects(run.state, (_color, alpha, points) => {
      assert.ok(alpha > 0 && alpha < 1);
      assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
      drawn++;
    });
    assert.ok(drawn > 0);
  }
});

test('a well-timed hover start grants a launch burst', () => {
  const timed = create('cinder-span'), normal = create('cinder-span');
  for (const run of [timed, normal]) run.state.rivals = [];
  for (let i = 0; i < 168; i++) {
    step(timed, i >= 153 ? keys('up') : noKeys);
    step(normal, keys('up'));
  }
  assert.ok(timed.state.car.speed > normal.state.car.speed + 12);
  assert.ok(timed.state.launchUntil > timed.state.time);
  assert.equal(normal.state.launchUntil, 0);
});

test('leaving a charged slipstream grants a passing burst', () => {
  const run = create('cinder-span'), { car, route } = run.state;
  run.state.time = run.state.startDelay + 1;
  Object.assign(car, { speed: 47, vx: Math.sin(car.yaw) * 47, vz: Math.cos(car.yaw) * 47 });
  run.state.rivals.length = 1;
  const rival = run.state.rivals[0];
  for (let i = 0; i < 62; i++) {
    const s = car.s + 20;
    const p = route.samples[Math.floor(s / route.stride)];
    Object.assign(rival, { ...p, s, lane: car.lane, yaw: car.yaw, speed: 50, energy: 1 });
    step(run, keys('up'));
  }
  assert.ok(run.state.draft >= .62);
  run.state.rivals = [];
  step(run, keys('up'));
  assert.ok(car.pad > 0);
  assert.ok(run.state.draftUntil > run.state.time);
});

test('course weather changes lighting and animated geometry remains finite', () => {
  for (const id of ['cinder-span', 'tidewire']) {
    const { mode, state } = create(id);
    const clear = mode.scene.light(state);
    state.time = 7;
    const changing = mode.scene.light(state);
    assert.ok(changing.weather > clear.weather);
    assert.ok(changing.fogEnd < clear.fogEnd);
    mode.scene.buildVehicles(state, (_color, points) => {
      assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    });
  }
});

test('3D minimaps project the actual road edges and gate posts in camera orientation', () => {
  for (const id of ['cinder-span', 'tidewire']) {
    const { mode, state } = create(id);
    const projection = mode.scene.minimapView(state);
    const view = mode.scene.view(state);
    const origin = projection(state.car);
    const forward = projection({ x: state.car.x + view.sin * 10, z: state.car.z + view.cos * 10 });
    assert.ok(Math.abs(forward[0] - origin[0]) < .001);
    assert.ok(forward[1] < origin[1], 'forward in the 3D view points up on the map');
    const { route } = state;
    const pairs = route.gates?.map(gate => gate.posts) ??
      route.map.left.map((left, i) => [left, route.map.right[i]]);
    for (const [a, b] of pairs) {
      const first = projection(a), last = projection(b);
      const actual = Math.hypot(a.x - b.x, a.z - b.z) * route.map.scale;
      assert.ok(Math.abs(Math.hypot(first[0] - last[0], first[1] - last[1]) - actual) < .001);
      assert.ok([first, last].every(([x, y]) => x >= 508 && x <= 630 && y >= 10 && y <= 120));
    }
    mode.scene.buildWorld(route, (_color, points) => {
      assert.ok(points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    });
  }
});

test('the outside recharge strips refill energy faster than the center line', () => {
  const makeRun = fraction => {
    const run = create('cinder-span');
    const state = run.state;
    const index = state.route.samples.findIndex(p => p.zone === 'charge') + 2;
    const frame = state.route.samples[index];
    const lane = fraction * frame.width;
    Object.assign(state.car, {
      ...frame, x: frame.x + Math.cos(frame.yaw) * lane, z: frame.z - Math.sin(frame.yaw) * lane,
      s: index * state.route.stride, lane, energy: .3,
    });
    state.rivals = [];
    state.time = state.startDelay;
    for (let i = 0; i < 12; i++) step(run);
    return state.car.energy;
  };
  assert.ok(makeRun(.76) > makeRun(0) + .1);
});

test('the beacon requires the key and the crate puzzle has a solution', () => {
  const run = create('adventure');
  const deltas = { down: [0, 1], up: [0, -1], right: [1, 0], left: [-1, 0] };
  function route(start, target, locked) {
    const seen = new Set();
    const queue = [[start.x, start.y, []]];
    for (const [x, y, path] of queue) {
      if (run.mode.map[y][x] === target) return path;
      for (const [direction, [dx, dy]] of Object.entries(deltas)) {
        const nx = x + dx, ny = y + dy;
        if (!run.mode.map[ny]?.[nx] || ('#~' + (locked ? 'D' : '')).includes(run.mode.map[ny][nx])) continue;
        if (seen.has(nx + ',' + ny)) continue;
        seen.add(nx + ',' + ny);
        queue.push([nx, ny, [...path, direction]]);
      }
    }
  }
  assert.equal(route(run.state.player, 'B', true), undefined);
  for (const action of route(run.state.player, 'K', true)) tap(run, action);
  assert.equal(run.state.key, true);
  for (const action of route(run.state.player, 'B', false)) tap(run, action);
  assert.equal(run.state.result, 'Beacon restored');

  const puzzle = create('puzzle');
  for (const [action, times] of [['right', 7], ['down', 2], ['left', 6], ['down', 1], ['right', 5]]) {
    for (let i = 0; i < times; i++) tap(puzzle, action);
  }
  assert.equal(puzzle.state.result, 'Cargo loaded');
});

test('tower placement validates terrain and a funded build can clear all four waves', () => {
  const run = create('defense');
  click(run, 4, 4);
  assert.equal(run.state.gold, 65, 'route tiles are reserved');
  click(run, 6, 4);
  click(run, 6, 4);
  click(run, 7, 4);
  assert.equal(run.state.gold, 10);
  for (const [wave, plan] of [[1, []], [2, [[7, 4], [5, 3]]], [3, [[5, 3], [8, 4]]], [4, [[8, 4], [9, 6]]]]) {
    for (const [x, y] of plan) click(run, x, y);
    tap(run, 'action');
    assert.equal(run.state.wave, wave);
    for (let i = 0; i < 1500 && (run.state.queue || run.state.enemies.length) && !run.state.result; i++) step(run);
  }
  assert.match(run.state.result, /^Depot held/);
});

test('precision sports complete and score every attempt', () => {
  for (const id of ['golf', 'bowling', 'archery', 'baseball', 'cricket']) {
    const run = create(id);
    for (let i = 0; i < 4500 && !run.state.result; i++) {
      const { rate, power, aim } = run.mode;
      const time = run.state.time + 1 / 60;
      const error = (1 - Math.cos(time * rate * Math.PI)) / 2 - power;
      const move = -Math.sin(time * .65 + run.state.shots * 1.9) * aim - run.state.aim;
      const held = Math.abs(move) > 1 ? keys(move > 0 ? 'right' : 'left') : noKeys;
      step(run, held, Math.abs(error) < .035 && Math.abs(move) < 6 ? ['action'] : []);
    }
    assert.match(run.state.result, /^Target reached/, id);
    assert.equal(run.state.shots, run.mode.shots);
  }
});

test('tactical enemies route around walls and can be defeated by the scouts', () => {
  const run = create('tactics');
  const adjacent = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  for (let turn = 0; turn < 25 && !run.state.result; turn++) {
    const { allies, foes } = run.state;
    const ally = allies.find(p => p.hp > 0 && foes.some(foe => foe.hp > 0 && adjacent(p, foe)));
    if (!ally) { tap(run, 'action'); continue; }
    const target = foes.find(foe => foe.hp > 0 && adjacent(ally, foe));
    click(run, ally.x, ally.y);
    click(run, target.x, target.y);
  }
  assert.equal(run.state.result, 'Relay secured');
});

test('the platforming course can be cleared in four jumps', () => {
  const run = create('platform');
  const jumps = [[130, 227], [255, 340], [371, 469], [493, 610]];
  let leg = 0;
  for (let frame = 0; frame < 350 && !run.state.result; frame++) {
    const { x, onGround } = run.state;
    const [launch] = jumps[leg] ?? [610];
    const jump = onGround && x >= launch && leg < jumps.length;
    if (jump) leg++;
    const target = jump || !onGround ? jumps[leg - 1][1] : launch;
    step(run, x < target ? keys('right') : noKeys, jump ? ['action'] : []);
  }
  assert.equal(run.state.result, 'Delivery complete · 0 falls');
});
