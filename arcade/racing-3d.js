'use strict';

(() => {
  const { W, H, STEP, register, clamp, random, axis, box, dot, line, label } = globalThis.AfterglowArcade;
  const TAU = 2 * Math.PI;
  const SPACING = 8;
  const mix = (a, b, t) => a + (b - a) * t;
  const wrap = (n, period) => (n % period + period) % period;
  const turn = angle => wrap(angle + Math.PI, TAU) - Math.PI;
  const point = (x, y, z) => ({ x, y, z });
  const interpolate = (a, b, t) => point(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
  const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const circuits = [
    { name: 'Cinder Span', sky: '#221332', haze: '#8c416c', ground: '#20172e', road: ['#30263e', '#3d2d4b'], edge: '#ff9875',
      accent: '#ffd6a2', corners: [[-155, 39, -174], [105, 42, -173], [256, 65, -99], [270, 51, 80],
        [170, 25, 176], [-31, 18, 156], [-105, 46, 73], [-238, 67, 57], [-275, 57, -80]] },
    { name: 'Glass Meridian', sky: '#09283e', haze: '#326c8d', ground: '#14243a', road: ['#243657', '#314870'], edge: '#79e1ff',
      accent: '#b1f2ff', corners: [[-256, 22, -119], [-90, 36, -175], [89, 75, -125], [252, 62, -54],
        [243, 39, 118], [104, 31, 173], [16, 53, 45], [-110, 66, 102], [-261, 35, 91]] },
    { name: 'Shale Crown', sky: '#16271c', haze: '#5d8551', ground: '#243326', road: ['#303b36', '#3f4a35'], edge: '#c4f686',
      accent: '#ddffb6', corners: [[-251, 39, -86], [-128, 25, -201], [57, 36, -169], [112, 53, -65],
        [255, 71, -28], [286, 60, 114], [116, 41, 190], [-68, 26, 146], [-229, 43, 77]] },
  ];
  const rallyColors = [
    { sky: '#447b9a', haze: '#bedad9', ground: '#55766a', road: ['#424d54', '#3a464c'], edge: '#d9dfca', accent: '#e3efb2', name: 'Tide Flats' },
    { sky: '#856783', haze: '#e8b399', ground: '#886457', road: ['#78594e', '#705347'], edge: '#e9c899', accent: '#ffc680', name: 'Copper Cut' },
    { sky: '#557b9a', haze: '#cad6ec', ground: '#768b9c', road: ['#435462', '#3c4b59'], edge: '#dfedeb', accent: '#b0f6e9', name: 'Snowline' },
    { sky: '#253c64', haze: '#ad8290', ground: '#46536b', road: ['#403f56', '#39384f'], edge: '#fae2b9', accent: '#ffc69f', name: 'Lantern Pass' },
  ];
  const extraRaces = {
    kart: { sky: '#27605d', haze: '#a0c38c', ground: '#365e49', road: ['#545153', '#615855'], edge: '#ffcc7e', accent: '#d0f58f' },
    drift: { sky: '#20263d', haze: '#9d6270', ground: '#483844', road: ['#343e54', '#3a465d'], edge: '#ec9b7d', accent: '#ffc9a5' },
    water: { sky: '#246284', haze: '#a4cfd7', ground: '#285d77', road: ['#237b96', '#26839e'], edge: '#64bed0', accent: '#bdffff' },
  };
  const bays = [
    { name: 'Breakwater Bay', bends: [[-127,-100],[22,-119],[136,-69],[166,11],[114,103],[-2,129],[-45,53],[-146,38],[-184,-42]], swell: 1.2 },
    { name: 'Pelican Reach', bends: [[-133,-115],[25,-132],[158,-71],[132,23],[174,89],[49,131],[-44,104],[-142,66],[-171,-18]], swell: 1.55 },
    { name: 'Squall Sound', bends: [[-152,-106],[-35,-141],[111,-117],[168,-34],[159,81],[39,125],[-89,106],[-115,33],[-182,-30]], swell: 1.85 },
  ];

  function spline(corners, t) {
    const index = t * corners.length, i = Math.floor(index), u = index - i;
    const [a, b, c, d] = [-1, 0, 1, 2].map(delta => corners[wrap(i + delta, corners.length)]);
    return b.map((value, k) => value + .5 * u *
      (c[k] - a[k] + u * (2 * a[k] - 5 * value + 4 * c[k] - d[k] + u * (3 * value - 3 * c[k] + d[k] - a[k]))));
  }

  function routePoint(hover, phase, t, circuit) {
    if (hover) {
      return point(...spline(circuits[circuit].corners, t));
    }
    const amplitude = Math.sin(t * Math.PI) * 64 + 33;
    return point(amplitude * Math.sin(t * 8 * Math.PI + phase) + 32 * Math.sin(t * 19),
      12 + 63 * t + 15 * Math.sin(t * 25) + 11 * Math.sin(t * 43 + phase), 2500 * t);
  }

  function generate(hover, seed, profile, rule) {
    const rng = { seed: seed ^ 0x3d6fa172 };
    const phase = random(rng) * TAU;
    const circuit = hover ? (seed + ({ kart: 1, drift: 2, water: 0 }[profile] ?? 0)) % circuits.length : 0;
    const bay = profile === 'water' ? bays[circuit] : null;
    const raw = [];
    for (let i = 0; i <= 1024; i++) {
      const t = (rule === 'reverse' ? -i : i) / 1024 + (hover ? .028 : 0);
      const coordinates = bay && spline(bay.bends, t);
      const p = bay ? point(coordinates[0], 3, coordinates[1]) : routePoint(hover, phase, t, circuit);
      if (profile === 'kart') { p.x *= .78; p.z *= .78; p.y *= .32; }
      if (profile === 'drift') { p.x *= 1.12; p.z *= .82; p.y *= .56; }
      const prev = raw.at(-1);
      p.s = prev ? prev.s + Math.hypot(p.x - prev.x, p.z - prev.z) : 0;
      raw.push(p);
    }
    const count = Math.floor(raw.at(-1).s / SPACING);
    const length = hover ? raw.at(-1).s : count * SPACING;
    const stride = length / count;
    const samples = [];
    for (let i = 0, j = 1; i <= count; i++) {
      const s = i * stride;
      while (j < raw.length - 1 && raw[j].s < s) j++;
      samples.push(interpolate(raw[j - 1], raw[j], (s - raw[j - 1].s) / (raw[j].s - raw[j - 1].s)));
    }
    const route = { hover, profile, circuit, rule, name: bay?.name ?? circuits[circuit].name,
      laps: hover && !profile ? 3 : hover && (!bay || rule === 'marathon') ? 2 : 1, swell: bay?.swell,
      phase: bay ? circuit * 2.1 : phase,
      count, length, stride, samples, scenery: [] };
    for (let i = 0; i <= count; i++) {
      const before = samples[hover ? wrap(i - 1, count) : Math.max(0, i - 1)];
      const after = samples[hover ? wrap(i + 1, count) : Math.min(count, i + 1)];
      const p = samples[i];
      p.yaw = heading(before, after);
      p.bank = hover ? clamp(turn(heading(p, after) - heading(before, p)) * -2.5, -.35, .35) : 0;
      const lap = i / count;
      p.width = hover ? 18.5 + 3.5 * Math.cos(lap * TAU * 3 + circuit) : 10.5;
      if (bay) { p.bank = 0; p.width = 32; }
      p.zone = hover && ([.05, .37, .69].some(start => lap >= start && lap < start + .025) ? 'boost' :
        [.16, .53, .86].some(start => lap >= start && lap < start + .032) ? 'charge' : '');
      if (profile) p.zone = profile === 'kart' && [.13, .34, .58, .81].some(start => lap >= start && lap < start + .02) ? 'item' : '';
      if (i % (hover ? 7 : 4) === 0 && i < count) {
        const theme = palette(route, i * stride);
        for (const side of [-1, 1]) {
          const base = offset(p, side * (p.width + 12 + random(rng) * 29), hover ? -p.y - 4 : -2);
          // Keep structures outside the road at the crossing.
          if (hover && samples.some(q => Math.hypot(q.x - base.x, q.z - base.z) < 17)) continue;
          const height = (hover ? 17 : 4) + random(rng) * (hover ? 56 : 13);
          route.scenery.push({ base, height, radius: 2 + random(rng) * (hover ? 5 : 7), theme });
        }
      }
    }
    if (hover) Object.assign(samples[count], samples[0]);
    if (hover && !profile) {
      route.recharge = [];
      for (let i = 1; i < count; i++) {
        if (samples[i].zone !== 'charge') continue;
        if (samples[i - 1].zone !== 'charge') route.recharge.push({ start: i, end: i + 1 });
        else route.recharge.at(-1).end = i + 1;
      }
    }
    if (hover && (!profile || bay)) {
      route.lookouts = [.17, .49, .83].map((progress, i) => {
        const frame = sample(route, length * progress);
        const side = i === 1 ? -1 : 1;
        const base = offset({ ...frame, y: bay ? 0 : frame.y - 3, bank: 0 }, side * (bay ? 47 : frame.width + 15));
        return { ...base, yaw: frame.yaw, side };
      });
    }
    if (profile === 'water') {
      const spacing = [.072,.137,.207,.29,.355,.417,.51,.578,.65,.73,.83,.918];
      route.gates = spacing.map((progress, i) => {
        const s = length * progress, lane = [10,-9,-13,13,16,-9,10,-11,-14,11,-9,14][(i + circuit * 2) % 12];
        const frame = sample(route, s);
        const halfWidth = rule === 'precision' ? 6 : 8.5;
        return { s, lane, halfWidth, x: frame.x, z: frame.z, sin: Math.sin(frame.yaw), cos: Math.cos(frame.yaw),
          posts: [offset(frame, lane - halfWidth), offset(frame, lane + halfWidth)] };
      });
      route.gatesPerLap = route.gates.length;
      if (route.laps === 2) route.gates.push(...route.gates.map(gate => ({ ...gate, s: gate.s + length })));
      route.goalTime = route.length * route.laps / 62 + 5.2;
    }
    if (hover) {
      const bounds = ['x', 'z'].map(axis => {
        const values = samples.map(p => p[axis]);
        return [Math.min(...values), Math.max(...values)];
      });
      const center = { x: (bounds[0][0] + bounds[0][1]) / 2, z: (bounds[1][0] + bounds[1][1]) / 2 };
      const left = samples.map(p => offset(p, -p.width));
      const right = samples.map(p => offset(p, p.width));
      const outline = route.gates ? route.gates.flatMap(gate => gate.posts) : [...left, ...right];
      const radius = Math.max(...[...samples, ...outline].map(p => Math.hypot(p.x - center.x, p.z - center.z)));
      route.map = { ...center, scale: 48 / radius, left, right };
    }
    return route;
  }

  function palette(route, s) {
    return extraRaces[route.profile] ?? (route.hover ? circuits[route.circuit] :
      rallyColors[Math.min(3, Math.floor(clamp(s / route.length, 0, 1) * 4))]);
  }

  function atmosphere(route, s) {
    if (route.hover) return palette(route, s);
    const position = clamp(s / route.length * 4, 0, 3.999);
    const index = Math.floor(position);
    const current = rallyColors[index];
    const next = rallyColors[index + 1];
    const blend = clamp((position - index - .82) / .18, 0, 1);
    if (!next || !blend) return current;
    function color(key) {
      const channels = [1, 3, 5].map(i => Math.round(mix(
        parseInt(current[key].slice(i, i + 2), 16), parseInt(next[key].slice(i, i + 2), 16), blend)));
      return 'rgb(' + channels.join(',') + ')';
    }
    return { sky: color('sky'), haze: color('haze'), ground: color('ground') };
  }

  function sample(route, s) {
    const index = (route.hover ? wrap(s, route.length) : clamp(s, 0, route.length)) / route.stride;
    const i = Math.min(route.count - 1, Math.floor(index));
    const t = index - i;
    const a = route.samples[i], b = route.samples[i + 1];
    return { ...interpolate(a, b, t), yaw: a.yaw + turn(b.yaw - a.yaw) * t,
      bank: mix(a.bank, b.bank, t), width: mix(a.width, b.width, t), zone: a.zone };
  }

  function offset(p, side, lift = 0, forward = 0, yaw = p.yaw) {
    return point(p.x + Math.cos(yaw) * side + Math.sin(yaw) * forward,
      p.y + side * (p.bank ?? 0) + lift, p.z - Math.sin(yaw) * side + Math.cos(yaw) * forward);
  }

  function place(route, s, lane, speed = 0) {
    const frame = sample(route, s);
    return { ...offset(frame, lane), s, lane, speed, yaw: frame.yaw, vx: Math.sin(frame.yaw) * speed,
      vz: Math.cos(frame.yaw) * speed, energy: 1, hit: 0, pad: 0 };
  }

  function locate(route, car) {
    const i = Math.floor(car.s / route.stride);
    let best = Infinity, progress = car.s;
    // Search near the current position in race order so the overpass stays on its own level.
    for (let j = i - 3; j <= i + 4; j++) {
      if (!route.hover && (j < 0 || j >= route.count)) continue;
      const n = route.hover ? wrap(j, route.count) : j;
      const a = route.samples[n], b = route.samples[n + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((car.x - a.x) * dx + (car.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const gap = Math.hypot(car.x - a.x - dx * t, car.z - a.z - dz * t);
      if (gap < best) { best = gap; progress = (j + t) * route.stride; }
    }
    return progress;
  }

  const hoverClasses = {
    sprint: { name: 'Needle', limit: 114, acceleration: 1.13, steering: 1.09, grip: .86,
      drain: .38, scrape: .13, width: .86, length: 1.09 },
    endurance: { name: 'Breakwater', limit: 99, acceleration: .91, steering: .93, grip: 1.21,
      drain: .22, scrape: .061, width: 1.12, length: .95 },
  };

  function inRechargeStrip(frame, lane) {
    const distance = Math.abs(lane);
    return distance > frame.width * .65 && distance < frame.width - .55;
  }

  function driveHover(route, car, steer, gas, brake, boost, limit, drifting) {
    const previous = sample(route, car.s);
    const chassis = car.chassis;
    const activeBoost = boost && gas && !brake && car.energy > .02;
    car.hit = Math.max(0, car.hit - STEP);
    car.pad = Math.max(0, car.pad - STEP);
    const rough = Math.abs(car.lane) > previous.width * .86;
    car.scraping = false;
    const maxSpeed = limit * (activeBoost ? 1.39 : car.pad ? 1.24 : rough ? .73 : 1);
    const accel = brake ? -102 * brake : gas ? (activeBoost ? 73 : 46) * gas * (chassis?.acceleration ?? 1) : -15;
    if (accel > 0) {
      car.speed = car.speed > maxSpeed ? Math.max(maxSpeed, car.speed - 52 * STEP) : Math.min(maxSpeed, car.speed + accel * STEP);
    } else {
      car.speed = Math.max(0, car.speed + accel * STEP);
    }
    car.steer = mix(car.steer ?? 0, steer, .18);
    car.yaw += car.steer * STEP * (drifting ? 3.3 : activeBoost ? 1.43 : gas ? 1.95 : 2.85) *
      Math.min(1, car.speed / 12) * (chassis?.steering ?? 1);
    const lateralGrip = STEP * (drifting ? 3.4 : 7) * (chassis?.grip ?? 1);
    car.vx = mix(car.vx, Math.sin(car.yaw) * car.speed, lateralGrip);
    car.vz = mix(car.vz, Math.cos(car.yaw) * car.speed, lateralGrip);
    car.x += car.vx * STEP;
    car.z += car.vz * STEP;
    car.s = locate(route, car);
    const frame = sample(route, car.s);
    car.lane = (car.x - frame.x) * Math.cos(frame.yaw) - (car.z - frame.z) * Math.sin(frame.yaw);
    if (Math.abs(car.lane) > frame.width - .6) {
      car.lane = Math.sign(car.lane) * (frame.width - .6);
      Object.assign(car, offset(frame, car.lane));
      car.speed *= .965;
      car.energy = Math.max(0, car.energy - STEP * (chassis?.scrape ?? .10));
      car.scraping = true;
    }
    car.y = frame.y + car.lane * frame.bank;
    if (!route.profile) {
      car.hoverY = Math.max(car.y - .62, mix(car.hoverY ?? car.y, car.y, .16));
      car.hoverRoll = mix(car.hoverRoll ?? 0, frame.bank * .36 - car.steer * .13, .105);
      const ahead = sample(route, car.s + 10);
      const behind = sample(route, car.s - 10);
      car.hoverPitch = mix(car.hoverPitch ?? 0, Math.atan2(ahead.y - behind.y, 20) * .52, .11);
    }
    if (frame.zone === 'boost' && previous.zone !== 'boost' && Math.abs(car.lane) < 6.5) car.pad = 1.15;
    const charge = frame.zone === 'charge' ? Math.abs(car.lane) < 6.5 ? .45 : inRechargeStrip(frame, car.lane) ? 1.45 : 0 : 0;
    car.energy = clamp(car.energy + STEP * (charge - (activeBoost ? chassis?.drain ?? .30 : 0)), 0, 1);
  }

  function waterHeight(route, x, z, time) {
    return 3 + route.swell * (.71 * Math.sin(x * .036 + z * .112 - time * 3.1 + route.phase) +
      .29 * Math.sin(x * .093 - z * .06 - time * 2.3));
  }

  function courseLight(state) {
    const { route, time, car } = state;
    if (!route.hover || (route.profile && !route.gates)) return null;
    const water = Boolean(route.gates);
    const turnOfWeather = time * .22 + route.circuit * 1.65 + car.s / route.length * 3.1;
    const weather = clamp((Math.sin(turnOfWeather) - (water ? .1 : .38)) * 1.25, 0, 1);
    return { weather, ambient: .88 - weather * .28, sun: .24 - weather * .18,
      fogEnd: 405 - weather * (water ? 180 : 126), fogStart: 68 - weather * 37,
      azimuth: route.circuit * 2.1 + time * .016 };
  }

  function recordWake(state) {
    const elapsed = Math.max(0, state.time - state.startDelay);
    const i = Math.floor(elapsed * 5 + .0001);
    if (i !== state.wake.length || i >= 300) return;
    const { car, route, time } = state;
    const surface = route.gates ? waterHeight(route, car.x, car.z, time) : sample(route, car.s).y;
    state.wake.push([car.s, car.lane, car.y - surface]
      .map(value => Math.round(value * 100) / 100));
  }

  function replayWake(state) {
    const { ghost, time, route } = state;
    const frame = (time - state.startDelay) * 5, i = Math.floor(frame);
    if (!ghost || i < 0 || i >= ghost.length - 1) return null;
    const [a, b] = [ghost[i], ghost[i + 1]];
    const [s, lane, lift] = a.map((value, index) => mix(value, b[index], frame - i));
    const track = sample(route, s);
    const craft = offset(track, lane);
    craft.y = (route.gates ? waterHeight(route, craft.x, craft.z, time) : track.y + 1.03) + lift;
    return { ...craft, s, yaw: track.yaw, lean: 0, color: '#a7dce5' };
  }

  function driveWater(state, steer, gas, brake, carve, car = state.car, telemetry = state) {
    const { route, time } = state;
    const inAir = car.airborne;
    car.hit = Math.max(0, car.hit - STEP);
    const limit = Math.min(car.limit ?? Infinity, carve ? 65 : telemetry.planingUntil > time ? 94 : 88);
    const acceleration = brake ? -82 * brake : gas ? 54 * gas : -22;
    car.speed = clamp(car.speed + STEP * acceleration * (inAir && acceleration > 0 ? .24 : 1),
      0, Math.max(limit, car.speed - 34 * STEP));
    car.steer = mix(car.steer ?? 0, steer, carve ? .24 : .14);
    const authority = Math.min(1, car.speed / 14) * (inAir ? .33 : 1);
    car.yaw += STEP * car.steer * (carve ? 2.9 : gas ? 1.83 : 2.2) * authority;
    const grip = STEP * (inAir ? 1.4 : carve ? 9.4 : 5.4);
    car.vx = mix(car.vx, Math.sin(car.yaw) * car.speed, grip);
    car.vz = mix(car.vz, Math.cos(car.yaw) * car.speed, grip);
    car.x += car.vx * STEP;
    car.z += car.vz * STEP;
    if (route.rule === 'rough' && !inAir) {
      car.x += Math.sin(car.z * .038 + state.time * .55 + route.phase) * STEP * 3.7;
      car.z += Math.cos(car.x * .034 - state.time * .48) * STEP * 1.6;
    }
    car.s = locate(route, car);
    const frame = sample(route, car.s);
    car.lane = (car.x - frame.x) * Math.cos(frame.yaw) - (car.z - frame.z) * Math.sin(frame.yaw);
    if (Math.abs(car.lane) > frame.width - 1) {
      car.lane = Math.sign(car.lane) * (frame.width - 1);
      const edge = offset(frame, car.lane);
      car.x = edge.x;
      car.z = edge.z;
      car.speed *= .95;
    }
    const surface = waterHeight(route, car.x, car.z, time);
    car.heave -= STEP * 23;
    car.y += STEP * car.heave;
    if (car.y <= surface) {
      if (inAir) {
        telemetry.splashUntil = time + .35;
        if (car.heave < -8 && !carve) {
          car.speed *= .86;
          telemetry.landing = 'Hard landing';
        } else {
          telemetry.cleanLandings++;
          if (carve && car.speed >= 44 && car.heave < -4) {
            telemetry.planingUntil = time + 1.15;
            telemetry.landing = 'Braced landing · Planing burst';
            telemetry.audioCue = 'brace';
          } else telemetry.landing = 'Clean landing';
        }
        telemetry.landingUntil = time + 1;
      }
      const future = waterHeight(route, car.x + car.vx * STEP, car.z + car.vz * STEP, time + STEP);
      car.heave = clamp((future - surface) / STEP * .88, -4, carve ? 3.2 : 9.5);
      car.y = surface;
      car.airborne = false;
    } else if (car.y - surface > .38) {
      car.airborne = true;
    }
    car.lean = mix(car.lean, -car.steer * (carve ? .64 : .36), .16);
  }

  function raceRegatta(state) {
    const { route, rivals, time } = state;
    for (const craft of rivals) {
      if (craft.finishTime !== undefined) continue;
      const gate = route.gates[craft.gate];
      const approach = gate ? clamp((78 - (gate.s - craft.s)) / 30, 0, 1) : 0;
      const lane = craft.line + (gate?.lane ?? 0) * approach;
      const aim = offset(sample(route, craft.s + 10 + craft.speed * .16), lane);
      const error = turn(heading(craft, aim) - craft.yaw);
      const { x, z } = craft;
      driveWater(state, clamp(error * 3.4, -1, 1), Math.abs(error) < .69,
        Math.abs(error) > .95 && craft.speed > 30, Math.abs(error) > .38 || craft.heave < -6, craft, craft.water);
      const crossing = gateCrossing(route, gate, x, z, craft);
      if (crossing !== undefined) {
        craft.gate++;
        if (!crossing) craft.penalty += 3;
      }
      if (craft.s >= route.length) craft.finishTime = time - state.startDelay + craft.penalty;
    }
  }

  function gateCrossing(route, gate, x, z, craft) {
    if (!gate || craft.s < gate.s - route.stride * 2) return;
    const forwardDistance = gateDistance(gate, craft.x, craft.z);
    if (forwardDistance < 0) return;
    const previousDistance = gateDistance(gate, x, z);
    const progress = previousDistance < 0 ? -previousDistance / (forwardDistance - previousDistance) : 1;
    const lateral = gateLateral(gate, mix(x, craft.x, progress), mix(z, craft.z, progress));
    return Math.abs(lateral - gate.lane) < gate.halfWidth;
  }

  function gateDistance(gate, x, z) {
    return (x - gate.x) * gate.sin + (z - gate.z) * gate.cos;
  }

  function gateLateral(gate, x, z) {
    return (x - gate.x) * gate.cos - (z - gate.z) * gate.sin;
  }

  function settleRegatta(state) {
    if (state.rivals.some(craft => craft.finishTime === undefined) &&
        state.time - state.startDelay < state.finishTime) return;
    state.place = 1 + state.rivals.filter(craft => craft.finishTime < state.finishTime).length;
    state.audioCue = 'finish';
    state.result = 'Finished · Position ' + state.place + '/' + (state.rivals.length + 1) +
      ' · ' + state.finishTime.toFixed(1) + ' s';
  }

  function regattaContact(state) {
    const { car, rivals } = state;
    if (car.hit) return;
    for (const rival of rivals) {
      if (rival.finishTime !== undefined || Math.abs(car.y - rival.y) > 1.15) continue;
      const dx = car.x - rival.x, dz = car.z - rival.z;
      const separation = Math.hypot(dx, dz);
      if (separation >= 2.65) continue;
      const direction = separation > .05 ? { x: dx / separation, z: dz / separation } :
        { x: Math.cos(car.yaw), z: -Math.sin(car.yaw) };
      car.vx += direction.x * 7.5;
      car.vz += direction.z * 7.5;
      rival.vx -= direction.x * 3;
      rival.vz -= direction.z * 3;
      rival.speed *= .96;
      car.speed *= .85;
      car.hit = .8;
      break;
    }
  }

  function driveRally(route, car, steer, gas, brake) {
    const before = sample(route, car.s);
    const ahead = sample(route, car.s + 13);
    const curve = turn(ahead.yaw - before.yaw) / 13;
    const dirt = palette(route, car.s).name === 'Copper Cut';
    const shoulder = Math.abs(car.lane) > before.width - 1.2;
    const limit = shoulder ? 48 : dirt ? 83 : 97;
    const acceleration = brake ? -110 : gas ? 38 + 66 * (1 - car.speed / limit) ** 2 : -4;
    car.speed = acceleration < 0 ? Math.max(0, car.speed + acceleration * STEP) :
      car.speed > limit ? Math.max(limit, car.speed - 30 * STEP) : Math.min(limit, car.speed + acceleration * STEP);
    car.hit = Math.max(0, car.hit - STEP);
    const speedFraction = Math.min(1, car.speed / 46);
    const lateral = (steer * 38 - curve * car.speed * car.speed * .12) * speedFraction;
    car.vx = mix(car.vx, lateral, STEP * (dirt ? 5 : 10));
    car.s = Math.min(route.length, car.s + car.speed * STEP);
    const frame = sample(route, car.s);
    car.lane = clamp(car.lane + car.vx * STEP, -frame.width - 2, frame.width + 2);
    Object.assign(car, offset(frame, car.lane));
    car.yaw = frame.yaw + clamp(car.vx / 125, -.3, .3);
  }

  function follow(route, car, lane, speed) {
    const aim = offset(sample(route, car.s + 10 + car.speed * .27), lane);
    const error = turn(heading(car, aim) - car.yaw);
    return { steer: clamp(error * 3.6, -1, 1), gas: Math.abs(error) < .43, brake: Math.abs(error) > .76 && car.speed > speed * .5 };
  }

  function stageLaunch(state, throttle) {
    const until = state.startDelay - state.time;
    if (throttle && !state.throttleWasDown && until >= -.19 && until <= .17) state.launchArmed = true;
    if (!throttle && until > 0) state.launchArmed = false;
    state.throttleWasDown = throttle;
    if (until > 0) return false;
    if (state.launchArmed && throttle) {
      state.car.pad = Math.max(state.car.pad, 1.55);
      state.car.speed = Math.max(state.car.speed, 18);
      state.launchUntil = state.time + 1.1;
      state.audioCue = 'launch';
      state.launchArmed = false;
    }
    return true;
  }

  function splitRecord(state, elapsed) {
    state.splits.push(elapsed);
    const best = state.bestSplits?.[state.splits.length - 1];
    if (Number.isFinite(best)) state.lastDelta = elapsed - best;
  }

  function recoverRace(state) {
    const { route, car } = state;
    const last = route.gates?.[state.gate - 1];
    const s = route.gates ? (last?.s ?? 0) : Math.max(0, car.s - 3);
    Object.assign(car, place(route, s, route.gates ? (last?.lane ?? 0) : 0, 15), {
      energy: Math.max(car.energy, .21), hoverY: undefined, hoverRoll: 0, hoverPitch: 0,
    });
    if (route.gates) {
      Object.assign(car, { y: waterHeight(route, car.x, car.z, state.time), heave: 0, lean: 0, airborne: false });
      state.streak = 0;
    }
    if (route.rule !== 'practice' && (!route.profile || route.gates)) state.penalty += 3;
    state.recoverUntil = state.time + 1.3;
    state.wrongWay = 0;
    state.draft = 0;
    state.inWake = false;
    state.recoveries++;
    state.audioCue = 'reset';
    state.chase.position = undefined;
  }

  function slipstream(state) {
    const { car, rivals } = state;
    const inWake = car.speed > 34 && rivals.some(rival => {
      const gap = rival.s - car.s;
      return gap > 6 && gap < 35 && Math.abs(rival.lane - car.lane) < 3.6 &&
        Math.abs(turn(rival.yaw - car.yaw)) < .35;
    });
    if (inWake) state.draft = Math.min(1, state.draft + STEP * .75);
    else if (state.inWake && state.draft >= .62) {
      car.pad = Math.max(car.pad, .85);
      state.draft = 0;
      state.draftUntil = state.time + 1;
    } else {
      state.draft = Math.max(0, state.draft - STEP * 1.25);
    }
    state.inWake = inWake;
  }

  const effectStyles = {
    spray: { color: '#e7f6ff', life: .46, size: .38, gravity: 19 },
    splash: { color: '#c1f0ff', life: .66, size: .53, gravity: 23 },
    thrust: { color: 'accent', life: .34, size: .48, gravity: -2 },
    sparks: { color: '#ffd387', life: .39, size: .22, gravity: 23 },
    gate: { color: '#f7e6b8', life: .53, size: .32, gravity: 6 },
    recharge: { color: 'accent', life: .29, size: .23, gravity: -4 },
  };

  function emitRaceEffects(state, kind, count, source = state.car) {
    const { car, particles, time } = state;
    const style = effectStyles[kind];
    const speed = kind === 'splash' ? 11 : kind === 'thrust' ? 6.4 : 8;
    for (let i = 0; i < count && particles.length < 92; i++) {
      const phase = Math.sin(i * 42.8 + time * 19.7);
      const variance = Math.abs(Math.cos(i * 32.4 - time * 24.1));
      const side = i % 2 ? -1 : 1;
      const rotor = offset(source, side * (.45 + variance * .84), .35, kind === 'gate' ? 0 : -2.5, car.yaw);
      const motion = offset(point(0, 0, 0), side * speed * (.3 + variance) + phase * 2, 0,
        kind === 'gate' ? phase * 4 : -(2 + variance * speed), car.yaw);
      const drift = kind === 'gate' ? 0 : kind === 'thrust' ? .21 : .53;
      particles.push({ ...rotor, vx: motion.x + car.vx * drift, vz: motion.z + car.vz * drift,
        vy: kind === 'splash' ? 6 + variance * 6 : 2 + variance * 3,
        life: style.life * (.7 + variance * .3), age: 0, kind });
    }
  }

  function stepRaceEffects(state, boosting, gateBefore, landingBefore) {
    const { car, route, time } = state;
    const particles = state.particles;
    let next = 0;
    for (const p of particles) {
      p.age += STEP;
      if (p.age >= p.life) continue;
      p.vy -= effectStyles[p.kind].gravity * STEP;
      p.x += p.vx * STEP; p.y += p.vy * STEP; p.z += p.vz * STEP;
      if (route.gates && p.y < waterHeight(route, p.x, p.z, time) - .28) continue;
      particles[next++] = p;
    }
    particles.length = next;
    const tick = Math.round(time / STEP);
    if (route.gates) {
      if (car.speed > 23 && !car.airborne && tick % 3 === 0) emitRaceEffects(state, 'spray', 3);
      if (state.landingUntil !== landingBefore) emitRaceEffects(state, 'splash', 14);
      if (state.gate > gateBefore && state.lastGateCleared) {
        for (const buoy of route.gates[gateBefore].posts) {
          emitRaceEffects(state, 'gate', 4, { ...buoy, y: waterHeight(route, buoy.x, buoy.z, time) + 3 });
        }
      }
    } else {
      if (car.speed > 20 && (boosting || car.pad > 0) && tick % 2 === 0) emitRaceEffects(state, 'thrust', 3);
      if (car.hit > .89 || (car.scraping && car.speed > 26 && tick % 5 === 0)) emitRaceEffects(state, 'sparks', 6);
      if (!route.profile && car.energy < .999 && tick % 5 === 0) {
        const track = sample(route, car.s);
        if (track.zone === 'charge' && inRechargeStrip(track, car.lane)) emitRaceEffects(state, 'recharge', 2);
      }
    }
  }

  function update(state, keys, actions, steering) {
    const { route, car, rivals } = state;
    if (actions.includes('camera')) state.cockpit = !state.cockpit;
    if (actions.includes('ghost')) state.ghostHidden = !state.ghostHidden;
    if (actions.includes('racePanel')) state.showRacePanel = !state.showRacePanel;
    const regatta = route.rule === 'regatta';
    if (regatta && state.time < state.startDelay) return;
    if (regatta) {
      raceRegatta(state);
      if (state.finishTime !== undefined) {
        stepRaceEffects(state, false, state.gate, state.landingUntil);
        settleRegatta(state);
        return;
      }
    }
    const cinder = route.hover && !route.profile;
    const analog = typeof steering === 'object' && steering !== null ? steering : null;
    const gas = analog?.gas ?? keys.has('up'), brake = analog?.brake ?? (keys.has('down') || keys.has('action'));
    if (cinder && state.time <= state.startDelay + .19 && !stageLaunch(state, Boolean(gas))) return;
    if ((route.hover || route.gates) && actions.includes('recover') && state.time >= state.recoverUntil) recoverRace(state);
    const gateBefore = state.gate, landingBefore = state.landingUntil;
    if (!route.hover && actions.includes('freeRide')) state.freeRide = true;
    const steer = (analog ? analog.steer : steering) ?? axis(keys, 'left', 'right');
    if (route.hover) {
      const { profile } = route;
      const { x: previousX, z: previousZ } = car;
      const drifting = profile === 'drift' && keys.has('boost') && Math.abs(steer) > .2 && car.speed > 25;
      const previous = car.s;
      if (drifting) state.drift = Math.min(1, state.drift + STEP * .8);
      else if (profile === 'drift' && state.drift > .48) { car.pad = 1.15; state.drift = 0; }
      else state.drift = Math.max(0, state.drift - STEP * 2);
      if (profile === 'kart' && state.item && keys.has('boost')) {
        if (state.item === 'Burst') car.pad = 1.75;
        else for (const rival of rivals) {
          if (rival.s > car.s && rival.s - car.s < 38) {
            rival.speed *= .58;
            rival.pad = 0;
          }
        }
        state.item = '';
      }
      const boost = cinder && (car.s >= route.length || route.rule === 'practice') && keys.has('boost');
      if (profile === 'water') {
        driveWater(state, steer, gas, brake, keys.has('boost'));
        if (regatta) regattaContact(state);
        if (car.airborne) state.highestJump = Math.max(state.highestJump,
          car.y - waterHeight(route, car.x, car.z, state.time));
        recordWake(state);
      }
      else driveHover(route, car, steer, gas, brake, boost, car.chassis?.limit ?? (profile === 'kart' ? 94 : 106), drifting);
      if (cinder) recordWake(state);
      if (cinder) slipstream(state);
      if (cinder && Math.floor(car.s / route.length) > state.lapTimes.length) {
        const elapsed = state.time - state.startDelay + state.penalty;
        state.lapTimes.push(elapsed - state.lapTimes.reduce((sum, time) => sum + time, 0));
        splitRecord(state, elapsed);
        state.audioCue = 'lap';
        state.noticeUntil = state.time + 1.6;
      }
      if (cinder) {
        const sector = Math.floor(Math.max(0, car.s) / route.length * 3);
        if (sector > state.sector) {
          const elapsed = state.time - state.startDelay + state.penalty;
          state.sectorTime = elapsed - state.sectorStart;
          state.sectorStart = elapsed;
          state.sector = sector;
          state.sectorUntil = state.time + 1.15;
        }
      }
      if (profile === 'kart' && sample(route, car.s).zone === 'item' &&
          sample(route, previous).zone !== 'item' && Math.abs(car.lane) < 6.5 && !state.item) {
        state.item = Math.floor(wrap(car.s, route.length) / route.length * 4) % 2 ? 'Pulse' : 'Burst';
      }
      if (profile === 'water') {
        const gate = route.gates[state.gate];
        const cleared = gateCrossing(route, gate, previousX, previousZ, car);
        if (cleared !== undefined) {
          state.gate++;
          if (cleared) {
            state.clearedGates++;
            state.streak++;
            state.bestStreak = Math.max(state.bestStreak, state.streak);
          } else {
            if (route.rule !== 'practice') state.penalty += 3;
            state.streak = 0;
          }
          state.gateOutcomes.push(cleared);
          state.audioCue = cleared ? 'gate' : 'missed';
          state.lastGateCleared = cleared;
          splitRecord(state, state.time - state.startDelay + state.penalty);
          state.noticeUntil = state.time + 1.15;
        }
      }
      updateChase(route, car, state.chase, boost && gas && !brake && car.energy > .02);
    }
    else driveRally(route, car, steer, gas, brake);
    for (const rival of rivals) {
      if (regatta) break;
      if (route.hover) {
        const ahead = cinder && [car, ...rivals].find(other => other !== rival && other.s - rival.s > 1 &&
          other.s - rival.s < 25 && Math.abs(other.lane - rival.lane) < 4.5);
        const passingLane = ahead ? clamp(ahead.lane + (rival.targetLane > 0 ? 6 : -6), -11, 11) : rival.targetLane;
        const input = follow(route, rival, passingLane, rival.limit);
        driveHover(route, rival, input.steer, input.gas, input.brake,
          cinder && rival.s >= route.length && rival.energy > .55 && rival.s % 180 < 22, rival.limit);
        if (cinder && rival.s >= route.laps * route.length && rival.finishTime === undefined) {
          rival.finishTime = state.time - state.startDelay;
        }
      } else {
        rival.s = Math.min(route.length + 40, rival.s + rival.limit * STEP);
        if (rival.s <= route.length) {
          const frame = sample(route, rival.s);
          Object.assign(rival, offset(frame, rival.lane), { yaw: frame.yaw });
        }
      }
      if (Math.abs(car.s - rival.s) > 7 && (!route.hover || Math.abs(turn((car.s - rival.s) / route.length * TAU)) > 7 / route.length * TAU)) continue;
      if (Math.hypot(car.x - rival.x, car.z - rival.z) > 4.2 || car.hit) continue;
      car.hit = .9;
      car.speed *= .64;
      if (cinder) {
        const side = car.lane >= rival.lane ? 1 : -1;
        car.vx += Math.cos(car.yaw) * side * 5;
        car.vz -= Math.sin(car.yaw) * side * 5;
      }
      if (route.hover) car.energy = Math.max(0, car.energy - .065);
      else state.damage++;
    }
    if (cinder || route.gates) {
      const reverse = car.speed > 8 && Math.cos(turn(car.yaw - sample(route, car.s).yaw)) < -.5;
      state.wrongWay = reverse ? state.wrongWay + STEP : 0;
      if (route.rule === 'practice' && cinder) car.energy = Math.max(.5, car.energy);
      stepRaceEffects(state, cinder && gas && !brake && car.s >= route.length && keys.has('boost') && car.energy > .02,
        gateBefore, landingBefore);
    }
    const goal = route.length * route.laps;
    if (!route.hover && !state.freeRide) {
      const segment = Math.min(3, Math.floor(car.s / route.length * 4));
      if (segment > state.checkpoint) {
        state.clock += (segment - state.checkpoint) * 12;
        state.checkpoint = segment;
        state.checkpointFlash = state.time + 1.6;
      }
      state.clock -= STEP;
    }
    if (car.s >= goal - (route.hover ? 0 : .1)) {
      if (regatta) {
        state.finishTime = state.time - state.startDelay + state.penalty;
        state.car.speed = 0;
        settleRegatta(state);
        return;
      }
      const place = 1 + rivals.filter(rival => cinder ? rival.finishTime !== undefined : rival.s > car.s).length;
      state.place = place;
      if (cinder || route.gates) state.finishTime = state.time - state.startDelay + state.penalty;
      const gates = route.gates?.length ?? 0;
      const cleanSprint = state.clearedGates === gates && state.finishTime <= route.goalTime;
      const medal = gates ? cleanSprint ? 'Gold' : state.clearedGates >= gates * .83 ? 'Silver' :
        state.clearedGates >= gates * .66 ? 'Bronze' : '' : '';
      state.medal = medal;
      if (cinder || route.gates) state.audioCue = 'finish';
      state.result = route.profile === 'water' ? 'Finished · ' + (medal ? medal + ' · ' : '') +
        state.clearedGates + '/' + gates + ' · ' + state.finishTime.toFixed(1) + ' s' :
        route.rule === 'trial' ? 'Time trial · ' + state.finishTime.toFixed(2) + ' s' :
        route.hover ? 'Finished · Position ' + place + '/' + (rivals.length + 1) : 'Pass cleared · ' + state.time.toFixed(1) + ' s';
    } else if (route.hover && !route.profile && car.energy <= 0) state.result = 'Energy depleted';
    else if (!route.hover && !state.freeRide && state.clock <= 0) state.result = 'Time expired · ' + Math.floor(car.s / goal * 100) + '%';
  }

  function updateChase(route, car, chase, boosting) {
    const travel = car.speed > 5 ? Math.atan2(car.vx, car.vz) : car.yaw;
    const direction = travel + turn(car.yaw - travel) * .24;
    chase.yaw += turn(direction - chase.yaw) * .15;
    const roadBehind = sample(route, car.s - 14);
    const target = offset({ ...car, y: car.hoverY ?? car.y, bank: 0 }, 0, 9.4, -17, chase.yaw);
    const lane = (target.x - roadBehind.x) * Math.cos(roadBehind.yaw) -
      (target.z - roadBehind.z) * Math.sin(roadBehind.yaw);
    target.y = Math.max(target.y, roadBehind.y + lane * roadBehind.bank + 6);
    if (chase.position) {
      const y = mix(chase.position.y, target.y, route.gates ? .23 : .11);
      chase.position = interpolate(chase.position, target, .36);
      chase.position.y = Math.max(y, roadBehind.y + 3.5);
    } else chase.position = target;
    const ahead = sample(route, car.s + 9);
    chase.pitch = mix(chase.pitch, .28 - Math.atan2(ahead.y - roadBehind.y, 23) * (route.gates ? .42 : .31),
      route.gates ? .12 : .075);
    chase.roll = mix(chase.roll, route.gates ? (car.lean ?? 0) * .28 : -Math.atan(roadBehind.bank) * .36, .11);
    chase.zoom = mix(chase.zoom, boosting || car.pad > 0 ? .81 : .94, .09);
  }

  function view(state) {
    const { car, cockpit, route } = state;
    if (route.hover && !cockpit) {
      const { position: camera, yaw, pitch, roll, zoom } = state.chase;
      return { camera, yaw, pitch, roll, zoom, sin: Math.sin(yaw), cos: Math.cos(yaw),
        sinPitch: Math.sin(pitch), cosPitch: Math.cos(pitch) };
    }
    const frame = sample(route, car.s);
    const lead = sample(route, car.s + 23);
    const yaw = frame.yaw + turn(car.yaw - frame.yaw) * (cockpit ? .68 : .26);
    const camera = offset({ ...car, y: car.hoverY ?? car.y, bank: 0 }, 0, cockpit ? 2.7 : route.hover ? 6.1 : 6.8,
      cockpit ? 1.6 : route.hover ? -11 : -13, yaw);
    const incline = Math.atan2(lead.y - frame.y, 23);
    const pitch = (cockpit ? .025 : .18) - incline * .64;
    const roll = route.gates ? (car.lean ?? 0) * .32 : route.hover ? frame.bank * .24 - (car.steer ?? 0) * .045 : 0;
    const zoom = route.hover ? 1 - Math.min(150, car.speed) * .001 : 1;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
    return { camera, sin, cos, sinPitch, cosPitch, yaw, pitch, roll, zoom };
  }

  function buildWorld(route, face) {
    if (route.gates) {
      face('#237b96', [point(-500, 0, -500), point(500, 0, -500), point(500, 0, 500), point(-500, 0, 500)], 'water');
      for (const island of route.lookouts) {
        reef(face, island, 18, 3.8);
        reef(face, offset(island, island.side * -7, .015, 6), 15.2, .34, ['#9b9475', '#beb08d', '#ddca9d']);
        for (const [lane, lead, size] of [[-16, -9, 4.1], [16, 1, 5.8], [-10, 13, 3.7]]) {
          reef(face, offset(island, lane, -.43, lead), size, 1.7, ['#475d61', '#5b7471', '#7a9182']);
        }
        for (let i = 0; i < 4; i++) {
          const rock = offset(island, (i % 2 ? 1 : -1) * (13 + i), -.8, (i - 1.5) * 7);
          reef(face, rock, 4 + i * 1.1, 4.6 + i * .45);
        }
        const tower = offset(island, island.side * 2, 3.8);
        solid(face, tower, 2.5, 2.5, 14, island.yaw, ['#bdb7a0', '#96927e', '#dfd2aa']);
        solid(face, offset(tower, 0, 10.4, 0, island.yaw), 2.71, 2.71, 2.2, island.yaw,
          ['#9a5b65', '#6f5865', '#f4b072']);
        solid(face, offset(tower, 0, 14, 0, island.yaw), 3.1, 3.1, 2.3, island.yaw,
          ['#58455a', '#776774', '#f7e6cd']);
        const dock = offset(island, island.side * -16, 1.8, 8);
        solid(face, dock, 3, 8.5, 1.8, island.yaw, ['#63594c', '#4f5158', '#a89074']);
        for (const side of [-1, 1]) for (const z of [-7, 6]) {
          const pile = offset(dock, side * 2.4, -2, z, island.yaw);
          solid(face, pile, .26, .28, 4.7, island.yaw, ['#59585b', '#524755', '#b1a082']);
        }
      }
    } else if (route.lookouts) {
      for (const stand of route.lookouts) {
        solid(face, stand, 10, 14, 2, stand.yaw, ['#483849', '#29374a', '#707f88']);
        for (let tier = 0; tier < 3; tier++) {
          const row = offset(stand, stand.side * (tier * 2.8 - 2), 2, 0);
          solid(face, row, 1.4, 12, 1 + tier * 1.28, stand.yaw, ['#37465a', '#4d4c6f', '#88969a']);
        }
        for (const end of [-1, 1]) {
          const base = offset(stand, 5 * stand.side, 3.4, end * 12);
          solid(face, base, .48, .54, 7.5, stand.yaw, ['#574d6c', '#343d51', '#f7e6cd']);
        }
      }
    }
    function strip(a, b, from, to, color, surface) {
      face(color, [offset(a, from(a)), offset(a, to(a)),
        offset(b, to(b)), offset(b, from(b))], surface);
    }

    const left = p => -p.width, right = p => p.width;
    const innerLeft = p => -p.width + .55, innerRight = p => p.width - .55;
    for (let i = 0; !route.gates && i < route.count; i++) {
      const a = route.samples[i], b = route.samples[i + 1];
      const colors = palette(route, i * route.stride);
      const road = colors.road[Math.floor(i / 3) % 2];
      if (!route.hover) {
        strip(a, b, p => -p.width - 26, p => -p.width - 2.3, colors.ground, 'terrain');
        strip(a, b, p => p.width + 2.3, p => p.width + 26, colors.ground, 'terrain');
        strip(a, b, p => -p.width - 2.3, left, colors.edge);
        strip(a, b, right, p => p.width + 2.3, colors.edge);
      } else if (route.profile !== 'water') {
        for (const edge of [left, right]) {
          face('#23223e', [offset(a, edge(a), -2), offset(a, edge(a)),
            offset(b, edge(b)), offset(b, edge(b), -2)]);
        }
      }
      strip(a, b, left, innerLeft, colors.edge);
      strip(a, b, innerRight, right, colors.edge);
      if (route.hover && !route.profile && i % 7 === 0 && a.y > 14) {
        const foundation = { ...a, y: -3, bank: 0 };
        for (const side of [-1, 1]) {
          solid(face, offset(foundation, side * a.width * .74), 1.1, 1.4, a.y - 1, a.yaw,
            [colors.road[0], '#322a42', colors.road[1]]);
        }
      }
      if (route.hover && !route.profile && i % 4 === 0 && Math.abs(a.bank) > .17) {
        const side = Math.sign(a.bank);
        const board = offset(a, side * (a.width + 1.25), 1.1);
        solid(face, board, .6, 1.9, 1.15, a.yaw, [colors.road[1], colors.edge, colors.accent]);
      }
      if (!route.profile && route.hover && a.zone && i % 3 === 0) {
        const color = a.zone === 'charge' ? '#58b6a9' : '#d99870';
        for (const side of [-1, 1]) {
          const sign = offset(a, side * (a.width + .83), .77);
          solid(face, sign, .38, 1.6, 1.05, a.yaw, ['#353747', color, color]);
        }
      }
      if (route.hover && route.profile !== 'water' && i % 3 !== 2) {
        strip(a, b, p => -p.width - .55, left, colors.accent);
        strip(a, b, right, p => p.width + .55, colors.accent);
      }
      if (i === (route.hover ? 0 : route.count - 1)) {
        for (let tile = 0; tile < 8; tile++) {
          strip(a, b, p => innerRight(p) * (tile / 4 - 1),
            p => innerRight(p) * ((tile + 1) / 4 - 1), tile % 2 ? '#182338' : '#f7e6cd');
        }
      } else if (a.zone || i % 4 < 2) {
        const markWidth = a.zone ? 6.5 : .25;
        const mark = a.zone === 'boost' ? '#d99870' : a.zone === 'charge' ? '#58b6a9' : a.zone === 'item' ? '#bf83e5' : '#c9c9bb';
        if (a.zone === 'charge') {
          strip(a, b, innerLeft, p => -p.width * .65, mark);
          strip(a, b, p => -p.width * .65, () => -markWidth, road, 'asphalt');
          strip(a, b, () => markWidth, p => p.width * .65, road, 'asphalt');
          strip(a, b, p => p.width * .65, innerRight, mark);
        } else {
          strip(a, b, innerLeft, () => -markWidth, road, 'asphalt');
          strip(a, b, () => markWidth, innerRight, road, 'asphalt');
        }
        strip(a, b, () => -markWidth, () => markWidth, mark);
        if (route.hover && !route.profile && a.zone === 'boost' && i % 2 === 0) {
          for (const sign of [-1, 1]) {
            const near = offset(a, sign * 4.9, .09, 1.1);
            const peak = offset(a, sign * 1, .09, 4.9);
            face('#f7e6cd', [near, peak, offset(a, 0, .09, 4.9), offset(a, sign * 3.45, .09, 1.1)]);
          }
        }
      } else {
        strip(a, b, innerLeft, innerRight, road, 'asphalt');
      }
    }

    if (route.hover && !route.gates) {
      const colors = palette(route, 0);
      for (const distance of [route.profile ? .04 * route.length : 31, .32 * route.length, .63 * route.length]) {
        const p = sample(route, distance);
        const level = { ...p, bank: 0 };
        for (const side of [-1, 1]) {
          const base = offset(level, side * (p.width + 2), -3);
          solid(face, base, 1.1, 1.8, 16, p.yaw, [colors.road[0], colors.edge, colors.accent]);
          if (!route.profile) {
            const brace = offset(level, side * (p.width + 2.45), -.6, 1.3);
            solid(face, brace, .57, .92, 12.8, p.yaw, ['#303c50', '#506278', '#b2bdbe']);
            for (let band = 0; band < 3; band++) {
              const signal = offset(level, side * (p.width + 2), 3 + band * 2.5, -1.88);
              solid(face, signal, .63, .18, .24, p.yaw, ['#253447', '#4b596a', '#8af1dc']);
            }
          }
        }
        solid(face, offset(level, 0, 12), p.width + 3, 1.3, 1.35, p.yaw,
          [colors.road[1], colors.edge, colors.accent]);
        if (!route.profile) for (let lamp = -4; lamp <= 4; lamp++) {
          const light = offset(level, lamp * p.width / 4.8, 11.84, -1.1);
          solid(face, light, 1.04, .34, .15, p.yaw, ['#8af1dc', '#293d53', '#f7e6cd']);
        }
      }
      if (!route.profile) {
        const start = Math.floor(route.count * .56);
        for (let i = start; i < Math.min(route.count - 1, start + 9); i++) {
          const p = route.samples[i];
          const bridge = { ...p, bank: 0 };
          for (const side of [-1, 1]) {
            const foot = offset(bridge, side * (p.width + 2.5));
            solid(face, foot, .72, 1.45, 15, p.yaw, ['#353747', '#53566d', colors.accent]);
          }
          const top = offset(bridge, 0, 14);
          solid(face, top, p.width + 3.5, 1.28, 1.65, p.yaw, [colors.road[1], '#424c6e', colors.edge]);
        }
        for (const progress of [.162, .532, .862]) {
          const service = sample(route, progress * route.length);
          for (const side of [-1, 1]) {
            const forecourt = offset(service, side * (service.width + 5.7), -.25, 8);
            solid(face, forecourt, 4.4, 12, .43, service.yaw, ['#384858', '#273342', '#446271']);
            const kiosk = offset(service, side * (service.width + 7.8), 0, 13);
            solid(face, kiosk, 1.65, 2.6, 3.45, service.yaw, ['#43596a', '#33384a', '#58b6a9']);
            solid(face, offset(kiosk, 0, 3.45, 0, service.yaw), 2.2, 3.1, .44, service.yaw,
              ['#4a6375', '#374457', '#f7e6cd']);
          }
        }
      }
    }
    for (const { base, height, radius, theme: region } of route.scenery) {
      if (route.gates && height < 29) continue;
      if (route.gates) {
        reef(face, { ...base, y: -.08 }, radius * 1.45, height * .26,
          ['#495f68', '#627981', '#81958e']);
      } else if (route.hover && !route.profile) {
        solid(face, base, radius, radius, height, 0, ['#312b4e', '#46355a', '#625275']);
        solid(face, offset(base, 0, height, 0, 0), radius * .24, radius * .24, 3, 0, ['#875565', '#a86376', '#ffbe91']);
        for (let row = 1; row <= 5; row++) {
          const y = base.y + height * row / 6;
          const width = radius * (.52 + row % 2 * .21);
          for (const side of [-1, 1]) {
            const x = base.x + side * (radius + .034), z = base.z + side * (radius + .034);
            const light = row % 3 ? '#93afc6' : '#f6d98d';
            face(light, [point(base.x - width, y, z), point(base.x + width, y, z),
              point(base.x + width, y + .38, z), point(base.x - width, y + .38, z)]);
            face(light, [point(x, y, base.z - width), point(x, y, base.z + width),
              point(x, y + .38, base.z + width), point(x, y + .38, base.z - width)]);
          }
        }
      } else {
        solid(face, base, radius * .3, radius * .3, height * .47, .4, ['#62534d', '#74665d', '#79665c']);
        const top = offset(base, 0, height, 0, 0);
        const root = [[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]]
          .map(([x, z]) => offset(base, x, height * .34, z, 0));
        root.forEach((p, i) => face(i % 2 ? region.accent : region.ground, [p, root[(i + 1) % 4], top]));
      }
    }
  }
  function solid(face, base, width, depth, height, yawAngle, colors) {
      const corners = [[-width, -depth], [width, -depth], [width, depth], [-width, depth]];
      const lower = corners.map(([x, z]) => offset(base, x, 0, z, yawAngle));
      const upper = corners.map(([x, z]) => offset(base, x, height, z, yawAngle));
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        face(colors[i % 2], [lower[i], lower[next], upper[next], upper[i]]);
      }
      face(colors[2], upper);
    }

  function buildWater(state, face) {
    const { route, car, time } = state;
    const spacing = 10, radius = 6, size = radius * 2 + 1;
    const gridX = Math.floor(car.x / spacing) * spacing;
    const gridZ = Math.floor(car.z / spacing) * spacing;
    const swatches = ['#226d86', '#22728c', '#23768f', '#237b96', '#27809a', '#2b869e', '#318aa3'];
    const nodes = Array.from({ length: size * size }, (_, index) => {
      const col = index % size, row = Math.floor(index / size);
      const x = gridX + (col - radius) * spacing, z = gridZ + (row - radius) * spacing;
      const y = waterHeight(route, x, z, time);
      const edge = clamp(Math.min(col, row, size - col - 1, size - row - 1) / 2, 0, 1);
      return { ...point(x, mix(.025, y, edge), z),
        shade: swatches[clamp(Math.round(3 + (y - 3) / route.swell * 1.4 * edge), 0, 6)] };
    });
    for (let z = 0; z < size - 1; z++) for (let x = 0; x < size - 1; x++) {
      const i = z * size + x;
      const tile = [nodes[i], nodes[i + 1], nodes[i + size + 1], nodes[i + size]];
      face(tile.map(p => p.shade), tile, 'water');
    }
    for (let i = Math.max(0, state.gate - 1); i < Math.min(route.gates.length, state.gate + 4); i++) {
      const gate = route.gates[i], frame = sample(route, gate.s);
      for (const [post, position] of gate.posts.entries()) {
        const buoy = { ...position };
        buoy.y = waterHeight(route, buoy.x, buoy.z, time) - .23;
        const color = i === state.gate ? post === 0 ? '#edba68' : '#e66e84' : '#53697d';
        solid(face, buoy, .97, .97, i === state.gate ? 4.1 : 2.6, frame.yaw,
          [color, '#805463', color]);
        const ring = offset(buoy, 0, i === state.gate ? 3 : 1.85, 0, frame.yaw);
        solid(face, ring, 1.17, 1.17, .22, frame.yaw, ['#f7e6cd', color, '#f7e6cd']);
        if (i === state.gate) {
          const flag = offset(buoy, 0, 3.9, 0, frame.yaw);
          const flap = Math.sin(state.time * 7.6 + i) * (route.rule === 'rough' ? 1.2 : .55);
          face(color, [flag, offset(flag, post === 0 ? 2.6 : -2.6, .54, flap, frame.yaw),
            offset(flag, 0, 1.4, 0, frame.yaw)]);
        }
      }
    }
  }

  function buildFoam(state, face, car = state.car, segments = 4) {
    const { route, time } = state;
    const splashUntil = car === state.car ? state.splashUntil : car.water?.splashUntil ?? 0;
    if ((car.airborne && splashUntil < time) || car.speed < 14) return;
    for (const side of [-1, 1]) for (let step = 0; step < segments; step++) {
      const wing = 1.15 + step * .85;
      const p = [-1, 1, 1, -1].map((dx, index) => {
        const far = index > 1;
        const at = offset(car, side * (wing + (far ? .72 : 0)) + dx * (.34 + step * .09), 0,
          -2.8 - step * 1.75 - (far ? 2.6 : 0), car.yaw);
        at.y = waterHeight(route, at.x, at.z, time) + .13;
        return at;
      });
      face('#d4f1f4', (.62 - step * .12) * Math.min(1, car.speed / 43), p);
    }
    if (car !== state.car) return;
    for (let i = 0; i < 7; i++) {
      const age = (time * 2.6 + i / 7) % 1;
      const side = i % 2 ? 1 : -1;
      const center = offset(car, side * (.85 + age * 2.1), 0, -2.8 - age * 8, car.yaw);
      const span = .28 + age * .93;
      const quad = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([x, z]) => {
        const p = offset(center, x * span, 0, z * span, car.yaw);
        p.y = waterHeight(route, p.x, p.z, time) + .1;
        return p;
      });
      face('#e1f7ed', .48 * (1 - age) * Math.min(1, car.speed / 38), quad, 'ring');
    }
  }

  function reef(face, base, radius, height, shades = ['#5c6766', '#798172', '#929276']) {
    const rings = [1, .84, .56].map((scale, r) => Array.from({ length: 8 }, (_, i) => {
      const angle = i * TAU / 8;
      const edge = radius * scale * (1 + .12 * Math.sin(i * 4.7 + base.x));
      return point(base.x + Math.cos(angle) * edge, base.y + height * [0, .68, 1][r],
        base.z + Math.sin(angle) * edge * .78);
    }));
    for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      face(shades[(i + r) % 2], [rings[r][i], rings[r][next], rings[r + 1][next], rings[r + 1][i]]);
    }
    face(shades[2], rings[2]);
  }

  function buildWeather(state, face) {
    const light = courseLight(state);
    if (!light || light.weather < .34) return;
    const { camera, yaw } = view(state);
    const count = Math.floor(light.weather * (state.route.gates ? 44 : 24));
    for (let i = 0; i < count; i++) {
      const drift = wrap(i * 87.7 + state.time * 9, 72) - 36;
      const forward = 10 + i * 16.7 % 62;
      const height = wrap(i * 43.3 - state.time * (state.route.gates ? 36 : 17), 24) - 9;
      const at = offset(camera, drift, height, forward, yaw);
      face(state.route.gates ? '#c8dbdf' : '#c2a3ae', .42 * light.weather, [
        at, offset(at, .11, 0, 0, yaw), offset(at, .52, -1.7, .25, yaw), offset(at, .44, -1.7, .25, yaw),
      ], 'streak');
    }
  }

  function buildCourseCrew(state, face) {
    for (const [index, stand] of (state.route.lookouts ?? []).entries()) {
      if (Math.hypot(stand.x - state.car.x, stand.z - state.car.z) > 120) continue;
      const count = state.route.gates ? 2 : 8;
      for (let i = 0; i < count; i++) {
        const height = state.route.gates ? 3.82 : 3.05 + Math.floor(i / 4) * 1.28;
        const p = offset(stand, stand.side * (state.route.gates ? -3 : Math.floor(i / 4) * 2.8 - 2),
          height, (i % 4 - 1.5) * 3);
        const color = ['#e3a585', '#99b8d0', '#e384ad', '#f6d98d'][(i + index) % 4];
        solid(face, p, .34, .23, .82, stand.yaw, [color, '#4a475b', color]);
        solid(face, offset(p, 0, .82, 0, stand.yaw), .24, .22, .38, stand.yaw,
          ['#e3b893', '#806070', '#e4ceaa']);
        const lift = .66 + .23 * Math.sin(state.time * 5 + i + index);
        const arm = offset(p, -.34 * stand.side, lift, 0, stand.yaw);
        solid(face, arm, .23, .13, .17, stand.yaw, [color, '#55566c', color]);
        if (!i) {
          const end = offset(arm, -stand.side * .52, .7, 0, stand.yaw);
          face('#f6d98d', [arm, end, offset(end, 0, .18, .84 + .3 * Math.sin(state.time * 8), stand.yaw)]);
        }
      }
    }
  }

  function buildCraft(state, face, actor, color) {
    const water = Boolean(state.route.gates);
    const roll = water ? actor.lean : actor.hoverRoll ?? 0;
    const pitch = water ? clamp((actor.heave ?? 0) * .031, -.21, .2) : actor.hoverPitch ?? 0;
    const base = point(actor.x, (actor.hoverY ?? actor.y) + (water ? .13 : 1.03), actor.z);
    const yawSin = Math.sin(actor.yaw), yawCos = Math.cos(actor.yaw);
    const rollSin = Math.sin(roll), rollCos = Math.cos(roll);
    const pitchSin = Math.sin(pitch), pitchCos = Math.cos(pitch);
    const width = actor.chassis?.width ?? 1, length = actor.chassis?.length ?? 1;
    const pose = (x, y, z) => {
      x *= width;
      z *= length;
      const side = x * rollCos - y * rollSin, forward = z * pitchCos;
      return point(base.x + yawCos * side + yawSin * forward,
        base.y + x * rollSin + y * rollCos + z * pitchSin, base.z - yawSin * side + yawCos * forward);
    };
    const sections = water ? [[-2.4,.74,.32],[-1.4,.99,.54],[.56,.91,.49],[1.8,.62,.31],[2.85,.13,.18]] :
      [[-2.7,1.49,.40],[-1.75,2.18,.68],[.55,1.87,.64],[1.95,1.06,.41],[3.35,.22,.26]];
    const rings = sections.map(([z, w, h]) => [
      pose(-w * .65, 0, z), pose(-w, .28, z), pose(-w * .56, h, z),
      pose(w * .56, h, z), pose(w, .28, z), pose(w * .65, 0, z),
    ]);
    for (let r = 1; r < rings.length; r++) for (let side = 0; side < 6; side++) {
      const i = (side + 1) % 6;
      face(side === 2 ? color : side % 2 ? '#627486' : '#273749',
        [rings[r - 1][side], rings[r - 1][i], rings[r][i], rings[r][side]]);
    }
    face('#273749', rings[0]);
    face(color, rings.at(-1));
    if (water) {
      const crouch = actor.airborne ? .12 : Math.abs(roll) * .2;
      const lean = Math.sin(roll) * .46;
      solid(face, pose(lean, .42, -.75), .4, .57, .76 - crouch, actor.yaw, ['#273749', color, color]);
      solid(face, pose(lean * 1.45, 1.18 - crouch, -.41), .32, .31, .46, actor.yaw,
        ['#d6cbb5', color, '#f7e6cd']);
      face('#25384e', [pose(lean - .29, 1.34 - crouch, -.095), pose(lean + .29, 1.34 - crouch, -.095),
        pose(lean + .23, 1.52 - crouch, -.105), pose(lean - .23, 1.52 - crouch, -.105)]);
      for (const side of [-1, 1]) {
        face(color, [pose(lean + side * .29, .97 - crouch, -.39), pose(side * .6, .68, .54),
          pose(side * .38, .63, .68), pose(lean + side * .12, .82 - crouch, -.32)]);
        solid(face, pose(side * .53, .52, .61), .15, .12, .16, actor.yaw, ['#344658', '#29364e', '#566276']);
        const stance = actor.airborne ? -.12 : .09 * Math.sin(state.time * 5.6 + side);
        face('#586674', [pose(lean + side * .34, .58, -.83), pose(side * .58, .21, -.29 + stance),
          pose(side * .43, .16, -.46 + stance), pose(lean + side * .15, .52, -.88)]);
      }
      return;
    }
    const canopy = [pose(-.67, .66, -1.27), pose(.67, .66, -1.27), pose(.49, .5, 1.28), pose(-.49, .5, 1.28)];
    const glass = [pose(-.43, 1.04, -.83), pose(.43, 1.04, -.83), pose(.32, .87, .43), pose(-.32, .87, .43)];
    face('#283d51', glass, 'glass');
    for (let i = 0; i < 4; i++) face(i % 2 ? '#353c54' : '#3b526a',
      [canopy[i], canopy[(i + 1) % 4], glass[(i + 1) % 4], glass[i]], 'glass');
    const fast = actor.pad > 0 || (actor === state.car && state.chase.zoom < .87);
    if (actor.chassis === hoverClasses.sprint) {
      face('#d99870', [pose(-.1, .63, -1.4), pose(-.1, .58, -2.8),
        pose(-.07, 1.31, -2.54), pose(-.05, .86, -1.75)]);
      face('#d99870', [pose(.1, .63, -1.4), pose(.1, .58, -2.8),
        pose(.07, 1.31, -2.54), pose(.05, .86, -1.75)]);
    }
    for (const side of [-1, 1]) {
      const rail = [pose(side * 1.25, .54, -2.51), pose(side * 1.91, .39, -1.58),
        pose(side * 1.51, .48, .83), pose(side * .73, .48, 1.8)];
      face('#202b3c', rail);
      face(color, [pose(side * 1.31, .55, -2.47), pose(side * 1.73, .45, -1.76),
        pose(side * 1.56, .48, -.22), pose(side * 1.31, .57, -.48)]);
      face('#f7e6cd', [pose(side * 1.03, .45, 1.54), pose(side * .92, .45, 1.78),
        pose(side * .48, .34, 2.66), pose(side * .59, .38, 2.37)]);
      solid(face, pose(side * 1.27, .14, -2.06), .4, .72, .46, actor.yaw, ['#424961', '#262e44', '#70849b']);
      face('#d99870', [pose(side * 1.27 - .28, .21, -2.81), pose(side * 1.27 + .28, .21, -2.81),
        pose(side * 1.27 + .28, .48, -2.81), pose(side * 1.27 - .28, .48, -2.81)]);
      if (actor.speed > 18) {
        const pulse = (fast ? 3.4 : .9) + .38 * Math.sin(state.time * 35 + side);
        face(fast ? '#f7e6cd' : '#58b6a9', [pose(side * 1.27 - .22, .34, -2.83),
          pose(side * 1.27 + .22, .34, -2.83), pose(side * 1.27, .28, -3 - pulse)]);
      }
      if (actor.chassis === hoverClasses.endurance) {
        const pod = [pose(side * 1.96, .34, -2.25), pose(side * 2.56, .39, -1.88),
          pose(side * 2.24, .28, .16), pose(side * 1.75, .37, .78)];
        const cowl = [pose(side * 1.94, .67, -2.14), pose(side * 2.35, .63, -1.9),
          pose(side * 2.18, .55, -.11), pose(side * 1.81, .55, .57)];
        face(color, cowl);
        for (let i = 0; i < 4; i++) {
          const next = (i + 1) % 4;
          face('#627486', [pod[i], pod[next], cowl[next], cowl[i]]);
        }
      }
    }
  }

  function buildVehicles(state, face) {
    const { route, car, rivals } = state;
    if (route.gates) buildWater(state, face);
    if (route.hover && !route.profile && state.time < state.startDelay + .75) {
      const gantry = { ...sample(route, 31), bank: 0 };
      const remaining = clamp(Math.ceil(state.startDelay - state.time), 0, 3);
      for (let i = 0; i < 3; i++) {
        const flat = offset(gantry, (i - 1) * 3.2, 9.1, -1.37);
        const color = remaining === 0 ? '#58b6a9' : i >= 3 - remaining ? '#e66e84' : '#394b5d';
        solid(face, flat, .96, .28, 1.58, gantry.yaw, [color, '#333c55', color]);
      }
    }
    buildCourseCrew(state, face);
    const ghost = !state.ghostHidden ? replayWake(state) : null;
    if (ghost && Math.hypot(ghost.x - car.x, ghost.z - car.z) > 2) {
      const shape = route.gates ? [[-.72,-2.1],[.72,-2.1],[.9,.44],[0,2.6],[-.9,.44]] :
        [[-1.74,-2.6],[1.74,-2.6],[1.68,.6],[0,3.15],[-1.68,.6]];
      for (let i = 0; i < shape.length; i++) {
        const [x, z] = shape[i], [nextX, nextZ] = shape[(i + 1) % shape.length];
        const at = (side, forward, scale) => offset(ghost, side * scale * (car.chassis?.width ?? 1),
          .52, forward * scale * (car.chassis?.length ?? 1), ghost.yaw);
        face(ghost.color, [at(x, z, 1), at(nextX, nextZ, 1), at(nextX, nextZ, .83), at(x, z, .83)]);
      }
    }
    for (const actor of [...rivals, ...(state.cockpit ? [] : [car])]) {
      if ((!route.hover && actor.s > route.length)) continue;
      if (route.hover && (!route.profile || route.gates)) {
        if (Math.hypot(actor.x - car.x, actor.z - car.z) < 105) buildCraft(state, face, actor, actor === car ? '#8af1dc' : actor.color);
        else solid(face, actor, 1.4, 2.15, .55, actor.yaw, [actor.color, '#273749', actor.color]);
        continue;
      }
      const base = point(actor.x, actor.y + .12, actor.z);
      const color = actor === car ? '#8af1dc' : actor.color;
      solid(face, base, 1.48, 2.45, .78, actor.yaw, ['#273749', color, color]);
      if (route.profile === 'kart') for (const side of [-1, 1]) for (const axle of [-1.35, 1.4]) {
        solid(face, offset(base, side * 1.45, -.05, axle, actor.yaw), .43, .52, .65, actor.yaw,
          ['#242431', '#3b3749', '#484158']);
      }
      const roof = offset(base, 0, .78, -.26, actor.yaw);
      solid(face, roof, .98, 1.13, route.hover ? .44 : .67, actor.yaw, ['#26334a', '#344961', '#b4d6dc']);
    }
  }

  function buildEffects(state, face) {
    const { car, route, time } = state;
    buildWeather(state, face);
    if (state.route.gates) {
      buildFoam(state, face);
      for (const rival of state.rivals) {
        if (rival.finishTime === undefined && Math.hypot(rival.x - state.car.x, rival.z - state.car.z) < 53) {
          buildFoam(state, face, rival, 2);
        }
      }
      for (const island of route.lookouts) {
        if (Math.hypot(island.x - car.x, island.z - car.z) > 125) continue;
        const yaw = time * .53 + island.side;
        const beam = offset(island, island.side * 2, 17.7);
        face('#fff0b6', .19, [offset(beam, -.35, -.21, 1.6, yaw), offset(beam, .35, -.21, 1.6, yaw),
          offset(beam, 9.5, -.82, 58, yaw), offset(beam, -9.5, -.82, 58, yaw)], 'streak');
      }
    } else {
      const track = sample(route, car.s);
      const shadow = { ...car, y: track.y + car.lane * track.bank + .055, bank: track.bank };
      const at = (x, z) => offset(shadow, x, 0, z, track.yaw);
      if (Math.abs(car.lane) < track.width - 1.6 && !state.cockpit) {
        face('#111723', route.hover ? .60 : .78, [at(-2.55, -3.2), at(2.55,-3.2), at(2.55,3.2), at(-2.55,3.2)]);
      }
      if (!route.hover && car.speed > 9) {
        const gravel = Math.abs(car.lane) > track.width - 2.25;
        const slip = Math.abs(car.vx) > 7;
        if (gravel || slip) {
          const { yaw } = view(state);
          for (let i = 0; i < 13; i++) {
            const age = (time * 1.65 + i / 13) % 1;
            const side = i % 2 ? 1 : -1;
            const center = offset(car, side * (1.05 + age * (1 + i % 3 * .42)), .14 + age * 1.4,
              -2.5 - age * car.speed * .34, car.yaw);
            const size = .22 + age * 1.8;
            const corner = (x, y) => offset(center, x * size, y * size * .66, 0, yaw);
            face(gravel ? '#c0a084' : '#aeb4bc', (1 - age) ** 2 * (gravel ? .68 : .38),
              [corner(-1,-1), corner(1,-1), corner(1,1), corner(-1,1)], 'dust');
          }
        }
      }
    }
    if (!state.particles.length) return;
    const { yaw, camera } = view(state);
    for (const p of state.particles) {
      if (Math.hypot(camera.x - p.x, camera.z - p.z) > 126) continue;
      const style = effectStyles[p.kind];
      const progress = p.age / p.life;
      const width = style.size * (1 + progress * (p.kind === 'sparks' ? -.5 : 1.4));
      const alpha = (1 - progress) ** 1.5 * (p.kind === 'thrust' ? .58 : .78);
      const streak = p.kind === 'sparks' || p.kind === 'thrust' || p.kind === 'spray';
      const high = streak ? width * (p.kind === 'sparks' ? 2.8 : 1.65) : width;
      face(style.color, alpha, [
        offset(p, -width, -high, 0, yaw), offset(p, width, -high, 0, yaw),
        offset(p, width, high, 0, yaw), offset(p, -width, high, 0, yaw),
      ], streak ? 'streak' : p.kind === 'splash' ? 'dust' : 'soft');
    }
  }

  function minimapView(state) {
    const { sin, cos } = view(state);
    const { x, z, scale } = state.route.map;
    return ({ x: atX, z: atZ }) => {
      const dx = atX - x, dz = atZ - z;
      return [W - 71 + (dx * cos - dz * sin) * scale, 65 - (dx * sin + dz * cos) * scale];
    };
  }

  function drawMinimap(ctx, state, colors, accent) {
    const { route, car, rivals } = state;
    const mini = minimapView(state);
    box(ctx, colors.ground || '#101827e8', W - 132, 10, 122, 110);
    line(ctx, '#8794a9', 1, route.samples.map(mini));
    if (route.gates) {
      const lap = Math.min(route.laps - 1, Math.floor(state.gate / route.gatesPerLap));
      const firstGate = lap * route.gatesPerLap;
      route.gates.slice(firstGate, firstGate + route.gatesPerLap).forEach((gate, position) => {
        const index = position + firstGate;
        const active = index === state.gate;
        const pair = gate.posts.map(mini);
        line(ctx, active ? '#fbd389' : index < state.gate ?
          state.gateOutcomes[index] ? '#58b6a9' : '#e66e84' : '#b0bac5', active ? 2 : 1, pair);
        if (active) for (const p of pair) dot(ctx, '#fbd389', ...p, 1.9);
      });
    } else {
      for (const edge of [route.map.left, route.map.right]) line(ctx, '#c8d1dd', .85, edge.map(mini));
      for (const strip of route.recharge ?? []) {
        for (const edge of [route.map.left, route.map.right]) {
          line(ctx, '#58b6a9', 2, edge.slice(strip.start, strip.end + 1).map(mini));
        }
      }
      line(ctx, '#f7e6cd', 1.5, [mini(route.map.left[0]), mini(route.map.right[0])]);
    }
    for (const rival of rivals) dot(ctx, rival.color, ...mini(rival), 2);
    const ghost = !state.ghostHidden && replayWake(state);
    if (ghost) dot(ctx, '#a7dce5', ...mini(ghost), 2.2);
    const [x, y] = mini(car);
    const [aheadX, aheadY] = mini(offset(car, 0, 0, 26, car.yaw));
    const length = Math.hypot(aheadX - x, aheadY - y) || 1;
    const dx = (aheadX - x) / length, dy = (aheadY - y) / length;
    line(ctx, accent, 1.6, [[x - dy * 2.6, y + dx * 2.6], [x + dx * 5.6, y + dy * 5.6],
      [x + dy * 2.6, y - dx * 2.6], [x - dy * 2.6, y + dx * 2.6]]);
  }

  function drawRacePanel(ctx, state, colors, accent) {
    const { route, rivals, car } = state;
    const ink = colors.ink ?? '#f6f8ff', ground = colors.ground ?? '#101827';
    const top = state.result ? 219 : 181;
    const regatta = route.rule === 'regatta';
    box(ctx, ground, 344, top, 285, route.gates ? 122 : 135);
    label(ctx, regatta ? 'Regatta standings' : route.gates ? 'Gate card' : 'Standings', 355, top + 17, 14, ink);
    label(ctx, 'H · Hide', 619, top + 17, 11, accent, 'right');
    if (route.gates) {
      for (let i = 0; i < route.gates.length; i++) {
        const x = 356 + i % 6 * 44, y = top + (regatta ? 76 : 27) + Math.floor(i / 6) * 21;
        const done = i < state.gate, active = i === state.gate;
        const color = done ? (state.gateOutcomes[i] ? '#58b6a9' : '#e66e84') : active ? '#e6c48f' : '#53627c';
        box(ctx, color, x, y, 38, 18);
        label(ctx, String(i + 1), x + 19, y + 13, 11, '#1a2333', 'center');
      }
    }
    if (regatta) {
      const riders = [{ name: 'You', s: car.s, finishTime: state.finishTime, penalty: state.penalty, color: accent }, ...rivals];
      riders.sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) || b.s - a.s);
      riders.forEach((actor, i) => {
        const y = top + 40 + Math.floor(i / 2) * 19, x = 355 + i % 2 * 134;
        const detail = actor.finishTime !== undefined ? actor.finishTime.toFixed(1) + ' s' : '+' + actor.penalty + ' s';
        label(ctx, (i + 1) + ' ' + actor.name + ' · ' + detail, x, y, 11, actor.color);
      });
    } else if (!route.gates) {
      const order = [{ ...car, name: 'You', player: true }, ...rivals].sort((a, b) => b.s - a.s);
      order.forEach((actor, i) => {
        const y = top + 32 + i * 13, color = actor.player ? accent : ink;
        label(ctx, (i + 1) + '  ' + actor.name, 355, y, 12, color);
        const gap = actor.s - car.s;
        label(ctx, actor.player ? 'Lap ' + clamp(1 + Math.floor(car.s / route.length), 1, route.laps) :
          (gap > 0 ? '+' : '') + Math.round(gap) + ' m', 619, y, 12, color, 'right');
      });
    }
  }

  function draw(ctx, state, colors = {}) {
    const { route, car, rivals } = state;
    ctx.clearRect(0, 0, W, H);
    const theme = palette(route, car.s);
    box(ctx, colors.ground || '#101827e8', 10, 10, 210, 55);
    const accent = colors.accent || theme.accent;
    const ink = colors.ink || '#f6f8ff';
    if (state.cockpit) {
      const dash = [[0, H], [106, 304], [264, 329], [374, 329], [534, 304], [W, H]];
      ctx.beginPath();
      dash.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = colors.ground || '#161e31';
      ctx.fill();
      line(ctx, accent, 2, dash.slice(1, -1));
    }
    const lap = clamp(1 + Math.floor(car.s / route.length), 1, route.laps);
    const place = state.place ?? 1 + rivals.filter(rival => rival.finishTime !== undefined || rival.s > car.s).length;
    const regatta = route.rule === 'regatta';
    if (route.hover) {
      const status = route.profile === 'water' ? 'GATES ' + state.clearedGates + '/' + route.gates.length +
        (route.rule === 'practice' ? ' · PRACTICE' : ' · +' + state.penalty + ' s') :
        'LAP ' + lap + '/' + route.laps + (route.rule === 'practice' ? ' · PRACTICE' : route.rule === 'trial' ? ' · TIME TRIAL' :
          '    POSITION ' + place + '/' + (rivals.length + 1));
      label(ctx, status, 18, 31, 15, ink);
      box(ctx, colors.line || '#37415b', 18, 45, 192, 6);
      const meter = route.profile === 'kart' ? Number(Boolean(state.item)) : route.profile === 'drift' ? state.drift :
        route.profile === 'water' ? clamp(car.s / route.length, 0, 1) : car.energy;
      box(ctx, accent, 18, 45, 192 * meter, 6);
      if (route.profile === 'kart' && state.item) label(ctx, state.item + ' · Shift', 18, 79, 14, accent);
      drawMinimap(ctx, state, colors, accent);
      if (route.gates && route.gates[state.gate]) {
        const gate = route.gates[state.gate];
        const remaining = Math.max(0, gate.s - car.s);
        label(ctx, 'Buoy ' + (state.gate + 1) + ' · ' + Math.round(remaining) + ' m', 18, 76, 14, accent);
        label(ctx, regatta ? 'Race position ' + place + '/' + (rivals.length + 1) :
          'Gold target ' + route.goalTime.toFixed(1) + ' s', 18, 93, 12, ink);
        if (remaining < 35) {
          const closing = car.vx * gate.sin + car.vz * gate.cos;
          const seconds = closing > 7 ? clamp(-gateDistance(gate, car.x, car.z) / closing, 0, .7) : 0;
          const projected = gateLateral(gate, car.x + car.vx * seconds, car.z + car.vz * seconds);
          const lane = Math.abs(gate.lane - projected) < gate.halfWidth ? 'On line' :
            gate.lane < projected ? 'Aim left' : 'Aim right';
          label(ctx, lane, 18, 110, 12, lane === 'On line' ? accent : '#f3cc9c');
        }
      }
      if (regatta && state.time > 0 && state.time < state.startDelay) {
        label(ctx, Math.ceil(state.startDelay - state.time), W / 2, 157, 54, ink, 'center');
      } else if (regatta && state.time >= state.startDelay && state.time < state.startDelay + .6) {
        label(ctx, 'GO', W / 2, 155, 42, accent, 'center');
      } else if (regatta && state.finishTime !== undefined && !state.result) {
        label(ctx, 'Checking corrected times', W / 2, 157, 22, accent, 'center');
      }
      if (!route.profile) {
        const track = sample(route, car.s);
        const charge = track.zone === 'charge';
        const onStrip = inRechargeStrip(track, car.lane);
        label(ctx, charge ? onStrip ? 'Fast recharge · Hold this line' : 'Recharge · Move onto a teal strip' :
          lap === 1 && route.rule !== 'practice' ? 'Turbo unlocks on lap 2' : 'Turbo ready · Left Shift', 18, 76, 14, accent);
        const ahead = Math.min(...rivals.filter(rival => rival.s > car.s).map(rival => rival.s - car.s));
        if (Number.isFinite(ahead) && state.time > state.startDelay + .8) {
          label(ctx, 'Next rival ' + Math.round(ahead) + ' m ahead', 18, 93, 12, ink);
        }
        if (state.time > 0 && state.time < state.startDelay) {
          label(ctx, Math.ceil(state.startDelay - state.time), W / 2, 157, 54, ink, 'center');
          label(ctx, 'Press throttle as GO appears for a launch burst', W / 2, 183, 13, ink, 'center');
          if (car.chassis) label(ctx, car.chassis.name, W / 2, 204, 14, accent, 'center');
        } else if (state.launchUntil > state.time) label(ctx, 'TIMED LAUNCH', W / 2, 155, 23, accent, 'center');
        else if (state.startDelay && state.time >= state.startDelay && state.time < state.startDelay + .6) label(ctx, 'GO', W / 2, 155, 42, accent, 'center');
        else if (state.noticeUntil > state.time) {
          label(ctx, 'Lap ' + state.lapTimes.length + ' · ' + state.lapTimes.at(-1).toFixed(2) + ' s'
            + (state.lapTimes.length === 1 ? ' · Turbo unlocked' : ''), W / 2, 95, 18, accent, 'center');
        }
        if (state.finishTime !== undefined) {
          label(ctx, state.lapTimes.map((time, i) => 'L' + (i + 1) + ' ' + time.toFixed(2) + ' s').join('   ·   '),
            W / 2, 247, 17, ink, 'center');
          label(ctx, 'Total ' + state.finishTime.toFixed(2) + ' s  ·  Fastest lap ' +
            Math.min(...state.lapTimes).toFixed(2) + ' s', W / 2, 274, 16, accent, 'center');
        }
        if (state.sectorUntil > state.time && state.noticeUntil <= state.time) {
          label(ctx, 'Sector ' + ((state.sector - 1) % 3 + 1) + ' · ' + state.sectorTime.toFixed(2) + ' s',
            W / 2, 94, 16, accent, 'center');
        }
        if (state.draftUntil > state.time) label(ctx, 'SLIPSTREAM PASS', W / 2, 120, 17, accent, 'center');
        else if (state.draft > .05) {
          label(ctx, state.draft >= .62 ? 'Pull out to pass' : 'Slipstream', 18, 103, 13, ink);
          box(ctx, accent, 18, 110, state.draft * 100, 3);
        }
        if (car.energy < .30 && !state.result && !charge) {
          const lapProgress = wrap(car.s, route.length);
          const nextStrip = Math.min(...route.recharge.map(strip => wrap(strip.start * route.stride - lapProgress, route.length)));
          label(ctx, 'Low energy · Recharge in ' + Math.ceil(nextStrip) + ' m', W / 2, 139, 14, '#ffbaa0', 'center');
        }
      } else if (route.gates && state.noticeUntil > state.time) {
        label(ctx, state.lastGateCleared ? 'Gate cleared · Streak ' + state.streak :
          route.rule === 'practice' ? 'Gate missed' : 'Gate missed · +3 s',
          W / 2, 95, 18, state.lastGateCleared ? accent : '#ffbaa0', 'center');
      }
      if (route.gates && state.landingUntil > state.time) label(ctx, state.landing, W / 2, 121, 15, accent, 'center');
      else if (route.gates && car.airborne) {
        const height = Math.max(0, car.y - waterHeight(route, car.x, car.z, state.time));
        const flight = height.toFixed(1) + ' m' + (car.heave < -4 ? ' · Hold carve to brace' : ' · Airborne');
        label(ctx, flight, W / 2, 121, 15, accent, 'center');
      }
      if (route.gates && state.finishTime !== undefined) {
        label(ctx, 'Clean landings ' + state.cleanLandings + '  ·  Gate penalties +' + state.penalty + ' s',
          W / 2, 251, 17, ink, 'center');
        label(ctx, 'Longest gate streak ' + state.bestStreak + '  ·  Highest jump ' + state.highestJump.toFixed(1) + ' m',
          W / 2, 277, 15, accent, 'center');
      }
      if (Number.isFinite(state.bestTime)) label(ctx, 'Best ' + state.bestTime.toFixed(2) + ' s', W - 17, 138, 13, ink, 'right');
      if (!state.result) {
        const elapsed = Math.max(0, state.time - state.startDelay);
        label(ctx, elapsed.toFixed(1) + ' s' + (state.penalty ? ' · +' + state.penalty + ' s' : ''), 18,
          132, 12, ink);
      }
      if (state.ghost) label(ctx, (state.ghostHidden ? 'Show' : 'Hide') + ' ghost · G', W - 17, 155, 12, accent, 'right');
      if (!state.ghostHidden) {
        const ghost = replayWake(state);
        if (ghost && Math.abs(ghost.s - car.s) > 2) label(ctx, 'Ghost ' + Math.round(Math.abs(ghost.s - car.s)) +
          ' m ' + (ghost.s > car.s ? 'ahead' : 'behind'), W - 17, 170, 12, ink, 'right');
      }
      const timedRecovery = route.rule !== 'practice' && (!route.profile || route.gates);
      if (state.recoverUntil > state.time) label(ctx, timedRecovery ? 'Course reset · +3 s' : 'Course reset',
        W / 2, 135, 15, accent, 'center');
      else if (state.wrongWay > .45) label(ctx, 'Wrong way · R recover', W / 2, 135, 15, '#ffbaa0', 'center');
      const splitIndex = state.splits.length - 1;
      if (state.noticeUntil > state.time && splitIndex >= 0 && Number.isFinite(state.lastDelta)) {
        const delta = state.lastDelta;
        label(ctx, (delta > 0 ? '+' : '') + delta.toFixed(2) + ' s vs best', W / 2, 74, 14,
          delta > 0 ? '#ffbaa0' : accent, 'center');
      }
      if (state.cup) {
        const points = state.cup.scores.reduce((sum, score) => sum + score, 0);
        if (!state.result) label(ctx, 'Cup ' + (state.cup.round + 1) + '/3 · ' + points + ' pts', 18, 143, 13, ink);
        else label(ctx, 'Cup scores  ' + state.cup.scores.join(' / ') + '  ·  ' + points + ' pts total',
          W / 2, 302, 14, ink, 'center');
      }
    } else {
      const clock = state.freeRide ? 'FREE RIDE' : Math.max(0, Math.ceil(state.clock)) + ' s';
      label(ctx, theme.name.toUpperCase() + '  ·  ' + clock, 18, 31, 15, ink);
      box(ctx, colors.line || '#37415b', 18, 45, 192, 6);
      box(ctx, accent, 18, 45, 192 * clamp(car.s / route.length, 0, 1), 6);
      label(ctx, 'Contacts ' + state.damage, W - 16, 32, 15, ink, 'right');
      if (!state.freeRide && state.checkpointFlash > state.time) {
        label(ctx, 'CHECKPOINT  +12 s', W / 2, 87, 17, accent, 'center');
      }
    }
    if (car.hit > .58) label(ctx, 'CONTACT', W / 2, 87, 18, '#ffbaa0', 'center');
    box(ctx, colors.ground || '#101827e8', 276, H - 34, 88, 28);
    label(ctx, Math.round(car.speed * 3.6) + ' km/h', W / 2, H - 15, 15, accent, 'center');
    if (state.showRacePanel) drawRacePanel(ctx, state, colors, accent);
  }

  for (const [id, title, hover, description, profile] of [
    ['cinder-span', 'Cinder Span', true, 'Three laps against seven hover craft. Turbo unlocks on lap two and spends energy. Orange pads boost and teal strips restore energy.'],
    ['lantern-pass', 'Lantern Pass Rally', false, 'A timed drive through four regions. Pass traffic and reach each checkpoint before time runs out.'],
    ['orchard-dash', 'Orchard Dash', true, 'A two-lap kart race. Purple strips grant a speed burst or a pulse that slows nearby rivals ahead.', 'kart'],
    ['afterburn-mile', 'Afterburn Mile', true, 'A fast road circuit. Hold drift into a corner and release with enough charge for an exit burst.', 'drift'],
    ['tidewire', 'Tidewire', true, 'Three bays with different swell and buoy lines. Carve to tighten a turn or settle a landing. Missed gates add three seconds.', 'water'],
  ]) {
    register({
      id, title, group: 'Racing', description, generatedCourse: true, cameraControl: true,
      courseRecords: id === 'cinder-span' || id === 'tidewire',
      rules: id === 'cinder-span' ? { standard: 'Standard', expert: 'Expert rivals', practice: 'Practice',
        reverse: 'Reverse', trial: 'Time trial', sprint: 'Needle · Sprint chassis',
        endurance: 'Breakwater · Endurance chassis', cup: 'Three-circuit cup' } :
        id === 'tidewire' ? { standard: 'Standard', rough: 'High swell', practice: 'Practice',
        reverse: 'Reverse', marathon: 'Two laps', precision: 'Precision gates',
        regatta: 'Regatta · Four riders', cup: 'Three-bay cup' } : undefined,
      controls: profile ? '↑ / W or left mouse accelerate · ← → / A D or mouse steer · Space / ↓ / S or middle mouse brake · C camera' +
        (profile === 'kart' ? ' · Left Shift or right mouse uses pickup · R recover' : profile === 'drift' ? ' · Left Shift or right mouse drift · R recover' :
          ' · Left Shift or right mouse carve · G ghost · R recover · M music · H gates') : hover
        ? '↑ / W or left mouse accelerates · ← → / A D or mouse steers · Left Shift or right mouse boosts · Space / ↓ / S or middle mouse brakes · C camera · M music · G ghost · R recover · H standings'
        : '↑ / W or left mouse accelerates · ← → / A D or mouse steers · Space / ↓ / S or right mouse brakes · F free ride · C camera',
      start(seed, rule = 'standard') {
        const activeRules = ['practice', 'reverse', 'cup', ...(id === 'cinder-span' ?
          ['expert', 'trial', ...Object.keys(hoverClasses)] : ['rough', 'marathon', 'precision', 'regatta'])];
        const nextRule = (id === 'tidewire' || id === 'cinder-span') && activeRules.includes(rule) ? rule : 'standard';
        const route = generate(hover, seed, profile, nextRule);
        if (route.rule === 'rough') route.swell *= 1.5;
        if (route.rule === 'cup' && route.gates) route.swell *= 1 + route.circuit * .14;
        const rivals = profile === 'water' || ['practice', 'trial'].includes(route.rule) ? [] : hover
          ? ['#f6af85', '#a3abff', '#f39db7', '#f6d98d', '#b7de92', '#8fcef4', '#ec9389'].map((color, i) => ({
            ...place(route, 17 - i * 5, i % 2 ? 3.5 : -3.5), color,
            name: ['Glint', 'Lattice', 'Rook', 'Oriel', 'Mantis', 'Flint', 'Kite'][i], targetLane: i % 2 ? 2.9 : -2.9,
            limit: (profile === 'kart' ? 69 : route.rule === 'expert' ? 90 : route.rule === 'cup' ? 82 + route.circuit * 3 : 80) + i * 2.75,
          }))
          : Array.from({ length: 14 }, (_, i) => {
            const lane = i % 4 === 2 ? -4.7 : 4.7;
            return { ...place(route, 125 + 125 * i, lane), color: i % 3 ? '#e3a585' : '#99b8d0', limit: 27 + i % 4 * 4 };
          });
        const car = place(route, 0, 0);
        if (id === 'cinder-span') car.chassis = hoverClasses[nextRule];
        if (route.gates) Object.assign(car, { y: waterHeight(route, car.x, car.z, 0), heave: 0, lean: 0, airborne: false });
        if (nextRule === 'regatta') {
          ['Reef', 'Skiff', 'Petrel'].forEach((name, i) => {
            const line = [-4.5, 4.5, 2][i];
            const craft = { ...place(route, i === 2 ? -7 : 0, line), name, line, limit: 66 + i * 6,
              color: ['#f6af85', '#b0baff', '#f6d98d'][i], heave: 0, lean: 0, airborne: false, gate: 0, penalty: 0 };
            craft.y = waterHeight(route, craft.x, craft.z, 0);
            craft.water = { cleanLandings: 0, planingUntil: 0 };
            rivals.push(craft);
          });
        }
        const chase = { yaw: car.yaw, pitch: .28, roll: 0, zoom: .94 };
        if (hover) updateChase(route, car, chase, false);
        return { route, car, chase, rivals, cockpit: false, damage: 0, drift: 0, item: '', gate: 0, clearedGates: 0, penalty: 0,
          clock: 15, checkpoint: 0, checkpointFlash: 0, freeRide: false, lapTimes: [], splits: [],
          startDelay: id === 'cinder-span' && route.rule !== 'practice' || nextRule === 'regatta' ? 2.6 : 0, noticeUntil: 0, streak: 0, splashUntil: 0,
          landingUntil: 0, landing: '', cleanLandings: 0, bestStreak: 0, highestJump: 0, planingUntil: 0,
          launchUntil: 0, launchArmed: false, throttleWasDown: false,
          draft: 0, draftUntil: 0, inWake: false, wake: [], ghostHidden: false, particles: [],
          recoverUntil: 0, recoveries: 0, wrongWay: 0, sector: 0, sectorStart: 0, sectorTime: 0, sectorUntil: 0,
          gateOutcomes: [], audioCue: '', showRacePanel: false };
      },
      update, draw, scene: { buildWorld, buildVehicles, buildEffects, view, atmosphere, minimapView, light: courseLight,
        atlas: id === 'cinder-span' || id === 'tidewire' ? ({ route }) => {
          const gates = route.gates?.slice(0, route.gatesPerLap);
          const markers = gates ? gates.map((gate, index) => ({ ...offset(sample(route, gate.s), gate.lane),
            name: 'Buoy gate ' + (index + 1), progress: gate.s / route.length })) :
            [0, .25, .5, .75].map((progress, index) => ({ ...sample(route, route.length * progress),
              progress, name: index ? 'Sector ' + (index + 1) : 'Start grid' }));
          return { points: route.samples, markers, gates, edges: gates ? undefined : [route.map.left, route.map.right],
            sample: progress => sample(route, route.length * progress) };
        } : undefined,
        sky: route => !route.profile || route.gates ?
          { water: Boolean(route.gates), daylight: !route.hover, variant: route.circuit ?? 0, angle: route.samples[0].yaw } : null },
    });
  }
})();
