'use strict';

(() => {
  const { W, H, STEP, register, clamp, axis, box, label, dot, line } = globalThis.AfterglowArcade;
  const { point, cuboid, camera, palettes, bearing, firstPersonLook, mapHeading } = globalThis.AfterglowGame3D;
  const roofs = [
    { x: 0, z: 10, y: 0, w: 13, d: 23 },
    { x: 1, z: 34, y: 1.25, w: 12, d: 20 },
    { x: -1, z: 59, y: .45, w: 14, d: 23 },
    { x: 1, z: 87, y: 1.75, w: 13, d: 22 },
    { x: 8.4, z: 46, y: .7, w: 4.8, d: 16 },
    { x: -1, z: 116, y: 2.4, w: 13, d: 24 },
    { x: 1, z: 145, y: 3, w: 13, d: 22 },
    { x: -1, z: 173, y: 2.15, w: 15, d: 22 },
    { x: 17.25, z: 173, y: 2.15, w: 21.5, d: 8 },
    { x: 36, z: 173, y: 4.2, w: 16, d: 22 },
    { x: 36, z: 203, y: 5.5, w: 14, d: 26 },
  ];
  const scaffolds = [
    { x: -3.25, z: 72.3, y: -1.25, w: 4.4, d: 4.9 },
    { x: -3.25, z: 74.9, y: .1, w: 4.4, d: 2.1 },
    { x: 4.6, z: 158.8, y: 1.15, w: 3.8, d: 7.4 },
    { x: 3.7, z: 129.7, y: 1.2, w: 3.2, d: 5.1 },
    { x: 3.7, z: 133.05, y: 2.08, w: 3.2, d: 1.9 },
    { x: 31.2, z: 184.5, y: 3.5, w: 2.7, d: 3.2 },
    { x: 31.2, z: 187.25, y: 4.15, w: 2.7, d: 2.6 },
    { x: 31.2, z: 189.2, y: 4.7, w: 2.7, d: 1.9 },
  ];
  const obstacles = [
    { x: 0, z: 12, y: 0, w: 7.5, d: 1, h: .9, type: 'vault' },
    { x: 1, z: 37, y: 1.25, w: 4.8, d: 1.4, h: 1.05, type: 'vault' },
    { x: -1, z: 59, y: 1.33, w: 7.3, d: 3, h: 1.1, type: 'slide' },
    { x: 0, z: 119, y: 2.4, w: 6.2, d: 1, h: .95, type: 'vault' },
    { x: 36, z: 178, y: 5.08, w: 7.6, d: 3.5, h: 1.05, type: 'slide' },
  ];
  const checkpoints = [
    { x: 0, y: 0, z: 2 }, { x: 1, y: 1.25, z: 29 }, { x: -1, y: .45, z: 53 },
    { x: 1, y: 1.75, z: 93 }, { x: -1, y: 2.4, z: 113 },
    { x: 1, y: 3, z: 143 }, { x: -1, y: 2.15, z: 170 },
    { x: 36, y: 4.2, z: 172 },
  ];
  const checkpointRoofs = [0, 1, 2, 3, 5, 6, 7, 9];
  const finish = { x: 36, y: 5.5, z: 210 };
  const reverseCheckpoints = [
    { x: 36, y: 5.5, z: 210 }, { x: 36, y: 4.2, z: 175, yaw: -Math.PI / 2 },
    { x: 1, y: 2.15, z: 173 }, { x: 1, y: 3, z: 149 },
    { x: -1, y: 2.4, z: 120 }, { x: 1, y: 1.75, z: 91 },
    { x: -1, y: .45, z: 63 }, { x: 1, y: 1.25, z: 38 },
  ];
  const reverseRoofs = [10, 9, 7, 6, 5, 3, 2, 1];
  const reverseFinish = { x: 0, y: 0, z: 3 };
  const bridgeEntry = point(8, 2.15, 173);
  const zipStart = point(4.6, 7.1, 150);
  const zipEnd = point(-3.7, 4.45, 173.8);
  const zipDuration = 1.35;
  const seals = [point(-4.1, 1.25, 38), point(4.8, 2.4, 120), point(-4.8, 3, 150), point(40.8, 5.5, 202)];
  const sealNames = ['Service roof', 'Freight roof', 'Terrace', 'Terminal'];
  const runWalls = [{ x: 10.6, z: 47, y: .7, w: .3, d: 12, h: 2.9, side: -1 },
    { x: -5.5, z: 146, y: 3, w: .3, d: 13, h: 3.1, side: 1 }];
  function courseGeometry(roofs, scaffolds, obstacles, runWalls, mapEnd) {
    const platforms = [...roofs, ...scaffolds];
    const floors = [...platforms, ...obstacles.filter(o => o.type === 'vault').map(o => ({ ...o, y: o.y + o.h }))]
      .sort((a, b) => b.y - a.y);
    return { roofs, scaffolds, platforms, floors, obstacles, runWalls, mapEnd,
      ducts: obstacles.filter(o => o.type === 'slide'), solids: [...obstacles, ...runWalls] };
  }
  const city = courseGeometry(roofs, scaffolds, obstacles, runWalls, 216);
  const canal = courseGeometry([
    { x: -12, z: 10, y: 0, w: 11, d: 24 },
    { x: -12, z: 35, y: 1.35, w: 12, d: 18 },
    { x: 4, z: 40, y: 1.35, w: 20, d: 7 },
    { x: 21.5, z: 40, y: 3.25, w: 15, d: 15 },
    { x: 21, z: 61, y: 2.5, w: 13, d: 17 },
    { x: 20, z: 82, y: 3.5, w: 14, d: 17 },
    { x: 20, z: 104, y: 2.65, w: 16, d: 18 },
    { x: 4, z: 107, y: 2.65, w: 16, d: 8 },
    { x: -10, z: 108, y: 4.45, w: 12, d: 18 },
    { x: -10, z: 132, y: 5.1, w: 13, d: 23 },
  ], [{ x: 24.1, z: 72, y: 1.5, w: 2.9, d: 6.4 }], [
    { x: -12, z: 12, y: 0, w: 6.6, d: 1, h: .9, type: 'vault' },
    { x: 21, z: 62, y: 3.38, w: 7, d: 3.15, h: .95, type: 'slide' },
    { x: 20, z: 84, y: 3.5, w: 6.1, d: 1.3, h: 1.1, type: 'vault' },
  ], [{ x: 26.74, z: 82, y: 3.5, w: .3, d: 13, h: 3.25, side: -1 }], 145);
  const canalStations = [
    { x: -12, y: 0, z: 2 }, { x: -12, y: 1.35, z: 31 },
    { x: 21, y: 3.25, z: 39 }, { x: 21, y: 2.5, z: 56 },
    { x: 20, y: 3.5, z: 77 }, { x: 20, y: 2.65, z: 101 },
    { x: -10, y: 4.45, z: 106 },
  ];
  const canalFinish = { x: -10, y: 5.1, z: 140 };
  const canalStationRoofs = [0, 1, 3, 4, 5, 6, 8];
  const canalLine = [canalStations[0], { x: -12, z: 40 }, { x: 21, z: 40 },
    { x: 20, z: 107 }, { x: -10, z: 107 }, canalFinish];
  let canalLength = 0;
  const canalSegments = canalLine.slice(1).map((end, i) => {
    const start = canalLine[i], dx = end.x - start.x, dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    const segment = { start, dx, dz, length, before: canalLength };
    canalLength += length;
    return segment;
  });
  const canalCues = [
    { start: 15, end: 22, text: 'Jump across to the pump roof' },
    { start: 35, end: 43, maxX: -6, text: 'Turn right onto the aqueduct' },
    { start: 37, end: 44, minX: 9, maxX: 14.8, text: 'Hold Space to climb the aqueduct ledge' },
    { start: 39, end: 43.8, minX: 18, text: 'Turn left toward the north roofs' },
    { start: 57, end: 60, text: 'C or left click · Slide under the vent' },
    { start: 66, end: 69.5, text: 'Jump up to the glasshouse roof' },
    { start: 87, end: 90.5, text: 'Sprint-jump to the second aqueduct' },
    { start: 105, end: 112, minX: 12, text: 'Turn left to cross to the lockhouse' },
    { start: 103, end: 111, minX: -4.5, maxX: 1.5, text: 'Hold Space to climb the lockhouse ledge' },
    { start: 113, end: 117, maxX: -4.5, text: 'Turn north and jump toward the delivery gate' },
  ];
  const ghostStride = 12;
  const ghostLimit = 600;
  const practiceStarts = { practice: 0, 'practice-mid': 1, 'practice-finish': 2, 'practice-exchange': 3,
    'practice-terrace': 5, 'practice-terminal': 6, 'drill-service': 1, 'drill-skybridge': 6,
    'practice-canal-east': 1, 'practice-canal-west': 5, 'drill-canal-east': 1, 'drill-canal-west': 5, 'drill-night-service': 1,
    'drill-return-duct': 0 };
  const practiceTargets = { 'drill-service': 2, 'drill-skybridge': 7, 'drill-canal-east': 2, 'drill-canal-west': 6,
    'drill-night-service': 2, 'drill-return-duct': 1 };
  const medals = [[24, 'Gold'], [30, 'Silver'], [38, 'Bronze']];
  const canalMedals = [[18, 'Gold'], [22, 'Silver'], [28, 'Bronze']];
  const cues = [
    { start: 7, end: 11, text: 'Space · Vault the service barrier' },
    { start: 15, end: 21.5, text: 'Shift + Space · Clear the gap' },
    { start: 38, end: 43, right: true, text: 'Side roof · Sprint-jump along the lit wall' },
    { start: 49, end: 57, text: 'C · Slide under the duct' },
    { start: 64, end: 70.5, text: 'Sprint-jump to the exchange · Lower scaffold on the left' },
    { start: 93, end: 98, text: 'Sprint-jump to the freight roofs' },
    { start: 115, end: 118, text: 'Space · Vault the freight barrier' },
    { start: 123, end: 128, text: 'Sprint-jump to the terrace · Service ledges on the right' },
    { start: 140, end: 151, left: true, text: 'Sprint-jump alongside the illuminated wall' },
    { start: 151, end: 156, text: 'Sprint-jump · Lower service bridge to the right' },
    { start: 166, end: 177, maxX: 8, text: 'Turn right at the lit skybridge' },
    { start: 169, end: 177, minX: 22, maxX: 29, text: 'Hold Space at the ledge to climb' },
    { start: 173, end: 176, minX: 29, text: 'Turn left · C to slide under the duct' },
    { start: 181, end: 184, minX: 29, maxX: 33, text: 'Use the lower catwalk on this side' },
    { start: 181, end: 184, minX: 33, text: 'Sprint-jump to the terminal roof' },
  ];
  const returnCues = [
    { start: 190, end: 198, text: 'Sprint-jump toward the lower terminal roof' },
    { start: 180, end: 184, text: 'C · Slide under the duct before turning' },
    { start: 171, end: 176, minX: 28, text: 'Turn right to drop onto the skybridge' },
    { start: 170, end: 177, minX: -1, maxX: 5, text: 'Turn left to head back toward the terrace' },
    { start: 162, end: 166, text: 'Sprint-jump up to the terrace' },
    { start: 134, end: 140, text: 'Sprint-jump down to freight' },
    { start: 22, end: 27, text: 'Sprint-jump toward the dispatch gate' },
  ];
  const contains = (rect, x, z, margin = 0) =>
    Math.abs(x - rect.x) < rect.w / 2 + margin && Math.abs(z - rect.z) < rect.d / 2 + margin;
  const reachableLedge = (geometry, p, x, z) => geometry.platforms.find(ledge =>
    ledge.y - p.y > .68 && ledge.y - p.y <= 2.55 && !contains(ledge, p.x, p.z) && contains(ledge, x, z));

  function runner(station, yaw = 0) {
    return { ...station, yaw, pitch: 0, vx: 0, vy: 0, vz: 0, eye: 1.65, gait: 0,
      grounded: true, coyote: 0, queued: 0, slideUntil: 0, mantleAt: 0, wallUntil: 0, usedWall: false,
      rollQueued: 0, landingAt: 0, landingDip: 0, vaultAt: 0, airPeak: station.y, tuckUntil: 0, tucked: false };
  }

  function checkpoint(s, fell) {
    const station = s.route.stations[s.checkpoint];
    const bridgeTurn = !s.canal && !s.reverse && s.checkpoint === 6;
    const yaw = bridgeTurn ? Math.atan2(bridgeEntry.x - station.x, bridgeEntry.z - station.z) :
      station.yaw ?? (s.reverse ? Math.PI : 0);
    s.car = runner(station, yaw);
    s.chain = 0;
    s.chainUntil = 0;
    if (fell) s.deaths++;
    else s.restores++;
    const integrity = s.integrity;
    damageParcel(s, fell ? 30 : 12);
    s.notice = 'Restored · ' + s.route.stationNames[s.checkpoint] +
      (s.fragile && s.integrity < integrity ? ' · Parcel −' + (integrity - s.integrity) + '%' : '');
    s.noticeUntil = s.time + 1.6;
  }

  function damageParcel(s, loss) {
    if (!s.fragile) return;
    s.integrity = Math.max(0, s.integrity - loss);
    s.parcelAlertUntil = s.time + .85;
    if (!s.integrity) s.result = 'Parcel damaged · Retry the delivery';
  }

  function technique(s, stat, name) {
    s[stat]++;
    s.chain = s.time <= s.chainUntil ? s.chain + 1 : 1;
    s.chainUntil = s.time + 3.4;
    s.bestChain = Math.max(s.bestChain, s.chain);
    s.lastTechnique = name;
    s.techniqueUntil = s.time + .85;
    s.feedbackCue = stat === 'rolls' ? 'roll' : 'vault';
  }

  function needsTuck(p, obstacles) {
    if (p.grounded || p.tucked || Math.hypot(p.vx, p.vz) < 3) return false;
    for (let t = .06; t <= .19; t += .06) {
      const feet = p.y + p.vy * t - 12 * t * t;
      const x = p.x + p.vx * t, z = p.z + p.vz * t;
      if (obstacles.some(o => o.type === 'vault' && feet >= o.y && feet < o.y + o.h &&
          feet + .56 >= o.y + o.h && contains(o, x, z, .25))) return true;
    }
    return false;
  }

  function update(s, keys, actions, aim) {
    const p = s.car;
    const { roofs, ducts, runWalls, obstacles, platforms, solids, floors } = s.route.geometry;
    if (actions.includes('ghost')) s.ghostHidden = !s.ghostHidden;
    if (actions.includes('map')) s.showMap = !s.showMap;
    if (actions.includes('splits')) s.showSplits = !s.showSplits;
    if (actions.includes('comfort')) s.steadyCamera = !s.steadyCamera;
    if (actions.includes('lamp') && s.night) s.lamp = !s.lamp;
    const sample = Math.floor(s.time / (STEP * ghostStride) + .0001);
    if ((!s.practice || s.drill) && sample === s.trail.length && sample < ghostLimit) {
      s.trail.push([p.x, p.y, p.z].map(n => Math.round(n * 100) / 100));
    }
    firstPersonLook(p, keys, aim);
    if (actions.includes('reload')) { checkpoint(s, false); return; }
    const gate = s.route.finish;
    if ((s.reverse ? p.z <= gate.z : p.z >= gate.z) && Math.abs(p.x - gate.x) < 2.2 &&
        p.grounded && contains(s.reverse ? roofs[0] : roofs.at(-1), p.x, p.z)) {
      if (!s.inspection || s.sealMask === (1 << seals.length) - 1) {
        s.delivered = true;
        s.feedbackCue = 'finish';
        s.cleanFinish = !s.deaths && !s.restores && !s.practice;
        s.medal = s.cleanFinish && !s.inspection && (!s.fragile || s.integrity >= 85) ?
          (s.canal ? canalMedals : medals).find(([limit]) => s.time <= limit + (s.reverse ? 3 : 0))?.[1] : undefined;
        s.result = (s.practice ? 'Practice complete' : 'Delivered') + ' · ' + s.time.toFixed(2) + ' s';
        return;
      }
      s.notice = 'Missing · ' + sealNames.find((_, index) => !(s.sealMask & (1 << index)));
      s.noticeUntil = s.time + .3;
    }
    if (p.y < -8 || p.x < -28 || p.x > 57) { checkpoint(s, true); return; }
    if (p.zipAt) {
      const t = clamp((s.time - p.zipAt) / zipDuration, 0, 1);
      const mount = Math.min(1, (s.time - p.zipAt) / .17);
      const blend = mount * mount * (3 - 2 * mount);
      const speedX = (zipEnd.x - zipStart.x) / zipDuration, speedZ = (zipEnd.z - zipStart.z) / zipDuration;
      p.x = p.zipFrom.x + (zipStart.x + (zipEnd.x - zipStart.x) * t - p.zipFrom.x) * blend;
      p.z = p.zipFrom.z + (zipStart.z + (zipEnd.z - zipStart.z) * t - p.zipFrom.z) * blend;
      p.y = p.zipFrom.y + (zipStart.y + (zipEnd.y - zipStart.y) * t - 1.92 - p.zipFrom.y) * blend;
      p.airPeak = p.y;
      if (t === 1 || actions.includes('interact')) {
        p.zipAt = 0;
        p.zipFrom = null;
        p.vx = speedX * .65;
        p.vz = speedZ * .65;
        p.vy = -1;
      }
      return;
    }
    if (!s.reverse && !s.canal && actions.includes('interact') && p.grounded && Math.abs(p.y - 3) < .12 &&
        Math.hypot(p.x - zipStart.x, p.z - zipStart.z) < 1.65) {
      p.zipAt = s.time;
      p.zipFrom = point(p.x, p.y, p.z);
      p.grounded = false;
      p.queued = p.coyote = 0;
      technique(s, 'zipRides', 'Zipline');
      return;
    }
    if (p.climb) {
      const { from, to, start } = p.climb;
      const progress = clamp((s.time - start) / .37, 0, 1);
      const lift = Math.min(1, progress * 1.45), across = Math.max(0, (progress - .65) / .35);
      p.y = from.y + (to.y - from.y) * lift;
      p.x = from.x + (to.x - from.x) * across;
      p.z = from.z + (to.z - from.z) * across;
      if (progress >= 1) { p.climb = null; p.grounded = true; p.airPeak = p.y; }
      return;
    }

    const forward = clamp(axis(keys, 'down', 'up') + (aim?.forward ?? 0), -1, 1);
    const side = clamp(axis(keys, 'strafeLeft', 'strafeRight') + (aim?.side ?? 0), -1, 1);
    const stride = Math.max(1, Math.hypot(forward, side));
    const speed = Math.hypot(p.vx, p.vz);
    const duct = ducts.find(o => contains(o, p.x, p.z, .18) && p.y < o.y);
    const underneath = duct && p.y + 1.68 > duct.y;
    const crouch = keys.has('skill') || underneath;
    if (actions.includes('skill') && p.grounded && speed > 7) {
      p.slideUntil = s.time + .72;
      technique(s, 'slides', 'Slide');
    }
    if (actions.includes('skill') && !p.grounded) p.rollQueued = s.time + .22;
    if (actions.includes('action') && !crouch) p.slideUntil = 0;
    const slide = p.slideUntil > s.time;
    const height = slide || crouch ? .79 : 1.68;
    const targetSpeed = slide ? Math.max(8, speed - .12) : crouch ? 4 :
      keys.has('sprint') && forward > .1 ? 13.4 : 8.2;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const blend = slide ? .039 : p.grounded ? .17 : .055;
    p.vx += ((forward * sin + side * cos) * targetSpeed / stride - p.vx) * blend;
    p.vz += ((forward * cos - side * sin) * targetSpeed / stride - p.vz) * blend;
    if (actions.includes('action')) p.queued = s.time + .14;
    if (p.grounded) p.coyote = s.time + .11;
    const alongside = keys.has('sprint') && Math.abs(p.vz) > 7 && runWalls.find(wall =>
      (p.x - wall.x) * wall.side >= 0 && Math.abs(p.x - wall.x) < .95 &&
      Math.abs(p.z - wall.z) < wall.d / 2 && p.y > wall.y + .28 && p.y < wall.y + wall.h - .35);
    if (!p.grounded && !p.usedWall && alongside) {
      p.wallUntil = s.time + .72;
      p.wall = alongside;
      p.wallDirection = Math.sign(p.vz);
      p.usedWall = true;
      technique(s, 'wallRuns', 'Wall run');
    }
    if (p.wallUntil > s.time) {
      const wall = p.wall;
      if (!keys.has('sprint') || p.vz * p.wallDirection < 3 || Math.abs(p.z - wall.z) > wall.d / 2 ||
          (p.x - wall.x) * wall.side < 0 || Math.abs(p.x - wall.x) > 1.15) p.wallUntil = 0;
    }
    if (p.wallUntil > s.time) {
      p.vy = Math.max(0, p.vy * .78);
      p.vx = p.wall.side * clamp(p.vx * p.wall.side, -.3, .7);
      if (p.queued > s.time) {
        p.vx = p.wall.side * 5.2;
        p.vy = 6.8;
        p.vz = p.wallDirection * Math.max(Math.abs(p.vz), 10.4);
        p.queued = p.wallUntil = p.coyote = 0;
      }
    }
    if (p.queued > s.time && p.coyote > s.time && !slide) {
      const vault = obstacles.find(o => o.type === 'vault' && contains(o, p.x + sin * 1.2, p.z + cos * 1.2, .45) &&
        Math.abs(p.y - o.y) < .24 && forward > .25);
      p.vy = vault ? 7.4 + clamp((speed - 7) * .13, 0, .65) : 9.2;
      if (vault) {
        const push = Math.max(0, 9 - speed);
        p.vx += sin * push;
        p.vz += cos * push;
        technique(s, 'vaults', 'Vault');
        p.vaultAt = s.time;
      }
      p.grounded = false;
      p.queued = p.coyote = 0;
    }
    const previousY = p.y;
    if (actions.includes('tuck')) p.tuckUntil = s.time + .17;
    p.tucked = !p.grounded && (keys.has('tuck') || s.time < p.tuckUntil);
    p.vy -= STEP * (p.wallUntil > s.time ? 3.5 : 24);
    p.y += p.vy * STEP;
    if (duct && p.vy > 0 && previousY + height <= duct.y && p.y + height > duct.y) {
      p.y = duct.y - height;
      p.vy = 0;
    }
    const nextX = p.x + p.vx * STEP, nextZ = p.z + p.vz * STEP;
    const reachX = p.x + sin * .75, reachZ = p.z + cos * .75;
    const climbTarget = keys.has('action') && forward > .2 && p.vy < 3.5 && reachableLedge(s.route.geometry, p, reachX, reachZ);
    if (climbTarget) {
      const { x, y, z, w, d } = climbTarget;
      const landingX = clamp(reachX, x - w / 2 + .44, x + w / 2 - .44);
      const landingZ = clamp(reachZ, z - d / 2 + .44, z + d / 2 - .44);
      p.climb = { from: point(p.x, p.y, p.z), to: point(landingX, y, landingZ), start: s.time };
      p.vx = p.vy = p.vz = p.queued = p.coyote = 0;
      p.grounded = false;
      technique(s, 'climbs', 'Climb');
      return;
    }
    const feet = p.grounded ? Math.max(previousY, p.y) : p.y;
    const ledge = platforms.find(roof => contains(roof, nextX, nextZ) && !contains(roof, p.x, p.z) && feet < roof.y);
    if (ledge && p.y + .98 >= ledge.y && p.vy < 1 && forward > .15 && !p.grounded) {
      p.y = ledge.y;
      p.vy = 0;
      p.mantleAt = s.time;
      technique(s, 'mantles', 'Mantle');
    } else if (ledge && p.y + 1.65 >= ledge.y) {
      p.vx *= .4;
      p.vz *= .4;
    }
    if (!ledge || p.y >= ledge.y || p.y + 1.65 < ledge.y) {
      const blockers = solids.filter(o => {
        const clearance = p.tucked && o.type === 'vault' ? .56 : 0;
        return Math.max(previousY, p.y) + clearance < o.y + o.h && p.y + height > o.y + .015;
      });
      const blockedX = blockers.some(o => contains(o, nextX, p.z, .25) && Math.abs(nextX - o.x) < Math.abs(p.x - o.x));
      if (!blockedX) p.x = nextX;
      else p.vx = 0;
      const blockedZ = blockers.some(o => contains(o, p.x, nextZ, .25) && Math.abs(nextZ - o.z) < Math.abs(p.z - o.z));
      if (!blockedZ) p.z = nextZ;
      else p.vz = 0;
      if ((blockedX || blockedZ) && speed > 10 && s.parcelAlertUntil <= s.time) damageParcel(s, 8);
    }
    p.grounded = false;
    p.airPeak = Math.max(p.airPeak, previousY, p.y);
    if (p.vy <= 0) {
      const floor = floors.find(r =>
        contains(r, p.x, p.z) && p.y <= r.y && (previousY >= r.y || p.mantleAt === s.time));
      if (floor) {
        if (p.vy < -10.2 && p.airPeak - floor.y >= 2.1) {
          const roll = p.rollQueued > s.time;
          const retention = roll ? .98 : clamp(.82 - (-p.vy - 10.2) * .031, .57, .82);
          p.vx *= retention;
          p.vz *= retention;
          p.landingAt = s.time;
          p.landingImpact = point(p.x, floor.y, p.z);
          p.landingDip = roll ? .095 : .17;
          p.rollQueued = 0;
          p.rolledLanding = roll;
          if (roll) technique(s, 'rolls', 'Soft roll');
          else {
            damageParcel(s, Math.round(clamp(12 + (-p.vy - 10.2) * 3, 12, 28)));
            s.feedbackCue = 'impact';
          }
        }
        p.y = floor.y;
        p.vy = 0;
        p.grounded = true;
        p.usedWall = false;
        p.airPeak = floor.y;
        p.tucked = false;
      }
    }
    p.eye += (height - .05 - p.eye) * .19;
    if (s.inspection) seals.forEach((seal, index) => {
      const bit = 1 << index;
      if ((s.sealMask & bit) || Math.abs(p.y - seal.y) > 1.5 || Math.hypot(p.x - seal.x, p.z - seal.z) > 1.35) return;
      s.sealMask |= bit;
      s.sealsCollected++;
      s.notice = 'Inspection seal · ' + s.sealsCollected + '/' + seals.length;
      s.noticeUntil = s.time + 1.5;
    });
    if (p.grounded) p.gait += Math.hypot(p.vx, p.vz) * STEP;
    const reached = s.route.stations.findLastIndex((station, i) => i > s.checkpoint &&
      (s.reverse ? p.z <= station.z : p.z > station.z) && p.y >= station.y - .08 &&
      contains(roofs[s.route.stationRoofs[i]], p.x, p.z));
    if (reached > s.checkpoint) {
      s.checkpoint = reached;
      s.splits.push(s.time);
      const best = s.bestSplits?.[reached - 1];
      const delta = s.time - best;
      s.notice = s.route.stationNames[reached] + ' · ' + reached + '/' + s.route.checkpointCount +
        (Number.isFinite(delta) ? ' · ' + (delta >= 0 ? '+' : '−') + Math.abs(delta).toFixed(2) + ' s' : '');
      s.noticeUntil = s.time + 1.25;
      s.feedbackCue = 'checkpoint';
      if (s.practiceTarget && reached >= s.practiceTarget) s.result = 'Drill complete · ' + s.time.toFixed(2) + ' s';
    }
  }

  function officeTower(face, x, base, z, w, h, d, variant) {
    const concrete = ['#a4a8a4', '#929eaa', '#91867a'][variant % 3];
    cuboid(face, x, base, z, w, h, d, concrete, '#606f78', 'concrete');
    const glass = ['#426272', '#4b697d', '#58636c'][variant % 3];
    const inset = .48;
    for (const side of [-1, 1]) {
      const wallX = x + side * (w / 2 + .035);
      const wallZ = z + side * (d / 2 + .035);
      face(glass, [point(wallX, base + 2.2, z - d / 2 + inset), point(wallX, base + h - .8, z - d / 2 + inset),
        point(wallX, base + h - .8, z + d / 2 - inset), point(wallX, base + 2.2, z + d / 2 - inset)], 'glass');
      face(glass, [point(x - w / 2 + inset, base + 2.2, wallZ), point(x + w / 2 - inset, base + 2.2, wallZ),
        point(x + w / 2 - inset, base + h - .8, wallZ), point(x - w / 2 + inset, base + h - .8, wallZ)], 'glass');
    }
    cuboid(face, x, base + h, z, w + .22, .19, d + .22, '#afb6b5', '#4b606b', 'concrete');
    cuboid(face, x - w * .18, base + h + .19, z, w * .28, .85 + variant % 3 * .38, d * .37,
      '#73838a', '#5c6e77', 'concrete');
  }

  function scaffoldMarkings(face, deck) {
    const y = deck.y + .018;
    for (const [x, z] of [[-1,-1], [1,-1], [1,1], [-1,1]]) {
      const edgeX = deck.x + x * (deck.w / 2 - .18);
      const edgeZ = deck.z + z * (deck.d / 2 - .18);
      face('#f7e6cd', [point(edgeX, y, edgeZ), point(edgeX - x * .58, y, edgeZ),
        point(edgeX, y, edgeZ - z * .61)]);
    }
  }

  function wallRunPanels(face, wall) {
    const { x, y, z, w, h, d, side } = wall;
    cuboid(face, x, y, z, w, h, d, '#607987', '#445b68', 'concrete');
    const front = x + side * (w / 2 + .022);
    for (const height of [.62, 1.72]) {
      const base = y + height;
      face(height > 1 ? '#8af1dc' : '#273b48', [point(front, base, z - d * .48), point(front, base + .13, z - d * .48),
        point(front, base + .13, z + d * .48), point(front, base, z + d * .48)]);
    }
    for (let offset = -d / 2 + .62; offset < d / 2 - .35; offset += 1.25) {
      const mark = z + offset, bottom = y + .84;
      face('#f7e6cd', [point(front, bottom, mark), point(front, bottom + .39, mark + .30),
        point(front, bottom + .39, mark + .44), point(front, bottom, mark + .14)]);
    }
  }

  function buildWorld(route, face) {
    if (route.canal) { buildCanal(route, face); return; }
    const { roofs, obstacles, floors, runWalls, scaffolds } = route.geometry;
    const block = (r, y, h, color, shade) => cuboid(face, r.x, y, r.z, r.w, h, r.d, color, shade, 'concrete');
    roofs.forEach((roof, i) => {
      const base = i === 8 ? roof.y - .72 : -26;
      block(roof, base, roof.y - base, i % 2 ? '#8b9ca8' : '#9cabb0', '#6c8290');
      for (const side of [-1, 1]) {
        const x = roof.x + side * (roof.w / 2 - .28);
        cuboid(face, x, roof.y + .014, roof.z, .19, .018, roof.d - .16, '#8af1dc');
        if (i !== 8) {
          const fascia = roof.x + side * (roof.w / 2 + .07);
          cuboid(face, fascia, roof.y - .59, roof.z, .15, .29, roof.d - .5, '#465a65', '#627684');
          for (let z = roof.z - roof.d * .34; z < roof.z + roof.d * .35; z += 4.5) {
            cuboid(face, fascia + side * .11, roof.y - .51, z, .075, .12, .68, '#8af1dc');
          }
        }
        for (let z = roof.z - roof.d / 2 + 2; i !== 8 && z < roof.z + roof.d / 2 - 1; z += 3) {
          cuboid(face, roof.x + side * roof.w / 2, -4.5, z, .055, 1.7, 1.4, '#475869', '#536b78');
        }
      }
      if (i !== 4 && i !== 8 && i < roofs.length - 1) for (let stripe = -3; stripe <= 3; stripe++) {
        cuboid(face, roof.x + stripe * 1.26, roof.y + .022, roof.z + roof.d / 2 - .62,
          .66, .017, .72, '#f7e6cd');
      }
      if (i !== 4 && i !== 7 && i !== 8 && i < roofs.length - 1) {
        const z = roof.z + roof.d / 2 - 2.5;
        for (const side of [-1, 1]) {
          const x = roof.x + side * 1.35, y = roof.y + .026;
          face('#8af1dc', [point(x - .42, y, z), point(x, y, z + .76), point(x + .42, y, z)]);
        }
      }
    });
    for (const o of obstacles) {
      block(o, o.y, o.h, '#d99870', '#f7e6cd');
      if (o.type === 'slide') for (const side of [-1, 1]) {
        const base = floors.find(floor => floor.y < o.y && contains(floor, o.x, o.z)).y;
        cuboid(face, o.x + side * o.w / 2, base, o.z, .2, o.y - base, o.d, '#53647a');
      }
    }
    for (const side of [-1, 1]) {
      cuboid(face, 17.25, 2.19, 173 + side * 3.65, 21.2, .22, .16, '#8af1dc');
      for (let x = 8; x < 28; x += 4) {
        cuboid(face, x, -5, 173 + side * 3.78, .27, 7.17, .27, '#53647a');
        face('#8af1dc', [point(x, 2.19, 173 + side * 1.7), point(x, 2.19, 173 + side * 2.5),
          point(x + 1.15, 2.19, 173 + side * 2.1)]);
      }
    }
    for (const [anchor, base] of [[zipStart, 3], [zipEnd, 2.15]]) {
      cuboid(face, anchor.x, base, anchor.z, .22, anchor.y - base, .22, '#53647a');
      cuboid(face, anchor.x, anchor.y - .2, anchor.z, .45, .24, .45, '#8af1dc');
    }
    face('#d5dadd', [zipStart, zipEnd, point(zipEnd.x, zipEnd.y - .06, zipEnd.z),
      point(zipStart.x, zipStart.y - .06, zipStart.z)]);
    face('#d5dadd', [zipStart, zipEnd, point(zipEnd.x + .065, zipEnd.y, zipEnd.z),
      point(zipStart.x + .065, zipStart.y, zipStart.z)]);
    for (let i = 0; i < 6; i++) {
      const z = 138 + i * 17;
      const x = i % 2 ? 53 : 65;
      const height = 31 + i % 3 * 5;
      officeTower(face, x, -26, z, 10, height, 12, i);
    }
    for (let row = 0; row < 14; row++) {
      cuboid(face, 21, -26.77, 80 + row * 9, .22, .025, 3.1, '#f7e6cd');
    }
    for (const side of [-1, 1]) cuboid(face, 21 + side * 1.9, -26.74, 148, .11, .05, 145, '#8298a6');
    for (const wall of runWalls) wallRunPanels(face, wall);
    for (const side of [-1, 1]) {
      cuboid(face, side * 8, 2.4, 115, 2.3, 1.4, 5.4, '#a5937f', '#53647a');
      cuboid(face, side * 8.3, 2.4, 121, 1.8, 1.65, 3.9, '#d99870', '#746676');
      cuboid(face, side * 8.3, 3, 142, 2.2, .62, 5.6, '#778ba0', '#53647a');
      for (const offset of [-1.7, 0, 1.7]) {
        cuboid(face, side * 8.3, 3.62, 142 + offset, .92, .49, .82, '#839c83', '#58796f');
      }
      cuboid(face, finish.x + side * 7.5, finish.y, 206, .24, 4.3, .24, '#53647a');
      cuboid(face, finish.x + side * 7.5, finish.y + 4.23, 206, 1.1, .14, .36, '#8af1dc');
    }
    for (const scaffold of scaffolds) {
      block(scaffold, scaffold.y - .28, .28, '#d99870', '#53647a');
      scaffoldMarkings(face, scaffold);
      for (const side of [-1, 1]) {
        cuboid(face, scaffold.x + side * (scaffold.w / 2 - .24), -8, scaffold.z,
          .14, scaffold.y + 8, .17, '#53647a');
      }
    }
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? -1 : 1, z = -45 + Math.floor(i / 2) * 12;
      const x = side * (22 + i % 4 * 5) + (side > 0 && z >= 145 ? 53 : 0);
      officeTower(face, x, -32, z, 8 + i % 4 * 2, 20 + (i * 7 % 32), 7 + i % 5, i);
      if (i % 3 === 0) cuboid(face, x + 1, -12 + i * 7 % 32, z, .45, 4, .45, '#536b78');
    }
    cuboid(face, 0, -27.2, 100, 140, .4, 320, '#485c6c', '#394a60');
    buildGates(route, face);
  }

  function buildGates(route, face) {
    for (let index = 1; index < route.stations.length; index++) {
      const station = route.stations[index];
      const turn = route.geometry === canal ? (index === 1 ? canalLine[1] : index === 5 ? canalLine[3] : undefined) :
        route.stations === checkpoints && index === 6 ? bridgeEntry : undefined;
      const next = turn ?? route.stations[index + 1] ?? route.finish;
      const heading = Math.atan2(next.x - station.x, next.z - station.z);
      for (const side of [-1, 1]) {
        const x = station.x + side * 3.1;
        cuboid(face, x, station.y, station.z, .19, 1.65, .19, '#53647a');
        cuboid(face, x, station.y + 1.18, station.z, .26, .51, .26, '#8af1dc');
        cuboid(face, x, station.y - .04, station.z, .39, .13, .39, '#71818a');
      }
      const at = (forward, side) => bearing({ ...station, y: station.y + .032 }, heading, forward, side);
      face('#8af1dc', [at(.69, 0), at(-.26, -.44), at(-.04, 0), at(-.26, .44)]);
    }
    const { x, y, z } = route.finish;
    for (const side of [-1, 1]) {
      cuboid(face, x + side * 2.2, y, z, .39, 3.42, .42, '#465a65');
      cuboid(face, x + side * 2.2, y + 1.15, z, .45, 1.65, .46, '#8af1dc');
    }
    cuboid(face, x, y + 3, z, 4.85, .62, .5, '#394859', '#53647a');
    for (let i = -3; i <= 3; i++) {
      cuboid(face, x + .59 * i, y + 3.15, z, .47, .12, .55, '#8af1dc');
    }
  }

  function buildCanal(route, face) {
    const { roofs, obstacles, runWalls, scaffolds, floors } = route.geometry;
    cuboid(face, 5, -18.5, 68, 145, .35, 184, '#627380', '#465a69');
    cuboid(face, 4, -18, 68, 13, .12, 184, '#3e7388', '#426576', 'water');
    for (const [x, y, z, direction] of [[-7.7, 1.35, 42.7, 1], [14.2, 2.65, 110.1, -1]]) {
      cuboid(face, x - .74, y, z, .15, 2.1, .16, '#53647a');
      cuboid(face, x + .74, y, z, .15, 2.1, .16, '#53647a');
      cuboid(face, x, y + 1.42, z, 1.82, .65, .16, '#465a69');
      const at = (offset, lift) => point(x + offset * direction, y + 1.74 + lift, z - .087);
      face('#f7e6cd', [at(-.61, -.08), at(.14, -.08), at(.14, .08), at(-.61, .08)]);
      face('#f7e6cd', [at(.03, -.23), at(.61, 0), at(.03, .23)]);
    }
    for (let z = -18; z < 157; z += 6) {
      for (const side of [-1, 1]) {
        cuboid(face, 4 + side * 7.1, -18.13, z, 1.2, .78, 5.8, '#9da29c', '#71828a');
      }
    }
    roofs.forEach((roof, i) => {
      const bridge = i === 2 || i === 7;
      const base = bridge ? roof.y - .71 : -17.9;
      cuboid(face, roof.x, base, roof.z, roof.w, roof.y - base - (bridge ? 0 : .045), roof.d,
        bridge ? '#8d9da5' : '#acb6b7', '#5f798b', 'concrete');
      if (bridge) {
        for (const side of [-1, 1]) {
          cuboid(face, roof.x, roof.y + .014, roof.z + side * (roof.d / 2 - .23),
            roof.w - .2, .05, .12, '#8af1dc');
        }
        for (let x = roof.x - roof.w / 2 + 2; x < roof.x + roof.w / 2; x += 3) {
          const direction = i === 2 ? 1 : -1;
          face('#8af1dc', [point(x, roof.y + .027, roof.z - .55), point(x, roof.y + .027, roof.z + .55),
            point(x + direction * .77, roof.y + .027, roof.z)]);
        }
      } else {
        const south = roof.z - roof.d / 2, west = roof.x - roof.w / 2;
        const rows = Math.ceil(roof.d / 2.5), columns = 4;
        for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
          const x1 = west + roof.w * column / columns, x2 = west + roof.w * (column + 1) / columns;
          const z1 = south + roof.d * row / rows, z2 = south + roof.d * (row + 1) / rows;
          const shade = column === 0 || column === columns - 1 ? '#697e89' :
            (row + column * 3 + i) % 4 === 0 ? '#8c9da2' : '#b4bdba';
          face(shade, [point(x1, roof.y, z1), point(x2 - .045, roof.y, z1),
            point(x2 - .045, roof.y, z2 - .045), point(x1, roof.y, z2 - .045)], 'concrete');
        }
        const start = south + 1.1, end = roof.z + roof.d / 2 - .85;
        for (let z = start + .6; z < end; z += 3) {
          cuboid(face, roof.x, roof.y + .014, z, .21, .035, .67, '#f7e6cd', '#b4bdba');
        }
        for (const side of [-1, 1]) {
          const edge = roof.x + side * (roof.w / 2 - .22);
          cuboid(face, edge, roof.y + .013, roof.z, .13, .03, roof.d - .16, '#8af1dc');
          for (let z = roof.z - roof.d / 2 + 1.4; z < roof.z + roof.d / 2 - .8; z += 2.2) {
            for (let y = -13; y < roof.y - 2; y += 4.7) {
              cuboid(face, roof.x + side * roof.w / 2, y, z, .035, 1.45, 1.2, '#597b92');
            }
          }
        }
      }
    });
    for (const o of obstacles) {
      cuboid(face, o.x, o.y, o.z, o.w, o.h, o.d, '#d99870', '#53647a');
      if (o.type === 'slide') {
        const base = floors.find(floor => floor.y < o.y && contains(floor, o.x, o.z)).y;
        for (const side of [-1, 1]) cuboid(face, o.x + side * o.w / 2, base, o.z, .2, o.y - base, o.d, '#53647a');
      }
    }
    for (const wall of runWalls) wallRunPanels(face, wall);
    for (const deck of scaffolds) {
      cuboid(face, deck.x, deck.y - .26, deck.z, deck.w, .26, deck.d, '#d99870');
      scaffoldMarkings(face, deck);
    }
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? -1 : 1, z = -18 + Math.floor(i / 2) * 16;
      const x = side * (33 + i % 4 * 7), w = 8 + i % 3 * 3, h = 20 + i * 7 % 25;
      officeTower(face, x, -19, z, w, h, 8.5, i);
    }
    buildGates(route, face);
  }

  function view({ car: p, time, steadyCamera }) {
    const speed = Math.hypot(p.vx, p.vz);
    const bob = !steadyCamera && p.grounded ? Math.sin(p.gait * 1.8) * Math.min(.035, speed * .003) : 0;
    const mantle = !steadyCamera && p.mantleAt ? Math.max(0, 1 - (time - p.mantleAt) * 5) * .24 : 0;
    const climbing = !steadyCamera && p.climb ? .09 * Math.sin((time - p.climb.start) / .37 * Math.PI) : 0;
    const landing = !steadyCamera && p.landingAt ? p.landingDip * Math.max(0, 1 - (time - p.landingAt) * 6) : 0;
    const view = camera(point(p.x, p.y + p.eye + bob - mantle - landing - climbing, p.z), p.yaw, p.pitch, steadyCamera ? 1 : 1 - speed * .008);
    if (steadyCamera) return view;
    view.roll = clamp((p.vx * Math.cos(p.yaw) - p.vz * Math.sin(p.yaw)) * .004, -.035, .035);
    if (p.wallUntil > time) view.roll += p.wall.side * .075;
    return view;
  }

  function buildVehicles(s, face) {
    for (const direction of s.canal ? [] : [-1, 1]) {
      const z = 146 + direction * ((s.time * 9.4 + (direction > 0 ? 0 : 64)) % 150 - 75);
      if (Math.abs(z - s.car.z) > 76) continue;
      const x = 21 + direction * 2.45;
      for (let car = 0; car < 2; car++) {
        const center = z - direction * car * 6.2;
        cuboid(face, x, -26.48, center, 2.05, 2.15, 5.9, '#708792', '#465a69');
        cuboid(face, x, -24.41, center, 1.92, .23, 5.7, '#8af1dc');
        for (const side of [-1, 1]) cuboid(face, x + side * 1.032, -25.38, center,
          .035, .66, 4.8, s.night ? '#f7e6cd' : '#94aab9');
      }
    }
    if (s.car.zipAt) {
      const { x, y, z } = s.car;
      cuboid(face, x, y + 1.72, z, .32, .18, .3, '#8af1dc', '#53647a');
      face('#d5dadd', [point(x - .05, y + 1.07, z), point(x + .05, y + 1.07, z),
        point(x + .05, y + 1.74, z), point(x - .05, y + 1.74, z)]);
    }
    if (s.inspection) seals.forEach((seal, index) => {
      if ((s.sealMask & (1 << index)) || Math.abs(seal.z - s.car.z) > 65) return;
      const y = seal.y + .75 + Math.sin(s.time * 4 + index) * .13;
      const angle = s.time * 2;
      const left = bearing(point(seal.x, y, seal.z), angle, 0, -.33);
      const right = bearing(point(seal.x, y, seal.z), angle, 0, .33);
      face('#8af1dc', [left, point(seal.x, y + .39, seal.z), right, point(seal.x, y - .39, seal.z)]);
    });
    const gate = s.route.finish;
    const markers = [...s.route.stations.slice(1).map(p => [p.x - 3.1, p.y + 1.7, p.z]),
      [gate.x - 2.2, gate.y + 3.35, gate.z]];
    for (const [x, y, z] of markers) {
      const pole = point(x, y, z);
      const flutter = Math.sin(s.time * 6.4 + z) * .22;
      face('#8af1dc', [pole, point(pole.x, y - .47, z),
        point(pole.x + 1.15, y - .4 + flutter, z + .22), point(pole.x + 1.15, y - .07 + flutter, z + .22)]);
    }
    const [markerX, markerY, markerZ] = markers[s.checkpoint];
    if (Math.abs(markerZ - s.car.z) < 45) {
      const lift = .12 * Math.sin(s.time * 5);
      const yaw = Math.atan2(s.car.x - (markerX + 2.3), s.car.z - markerZ);
      const at = (side, up) => bearing(point(markerX + 2.3, markerY + up, markerZ), yaw, 0, side);
      face('#8af1dc', [at(-.2, .32 + lift), at(.2, .32 + lift), at(0, .03 + lift)]);
      for (const side of [-1, 1]) {
        const x = side * (1.15 + lift);
        face('#8af1dc', [at(x, .26), at(x + .13, .13), at(x, 0), at(x - .13, .13)]);
      }
    }
    const ghost = ghostPosition(s);
    if (!ghost) return;
    const { x, y, z, yaw } = ghost;
    if (Math.hypot(x - s.car.x, z - s.car.z) < 2.5) return;
    const left = bearing(ghost, yaw, 0, -.31);
    const right = bearing(ghost, yaw, 0, .31);
    face('#8af1dc', [point(left.x, y + .05, left.z), point(right.x, y + .05, right.z),
      point(right.x, y + .14, right.z), point(left.x, y + .14, left.z)]);
    face('#8af1dc', [point(left.x, y + .66, left.z), point(x, y + 1.14, z),
      point(right.x, y + .66, right.z), point(x, y + .78, z)]);
  }

  function ghostPosition(s) {
    if (!s.ghost || s.ghostHidden) return;
    const sample = s.time / (STEP * ghostStride);
    const i = Math.floor(sample), a = s.ghost[i], b = s.ghost[i + 1];
    if (!a || !b || Math.hypot(b[0] - a[0], b[2] - a[2]) > 5) return;
    const [x, y, z] = a.map((n, k) => n + (b[k] - n) * (sample - i));
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
    return { x, y, z, yaw };
  }

  function buildEffects(s, face) {
    const p = s.car;
    const sprite = (center, width, height, color, alpha, style) => {
      const at = (side, up) => bearing({ ...center, y: center.y + up }, p.yaw, 0, side);
      face(color, alpha, [at(-width, -height), at(width, -height), at(width, height), at(-width, height)], style);
    };
    if (p.zipAt) {
      for (let i = 0; i < 6; i++) {
        const age = (s.time * 6 + i / 6) % 1;
        const side = i % 2 ? 1 : -1;
        const center = bearing(point(p.x, p.y + 1.94 - age * .40, p.z), p.yaw,
          .42 + age * .61, side * (.18 + age * .47));
        sprite(center, .025 + age * .01, .07 + age * .09, '#f8cc93', .65 * (1 - age), 'streak');
      }
    } else if (p.climb) {
      const age = clamp((s.time - p.climb.start) / .37, 0, 1);
      for (let i = 0; i < 5; i++) {
        const spread = (i - 2) * (.17 + age * .15);
        const top = { ...p.climb.to, y: p.climb.to.y + .09 + age * .18 };
        const center = bearing(top, p.yaw, -.26 + (i % 2) * .3, spread);
        sprite(center, .08 + age * .19, .07 + age * .16, '#bead94', .42 * (1 - age), 'dust');
      }
    }
    const sliding = p.grounded && p.slideUntil > s.time;
    const wallRunning = p.wallUntil > s.time && p.wall;
    if (sliding || wallRunning) {
      const speed = Math.hypot(p.vx, p.vz);
      for (let i = 0; i < 9; i++) {
        const age = (s.time * 3.4 + i / 9) % 1;
        const x = p.x - p.vx * age * .18 + (i % 2 ? 1 : -1) * age * .28;
        const z = p.z - p.vz * age * .18 + Math.sin(i * 5.6) * .23;
        const center = point(wallRunning ? p.wall.x + p.wall.side * (.19 + age * .48) : x,
          p.y + (wallRunning ? .55 - age * .39 : .13 + age * .36), z);
        sprite(center, wallRunning ? .034 : .17 + age * .28, wallRunning ? .15 + age * .11 : .14 + age * .19,
          wallRunning ? '#edba68' : '#c9bba7', Math.min(1, speed / 8) * (1 - age) * .62,
          wallRunning ? 'streak' : 'dust');
      }
    }
    if (s.canal && Math.abs(p.x - 4) < 31) {
      const start = Math.floor(p.z / 10) * 10 - 35;
      for (let i = 0; i < 12; i++) {
        const z = start + (s.time * 2.4 + i * 6.1) % 73;
        const x = -1 + i % 6 * 1.88 + Math.sin(i + s.time) * .35;
        face('#acd1d8', .23, [point(x, -17.84, z), point(x + .16, -17.84, z),
          point(x + .12, -17.84, z + 2), point(x, -17.84, z + 1.8)]);
      }
    }
    const age = s.time - p.landingAt;
    if (!p.landingImpact || age > .37) return;
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.399;
      const radius = .35 + age * (2.1 + i % 3 * .4);
      const center = point(p.landingImpact.x + Math.cos(angle) * radius,
        p.landingImpact.y + .08 + age * (1.45 - age * 1.2), p.landingImpact.z + Math.sin(angle) * radius);
      const size = .14 + age * .55;
      sprite(center, size, size * .76, p.rolledLanding ? '#b1c9cd' : '#d1bd9a', .47 * (1 - age / .37), 'dust');
    }
  }

  function drawRoute(ctx, s, ink, accent, ground) {
    const { platforms, obstacles, scaffolds, mapEnd } = s.route.geometry;
    const y = 82, height = 146, scale = 2.0;
    const col = x => 518 + x * scale;
    const row = z => y + height - clamp(z, 0, mapEnd) / mapEnd * height;
    box(ctx, ground, 482, 71, 145, 171);
    for (const roof of platforms) {
      const front = row(roof.z + roof.d / 2);
      box(ctx, scaffolds.includes(roof) ? '#a48969' : '#607984', col(roof.x - roof.w / 2),
        front, roof.w * scale, row(roof.z - roof.d / 2) - front);
    }
    for (const obstacle of obstacles) {
      box(ctx, '#d99870', col(obstacle.x - obstacle.w / 2),
        row(obstacle.z + obstacle.d / 2), obstacle.w * scale, Math.max(2, obstacle.d / mapEnd * height));
    }
    if (s.canal) line(ctx, '#b7cdd4', 1.05, canalLine.map(p => [col(p.x), row(p.z)]));
    for (const station of s.route.stations.slice(1)) dot(ctx, ink, col(station.x), row(station.z), 2);
    dot(ctx, ink, col(s.route.finish.x), row(s.route.finish.z), 3);
    if (!s.canal) line(ctx, accent, 1, [[col(zipStart.x), row(zipStart.z)], [col(zipEnd.x), row(zipEnd.z)]]);
    if (s.inspection) seals.forEach((seal, index) => {
      if (s.sealMask & (1 << index)) return;
      const x = col(seal.x), y = row(seal.z);
      dot(ctx, '#f7e6cd', x, y, 2.6);
      label(ctx, String(index + 1), x + 5, y + 3, 9, ink);
    });
    const next = s.route.stations[s.checkpoint + 1] ?? s.route.finish;
    const nextX = col(next.x), nextY = row(next.z);
    line(ctx, '#f7e6cd', 1, [[nextX - 4, nextY], [nextX, nextY - 4], [nextX + 4, nextY],
      [nextX, nextY + 4], [nextX - 4, nextY]]);
    const ghost = ghostPosition(s);
    if (ghost) {
      ctx.globalAlpha = .68;
      mapHeading(ctx, '#f7e6cd', clamp(col(ghost.x), 490, 619), row(ghost.z), ghost.yaw);
      ctx.globalAlpha = 1;
    }
    mapHeading(ctx, accent, clamp(col(s.car.x), 490, 619), row(s.car.z), s.car.yaw);
    label(ctx, 'Route · M', 618, 236, 11, ink, 'right');
  }

  function drawHands(ctx, s, accent) {
    const { car: p, time } = s;
    const speed = Math.hypot(p.vx, p.vz);
    const reach = p.climb || p.zipAt ? .9 : p.vaultAt ? Math.max(0, 1 - (time - p.vaultAt) * 3.8) : 0;
    const run = Math.min(1, speed / 11);
    if (run < .12 && !reach) return;
    for (const side of [-1, 1]) {
      const swing = p.grounded ? Math.sin(p.gait * 1.72) * side * run : 0;
      const x = W / 2 + side * (121 - reach * 39);
      const y = H - 9 - Math.max(0, swing) * 16 - reach * 48;
      ctx.fillStyle = '#222b36';
      ctx.beginPath();
      ctx.moveTo(x - side * 11, y);
      ctx.lineTo(x + side * 11, y - 6);
      ctx.lineTo(x + side * 51, H + 3);
      ctx.lineTo(x + side * 19, H + 3);
      ctx.closePath();
      ctx.fill();
      box(ctx, accent, x - 8, y, 16, 3);
    }
  }

  function drawSplits(ctx, s, ink, accent, ground) {
    const next = s.bestSplits?.[s.checkpoint];
    const showTarget = !s.result && Number.isFinite(next);
    box(ctx, ground, 456, 71, 171, showTarget ? 192 : 168);
    label(ctx, 'Checkpoint splits · H', 467, 90, 13, ink);
    for (let i = s.startCheckpoint; i < s.route.checkpointCount; i++) {
      if (s.practiceTarget && i >= s.practiceTarget) break;
      const y = 111 + (i - s.startCheckpoint) * 18;
      const split = s.splits[i - s.startCheckpoint];
      const difference = split - s.bestSplits?.[i];
      label(ctx, s.route.stationNames[i + 1], 467, y, 10, i === s.checkpoint ? accent : ink);
      label(ctx, Number.isFinite(split) ? split.toFixed(2) + ' s' : '—', 557, y, 11, ink, 'right');
      if (Number.isFinite(difference)) label(ctx, (difference < 0 ? '−' : '+') + Math.abs(difference).toFixed(2),
        617, y, 11, difference < 0 ? accent : '#f7b895', 'right');
    }
    if (showTarget) {
      const remaining = next - s.time;
      label(ctx, remaining >= 0 ? remaining.toFixed(2) + ' s to beat next split' :
        Math.abs(remaining).toFixed(2) + ' s past next split', 467, 251, 11, remaining >= 0 ? accent : '#f7b895');
    }
    const last = s.checkpoint - 1;
    const splitCount = s.checkpoint - s.startCheckpoint;
    const elapsed = s.splits[splitCount - 1] - (splitCount === 1 ? 0 : s.splits[splitCount - 2]);
    const record = s.bestSplits?.[last] - (last === 0 ? 0 : s.bestSplits?.[last - 1]);
    const legDelta = elapsed - record;
    if (Number.isFinite(legDelta)) {
      const y = showTarget ? 268 : 228;
      if (showTarget) box(ctx, ground, 456, 258, 171, 16);
      label(ctx, 'Last leg · ' + (legDelta < 0 ? '−' : '+') + Math.abs(legDelta).toFixed(2) + ' s',
        467, y, 11, legDelta <= 0 ? accent : '#f7b895');
    }
  }

  function canBrace(geometry, p) {
    if (p.grounded || p.vy > -5.9 || p.zipAt || p.climb) return false;
    return geometry.floors.some(floor => {
      if (floor.y > p.y || p.airPeak - floor.y < 2.1) return false;
      const impact = Math.sqrt(p.vy ** 2 + 48 * (p.y - floor.y));
      if (impact <= 10.2) return false;
      const seconds = (impact + p.vy) / 24;
      return seconds < .21 && contains(floor, p.x + p.vx * seconds, p.z + p.vz * seconds);
    });
  }

  function canalProgress(p) {
    let distance = Infinity, progress = 0;
    for (const segment of canalSegments) {
      const { start, dx, dz, length, before } = segment;
      const x = p.x - start.x, z = p.z - start.z;
      const t = clamp((x * dx + z * dz) / (length * length), 0, 1);
      const gap = Math.hypot(x - dx * t, z - dz * t);
      if (gap < distance) { distance = gap; progress = before + length * t; }
    }
    return progress / canalLength;
  }

  function draw(ctx, s, colors = {}) {
    ctx.clearRect(0, 0, W, H);
    const { ink = '#eff3fb', accent = '#8af1dc', ground = '#222b36' } = colors;
    const p = s.car;
    if (!s.result && !s.steadyCamera) drawHands(ctx, s, accent);
    if (p.tucked && !s.result && !s.steadyCamera) {
      for (const side of [-1, 1]) {
        const x = W / 2 + side * 38;
        ctx.fillStyle = ground;
        ctx.beginPath();
        ctx.moveTo(x - 10, H - 45);
        ctx.lineTo(x + 10, H - 43);
        ctx.lineTo(x + 16, H - 29);
        ctx.lineTo(x + side * 10 + 15, H);
        ctx.lineTo(x + side * 10 - 15, H);
        ctx.lineTo(x - 16, H - 29);
        ctx.closePath();
        ctx.fill();
        box(ctx, accent, x - 9, H - 38, 18, 3);
      }
    }
    box(ctx, ground, 13, 12, 170, 49);
    label(ctx, s.time.toFixed(2) + ' s', 23, 32, 16, ink);
    label(ctx, Math.round(Math.hypot(p.vx, p.vz) * 3.6) + ' km/h · Falls ' + s.deaths, 23, 51, 12, accent);
    const best = s.drillBest ?? s.bestDelivery;
    box(ctx, ground, W - 162, 12, 149, best ? 49 : 31);
    const progress = s.checkpoint < 6 ? Math.min(p.z, 173) :
      173 + clamp(p.x, 0, finish.x) + (s.checkpoint >= 7 ? Math.max(0, p.z - 173) : 0);
    const returnProgress = s.checkpoint === 0 ? finish.z - p.z :
      s.checkpoint === 1 ? 37 + finish.x - clamp(p.x, 0, finish.x) : 37 + finish.x + 173 - p.z;
    const progressFraction = s.canal ? canalProgress(p) :
      s.reverse ? returnProgress / (finish.z + finish.x - reverseFinish.z) : progress / (finish.z + finish.x);
    const status = s.practiceTarget ? 'Target · CP ' + s.practiceTarget : s.inspection ? 'Seals ' + s.sealsCollected + '/' + seals.length :
      (s.practice ? 'Practice ' : s.night ? 'Night ' : s.reverse ? 'Return ' : s.canal ? 'Canal ' : 'Delivery ') +
      Math.round(clamp(progressFraction, 0, 1) * 100) + '%';
    label(ctx, status, W - 26, 32, 14, ink, 'right');
    if (best) label(ctx, 'Best ' + best.toFixed(2) + ' s', W - 26, 51, 12, accent, 'right');
    if (s.fragile) {
      box(ctx, ground, 13, 66, 170, 28);
      label(ctx, 'Parcel ' + s.integrity + '%', 23, 85, 13, s.parcelAlertUntil > s.time ? '#f7b895' : ink);
      box(ctx, accent, 99, 79, 74 * s.integrity / 100, 4);
      if (s.bestIntegrity && s.result) label(ctx, (s.integrityRecord ? 'New parcel best ' : 'Best parcel ') +
        s.bestIntegrity + '%', W / 2, 211, 13, accent, 'center');
    }
    if (s.night && !s.result) label(ctx, s.lamp ? 'L · Headlamp on' : 'L · Headlamp off', 23, 74, 12, accent);
    if (s.showSplits) drawSplits(ctx, s, ink, accent, ground);
    else if (s.showMap && !s.result) drawRoute(ctx, s, ink, accent, ground);
    if (!s.result && !s.inspection && !s.showSplits) {
      const index = s.checkpoint + 1;
      const target = s.route.stations[index] ?? s.route.finish;
      const name = s.route.stationNames[index] ?? 'Delivery';
      const dx = target.x - p.x, dz = target.z - p.z;
      const relative = Math.atan2(dx, dz) - p.yaw;
      const distance = Math.ceil(Math.hypot(dx, dz));
      if (Math.cos(relative) < .5 || Math.hypot(p.vx, p.vz) < 4 || s.showMap) {
        const arrow = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][((Math.round(relative * 4 / Math.PI) % 8) + 8) % 8];
        label(ctx, arrow + ' ' + name + ' · ' + distance + ' m', W / 2, 60, 13, accent, 'center');
      }
    }
    if (s.inspection && !s.result) {
      let next, nearest = Infinity;
      seals.forEach((seal, index) => {
        if (s.sealMask & (1 << index)) return;
        const gap = Math.hypot(seal.x - p.x, seal.z - p.z);
        if (gap < nearest) { nearest = gap; next = index; }
      });
      if (next !== undefined) {
        const seal = seals[next];
        const relative = Math.atan2(seal.x - p.x, seal.z - p.z) - p.yaw;
        const arrow = Math.cos(relative) < -.7 ? '↓' : Math.abs(Math.sin(relative)) < .28 ? '↑' : Math.sin(relative) > 0 ? '→' : '←';
        label(ctx, arrow + ' ' + sealNames[next] + ' seal · ' + Math.ceil(nearest) + ' m', W / 2, 60, 13, accent, 'center');
      }
    }
    box(ctx, accent, W / 2 - 1, H / 2 - 1, 2, 2);
    if (s.noticeUntil > s.time && !s.result) label(ctx, s.notice, W / 2, 78, 14, accent, 'center');
    if (s.soundNotice?.until > s.time && !s.result) label(ctx, s.soundNotice.enabled ? 'Sound on' : 'Sound off',
      W / 2, 43, 12, accent, 'center');
    if (!s.result && !s.reverse && !s.canal && s.checkpoint === 6 && p.x < 8) {
      const bearing = Math.atan2(bridgeEntry.x - p.x, bridgeEntry.z - p.z) - p.yaw;
      const arrow = Math.cos(bearing) < -.7 ? '↓' : Math.abs(Math.sin(bearing)) < .28 ? '↑' : Math.sin(bearing) > 0 ? '→' : '←';
      label(ctx, arrow + ' Skybridge', W / 2, 101, 13, accent, 'center');
    }
    if (!s.result && s.techniqueUntil > s.time) label(ctx, s.lastTechnique + ' · Chain ×' + s.chain,
      W / 2, 119, 13, accent, 'center');
    if (!s.result && !s.reverse && !s.canal && (p.zipAt ||
        (Math.abs(p.y - 3) < .12 && Math.hypot(p.x - zipStart.x, p.z - zipStart.z) < 2.4))) {
      label(ctx, p.zipAt ? 'E · Drop from zipline' : 'E · Ride the zipline', W / 2, 147, 13, accent, 'center');
    }
    if (!s.result && p.landingAt > 0 && s.time - p.landingAt < .65) {
      label(ctx, p.rolledLanding ? 'Roll · Speed preserved' : 'Hard landing · Tap C before impact',
        W / 2, 100, 13, accent, 'center');
    }
    if (!s.result && p.rollQueued <= s.time && canBrace(s.route.geometry, p)) {
      label(ctx, 'Tap C or left click to roll', W / 2, 142, 13, '#f7e6cd', 'center');
    } else if (!s.result && p.wallUntil > s.time) {
      label(ctx, 'Space · Kick off the wall', W / 2, 142, 13, accent, 'center');
    } else if (!s.result && !p.climb && !p.zipAt && needsTuck(p, s.route.geometry.obstacles)) {
      label(ctx, 'Right click · Tuck for clearance', W / 2, 142, 13, '#f7e6cd', 'center');
    } else if (!s.result && !p.climb && !p.zipAt && p.vy < 3.5) {
      const reach = bearing(p, p.yaw, .82);
      if (reachableLedge(s.route.geometry, p, reach.x, reach.z)) label(ctx, 'Hold Space · Pull up', W / 2, 142, 13, accent, 'center');
    }
    const cue = !s.result && (s.canal ? canalCues : s.reverse ? returnCues : cues).find(c => p.z >= c.start && p.z < c.end &&
      (!c.right || p.x > 5) && (!c.left || p.x < -3.8) && (c.minX === undefined || p.x >= c.minX) &&
      (c.maxX === undefined || p.x <= c.maxX));
    if (cue) {
      box(ctx, ground, 155, H - 49, 330, 28);
      label(ctx, cue.text, W / 2, H - 30, 14, ink, 'center');
    }
    if (s.result) {
      label(ctx, 'Vaults ' + s.vaults + ' · Slides ' + s.slides + ' · Climbs ' + s.climbs +
        ' · Mantles ' + s.mantles + ' · Wall runs ' + s.wallRuns,
        W / 2, 250, 15, accent, 'center');
      const splits = s.splits.map((time, i) => 'CP ' + (s.startCheckpoint + i + 1) + ' · ' + time.toFixed(2) + ' s');
      [splits.slice(0, 4), splits.slice(4)].forEach((row, i) => label(ctx, row.join('    '),
        W / 2, 272 + i * 17, 13, ink, 'center'));
      if (s.deliveryRecord) label(ctx, 'New personal best', W / 2, 300, 14, accent, 'center');
      if (s.drillRecord) label(ctx, 'New drill best', W / 2, 300, 14, accent, 'center');
      if (s.drillGhostTime) {
        const delta = s.time - s.drillGhostTime;
        label(ctx, 'Vs clean ghost · ' + (delta >= 0 ? '+' : '−') + Math.abs(delta).toFixed(2) + ' s',
          W / 2, 230, 14, accent, 'center');
      }
      if (s.medal) label(ctx, s.medal + ' · Clean delivery', W / 2, 230, 14, accent, 'center');
      if (s.cleanBest && !s.practice) label(ctx, (s.cleanRecord ? 'New clean best ' : 'Clean best ') +
        s.cleanBest.toFixed(2) + ' s', W / 2, 342, 12, ink, 'center');
      label(ctx, s.rolls + ' rolls · ' + s.restores + ' restores · ' + (s.zipRides ? s.zipRides + ' zip rides · ' : '') +
        (s.chainRecord ? 'New course chain ×' : 'Run chain ×') + s.bestChain +
        (s.courseChain > s.bestChain && !s.practice ? ' · Course best ×' + s.courseChain : ''), W / 2, 321, 12, ink, 'center');
    }
  }

  register({
    id: 'glassline-courier', title: 'Glassline Courier', group: 'Platforming',
    description: 'Carry a timed delivery across a rooftop service route. Follow the lit edges, or cut across the side roof.',
    controls: 'WASD move · Mouse look · Shift sprint · Space jump, vault or climb · C or left click crouch, slide or roll · Right click tuck legs · E zipline · L headlamp at night · R checkpoint · T retry · M map · H splits · G ghost · V steady camera · F2 sound',
    rules: { standard: 'Time trial', canal: 'Canal district', night: 'Night delivery', reverse: 'Return route', inspection: 'Inspection delivery',
      fragile: 'Fragile delivery',
      practice: 'Practice · Start', 'practice-mid': 'Practice · Service roofs',
      'practice-finish': 'Practice · Exchange approach', 'practice-exchange': 'Practice · Freight approach',
      'practice-terrace': 'Practice · Terrace', 'practice-terminal': 'Practice · Terminal approach',
      'practice-canal-east': 'Practice · East aqueduct', 'practice-canal-west': 'Practice · West aqueduct',
      'drill-service': 'Drill · Service roofs', 'drill-skybridge': 'Drill · Skybridge climb',
      'drill-canal-east': 'Drill · East aqueduct', 'drill-canal-west': 'Drill · West aqueduct',
      'drill-night-service': 'Drill · Night service roofs', 'drill-return-duct': 'Drill · Return duct' },
    gameInput: true, mouseLook: true, parkourInput: true,
    start: (_seed, rule = 'standard') => {
      const practice = Object.hasOwn(practiceStarts, rule);
      const checkpoint = practice ? practiceStarts[rule] : 0;
      const inspection = rule === 'inspection';
      const reverse = rule === 'reverse' || rule === 'drill-return-duct';
      const canalDistrict = rule === 'canal' || rule.startsWith('practice-canal-') || rule.startsWith('drill-canal-');
      const stations = canalDistrict ? canalStations : reverse ? reverseCheckpoints : checkpoints;
      const stationRoofs = canalDistrict ? canalStationRoofs : reverse ? reverseRoofs : checkpointRoofs;
      const stationNames = canalDistrict ? ['Dispatch', 'Pump roof', 'East aqueduct', 'Vent roof', 'Glasshouse', 'Canal west', 'Lockhouse'] :
        reverse ? ['Terminal', 'Duct roof', 'Skybridge', 'Terrace', 'Freight', 'Exchange', 'Service roof', 'Barrier roof'] :
          ['Dispatch', 'Barrier roof', 'Service roof', 'Exchange', 'Freight', 'Terrace', 'Skybridge', 'Duct roof'];
      return { route: { ...palettes[4], geometry: canalDistrict ? canal : city,
        finish: canalDistrict ? canalFinish : reverse ? reverseFinish : finish, stations,
        stationRoofs, stationNames, checkpointCount: stations.length - 1, seals },
        car: runner(stations[checkpoint], reverse ? Math.PI : 0), checkpoint, startCheckpoint: checkpoint,
        reverse, canal: canalDistrict,
        practice, fragile: rule === 'fragile', integrity: 100, parcelAlertUntil: 0,
        night: rule === 'night' || rule === 'drill-night-service', lamp: rule === 'drill-night-service',
        drill: Object.hasOwn(practiceTargets, rule) ? rule : undefined, practiceTarget: practiceTargets[rule],
        inspection, sealMask: 0, sealsCollected: 0, deaths: 0,
        slides: 0, vaults: 0, climbs: 0, mantles: 0, zipRides: 0,
        wallRuns: 0, rolls: 0, restores: 0, splits: [], noticeUntil: 0,
        trail: [], ghostHidden: false, showMap: false, chain: 0, chainUntil: 0, bestChain: 0, techniqueUntil: 0 };
    },
    update, draw,
    scene: { buildWorld, buildVehicles, buildEffects, view, atmosphere: route => route,
      atlas({ route, startCheckpoint, practiceTarget, canal: canalDistrict, reverse, night }) {
        const points = practiceTarget ? route.stations.slice(startCheckpoint, practiceTarget + 1) :
          [...route.stations.slice(startCheckpoint), route.finish];
        const practice = reverse ? { 0: 'drill-return-duct' } :
          night ? { 1: 'drill-night-service' } : canalDistrict ? { 1: 'drill-canal-east', 5: 'drill-canal-west' } :
          { 0: 'practice', 1: 'practice-mid', 2: 'practice-finish', 3: 'practice-exchange',
            5: 'practice-terrace', 6: 'practice-terminal' };
        return { points, markers: points.map((point, index) => ({ ...point,
          name: route.stationNames[startCheckpoint + index] ?? 'Delivery', progress: index / (points.length - 1),
          practiceRule: !practiceTarget ? practice[startCheckpoint + index] : undefined })) };
      },
      light: s => s.night ? { weather: .28, ambient: .56, sun: .14, fogStart: 42, fogEnd: 174, azimuth: -.8,
        torch: s.lamp ? .86 : 0 } : undefined,
      sky: (route, s) => ({ water: false, daylight: !s.night, variant: 1, angle: .4 }) },
  });
})();
