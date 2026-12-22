'use strict';

window.AfterglowDescend3D = (() => {
  const keys = {
    KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
  };
  const pillar = { x: 2.7, z: 2.75, w: .65, d: .65 };
  const playerReach = 1.54, enemyReach = 1.65, enemyArc = .68;

  function makeArena() {
    const { rooms } = window.AfterglowRpgEngine.generateMap(42);
    const { w, h } = rooms[0];
    const treadStart = w - 3;
    const elevation = x => Math.min(.72, Math.max(0, (Math.floor((x - treadStart) * 4) + 1) * .18));
    return { w, h, elevation, treadStart };
  }

  function actor(x, z, hp, fx, fz) {
    return { x, z, hp, maxHp: hp, fx, fz, action: 'ready', elapsed: 0, stride: 0, flash: 0 };
  }

  function newEncounter(arena) {
    return {
      player: { ...actor(2, arena.h - 1.35, 100, 0, -1), stamina: 100 },
      enemy: actor(arena.w - 1.55, 1.65, 100, -1, 0),
      result: null,
    };
  }

  function startAction(actor, action) {
    actor.action = action;
    actor.elapsed = 0;
  }

  function clearOfPillar(x, z, radius) {
    const dx = x - Math.max(pillar.x, Math.min(x, pillar.x + pillar.w));
    const dz = z - Math.max(pillar.z, Math.min(z, pillar.z + pillar.d));
    return dx * dx + dz * dz > radius * radius;
  }

  function advance(arena, actor, other, dx, dz) {
    const radius = .23;
    function fits(x, z) {
      if (x < radius || z < radius || x > arena.w - radius || z > arena.h - radius) return false;
      if (!clearOfPillar(x, z, radius)) return false;
      return other.hp <= 0 || Math.hypot(x - other.x, z - other.z) >= radius * 2;
    }
    const beforeX = actor.x, beforeZ = actor.z;
    if (fits(actor.x + dx, actor.z)) actor.x += dx;
    if (fits(actor.x, actor.z + dz)) actor.z += dz;
    actor.stride += 9 * Math.hypot(actor.x - beforeX, actor.z - beforeZ);
  }

  function clearStrike(from, to) {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / .1);
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      if (!clearOfPillar(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, .03)) return false;
    }
    return true;
  }

  function hit(arena, from, to, reach, arc, damage) {
    const dx = to.x - from.x, dz = to.z - from.z, distance = Math.hypot(dx, dz);
    if (distance > reach || dx * from.fx + dz * from.fz < distance * Math.cos(arc)) return;
    if (Math.abs(arena.elevation(from.x) - arena.elevation(to.x)) > .55 || !clearStrike(from, to)) return;
    if (to.action === 'dodge' && to.elapsed >= .035 && to.elapsed <= .25) return;
    to.hp = Math.max(0, to.hp - damage);
    to.flash = .19;
  }

  function update(arena, game, input, dt) {
    const { player, enemy } = game;
    if (game.result) return;
    player.flash = Math.max(0, player.flash - dt);
    enemy.flash = Math.max(0, enemy.flash - dt);
    player.elapsed += dt;
    enemy.elapsed += dt;

    if (player.action === 'ready') {
      const length = Math.hypot(input.x, input.z);
      if (length) {
        player.fx = input.x / length;
        player.fz = input.z / length;
      }
      if (input.dodge && player.stamina >= 28) {
        startAction(player, 'dodge');
        player.stamina -= 28;
      } else if (input.attack && player.stamina >= 22) {
        if (input.aim) {
          player.fx = input.aim.x;
          player.fz = input.aim.z;
        }
        startAction(player, 'attack');
        player.stamina -= 22;
      } else {
        if (length) advance(arena, player, enemy, player.fx * 2.85 * dt, player.fz * 2.85 * dt);
        player.stamina = Math.min(100, player.stamina + dt * 32);
      }
    } else if (player.action === 'dodge') {
      if (player.elapsed < .26) advance(arena, player, enemy, player.fx * 6.5 * dt, player.fz * 6.5 * dt);
      if (player.elapsed >= .39) startAction(player, 'ready');
    } else if (player.action === 'attack' && player.elapsed >= .19) {
      hit(arena, player, enemy, playerReach, .95, enemy.action === 'recover' ? 34 : 25);
      startAction(player, 'recover');
    } else if (player.action === 'recover' && player.elapsed >= .32) {
      startAction(player, 'ready');
    }

    if (enemy.hp === 0) {
      game.result = 'Warden defeated';
      return;
    }
    const dx = player.x - enemy.x, dz = player.z - enemy.z;
    const distance = Math.hypot(dx, dz);
    if (enemy.action === 'ready' && distance < 4.6) startAction(enemy, 'pursue');
    if (enemy.action === 'pursue') {
      enemy.fx = dx / distance;
      enemy.fz = dz / distance;
      if (distance < 1.38 && clearStrike(enemy, player) && Math.abs(arena.elevation(enemy.x) - arena.elevation(player.x)) <= .55) {
        startAction(enemy, 'windup');
      } else {
        // Take a waypoint on the near side of the pillar when direct pursuit is blocked.
        let mx = enemy.fx, mz = enemy.fz;
        if (!clearStrike(enemy, player)) {
          const waypoint = [
            { x: pillar.x - .35, z: pillar.z - .35 },
            { x: pillar.x + pillar.w + .35, z: pillar.z - .35 },
            { x: pillar.x - .35, z: pillar.z + pillar.d + .35 },
            { x: pillar.x + pillar.w + .35, z: pillar.z + pillar.d + .35 },
          ].filter(point => Math.hypot(point.x - enemy.x, point.z - enemy.z) > .12 && clearStrike(enemy, point))
            .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
          if (waypoint) {
            const length = Math.hypot(waypoint.x - enemy.x, waypoint.z - enemy.z);
            mx = (waypoint.x - enemy.x) / length;
            mz = (waypoint.z - enemy.z) / length;
          }
        }
        advance(arena, enemy, player, mx * 1.75 * dt, mz * 1.75 * dt);
      }
    } else if (enemy.action === 'windup' && enemy.elapsed >= .72) {
      hit(arena, enemy, player, enemyReach, enemyArc, 24);
      startAction(enemy, 'recover');
    } else if (enemy.action === 'recover' && enemy.elapsed >= .8) {
      startAction(enemy, 'pursue');
    }
    if (player.hp === 0) game.result = 'You fell';
  }

  function projection(width, height, camera, eye, distanceToFocus = 9, zoom = 1, bend = .022, yaw = 0, pitch = .83) {
    const scale = Math.min(width * 1.14, height * 1.5) * zoom;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    return ([x, y, z]) => {
      const dx = x - camera.x, dz = z - camera.z;
      const side = dx * cy - dz * sy, depth = dx * sy + dz * cy;
      // Bend the world around the camera's focus before applying perspective.
      // Ease into a constant slope so distant terrain cannot curl back up into the view.
      const distanceFromFocus = Math.abs(depth);
      const curved = Math.min(12, distanceFromFocus);
      const drop = bend * curved * (2 * distanceFromFocus - curved);
      const vertical = y - eye - drop;
      const raw = distanceToFocus - depth * cp - vertical * sp;
      const distance = Math.abs(raw) < 1e-7 ? (raw < 0 ? -1e-7 : 1e-7) : raw;
      return [width * .5 + side * scale / distance, height * .57 + (depth * sp - vertical * cp) * scale / distance, distance];
    };
  }

  function groundAim(project, screenX, screenY, player, elevation) {
    // Invert the curved perspective locally on the player's elevation plane.
    const y = elevation(player.x);
    let x = player.x, z = player.z;
    for (let i = 0; i < 8; i += 1) {
      const [u, v] = project([x, y, z]);
      const [ux, vx] = project([x + .01, y, z]);
      const [uz, vz] = project([x, y, z + .01]);
      const determinant = (ux - u) * (vz - v) - (uz - u) * (vx - v);
      if (!Number.isFinite(determinant) || Math.abs(determinant) < .00001) break;
      const dx = .01 * ((screenX - u) * (vz - v) - (screenY - v) * (uz - u)) / determinant;
      const dz = .01 * ((screenY - v) * (ux - u) - (screenX - u) * (vx - v)) / determinant;
      const step = Math.max(1, Math.hypot(dx, dz) / 2);
      x += dx / step;
      z += dz / step;
      if (Math.abs(dx) + Math.abs(dz) < .002) break;
      if (Math.hypot(x - player.x, z - player.z) > 7) break;
    }
    const length = Math.hypot(x - player.x, z - player.z);
    return length > .05 ? { x: (x - player.x) / length, z: (z - player.z) / length } : null;
  }

  const outdoorScale = 1.48;
  const sceneryCache = new WeakMap();
  const ribbonCache = new WeakMap();
  function terrainHash(seed, x, z, salt) {
    const value = Math.sin(x * 127.1 + z * 311.7 + (seed + salt) * .017) * 43758.5453;
    return value - Math.floor(value);
  }
  function outdoorScenery(active) {
    if (sceneryCache.has(active)) return sceneryCache.get(active);
    const cells = new Map();
    const { width, height } = active.map, hash = (...args) => terrainHash(active.seed, ...args);
    for (let z = 1; z < height - 1; z += 1) for (let x = 1; x < width - 1; x += 1) {
      const land = active.terrain[z][x];
      if (land === 'r' || land === 'w' || hash(x, z, 79) < .22) continue;
      if (active.actors?.some(actor => Math.abs(actor.x - x) + Math.abs(actor.y - z) <= 1)) continue;
      const kind = land === 'f' || land === 'g' && hash(x, z, 89) > .85 ? 'tree' :
        land === 'm' && hash(x, z, 107) > .48 ? 'rock' :
        land === 'g' && hash(x, z, 111) > .88 ? 'bush' : null;
      if (!kind) continue;
      const size = .87 + hash(z, x, 83) * .7;
      cells.set(z * width + x, { kind, x: x + .21 + hash(x, z, 67) * .57, z: z + .21 + hash(z, x, 71) * .57,
        size, angle: hash(x, z, 97) * 6, radius: (kind === 'tree' ? .11 : kind === 'rock' ? .27 : 0) * size });
    }
    sceneryCache.set(active, cells);
    return cells;
  }

  function walkCampaign(active, position, dx, dz) {
    const outside = Boolean(active.terrain), radius = outside ? .22 / outdoorScale : .22;
    const scenery = outside ? outdoorScenery(active) : null;
    const blocked = (x, z) => {
      for (const ox of [-radius, radius]) for (const oz of [-radius, radius]) {
        const tile = active.map.cells[Math.floor(z + .5 + oz)]?.[Math.floor(x + .5 + ox)];
        if (tile !== '.' && tile !== '>') return true;
      }
      if (scenery) {
        const px = x + .5, pz = z + .5, tx = Math.floor(px), tz = Math.floor(pz);
        for (let iz = tz - 1; iz <= tz + 1; iz += 1) for (let ix = tx - 1; ix <= tx + 1; ix += 1) {
          if (ix < 0 || ix >= active.map.width) continue;
          const prop = scenery.get(iz * active.map.width + ix);
          if (prop?.radius && Math.hypot(px - prop.x, pz - prop.z) < radius + prop.radius &&
              Math.hypot(px - prop.x, pz - prop.z) < Math.hypot(position.x + .5 - prop.x, position.z + .5 - prop.z)) return true;
        }
      }
      return active.enemies.some(enemy =>
        Math.hypot(x - enemy.x, z - enemy.y) < .44 || Math.round(x) === enemy.x && Math.round(z) === enemy.y);
    };
    const length = Math.hypot(dx, dz);
    let { x, z } = position;
    const divisor = Math.max(1, length / .15);
    if (!blocked(x + dx / divisor, z)) x += dx / divisor;
    if (!blocked(x, z + dz / divisor)) z += dz / divisor;
    return { x, z };
  }

  function driveCampaign(active, previous, motion, x, z, speed, dt) {
    if (motion.thirdPerson && motion.cameraYaw) {
      const cos = Math.cos(motion.cameraYaw), sin = Math.sin(motion.cameraYaw);
      [x, z] = [x * cos + z * sin, -x * sin + z * cos];
    }
    if (active.terrain) speed /= outdoorScale;
    const length = Math.hypot(x, z) || 1;
    const response = 1 - Math.exp(-dt * 32);
    motion.vx = (motion.vx ?? 0) * (1 - response) + x / length * speed * response;
    motion.vz = (motion.vz ?? 0) * (1 - response) + z / length * speed * response;
    const next = walkCampaign(active, previous, motion.vx * dt, motion.vz * dt);
    if (next.x === previous.x && x) motion.vx = 0;
    if (next.z === previous.z && z) motion.vz = 0;
    return next;
  }

  function sector(actor, reach, arc, color) {
    const angle = Math.atan2(actor.fz, actor.fx);
    const points = [[actor.x, actor.z]];
    for (let i = 0; i <= 24; i += 1) {
      const a = angle - arc + i * arc / 12;
      points.push([actor.x + Math.cos(a) * reach, actor.z + Math.sin(a) * reach]);
    }
    return { points, color };
  }

  function strikeTarget(active, player, position, motion) {
    const reach = active.terrain ? playerReach / outdoorScale : playerReach;
    return active.enemies.find(enemy => {
      if (Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y) > 1) return false;
      const dx = enemy.x - position.x, dz = enemy.y - position.z;
      const distance = Math.hypot(dx, dz);
      return distance <= reach && dx * motion.fx + dz * motion.fz >= distance * Math.cos(.95);
    });
  }

  function startStrike(motion, active, aim) {
    if (aim) { motion.fx = aim.x; motion.fz = aim.z; }
    motion.action = 'attack';
    motion.elapsed = 0;
    motion.started = performance.now();
    motion.floor = active;
  }

  function tickStrike(motion, time, active, hit) {
    if (!motion.action) return;
    motion.elapsed = (time - motion.started) / 1000;
    if (motion.action === 'attack' && motion.elapsed >= .19) {
      motion.action = 'recover';
      motion.started = time;
      motion.elapsed = 0;
      if (motion.floor === active) hit();
    } else if (motion.action === 'recover' && motion.elapsed >= .32) motion.action = null;
  }

  function cueCampaign(motion, command, result, before, engine, reduced) {
    if (reduced) return;
    const active = engine.activeFloor(before);
    const now = performance.now();
    for (const event of result.events) {
      if (event.type !== 'move' || event.entityId === 'player') continue;
      if (event.companionId) continue;
      const point = active.enemies.find(enemy => enemy.id === event.entityId);
      if (point) (motion.actorSteps ??= new Map()).set(event.entityId,
        { x: point.x, z: point.y, time: now, map: `${before.location}:${active.id}`, duration: 185 });
    }
    if (command.target === 'forgotten-temple' && result.events.some(event => event.type === 'transition')) {
      motion.reveal = { start: now, name: active.actors.find(actor => actor.id === command.target)?.name ?? 'Forgotten Temple' };
    }
    const cues = motion.cues ??= [];
    function add(point, kind, duration) {
      if (point) cues.push({ x: point.x + .5, z: point.y + .5, start: now, kind, duration, floor: active.id });
    }
    if ((command.target === 'healer' || command.type === 'recover') &&
      result.events.some(event => event.type === 'panel' || event.type === 'heal')) {
      add(active.actors.find(actor => actor.id === 'healer'), 'ward', 1200);
    }
    const grove = result.events.find(event => event.type === 'discovery' && event.site === 'whispering-grove');
    if (grove) add(grove, 'roots', 1450);
    for (const event of result.events.filter(event => event.type === 'damage')) {
      add(event.targetId === 'player' ? before.player : active.enemies.find(enemy => enemy.id === event.targetId), 'impact', 330);
    }
    if (cues.length > 8) cues.splice(0, cues.length - 8);
  }

  const companionBoots = {
    keyleth: 'trail-boots', vexahlia: 'swift-boots', percival: 'trail-boots',
    caleb: 'trail-boots', beau: 'swift-boots', fearne: 'trail-boots', orym: 'swift-boots',
    caduceus: 'trail-boots', pike: 'trail-boots', laudna: 'trail-boots',
  };

  function sceneryAt(active, x, z) {
    const px = x + .5, pz = z + .5, tx = Math.floor(px), tz = Math.floor(pz);
    const scenery = outdoorScenery(active);
    for (let row = tz - 1; row <= tz + 1; row++) for (let column = tx - 1; column <= tx + 1; column++) {
      if (column < 0 || column >= active.map.width) continue;
      const prop = scenery.get(row * active.map.width + column);
      if (prop?.radius && Math.hypot(px - prop.x, pz - prop.z) < prop.radius + .22 / outdoorScale + .035) return prop;
    }
    return null;
  }

  function steerAroundScenery(active, member, target) {
    if (member.detour && Math.hypot(member.detour[0] - member.x, member.detour[1] - member.z) > .055) return member.detour;
    member.detour = null;
    const dx = target[0] - member.x, dz = target[1] - member.z;
    const distance = Math.hypot(dx, dz);
    if (distance < .08) return target;
    const ux = dx / distance, uz = dz / distance;
    for (let ahead = .08; ahead <= Math.min(.65, distance); ahead += .07) {
      const prop = sceneryAt(active, member.x + ux * ahead, member.z + uz * ahead);
      if (!prop) continue;
      const clearance = prop.radius + .22 / outdoorScale + .13;
      const cx = prop.x - .5, cz = prop.z - .5;
      const candidates = [-1, 1].map(side => [
        cx - ux * clearance * .30 - uz * clearance * side,
        cz - uz * clearance * .30 + ux * clearance * side,
      ]).sort(([ax, az], [bx, bz]) =>
        Math.hypot(ax - member.x, az - member.z) - Math.hypot(bx - member.x, bz - member.z));
      member.detour = candidates.find(([x, z]) => !sceneryAt(active, x, z) &&
        active.map.cells[Math.round(z)]?.[Math.round(x)] === '.') ?? null;
      return member.detour ?? target;
    }
    return target;
  }

  function walkFollowers(session, active, playerX, playerZ, motion, time) {
    const map = `${session.location}:${active.id}`;
    const key = `${session.seed}:${active.regionId ?? ''}:${map}`;
    if (motion.followers?.key !== key) motion.followers = { key, time, members: new Map() };
    const { members } = motion.followers;
    const dt = Math.max(0, Math.min(.05, (time - motion.followers.time) / 1000));
    motion.followers.time = time;
    motion.followersMoving = false;
    const party = session.campaign.party ?? [];
    for (const id of members.keys()) if (!party.includes(id)) members.delete(id);
    const content = window.AfterglowRpgContent, engine = window.AfterglowRpgEngine;
    let leader = { x: playerX, z: playerZ };
    for (const id of party) {
      const definition = content.campaign.companions.find(entry => entry.id === id);
      if (!definition) continue;
      let member = members.get(id);
      if (!member) {
        const saved = session.campaign.followerPositions?.[id];
        if (saved?.map !== map) continue;
        member = { x: saved.x, z: saved.y, stride: 0, gait: 0, fx: 0, fz: 1 };
        members.set(id, member);
      }
      const equipment = { boots: companionBoots[id], ...session.campaign.companionEquipment?.[id] };
      member.equipment = equipment;
      const gearSpeed = Object.values(equipment).reduce((total, item) =>
        total + (content.items.find(entry => entry.id === item)?.speed ?? 0), 0);
      const runSpeed = 3.15 + .48 * ((definition.followSpeed ?? 1) - 1) + .28 * gearSpeed;
      const gap = active.terrain ? .70 : .90;
      const distance = Math.hypot(leader.x - member.x, leader.z - member.z);
      const goalX = Math.round(leader.x), goalZ = Math.round(leader.z);
      let target = member.route?.[0] ?? [leader.x, leader.z];
      while (member.route?.length && Math.hypot(target[0] - member.x, target[1] - member.z) < .12) {
        member.route.shift();
        target = member.route[0] ?? [leader.x, leader.z];
      }
      if (active.terrain) target = steerAroundScenery(active, member, target);
      const dx = target[0] - member.x, dz = target[1] - member.z;
      const speed = Math.min(runSpeed, Math.max(0, (distance - gap) * 5));
      if (!dt) motion.followersMoving ||= speed > .01;
      if (dt) {
        const next = driveCampaign(active, member, member, speed ? dx : 0, speed ? dz : 0, speed, dt);
        const moved = Math.hypot(next.x - member.x, next.z - member.z);
        if (moved > .0005) {
          member.fx = (next.x - member.x) / moved;
          member.fz = (next.z - member.z) / moved;
          member.stride += moved * (active.terrain ? outdoorScale : 1) * 15;
        }
        member.gait += (Math.min(1, moved / dt * 1.1) - member.gait) * Math.min(1, dt * 16);
        member.x = next.x;
        member.z = next.z;
        if (speed > .35 && moved < dt * speed * .25 &&
          (member.goalX !== goalX || member.goalZ !== goalZ || time - (member.pathTime ?? 0) > 350)) {
          member.goalX = goalX;
          member.goalZ = goalZ;
          member.pathTime = time;
          member.detour = null;
          member.route = engine.pathBetween(active.map, { x: Math.round(member.x), y: Math.round(member.z) },
            { x: goalX, y: goalZ }, (x, z) => active.enemies.some(enemy => enemy.x === x && enemy.y === z) ||
              Boolean(active.terrain && sceneryAt(active, x, z)));
          if (member.route.length && Math.hypot(member.route[0][0] - member.x, member.route[0][1] - member.z) > 1.03) {
            member.route.unshift([Math.round(member.x), Math.round(member.z)]);
          }
        }
        motion.followersMoving ||= moved > .0005 || member.gait > .02 || speed > .35 && Boolean(member.detour || member.route?.length);
      }
      leader = member;
    }
    return members;
  }

  function animateEffects(motion, time) {
    if (motion.reveal && time - motion.reveal.start >= 1800) motion.reveal = null;
    if (motion.cues?.length) motion.cues = motion.cues.filter(cue => time - cue.start < cue.duration);
    if (motion.actorSteps) {
      for (const [id, step] of motion.actorSteps) if (time - step.time >= step.duration) motion.actorSteps.delete(id);
    }
    return Boolean(motion.reveal || motion.cues?.length || motion.actorSteps?.size);
  }

  function sparks(ctx, project, x, z, progress, hostile = false) {
    ctx.strokeStyle = hostile ? '#fca885' : '#ffe0a1';
    ctx.globalAlpha = Math.max(0, 1 - progress);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const angle = i * 2.39996, distance = .14 + progress * (.34 + i % 3 * .19);
      const dx = Math.cos(angle), dz = Math.sin(angle), h = .48 + progress * (1 - progress) * (i % 4);
      const [a, b] = project([x + dx * distance, h, z + dz * distance]);
      const [c, d] = project([x + dx * (distance + .08), h + .04, z + dz * (distance + .08)]);
      ctx.moveTo(a, b); ctx.lineTo(c, d);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawCampaignEffects(ctx, project, active, playerX, playerZ, motion, time) {
    const t = time / 1000;
    ctx.save();
    const shrine = active.actors?.find(actor => actor.id === 'healer' && Math.hypot(actor.x - playerX, actor.y - playerZ) < 4.5);
    const activeCues = (motion?.cues ?? []).filter(cue => cue.floor === active.id);
    const seen = (x, z) => project([x, .4, z])[2] > .65;
    if (shrine) {
      const [x, y, depth] = project([shrine.x + .5, .52, shrine.y + .5]);
      const [edge] = project([shrine.x + 1, .52, shrine.y + .5]);
      const radius = Math.abs(edge - x), ratio = ctx.getTransform().a;
      if (depth > .35 && radius > 4 && x * ratio > 0 && x * ratio < ctx.canvas.width) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(x, y, radius, radius * .85, 0, 0, Math.PI * 2);
        ctx.clip();
        const size = radius * 2, shift = Math.sin(t * 3) * radius * .13;
        ctx.globalAlpha = .36;
        ctx.drawImage(ctx.canvas, (x - radius) * ratio, (y - radius) * ratio, size * ratio, size * ratio,
          x - radius + shift, y - radius, size, size);
        ctx.restore();
      }
    }
    if (shrine && !activeCues.some(cue => cue.kind === 'ward')) {
      activeCues.push({ x: shrine.x + .5, z: shrine.y + .5, start: time - 320, duration: 1200, kind: 'idle' });
    }
    for (const cue of activeCues) {
      if (!seen(cue.x, cue.z)) continue;
      const p = Math.min(1, Math.max(0, (time - cue.start) / cue.duration));
      if (cue.kind === 'impact') { sparks(ctx, project, cue.x, cue.z, p); continue; }
      if (cue.kind === 'roots') {
        ctx.strokeStyle = '#b3c68a';
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = Math.sin(Math.PI * p) * .85;
        for (let branch = 0; branch < 7; branch += 1) {
          const heading = branch * 2.39996;
          ctx.beginPath();
          for (let i = 0; i <= 12; i += 1) {
            const f = i / 12, distance = f * (1.5 + branch % 3 * .22) * Math.min(1, p * 1.7);
            const angle = heading + Math.sin(f * 6 + branch) * .32;
            const [x, y] = project([cue.x + Math.cos(angle) * distance, .025, cue.z + Math.sin(angle) * distance]);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        continue;
      }
      const idle = cue.kind === 'idle';
      ctx.strokeStyle = '#a9eee0';
      ctx.lineWidth = idle ? 1 : 1.7;
      ctx.globalAlpha = idle ? .32 : Math.sin(p * Math.PI) * .85;
      for (let ring = 0; ring < 3; ring += 1) {
        const radius = .42 + ring * .15 + (idle ? 0 : p * .52);
        ctx.beginPath();
        for (let i = 0; i <= 32; i += 1) {
          const angle = i * Math.PI * 2 / 32;
          const [x, y] = project([cue.x + Math.cos(angle) * radius,
            .12 + ring * .23 + .075 * Math.sin(angle * 4 + t * 3 + ring), cue.z + Math.sin(angle) * radius]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawReveal(ctx, width, height, reveal, time) {
    const p = Math.min(1, Math.max(0, (time - reveal.start) / 1800));
    ctx.save();
    ctx.fillStyle = `rgba(9, 17, 23, ${.68 * (1 - p)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height * .45);
    ctx.strokeStyle = '#acded3';
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = Math.sin(p * Math.PI) * .84;
    for (let i = 0; i < 7; i += 1) {
      const radius = Math.min(width, height) * (.06 + i * .037) * (1 + p * 1.15);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * .66, p * 1.1 + i * .15, i * .65, Math.PI * 1.6 + i * .65);
      ctx.stroke();
    }
    ctx.globalAlpha = Math.min(1, (1 - p) * 4);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5ebd3';
    ctx.font = '600 22px system-ui';
    ctx.fillText(reveal.name, 0, height * .28);
    ctx.font = '12px system-ui';
    ctx.fillText('Esc to skip', 0, height * .34);
    ctx.restore();
  }

  function clipSector(points, x, z, w, d) {
    for (const [axis, edge, sign] of [[0, x, 1], [0, x + w, -1], [1, z, 1], [1, z + d, -1]]) {
      const clipped = [];
      let previous = points.at(-1);
      for (const point of points) {
        const inside = (point[axis] - edge) * sign >= 0;
        const wasInside = (previous[axis] - edge) * sign >= 0;
        if (inside !== wasInside) {
          const t = (edge - previous[axis]) / (point[axis] - previous[axis]);
          clipped.push(previous.map((value, i) => i === axis ? edge : value + (point[i] - value) * t));
        }
        if (inside) clipped.push(point);
        previous = point;
      }
      points = clipped;
    }
    return points;
  }

  const ringDirections = new Map();
  function directionsForRing(sides) {
    if (!ringDirections.has(sides)) ringDirections.set(sides, Array.from({ length: sides }, (_, i) => {
      const angle = (i + .5) * Math.PI * 2 / sides;
      return [Math.cos(angle), Math.sin(angle)];
    }));
    return ringDirections.get(sides);
  }

  function scene(project, width, height) {
    const faces = [], surfaces = new Map(), shaded = new Map();
    let exposure = 1;
    function setExposure(value) { exposure = Math.round(value * 12) / 12; }
    const near = .35;
    function screenCode(x, y) {
      return (x < -1 ? 1 : 0) | (x > width + 1 ? 2 : 0) | (y < -1 ? 4 : 0) | (y > height + 1 ? 8 : 0);
    }
    function clipNear(points) {
      const clipped = [];
      let previous = points.at(-1);
      for (const point of points) {
        if ((point[2] >= near) !== (previous[2] >= near)) {
          const t = (near - previous[2]) / (point[2] - previous[2]);
          const coordinate = axis => (previous[axis] * previous[2] * (1 - t) + point[axis] * point[2] * t) / near;
          clipped.push([coordinate(0), coordinate(1), near]);
        }
        if (point[2] >= near) clipped.push(point);
        previous = point;
      }
      return clipped;
    }
    function visibleBounds(x, z, half, tall) {
      let clip = 15, inFront = false, behind = false;
      for (const dx of [-half, half]) for (const dz of [-half, half]) for (const y of [0, tall]) {
        const [sx, sy, depth] = project([x + dx, y, z + dz]);
        if (depth >= near) { inFront = true; clip &= screenCode(sx, sy); }
        else behind = true;
      }
      return inFront && (behind || !clip);
    }
    function limb(from, to, widthA, depthA, widthB, depthB, colors, sides = 6, smooth = false) {
      const [dx, dy, dz] = to.map((value, i) => value - from[i]);
      const flat = Math.hypot(dx, dz), length = Math.hypot(dx, dy, dz);
      if (!length) return;
      const ux = flat > .00001 ? dz / flat : 1, uz = flat > .00001 ? -dx / flat : 0;
      const vx = dy * uz / length, vy = (dz * ux - dx * uz) / length, vz = -dy * ux / length;
      const ring = (point, w, d) => directionsForRing(sides).map(([u, v]) =>
        project([point[0] + ux * w * u + vx * d * v, point[1] + vy * d * v, point[2] + uz * w * u + vz * d * v]));
      const a = ring(from, widthA, depthA), b = ring(to, widthB, depthB);
      const shades = smooth ? limbShades(colors, sides) : colors;
      for (let i = 0; i < sides; i += 1) {
        const j = (i + 1) % sides, p = b[i], q = b[j], r = a[i];
        if ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0) {
          projectedPolygon([p, q, a[j], r], shades[i % shades.length]);
        }
      }
      projectedPolygon(b, colors[0]);
    }
    function polygon(vertices, color, outlined = false, decals = [], ground = false) {
      projectedPolygon(vertices.map(project), color, outlined, decals, ground);
    }
    function projectedPolygon(points, color, outlined = false, decals = [], ground = false) {
      if (points.some(point => point[2] < near)) points = clipNear(points);
      if (points.length < 3) return;
      let clip = 15, distance = 0;
      for (const [x, y, depth] of points) {
        clip &= screenCode(x, y);
        distance += depth;
      }
      if (clip) return;
      if (exposure < 1 && typeof color === 'string' && color.length === 7 && color[0] === '#') {
        const key = color + ':' + exposure;
        if (!shaded.has(key)) {
          const rgb = parseInt(color.slice(1), 16);
          shaded.set(key, '#' + [16, 8, 0].map(shift =>
            Math.round(((rgb >> shift) & 255) * exposure).toString(16).padStart(2, '0')).join(''));
        }
        color = shaded.get(key);
      }
      if (ground >= 1.5 && !outlined && !decals.length) {
        let batch = surfaces.get(ground);
        if (!batch) { batch = new Map(); surfaces.set(ground, batch); }
        if (!batch.has(color)) batch.set(color, []);
        batch.get(color).push(points);
        return;
      }
      faces.push({ points, color, outlined, decals, ground, distance: distance / points.length });
    }

    function box(x, z, y, w, d, h, colors, angle = 0, decals = [], outlined = true) {
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
        [x + u * w / 2 * cos - v * d / 2 * sin, z + u * w / 2 * sin + v * d / 2 * cos]);
      const top = corners.map(([x, z]) => project([x, y + h, z]));
      const base = corners.map(([x, z]) => project([x, y, z]));
      projectedPolygon(top, colors[0], outlined, decals);
      for (let i = 0; i < 4; i += 1) {
        const j = (i + 1) % 4;
        const a = top[i], b = top[j], c = base[i];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) {
          projectedPolygon([top[i], top[j], base[j], base[i]], colors[1 + i % 2], outlined);
        }
      }
    }

    function faceted(x, z, y, w, d, h, colors, angle = 0, shape = {}) {
      const { sides = 6, base = .84, crown = .68, shoulder = .72, irregularity = 0 } = shape;
      const turn = Math.sin(angle), facing = Math.cos(angle);
      function ring(radius, height) {
        return directionsForRing(sides).map(([cos, sin], i) => {
          const noise = irregularity ? Math.sin(i * 13.71 + x * 15.17 + z * 29.7) : 0;
          const span = radius * (1 + irregularity * noise);
          const u = cos * w * .5 * span, v = sin * d * .5 * span;
          return project([x + u * facing - v * turn, y + h * height + h * irregularity * noise * .14, z + u * turn + v * facing]);
        });
      }
      const foot = ring(base, 0), widest = ring(1, shoulder), top = ring(crown, 1);
      function band(upper, lower, lit, shade) {
        for (let i = 0; i < sides; i += 1) {
          const next = (i + 1) % sides;
          const a = upper[i], b = upper[next], c = lower[i];
          if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) {
            projectedPolygon([upper[i], upper[next], lower[next], lower[i]], i % 2 ? lit : shade);
          }
        }
      }
      band(widest, foot, colors[2], colors[1]);
      band(top, widest, colors[0], colors[2]);
      if (irregularity) {
        const peak = project([x + w * irregularity * .18, y + h * (1 + irregularity * .17), z]);
        for (let i = 0; i < sides; i += 1) projectedPolygon([top[i], top[(i + 1) % sides], peak], i % 2 ? colors[0] : colors[2]);
      } else projectedPolygon(top, colors[0]);
    }

    function paint(ctx, width, height) {
      const backdrop = ctx.createLinearGradient(0, 0, 0, height);
      backdrop.addColorStop(0, '#283b3b');
      backdrop.addColorStop(.64, '#101c23');
      backdrop.addColorStop(1, '#080f18');
      ctx.fillStyle = backdrop;
      ctx.fillRect(0, 0, width, height);
      function path(points) {
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
        ctx.closePath();
      }
      function fill(points, color) {
        ctx.beginPath();
        path(points);
        ctx.fillStyle = color;
        ctx.fill();
      }
      for (const layer of [...surfaces.keys()].sort((a, b) => b - a)) {
        for (const [color, paths] of surfaces.get(layer)) {
          ctx.beginPath();
          for (const points of paths) path(points);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = .65;
          ctx.stroke();
        }
      }
      faces.sort((a, b) => Number(b.ground) - Number(a.ground) || b.distance - a.distance);
      for (const { points, color, outlined, decals, ground } of faces) {
        fill(points, color);
        if (ground) {
          // Canvas antialiasing can leave a hairline between adjacent ground faces.
          ctx.strokeStyle = color;
          ctx.lineWidth = .65;
          ctx.stroke();
        }
        if (outlined) {
          ctx.strokeStyle = 'rgba(8, 18, 24, .28)';
          ctx.lineWidth = .75;
          ctx.stroke();
        }
        for (const decal of decals) {
          let projected = decal.points.map(project);
          if (projected.some(point => point[2] < near)) projected = clipNear(projected);
          if (projected.length >= 3) fill(projected, decal.color);
        }
      }
    }
    return { box, faceted, limb, paint, polygon, project, setExposure, visibleBounds };
  }

  const companionLooks = {
    keyleth: ['#8fa261', '#b16145', 'branches'], vexahlia: ['#527c81', '#272e37', 'bow'],
    percival: ['#4c5574', '#d2d4ce', 'spectacles'], caleb: ['#98694e', '#a75b40', 'book'],
    beau: ['#507e9b', '#493527', 'sash'], fearne: ['#9aab70', '#d6bfa5', 'horns'],
    orym: ['#839a70', '#695845', 'shield'], caduceus: ['#8d8eaa', '#b97889', 'staff'],
    pike: ['#bbad82', '#d9d0a9', 'shield'], laudna: ['#5e4a64', '#36303b', 'ribbon'],
  };

  const npcLooks = {
    merchant: ['#716348', '#4b352c', 'bag'],
    'missing-merchant': ['#786651', '#493936', 'bag'],
    'campaign-guide': ['#546c75', '#8b6d57', 'staff'],
    healer: ['#6c8275', '#b7a994', 'staff'],
    archer: ['#615542', '#3b312d', 'bow'],
    mage: ['#5a506c', '#483e46', 'staff'],
    boss: ['#474654', '#26252d', 'crown'],
  };

  const shadedLimbs = new Map();
  function limbShades(colors, sides) {
    const key = [sides, colors[0], colors[1]].join(':');
    let shades = shadedLimbs.get(key);
    if (!shades) {
      const lit = parseInt(colors[0].slice(1), 16), dark = parseInt(colors[1].slice(1), 16);
      shades = directionsForRing(sides).map(([u, v], i, ring) => {
        const [nextU, nextV] = ring[(i + 1) % sides];
        const light = .54 + .18 * (u + nextU) - .14 * (v + nextV);
        return '#' + [16, 8, 0].map(shift => {
          const a = (dark >> shift) & 255, b = (lit >> shift) & 255;
          return Math.round(a + (b - a) * light).toString(16).padStart(2, '0');
        }).join('');
      });
      shadedLimbs.set(key, shades);
    }
    return shades;
  }

  function rigPerson({ limb, faceted, polygon, project }, actor, cloth) {
    const { x = 0, z = 0, y = 0, fx = 0, fz = 1, action, stride, id, character, equipment = {} } = actor;
    const look = companionLooks[id?.replace('companion-', '')] ?? npcLooks[id];
    const outfit = characterCloth[character?.color] ?? cloth;
    const fullHeight = id === 'companion-orym' || id === 'companion-pike' ? .82 :
      id === 'companion-fearne' || id === 'companion-caduceus' ? 1.12 : 1;
    const breath = Math.sin(actor.idle ?? 0);
    const height = fullHeight * (action === 'dodge' ? .63 : 1);
    const horizontal = actor.groundScale ?? 1;
    const angle = Math.atan2(-fx, fz), sin = Math.sin(angle), cos = Math.cos(angle);
    function point(u, v, w) {
      return [x + (u * cos - w * sin) / horizontal, y + v * height + Math.max(0, v - .42) * breath * .023, z + (u * sin + w * cos) / horizontal];
    }
    const pixels = Math.abs(project(point(0, 1, 0))[1] - project(point(0, 0, 0))[1]);
    const sides = pixels > 105 ? 12 : pixels > 44 ? 8 : 5;
    const segment = (from, to, a, b, colors, aspect = .78) => {
      limb(point(...from), point(...to), a / horizontal, a * aspect / horizontal,
        b / horizontal, b * aspect / horizontal, colors, sides, sides > 5);
    };
    const metal = ['#c8cbd1', '#7e9095', '#56636d'];
    const bronze = ['#d0b891', '#876d52', '#b29c76'];
    const leather = ['#8a6652', '#503d39', '#745343'];
    const skin = ['#dbb294', '#bc8b74', '#915f54'];
    const shade = actor.flash > 0 ? '#f4cda7' : look?.[0] ?? outfit[0];
    const fabric = equipment.body === 'chain-shirt' ? metal : equipment.body === 'mystic-robe' ? ['#ae8ea2', '#695671', '#89677b'] :
      equipment.body === 'travel-coat' ? leather : [shade, outfit[1] ?? '#455a59', outfit[2] ?? shade];
    const hair = look?.[1] ?? (id === 'merchant' ? '#62392f' : '#474348');
    const step = Math.sin(stride ?? 0) * (actor.gait ?? 1), swing = action === 'attack' ? -.52 : action === 'recover' ? .58 : .02;
    const raised = action === 'windup' ? .24 : action === 'attack' ? .12 : 0;
    const robe = equipment.body === 'mystic-robe' || look && ['branches', 'horns', 'staff', 'ribbon', 'book'].includes(look[2]);
    const legs = equipment.legs === 'iron-greaves' ? metal : ['#697478', '#394951', '#4c595f'];
    const boots = equipment.boots === 'windrunner-boots' ? ['#91cec2', '#487f82', '#548d91'] :
      equipment.boots === 'swift-boots' ? ['#a18eae', '#6d617a', '#796985'] : leather;
    for (const side of [-1, 1]) {
      const phase = step * side, foot = [.082 * side, .056 + Math.max(0, phase) * .065, phase * .116];
      const knee = [.089 * side, .258 + Math.max(0, phase) * .031, phase * .047 + .04];
      segment(foot, knee, .046, .052, legs);
      segment([knee[0], knee[1] - .028, knee[2] - .005], [.086 * side, .43, 0], .050, .069, legs);
      segment([foot[0], foot[1] - .025, foot[2] + .065], [foot[0], foot[1] + .09, foot[2] - .018], .053, .045, boots);
    }
    segment([0, robe ? .25 : .41, .015], [0, .55, 0], robe ? .159 : .118, .108, fabric);
    segment([0, .52, 0], [0, .71, -.009], .108, look?.[2] === 'shield' ? .156 : .137, fabric);
    segment([0, .485, .003], [0, .51, .003], .121, .115, leather);
    segment([0, .695, 0], [0, .781, .008], .058, .057, skin);
    segment([0, .756, .026], [0, .826, .016], .047, .077, skin, .91);
    segment([0, .824, .016], [0, .92, .003], .077, .069, skin, .96);
    const head = equipment.head === 'bronze-helm' ? 'helmet' : equipment.head === 'scout-hood' ? 'hood' :
      equipment.head === 'leather-cap' ? 'cap' : character?.head ?? (look?.[2] === 'crown' ? 'helmet' : id === 'mage' || id === 'archer' ? 'hood' : 'bare');
    const headColors = head === 'helmet' ? bronze : head === 'hood' ? fabric : head === 'cap' ? leather : [hair, '#403137', hair];
    segment([0, .866, -.019], [0, .929, -.013], head === 'hood' ? .090 : .079, .075, headColors, 1);
    segment([0, .926, -.013], [0, .957, -.009], .075, .047, headColors, 1);
    if (head !== 'helmet' && pixels > 55 && fz > 0) {
      polygon([point(-.051, .859, .058), point(-.022, .860, .078), point(-.022, .853, .078), point(-.048, .853, .062)], '#544451');
      polygon([point(.022, .860, .078), point(.051, .859, .058), point(.048, .853, .062), point(.022, .853, .078)], '#544451');
    } else if (head === 'helmet') {
      polygon([point(-.071, .871, .064), point(.071, .871, .064), point(.060, .837, .084), point(-.060, .837, .084)], metal[2]);
    }
    if (look?.[2] === 'crown') for (const side of [-1, 1]) {
      segment([side * .055, .917, .014], [side * .079, 1.06, .013], .023, .004, bronze);
    }
    const prop = look?.[2] ?? (id === 'merchant' || id === 'missing-merchant' ? 'bag' :
      id === 'healer' || id === 'campaign-guide' ? 'staff' : null);
    for (const side of [-1, 1]) {
      const reach = side === 1 ? swing : 0;
      const elbow = [side * (.169 - reach * .10), .548 + (side === 1 ? raised * .38 : 0), step * -side * .065];
      const hand = [side * .181 - reach * .20, .431 + breath * .009 + (side === 1 ? raised : 0), .057 + step * -side * .075 + Math.abs(reach) * .236];
      segment(elbow, [side * .122, .683, -.020], .040, .053, fabric);
      segment(hand, [elbow[0], elbow[1] + .033, elbow[2]], .036, .047, equipment.body === 'chain-shirt' ? metal : fabric);
      segment([hand[0], hand[1] - .024, hand[2]], [hand[0], hand[1] + .016, hand[2]], .039, .043, skin);
      if (side < 0 && (equipment.offhand || prop === 'shield')) {
        const shield = equipment.offhand === 'iron-shield' ? metal : equipment.offhand === 'dawn-vow' ? bronze : leather;
        const wide = equipment.offhand === 'iron-shield' ? .151 : .112;
        segment([hand[0], hand[1], hand[2] + .016], [hand[0], hand[1], hand[2] + .068], wide, wide * 1.25, shield, 1.22);
      }
      if (side !== 1) continue;
      const weapon = equipment.weapon ?? (actor.training ? 'iron-sword' : null);
      if (weapon === 'moonstring' || prop === 'bow') {
        const bottom = [hand[0], hand[1] - .23, hand[2] + .015], middle = [hand[0] + .077, hand[1], hand[2] + .037];
        const top = [hand[0], hand[1] + .25, hand[2] + .02];
        segment(bottom, middle, .015, .022, bronze); segment(middle, top, .022, .009, bronze);
        segment(bottom, top, .005, .005, metal);
      } else if (weapon) {
        const blade = ['dawnrender', 'emberblade', 'cinderbrand'].includes(weapon) ? ['#f1c382', '#bd6c53', '#eaa66f'] :
          weapon === 'aeon-edge' ? ['#cbb6e3', '#827aa2', '#ab90c0'] : weapon === 'rusty-sword' ? leather : metal;
        const edge = [hand[0] + .106, hand[1] + raised * .29 - .049, hand[2] + .047];
        const tip = [hand[0] + .155 + swing * .32, hand[1] + raised * 1.37 - (raised ? .03 : .258), hand[2] + .22];
        segment([hand[0] - .047, hand[1] + .027, hand[2]], edge, .016, .020, bronze);
        segment(edge, tip, blade === metal ? .030 : .047, .003, blade, .41);
      } else if (prop === 'staff') {
        segment([hand[0], .026, hand[2]], [hand[0] + .06, .91, hand[2]], .018, .023, leather);
        segment([hand[0] + .06, .90, hand[2]], [hand[0] + .065, 1.02, hand[2]], .053, .018, ['#b6ccbd', '#698285']);
      } else if (prop === 'bag' || prop === 'book') {
        segment([hand[0], .249, hand[2]], [hand[0], .426, hand[2]], .093, .074, leather);
      }
    }
    if (prop === 'horns' || prop === 'branches') {
      for (const side of [-1, 1]) {
        const bend = [side * .15, 1.012, -.029];
        segment([side * .077, .923, -.015], bend, .029, .025, bronze);
        segment(bend, [side * .164, 1.081, .051], .025, .006, bronze);
      }
    }
    if (equipment.amulet) segment([0, .585, .128], [0, .638, .132], .028, .023,
      equipment.amulet === 'red-moon' ? ['#dd797a', '#a44f5f'] : bronze);
    for (const [slot, side] of [['ring1', -1], ['ring2', 1]]) {
      if (pixels < 105 || !equipment[slot]) continue;
      const [rx, ry, rz] = point(side * .209, .414, .097);
      const ring = equipment[slot] === 'frost-ring' ? ['#afd0d6', '#7296a4', '#8fb6c0'] : bronze;
      faceted(rx, rz, ry, .053 / horizontal, .051 / horizontal, .025, ring);
    }
  }

  function rigAnimal({ limb }, x, z, heading, kind, size, gait, idle = 0) {
    const deer = kind === 'deer', small = kind === 'rat' || kind === 'hare';
    const coat = deer ? ['#bfa17f', '#906f57', '#ac8c72'] : small ?
      ['#a89b8a', '#67594e', '#887665'] : ['#a0a9a5', '#687577', '#818d89'];
    const dark = ['#586068', '#333c44', '#50545b'];
    const s = Math.sin(heading), c = Math.cos(heading);
    const point = ([u, y, v]) => [x + (u * c - v * s) * size, y * size, z + (u * s + v * c) * size];
    const joint = (a, b, w, d, u = w, v = d, colors = coat) =>
      limb(point(a), point(b), w * size, d * size, u * size, v * size, colors, 5);
    const belly = deer ? .48 : .36, neck = (deer ? .79 : .52) + Math.sin(idle) * .028;
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const step = side * end * gait, z = end * .23;
      const foot = [side * .132, .035 + Math.max(0, step) * .04, z + step * .12];
      const knee = [side * .133, belly * .48, z - end * .053 + step * .05];
      joint(foot, knee, .037, .043, .042, .053, dark);
      joint(knee, [side * .117, belly, z], .042, .055, .079, .089);
    }
    joint([0, belly + .025, -.36], [0, belly + .06, .29], .11, .13, .19, .148);
    joint([0, belly + .055, .24], [0, neck, .39], .131, .108, .073, .074);
    joint([0, neck, .33], [0, neck - .043, .60], .108, .097, .058, .053);
    joint([0, neck - .045, .592], [0, neck - .049, .624], .054, .057, .034, .040, dark);
    for (const side of [-1, 1]) joint([side * .071, neck + .045, .37],
      [side * .109, neck + (kind === 'hare' ? .32 : .17), .338], .043, .04, .009, .011);
    joint([0, belly + .09, -.337], [0, belly + .02, kind === 'rat' ? -.76 : -.55], .062, .066, .014, .021);
  }

  const creatureHeight = { slime: .42, skeleton: 1, guardian: 1.24 };

  function rigCreature({ limb, faceted }, x, z, angle, type, breath, gait, intent) {
    if (type === 'slime') {
      const stretch = (intent === 'windup' ? .11 : 0) + breath * .036 + Math.abs(gait) * .065;
      const width = .68 - stretch * .9;
      faceted(x, z, .018, width, width * .88, .31 + stretch,
        ['#a8a555', '#465a31', '#738749'], angle, { sides: 9, base: .79, crown: .31, shoulder: .29 });
      faceted(x + .07, z - .05, .23 + stretch, .14, .10, .05,
        ['#e6c26b', '#707644', '#c0aa58'], angle, { sides: 5, crown: .33 });
      return;
    }
    const stone = type === 'guardian';
    const bone = stone ? ['#899d91', '#455c58', '#657d71'] : ['#e1d3af', '#8b7b68', '#b6a789'];
    const dark = stone ? ['#78b7a1', '#364f54', '#547673'] : ['#655956', '#292a34', '#4b4044'];
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const point = ([u, y, v]) => [x + u * cos - v * sin, y, z + u * sin + v * cos];
    const joint = (a, b, w, end, colors = bone, depth = .8) =>
      limb(point(a), point(b), w, w * depth, end, end * depth, colors, 6, true);
    const hip = stone ? .49 : .44, chest = (stone ? .84 : .68) + breath * .015;
    const stance = stone ? .15 : .086;
    for (const side of [-1, 1]) {
      const step = gait * side, foot = [side * stance, .045 + Math.max(0, step) * .045, step * .13];
      const knee = [side * stance, hip * .46, step * .07 + .025];
      joint(foot, knee, stone ? .075 : .023, stone ? .085 : .027);
      joint(knee, [side * stance, hip, 0], stone ? .085 : .026, stone ? .104 : .031);
      joint([foot[0], foot[1], foot[2] + .065], foot, stone ? .078 : .029, stone ? .085 : .033);
      const shoulder = side * (stone ? .245 : .14), raise = intent === 'windup' ? .18 : 0;
      const elbow = [shoulder * 1.15, chest - .17 + raise, -.017 - step * .07];
      joint([shoulder, chest, 0], elbow, stone ? .12 : .036, stone ? .073 : .022);
      joint(elbow, [shoulder * 1.18, chest - .31 + raise * 1.4, .06 - step * .11], stone ? .072 : .024, stone ? .107 : .035);
    }
    joint([0, hip, 0], [0, chest + .05, 0], stone ? .126 : .034, stone ? .21 : .037);
    if (!stone) {
      joint([0, hip - .015, .005], [0, hip + .064, .005], .11, .085);
      for (const y of [.54, .60, .66]) joint([0, y + breath * .012, 0], [0, y + .022 + breath * .012, .012], .115, .106, bone, .67);
    } else {
      joint([0, chest - .11, .151], [0, chest + .027, .164], .04, .062, dark);
    }
    const head = chest + (stone ? .13 : .14);
    joint([0, head - .05, .03], [0, head + .02, .01], stone ? .08 : .048, stone ? .104 : .067);
    joint([0, head + .01, .01], [0, head + .111, 0], stone ? .112 : .073, stone ? .078 : .057);
    for (const side of [-1, 1]) joint([side * .032, head + .023, .066],
      [side * .032, head + .048, .066], .021, .022, dark);
  }

  const stone = ['#526565', '#253c40', '#344c4f'];
  const dungeonFloor = ['#2c4244', '#32494b', '#2f4547'];
  const interiorFloor = ['#272c2b', '#2b302d'];
  const carpetCache = new WeakMap();
  const torchCache = new WeakMap();

  function stoneMarks(face, seed, wall = false) {
    const [origin, edge, , base] = face;
    function point(u, v) {
      return origin.map((value, i) => value + (edge[i] - value) * u + (base[i] - value) * v);
    }
    const a = .12 + (seed * 17 % 7) * .07, b = .17 + (seed * 13 % 5) * .12;
    const color = wall ? 'rgba(176, 195, 176, .11)' : 'rgba(163, 178, 158, .10)';
    const marks = [
      { points: [point(a, b), point(a + .29, b + .025), point(a + .19, b + .061), point(a + .045, b + .04)], color },
    ];
    if (seed % 3 !== 0) marks.push({
      points: [point(.12, .81), point(.49, .73), point(.38, .79), point(.18, .836)],
      color: 'rgba(8, 23, 26, .17)',
    });
    return marks;
  }

  function carpetPattern(x, z, index) {
    const palette = [
      ['#512e36', '#805052', '#b39466', '#be7c65'],
      ['#344a46', '#496858', '#bea578', '#8aa181'],
      ['#3b394e', '#57516b', '#bda17a', '#9c7d9b'],
    ][index % 3];
    const marks = [];
    function rect(halfWidth, halfLength, color) {
      marks.push({ color, points: [[x - halfWidth, z - halfLength], [x + halfWidth, z - halfLength],
        [x + halfWidth, z + halfLength], [x - halfWidth, z + halfLength]] });
    }
    rect(.47, .66, palette[0]);
    rect(.435, .62, palette[2]);
    rect(.398, .58, palette[1]);
    rect(.34, .49, palette[0]);
    for (const offset of [-.31, 0, .31]) {
      const larger = offset === 0;
      marks.push({ color: palette[2], points: [[x, z + offset - .16], [x + (larger ? .27 : .19), z + offset],
        [x, z + offset + .16], [x - (larger ? .27 : .19), z + offset]] });
      marks.push({ color: palette[3], points: [[x, z + offset - .10], [x + .12, z + offset],
        [x, z + offset + .10], [x - .12, z + offset]] });
    }
    for (const side of [-1, 1]) for (let thread = -4; thread <= 4; thread += 1) {
      const u = x + thread * .093, v = z + side * .65;
      marks.push({ color: palette[2], points: [[u, v], [u + .016, v], [u + .02, v + side * .066], [u + .005, v + side * .066]] });
    }
    return marks;
  }

  function floorCarpets(active) {
    if (carpetCache.has(active)) return carpetCache.get(active);
    const carpets = new Map();
    let index = 0;
    for (const entry of active.decorations ?? []) {
      if (!['rug', 'carpet'].includes(entry.kind)) continue;
      const pattern = carpetPattern(entry.x + .5, entry.y + .5, index++);
      for (let z = entry.y - 1; z <= entry.y + 1; z += 1) {
        if (active.map.cells[z]?.[entry.x] !== '.') continue;
        const key = z * active.map.width + entry.x;
        const pieces = carpets.get(key) ?? [];
        for (const { points, color } of pattern) {
          const clipped = clipSector(points, entry.x, z, 1, 1);
          if (clipped.length >= 3) pieces.push({ points: clipped.map(([x, z]) => [x, 0, z]), color });
        }
        carpets.set(key, pieces);
      }
    }
    carpetCache.set(active, carpets);
    return carpets;
  }

  const characterCloth = {
    teal: ['#80c8ad', '#326e68', '#498e84'], rust: ['#c48666', '#704238', '#975b48'],
    violet: ['#a79bc5', '#584d78', '#786792'], moss: ['#a3b479', '#54633e', '#788458'],
  };
  function paintPortrait(canvas, character, equipment) {
    const { width, height } = canvas;
    const project = projection(width, height, { x: 0, z: 0 }, .49, 3.2, 1.45, 0);
    const mesh = scene(project, width, height);
    rigPerson(mesh, { fx: -.42, fz: .91, character, equipment }, characterCloth.teal);
    mesh.paint(canvas.getContext('2d'), width, height);
  }

  function draw(ctx, width, height, arena, game, camera) {
    const project = projection(width, height, camera, arena.elevation(camera.x) + .33);
    const mesh = scene(project, width, height);
    const { box, faceted, paint } = mesh;
    const { player, enemy } = game;
    const sectors = [];
    if (enemy.action === 'windup' && !game.result) sectors.push(sector(enemy, enemyReach, enemyArc, 'rgba(255, 96, 62, .52)'));
    if (player.action === 'recover' && player.elapsed < .12) sectors.push(sector(player, playerReach, .95, 'rgba(222, 249, 223, .48)'));
    for (let z = 0; z < arena.h; z += 1) {
      for (let x = 0; x < arena.w; x += 1) {
        const color = dungeonFloor[(x * 7 + z * 5) % dungeonFloor.length];
        const count = x === arena.treadStart ? 4 : 1;
        for (let i = 0; i < count; i += 1) {
          const size = 1 / count, mid = x + (i + .5) * size;
          const y = arena.elevation(mid);
          const decals = [];
          for (const area of sectors) {
            const clipped = clipSector(area.points, mid - size / 2, z, size, 1);
            if (clipped.length >= 3) decals.push({ points: clipped.map(([x, z]) => [x, y, z]), color: area.color });
          }
          box(mid, z + .5, -.22, size, 1, y + .22, [color, '#223536', '#24393b'], 0, decals);
        }
      }
      box(-.2, z + .5, -.22, .4, 1, .82, stone, 0, [], false);
      box(arena.w + .2, z + .5, -.22, .4, 1, 1.42, stone, 0, [], false);
    }
    for (let x = 0; x < arena.w; x += 1) {
      box(x + .5, -.23, -.22, 1, .46, 1.72 + arena.elevation(x + .5), stone, 0, [], false);
      box(x + .5, arena.h + .18, -.22, 1, .36, .49 + arena.elevation(x + .5), stone, 0, [], false);
    }
    faceted(pillar.x + pillar.w / 2, pillar.z + pillar.d / 2, 0, pillar.w, pillar.d, 1.48, stone, 0,
      { sides: 8, base: .98, crown: .91 });
    faceted(pillar.x + pillar.w / 2, pillar.z + pillar.d / 2, 1.48, .81, .81, .14, stone, 0,
      { sides: 8, crown: .83 });

    const idle = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : performance.now() * .0023;
    rigPerson(mesh, { ...player, idle, y: arena.elevation(player.x), training: true }, characterCloth.teal);
    rigPerson(mesh, { ...enemy, idle: idle && idle + 2, y: arena.elevation(enemy.x), training: true }, ['#b17864', '#6f4e4c', '#925e55']);

    paint(ctx, width, height);
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      if (player.flash > 0) sparks(ctx, project, player.x, player.z, 1 - player.flash / .19, true);
      if (enemy.flash > 0) sparks(ctx, project, enemy.x, enemy.z, 1 - enemy.flash / .19);
    }
  }

  function paintCampaign(ctx, width, height, session, active, playerX, playerZ, zoom, motion) {
    const map = active.map;
    const camera = { x: playerX + .5, z: playerZ + .5 };
    const time = performance.now();
    const followers = motion && walkFollowers(session, active, playerX, playerZ, motion, time);
    const reveal = motion?.reveal;
    const revealProgress = reveal ? Math.min(1, Math.max(0, (time - reveal.start) / 1800)) : 1;
    const glide = revealProgress * revealProgress * (3 - 2 * revealProgress);
    const world = session.location === 'world';
    const view = motion?.camera ?? camera;
    const phase = (session.seed % 101) * .063;
    function landscapePoint(x, z) {
      if (!world) return { x, z };
      // Apply the bend to terrain, landmarks, and actors in the same space.
      const road = Math.exp(-(((z - 10.5) / 3.8) ** 2));
      const river = Math.exp(-(((x - 18.5) / 3.6) ** 2));
      return { x: outdoorScale * (x + river * Math.sin(z * .51 - .9) * .52),
        z: outdoorScale * (z + road * (.54 * Math.sin(x * .36) + .24 * Math.sin(x * .17 + .7))) };
    }
    function elevation(x, z) {
      if (!world) return 0;
      const bank = Math.min(1, Math.abs(x - 18.5) / 3.2);
      const blend = bank * bank * (3 - 2 * bank);
      const hills = .37 * Math.sin(x * .39 + z * .18 + phase) + .26 * Math.cos(z * .70 - x * .16)
        + .19 * Math.sin(x * .89 - z * .48 + phase);
      return -.25 + (.37 + hills) * blend;
    }
    const chase = motion?.thirdPerson && !reveal;
    const yaw = chase ? motion.cameraYaw ?? 0 : 0;
    let chaseDistance = 3.7 / Math.sqrt(zoom);
    if (chase && !world) {
      for (let behind = .35; behind < chaseDistance; behind += .18) {
        const x = view.x + Math.sin(yaw) * behind, z = view.z + Math.cos(yaw) * behind;
        if (map.cells[Math.floor(z)]?.[Math.floor(x)] !== '.') {
          chaseDistance = Math.max(.90, behind - .18);
          break;
        }
      }
    }
    const tight = Math.max(0, 1 - chaseDistance / 3);
    const cameraProject = chase
      ? projection(width, height, landscapePoint(view.x, view.z), 1.14 - tight * .45 + elevation(view.x, view.z),
        chaseDistance, .64 + tight * -.24, 0, yaw, .19 + tight * .46)
      : projection(width, height, landscapePoint(view.x, view.z), .33 + elevation(view.x, view.z),
        (world ? 7.7 : 9) + (1 - glide) * 2.1, zoom, world ? .013 : .022);
    const columns = world ? new Map() : null;
    const project = world ? ([x, y, z]) => {
      const key = Math.round(x * 16384) * 1048576 + Math.round(z * 16384);
      let point = columns.get(key);
      if (!point) {
        const warped = landscapePoint(x, z);
        point = [warped.x, elevation(x, z), warped.z];
        columns.set(key, point);
      }
      return cameraProject([point[0], y + point[1], point[2]]);
    } : cameraProject;
    const mesh = scene(project, width, height);
    const { faceted: model, paint, polygon, visibleBounds } = mesh;
    const themes = window.AfterglowRpgContent.worldThemes;
    const theme = themes[active.regionId ?? (session.location === 'dungeon' ? session.campaign.regionId : null)] ?? themes['whispering-wilds'];
    const town = session.location === 'town';
    const rockCap = ctx.createLinearGradient(0, height * .12, width * .48, height * .94);
    rockCap.addColorStop(0, town ? theme.ground[1] : '#293335'); rockCap.addColorStop(1, town ? theme.ground[0] : '#171f25');
    const cliff = ctx.createLinearGradient(0, height * .18, width * .58, height);
    cliff.addColorStop(0, town ? '#343d3b' : '#171f25'); cliff.addColorStop(1, town ? '#252d2d' : '#10181e');
    const carpets = floorCarpets(active);
    const rooms = active.rooms ?? [];
    const stoneTile = (x, z) => !world && map.cells[z]?.[x] === '#';
    const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const playable = (x, z) => map.cells[z]?.[x] === '.' || map.cells[z]?.[x] === '>';
    const windowCells = town ? new Set((active.windows ?? []).map(({ x, y }) => y * map.width + x)) : null;
    const wallHeight = (x, z) => {
      if (!stoneTile(x, z)) return 0;
      // The original arena has high back walls and a low foreground cutaway.
      return !windowCells?.has(z * map.width + x) && playable(x, z - 1) ? .49 : 1.72;
    };
    const wallVisible = (x, z) => stoneTile(x, z) &&
      (town || neighbors.some(([dx, dz]) => playable(x + dx, z + dz)));
    const hash = (x, z, salt = 0) => {
      const value = Math.sin(x * 127.1 + z * 311.7 + (session.seed + salt) * .017) * 43758.5453;
      return value - Math.floor(value);
    };
    const torchTiles = new Map(), torchModels = [];
    if (!world && !town) {
      let layout = torchCache.get(active);
      if (!layout) {
        layout = [];
        for (let z = 1; z < map.height - 1; z++) for (let x = 1; x < map.width - 1; x++) {
          if (map.cells[z][x] !== '.' || hash(x, z, 127) > .34 ||
            layout.some(light => Math.hypot(light.x - x, light.z - z) < 3.8)) continue;
          const wall = neighbors.find(([dx, dz]) => wallHeight(x + dx, z + dz) >= 1);
          if (!wall) continue;
          const [dx, dz] = wall, lit = [];
          for (let tz = z - 3; tz <= z + 3; tz++) for (let tx = x - 3; tx <= x + 3; tx++) {
            if (!playable(tx, tz) || Math.hypot(tx - x, tz - z) > 3.2) continue;
            let clear = true;
            for (let t = .125; t < 1; t += .125) {
              if (!playable(Math.round(x + (tx - x) * t), Math.round(z + (tz - z) * t))) { clear = false; break; }
            }
            if (clear) lit.push(tz * map.width + tx);
          }
          layout.push({ x, z, dx, dz, lit });
        }
        torchCache.set(active, layout);
      }
      for (const light of layout) {
        const { x, z, dx, dz, lit } = light;
        if (!visibleBounds(x + .5, z + .5, 3.5, 1.55)) continue;
        const px = x + .5 + dx * .39, pz = z + .5 + dz * .39;
        const flicker = motion?.reducedEffects ? 1 : 1 + .09 * Math.sin(time * .023 + x) + .045 * Math.sin(time * .047 + z);
        torchModels.push({ px, pz, dx, dz, flicker });
        const [sx, sy, depth] = project([px, .12, pz]);
        if (depth < .43) continue;
        const radius = Math.min(width, height) * 2.9 / depth;
        const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
        glow.addColorStop(0, 'rgba(255,167,74,' + .52 * flicker + ')');
        glow.addColorStop(.42, 'rgba(238,125,51,' + .25 * flicker + ')');
        glow.addColorStop(1, 'rgba(218,91,38,0)');
        for (const key of lit) {
          const lights = torchTiles.get(key) ?? [];
          lights.push({ glow, x: px, z: pz });
          torchTiles.set(key, lights);
        }
      }
    }
    const windows = town ? (active.windows ?? []).flatMap(({ x, y: z }) => {
      const room = rooms.find(room => x >= room.x && x < room.x + room.w &&
        (z === room.y - 1 || z === room.y + room.h));
      if (!room || !visibleBounds(x + .5, z + .5, 3, 1.55)) return [];
      const direction = z < room.y ? 1 : -1, edge = z + (direction > 0 ? 1.012 : -.012);
      const cx = x + .5, end = edge + direction * 1.85;
      return [{ cx, edge, room, end, beam: [[cx - .23, edge], [cx + .23, edge],
        [cx + .80, end], [cx - .03, end]] }];
    }) : [];
    const playerDepth = project([camera.x, .58, camera.z])[2];
    const playerScreen = project([camera.x, .56, camera.z]);
    function treeVolume(x, z, size, angle) {
      const tall = 1.19 + size * .8;
      const [sx, sy, depth] = project([x, tall * .77, z]);
      const [px, py] = playerScreen;
      const obstruction = depth < playerDepth ? Math.max(0, 1 - Math.hypot((sx - px) / (width * .37), (sy - py) / (height * .53))) : 0;
      const opacity = 1 - obstruction * .80;
      const alpha = Math.round(opacity * 255).toString(16).padStart(2, '0');
      const tint = colors => opacity > .98 ? colors : colors.map(color => color + alpha);
      const bark = tint(['#856b57', '#4d453d', '#675749']);
      const leaves = tint([theme.ground[2], theme.ground[0], theme.ground[1]]);
      const bend = Math.sin(angle) * .24;
      mesh.limb([x, 0, z], [x + bend * .36, tall * .47, z], .118 * size, .104 * size, .079 * size, .073 * size, bark, 5);
      mesh.limb([x + bend * .36, tall * .47, z], [x + bend, tall * .85, z + .046], .079 * size, .073 * size, .034 * size, .039 * size, bark, 5);
      for (const side of [-1, 1]) {
        const branch = [x + bend + side * .22 * size, tall * (.70 + side * .035), z + Math.cos(angle + side) * .18];
        mesh.limb([x + bend * .47, tall * .52, z], branch, .047, .041, .018, .017, bark, 5);
        model(branch[0], branch[2], branch[1] - .26 * size, .69 * size, .62 * size, .68 * size, leaves, angle + side, { sides: 6, base: .55, crown: .49, shoulder: .46 });
      }
      model(x + bend, z, tall * .72, .76 * size, .71 * size, .79 * size, leaves, angle, { sides: 6, base: .51, crown: .47, shoulder: .47 });
    }
    const foliage = [theme.ground[2], theme.ground[0], theme.ground[1]];
    const rockColors = ['#8a8472', '#4d5550', '#69746a'];
    const timber = ['#9a7f62', '#4a3d37', '#6b5547'];
    const accent = [theme.accent, theme.ground[1], theme.accent];
    const stoneShape = { sides: 6, base: .85, crown: .41, shoulder: .57, irregularity: .19 };
    function rock(x, z, w, d, h, angle, base = -.06) {
      model(x, z, base, w, d, h, rockColors, angle, stoneShape);
    }
    function landmark(x, z) {
      const motif = theme.motif;
      if (motif === 'spires' || motif === 'beacons' || motif === 'banners') {
        for (const side of [-1, 1]) {
          const h = side < 0 ? 1.42 : 1.13, px = x + side * .37, pz = z + side * .13;
          rock(px, pz, .34, .36, h, side);
          if (motif === 'banners') {
            const edge = px + .37;
            polygon([[px, h - .21, pz], [edge, h - .26, pz + .11], [edge - .08, h - .65, pz + .16],
              [px, h - .53, pz]], theme.accent);
          } else model(px, pz, h - .02, .22, .22, .24, accent, side, { sides: 5, crown: .22 });
        }
      } else if (motif === 'wreck') {
        mesh.box(x, z, 0, .78, 1.1, .12, timber, .35, [], false);
        for (const offset of [-.36, -.12, .12, .36]) {
          for (const side of [-1, 1]) mesh.limb([x + side * .18, .08, z + offset],
            [x + side * .49, .41 + offset * .3, z + offset - .12], .046, .046, .025, .025, timber, 5);
        }
      } else if (motif === 'camp') {
        const peakA = [x, .68, z - .42], peakB = [x, .64, z + .38];
        for (const side of [-1, 1]) polygon([peakA, peakB, [x + side * .55, 0, z + .43],
          [x + side * .54, 0, z - .45]], side < 0 ? '#857054' : '#a58d66');
        polygon([peakA, [x - .54, 0, z - .45], [x, .03, z - .44]], '#67533f');
      } else {
        for (let i = 0; i < 4; i++) rock(x + .04 * i, z, .65 - i * .11, .49 - i * .08, .19, i, i * .15);
      }
    }
    function propVolume(x, z, kind, item) {
      if (kind === 'regional-landmark') { landmark(x, z); return; }
      if (kind === 'town-gate' || kind === 'forgotten-temple') {
        for (const side of [-1, 1]) rock(x + side * .45, z, .37, .45, 1.49, side);
        for (let i = 0; i <= 6; i++) {
          const angle = i * Math.PI / 6;
          model(x + Math.cos(angle) * .46, z, .95 + Math.sin(angle) * .46, .28, .44, .26, rockColors, angle);
        }
        return;
      }
      if (item) {
        const colors = item.includes('mana') ? ['#b398d8', '#514465', '#80669a'] : ['#d5ab70', '#694c40', '#a47b5c'];
        if (item.includes('potion') || item.includes('draught') || item.includes('tonic')) {
          model(x, z, .02, .24, .24, .30, colors, 0, { sides: 7, crown: .42 });
          model(x, z, .30, .10, .10, .09, timber);
        } else if (item.includes('boots')) {
          for (const side of [-1, 1]) mesh.box(x + side * .075, z, .02, .11, .23, .12, timber, side * .09, [], false);
        } else if (item.includes('buckler') || item.includes('shield')) {
          mesh.limb([x, .18, z - .03], [x, .18, z + .03], .17, .17, .14, .14, colors, 8);
        } else if (item.includes('ring')) {
          for (let j = 0; j < 6; j++) {
            const a = j * Math.PI / 3, b = a + Math.PI / 3;
            mesh.limb([x + .077 * Math.cos(a), .075, z + .077 * Math.sin(a)],
              [x + .077 * Math.cos(b), .075, z + .077 * Math.sin(b)], .019, .019, .019, .019, colors, 4);
          }
        } else mesh.box(x, z, .06, .29, .20, .14, colors, .35, [], false);
        return;
      }
      const tall = ['bookshelf', 'weaponrack', 'throne', 'altar'].includes(kind);
      const lit = ['lantern', 'candle', 'chandelier', 'hearth', 'brazier'].includes(kind);
      mesh.box(x, z, 0, tall ? .60 : .35, tall ? .34 : .29, tall ? .82 : .26, timber, 0, [], false);
      if (lit) model(x, z, .24, .16, .16, .28, ['#ffd693', '#9d5439', '#ed995b'], .3, { sides: 5, crown: .07 });
      else if (tall) for (const y of [.25, .52, .82]) mesh.box(x, z + .03, y, .66, .40, .035, timber, 0, [], false);
    }
    function outdoorLandscape() {
      // A broad, irregular low-poly surface replaces the map-cell checkerboard.
      // The 2D map still supplies biome and landmark coordinates, but its cells
      // are only sampled for broad terrain character, never drawn as squares.
      const step = 1.65;
      const groundColor = ctx.createLinearGradient(width * .12, height * .09, width * .66, height);
      theme.ground.forEach((color, i) => groundColor.addColorStop(i / 2, color));
      for (let z = 0; z < map.height; z += step) for (let x = 0; x < map.width; x += step) {
        const x2 = Math.min(map.width, x + step), z2 = Math.min(map.height, z + step);
        if (x2 - x < .4 || z2 - z < .4) continue;
        const cx = (x + x2) * .5, cz = (z + z2) * .5;
        if (!visibleBounds(cx, cz, step, 1)) continue;
        const a = [x, 0, z], b = [x2, 0, z], c = [x2, 0, z2], d = [x, 0, z2];
        polygon([a, b, c, d], groundColor, false, [], 3);
      }
      // Spline ribbons keep destinations in their familiar places while
      // letting the overland route wander naturally between them.
      const main = [[2.5, 10.5], [9, 10.5], [15, 10.5], [22, 10.5], [28, 10.5], [33.5, 10.5]];
      const north = [[22.5, 10.5], [22.5, 7], [22.5, 5.5], [22.75, 4.75], [23.5, 4.5],
        [27.5, 4.5], [28.25, 4.75], [28.5, 5.5], [28.5, 10.5]];
      const south = [[12.5, 10.5], [12.5, 15.5], [12.75, 16.25], [13.5, 16.5], [16.5, 16.5],
        [17.25, 16.25], [17.5, 15.5], [17.5, 10.5]];
      let ribbons = ribbonCache.get(active);
      if (!ribbons) { ribbons = new Map(); ribbonCache.set(active, ribbons); }
      function trail(points, width, color, layer = 1.5) {
        const cached = ribbons.get(color);
        if (cached) {
          for (const face of cached) polygon(face, color, false, [], layer);
          return;
        }
        const path = [];
        for (let i = 0; i < points.length - 1; i += 1) {
          const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
          for (let j = 0; j < 8; j += 1) {
            const t = j / 8, t2 = t * t, t3 = t2 * t;
            const catmull = k => .5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
            path.push([catmull(0), catmull(1)]);
          }
        }
        path.push(points[points.length - 1]);
        const edgeA = [], edgeB = [];
        path.forEach(([x, z], i) => {
          const before = path[Math.max(0, i - 1)], after = path[Math.min(path.length - 1, i + 1)];
          const dx = after[0] - before[0], dz = after[1] - before[1], len = Math.hypot(dx, dz) || 1;
          const wobble = 1 + (hash(i, points.length, 59) - .5) * .16;
          edgeA.push([x - dz / len * width * wobble, -.005, z + dx / len * width * wobble]);
          edgeB.push([x + dz / len * width * wobble, -.004, z - dx / len * width * wobble]);
        });
        const faces = edgeA.slice(1).map((point, i) => [edgeA[i], point, edgeB[i + 1], edgeB[i]]);
        ribbons.set(color, faces);
        for (const face of faces) polygon(face, color, false, [], layer);
      }
      const river = [[18.5, 0], [18.5, 5], [18.5, 10.5], [18.5, 16], [18.5, map.height]];
      trail(river, 1.35, '#344c50', 2.2);
      trail(river, 1.05, theme.water, 2);
      trail(river, .73, '#214758', 1.8);
      trail(main, .82, theme.path);
      trail(north, .58, '#5a503c');
      trail(south, .52, '#554b3a');

      // Scatter woodland props on a finer, offset sampling lattice. No object
      // is centered on a map tile, and the clearings around the roads remain open.
      for (const { kind, x, z, size, angle } of outdoorScenery(active).values()) {
        if (!visibleBounds(x, z, .9, 4.3)) continue;
        if (kind === 'tree') treeVolume(x, z, size, angle);
        else if (kind === 'rock') rock(x, z, .76 * size, .63 * size, .62 * size, angle);
        else {
          const spread = .15 * size, turnX = Math.cos(angle) * spread, turnZ = Math.sin(angle) * spread;
          model(x - turnX, z - turnZ, -.035, .46 * size, .43 * size, .39 * size, foliage, angle);
          model(x + turnX, z + turnZ, -.02, .56 * size, .50 * size, .51 * size, foliage, angle + .5);
        }
      }
      const [findX, findZ] = theme.find;
      if (visibleBounds(findX + .5, findZ + .36, .8, 1.7)) landmark(findX + .5, findZ + .36);
      // The map boundary has a visible ridgeline rather than an invisible stop.
      for (const [start, end] of [[[.2, .2], [map.width - .2, .2]], [[.2, map.height - .2], [map.width - .2, map.height - .2]],
        [[.2, .2], [.2, map.height - .2]], [[map.width - .2, .2], [map.width - .2, map.height - .2]]]) {
        const count = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 1.18);
        for (let i = 0; i <= count; i += 1) {
          const x = start[0] + (end[0] - start[0]) * i / count, z = start[1] + (end[1] - start[1]) * i / count;
          if (!visibleBounds(x, z, .95, 2.6)) continue;
          rock(x, z, 1.43, 1.12, 1.45 + hash(x, z, 103) * 1.05, hash(z, x, 113) * 6, -.2);
        }
      }
    }
    function wallMesh(x, z, height, seed, detailed) {
      const corners = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
      const exposed = neighbors.map(([dx, dz]) => !wallVisible(x + dx, z + dz));
      const rim = corners.map(([vx, vz]) => {
        const adjoining = [[vx - 1, vz - 1], [vx, vz - 1], [vx - 1, vz], [vx, vz]]
          .filter(([tx, tz]) => wallVisible(tx, tz));
        const elevation = adjoining.reduce((total, [tx, tz]) => total + wallHeight(tx, tz), 0) / adjoining.length;
        const roughness = Math.sin(vx * 13.1 + vz * 8.7);
        const bevel = .13 + .075 * (roughness + 1);
        const nx = adjoining.reduce((total, [tx]) => total + tx + .5 - vx, 0) / adjoining.length;
        const nz = adjoining.reduce((total, [, tz]) => total + tz + .5 - vz, 0) / adjoining.length;
        return [vx + nx * bevel * 2, elevation + roughness * .13, vz + nz * bevel * 2];
      });
      const crest = [x + .43 + Math.sin(seed) * .15, height + .10 + Math.cos(seed) * .13,
        z + .52 + Math.sin(seed * 2.1) * .13];
      const shoulder = corners.map(([vx, vz], i) => [vx, Math.max(.21, rim[i][1] - .32), vz]);
      for (let i = 0; i < 4; i += 1) {
        const j = (i + 1) % 4;
        polygon([rim[i], rim[j], crest], rockCap);
        const [a, b] = [shoulder[i], shoulder[j]];
        if (!exposed[i]) continue;
        polygon([a, b, rim[j], rim[i]], rockCap);
        const baseA = [a[0], -.12, a[2]], baseB = [b[0], -.12, b[2]];
        const [pa, pb, pc] = [a, b, baseA].map(project);
        if ((pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]) >= 0) continue;
        const face = [a, b, baseB, baseA];
        const decals = detailed && seed % 3 === 0 ? stoneMarks(face, seed + i, true) : [];
        const [dx, dz] = neighbors[i];
        for (const { glow } of torchTiles.get((z + dz) * map.width + x + dx) ?? []) decals.push({ points: face, color: glow });
        polygon(face, cliff, false, decals);
      }
    }
    const swing = motion?.action === 'recover' && motion.elapsed < .12 ?
      sector({ x: playerX + .5, z: playerZ + .5, fx: motion.fx, fz: motion.fz }, world ? playerReach / outdoorScale : playerReach, .95, 'rgba(222, 249, 223, .48)') : null;
    if (world) {
      outdoorLandscape();
      if (swing) polygon(swing.points.map(([x, z]) => [x, .02, z]), swing.color, false, [], .6);
    }
    else for (let z = 0; z < map.height; z += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const tile = map.cells[z][x];
        const wall = stoneTile(x, z);
        if (wall && !wallVisible(x, z) || !visibleBounds(x + .5, z + .5, .7, wall ? 2.1 : .2)) continue;
        const interior = !wall && rooms.some(room => x >= room.x && x < room.x + room.w && z >= room.y && z < room.y + room.h);
        const color = tile === '>' ? '#3a3b35' : town
          ? interior ? interiorFloor[(x + z) % 2] : '#48534e'
          : (x + z) % 2 ? '#182325' : '#1b2729';
        const y = wall ? wallHeight(x, z) : 0;
        const patch = swing && !wall ? clipSector(swing.points, x, z, 1, 1) : [];
        const top = [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]];
        const nearby = Math.abs(x - playerX) + Math.abs(z - playerZ) < 9;
        const seed = x * 31 + z * 47;
        const decals = nearby && !wall ? stoneMarks(top, seed) : [];
        if (!wall) decals.push(...(carpets.get(z * map.width + x) ?? []));
        if (!wall) {
          for (const { glow } of torchTiles.get(z * map.width + x) ?? []) decals.push({ points: top, color: glow });
          if (!town || interior) for (const [dx, dz] of neighbors) {
            if (!stoneTile(x + dx, z + dz)) continue;
            const sx = x + (dx > 0 ? .84 : 0), sz = z + (dz > 0 ? .84 : 0);
            const ex = sx + (dx ? .16 : 1), ez = sz + (dz ? .16 : 1);
            decals.push({ points: [[sx, .008, sz], [ex, .008, sz], [ex, .008, ez], [sx, .008, ez]], color: '#080e1744' });
          }
          for (const window of windows) {
            const { room, beam } = window;
            if (x < room.x || x >= room.x + room.w || z < room.y || z >= room.y + room.h) continue;
            const lit = clipSector(beam, x, z, 1, 1);
            if (lit.length >= 3) decals.push({ points: lit.map(([x, z]) => [x, .004, z]), color: '#ffdc8580' });
            for (const offset of [-.14, .035]) {
              const bar = clipSector([[window.cx + offset, window.edge], [window.cx + offset + .026, window.edge],
                [window.cx + offset + .38, window.end], [window.cx + offset + .34, window.end]], x, z, 1, 1);
              if (bar.length >= 3) decals.push({ points: bar.map(([x, z]) => [x, .006, z]), color: '#85765544' });
            }
          }
        }
        if (patch.length >= 3) decals.push({ points: patch.map(([x, z]) => [x, y, z]), color: swing.color });
        if (wall) wallMesh(x, z, y, seed, nearby);
        if (!wall) polygon(top, color, false, decals, true);
        if (tile === '>') {
          const left = x + .13, right = x + .87, entry = z + .06, end = z + .94;
          const stone = ['#817c68', '#514e44', '#3b3b37'];
          polygon([[left, 0, entry], [right, 0, entry], [right, 0, end], [left, 0, end]], '#171f21', false, [], .5);
          for (const edge of [left, right]) {
            polygon([[edge, 0, entry], [edge, 0, end], [edge, -.63, end], [edge, -.63, entry]], stone[2]);
          }
          for (let step = 0; step < 6; step += 1) {
            const front = entry + (end - entry) * step / 6;
            const back = entry + (end - entry) * (step + 1) / 6;
            const upper = -.10 * step, lower = upper - .10;
            polygon([[left, upper, front], [right, upper, front], [right, lower, front], [left, lower, front]], stone[1]);
            polygon([[left, lower, front], [right, lower, front], [right, lower, back], [left, lower, back]], stone[0]);
          }
          mesh.box(x + .085, z + .5, 0, .09, .91, .16, stone, 0, [], false);
          mesh.box(x + .915, z + .5, 0, .09, .91, .16, stone, 0, [], false);
        }
      }
    }
    for (const { px, pz, dx, dz, flicker } of torchModels) {
      const iron = ['#685447', '#312d31', '#4b3e37'];
      const flame = ['#fff4bc', '#d46132', '#fda95b'];
      mesh.limb([px + dx * .10, .57, pz + dz * .10], [px, .86, pz], .035, .035, .052, .052, iron, 5);
      model(px, pz, .83, .17, .17, .095, iron, 0, { sides: 6, base: .55, crown: .99 });
      model(px, pz, .92, .13, .13, .25 * flicker, flame, 0, { sides: 5, base: .55, crown: .06 });
    }
    for (const { cx, edge, end } of windows) {
      const pane = (left, right, bottom, top, color) =>
        polygon([[cx + left, bottom, edge], [cx + right, bottom, edge],
          [cx + right, top, edge], [cx + left, top, edge]], color);
      pane(-.29, .29, .58, 1.28, '#4c4038');
      for (const side of [-1, 1]) {
        const center = side * .123;
        pane(center - .103, center + .103, .64, 1.22, '#ffdf9d');
      }
      polygon([[cx - .23, 1.22, edge], [cx + .23, 1.22, edge],
        [cx + .80, .04, end], [cx - .03, .04, end]], '#ffd89b28');
    }
    const labels = [];
    const fauna = {
      wolf: { size: 1, coat: ['#857e72', '#574e4a', '#a59d8d'], legs: .36, ears: .21 },
      rat: { size: .52, coat: ['#837169', '#554641', '#a89083'], legs: .15, ears: .14 },
      deer: { size: 1.28, coat: ['#a48364', '#6e513d', '#c9b28b'], legs: .47, ears: .19 },
      hare: { size: .48, coat: ['#aa9079', '#786252', '#d3bca1'], legs: .16, ears: .45 },
    };
    function shadeObject(x, z, size) {
      if (world) return;
      const tx = Math.floor(x), tz = Math.floor(z);
      const room = town && rooms.find(room => tx >= room.x && tx < room.x + room.w &&
        tz >= room.y && tz < room.y + room.h);
      if (town && !room) return;
      let light, strength = 0;
      if (room) {
        const window = windows.find(window => window.room === room);
        if (window) {
          const t = (z - window.edge) / (window.end - window.edge);
          if (t >= 0 && t <= 1 && Math.abs(x - window.cx - t * .385) < .26 + .17 * t) {
            light = { x: window.cx - .35, z: window.edge };
            strength = .87;
          }
        }
      } else for (const source of torchTiles.get(tz * map.width + tx) ?? []) {
        const amount = Math.max(0, 1 - Math.hypot(x - source.x, z - source.z) / 3);
        if (amount > strength) { strength = amount; light = source; }
      }
      mesh.setExposure((room ? .55 : .47) + strength * .50);
      if (!light || !size || strength < .16) return;
      const dx = x - light.x, dz = z - light.z, length = Math.hypot(dx, dz) || 1;
      const ux = dx / length, uz = dz / length, stretch = size * (1.2 + strength);
      const footprint = [[x - uz * size, z + ux * size], [x + uz * size, z - ux * size],
        [x + ux * stretch + uz * size * .45, z + uz * stretch - ux * size * .45],
        [x + ux * stretch - uz * size * .45, z + uz * stretch + ux * size * .45]];
      for (let row = tz - 1; row <= tz + 1; row++) for (let column = tx - 1; column <= tx + 1; column++) {
        if (!playable(column, row) || room && (column < room.x || column >= room.x + room.w || row < room.y || row >= room.y + room.h)) continue;
        const shadow = clipSector(footprint, column, row, 1, 1);
        if (shadow.length >= 3) polygon(shadow.map(([x, z]) => [x, .012, z]), 'rgba(7,12,19,.29)', false, [], .54);
      }
    }
    function contactShadow(x, z, width, length, allegiance) {
      const sides = zoom > 1.35 ? 16 : 8;
      function ring(scale, color, layer) {
        const points = directionsForRing(sides).map(([u, v]) =>
          [x + u * width * scale, .009, z + v * length * scale]);
        polygon(points, color, false, [], layer);
      }
      if (allegiance) {
        const tint = allegiance === 'hostile' ? '214, 88, 76' : '111, 198, 132';
        ring(1.52, `rgba(${tint}, .09)`, .53);
        ring(1.27, `rgba(${tint}, .19)`, .52);
      }
      ring(1, 'rgba(10, 20, 20, .32)', .5);
    }
    function marker({ x, y: z, name, intent, id, type, definitionId, follower }, colors, human, label = name, own = false, enemy = false) {
      const tileX = x, tileZ = z;
      const step = motion?.actorSteps?.get(id);
      const recent = step?.map === actorMap ? step : null;
      const progress = recent ? Math.min(1, Math.max(0, (time - recent.time) / recent.duration)) : 1;
      if (recent) {
        const eased = progress * progress * (3 - 2 * progress);
        x = recent.x + (x - recent.x) * eased; z = recent.z + (z - recent.z) * eased;
      }
      const allegiance = own ? undefined : enemy ? 'hostile' : 'friendly';
      const creature = creatureHeight[type];
      const idle = motion?.reducedEffects ? 0 : time * .0023 + tileX * .79 + tileZ * 1.17;
      const gait = recent && progress < 1 ? Math.sin(progress * Math.PI * 2) * Math.sin(progress * Math.PI) : 0;
      const modelHeight = creature ?? (id === 'whispering-grove' ? 3.45 : ['town-gate', 'forgotten-temple', 'regional-landmark'].includes(id) ? 1.8 : human ? 1.14 : .6);
      const head = project([x + .5, fauna[type] ? (fauna[type].legs + .42) * fauna[type].size : modelHeight, z + .5]);
      if (!own && !visibleBounds(x + .5, z + .5, .95, modelHeight + .3)) return;
      shadeObject(x + .5, z + .5, human ? .23 : 0);
      if (human && !creature && !fauna[type]) contactShadow(x + .5, z + .5, .23, .19, allegiance);
      const dx = playerX - x, dz = playerZ - z, length = Math.hypot(dx, dz) || 1;
      if (creature) {
        contactShadow(x + .5, z + .5, type === 'slime' ? .32 : .26, .22, allegiance);
        rigCreature(mesh, x + .5, z + .5, Math.atan2(-dx, dz), type, Math.sin(idle), gait, intent);
      } else if (fauna[type]) {
        const { size } = fauna[type];
        contactShadow(x + .5, z + .5, .29 * size, .38 * size, allegiance);
        rigAnimal(mesh, x + .5, z + .5, Math.atan2(-dx, dz), type, size, gait, idle);
      } else if (human) {
        const actor = { id: enemy ? type : id, idle, gait: own ? Math.max(0, 1 - (time - (motion?.lastStride ?? -Infinity)) / 150) : follower?.gait ?? (recent && progress < 1 ? Math.sin(progress * Math.PI) : 0), fx: own ? motion?.fx ?? 0 : follower?.fx ?? dx / length,
          fz: own ? motion?.fz ?? -1 : follower?.fz ?? dz / length, stride: own ? motion?.stride : follower?.stride ?? progress * Math.PI * 2,
          action: own ? motion?.action : enemy ? (intent === 'windup' ? 'windup' : 'ready') : 'civilian',
          character: own ? session.player.character : undefined, equipment: own ? session.player.equipment : follower?.equipment,
          groundScale: world ? outdoorScale : 1, x: x + .5, z: z + .5, training: enemy };
        rigPerson(mesh, actor, colors);
      } else if (id === 'whispering-grove') treeVolume(x + .5, z + .5, 1.41, -.75);
      else propVolume(x + .5, z + .5, id, definitionId);
      mesh.setExposure(1);
      const opacity = human && !enemy ? 1 : Math.min(1, (5.5 - Math.hypot(x - playerX, z - playerZ)) / 1.7);
      if (label && opacity > 0 && head[2] >= .35 && head[0] >= 0 && head[0] <= width && head[1] > 10 && head[1] < height) labels.push({ head, label, opacity });
    }
    const party = new Set(session.campaign.party ?? []);
    const actorMap = `${session.location}:${active.id}`;
    for (const entry of active.actors ?? []) {
      if (party.has(entry.companionId ?? entry.id?.replace(/^companion-/, ''))) continue;
      marker(entry, ['#b59670', '#705646', '#946849'],
        !['town-gate', 'quest', 'forgotten-temple', 'regional-landmark', 'whispering-grove'].includes(entry.id));
    }
    if (world) {
      const occupied = new Set([...(active.actors ?? []), ...active.enemies].map(entry => entry.y * map.width + entry.x));
      for (let z = 0; z < map.height; z += 1) {
        for (let x = 0; x < map.width; x += 1) {
          if (active.terrain[z]?.[x] !== 'g' || occupied.has(z * map.width + x)) continue;
          const seed = (x * 73 + z * 149 + session.seed) % 57;
          if (seed > 1 || !visibleBounds(x + .35, z + .65, .9, 1.65)) continue;
          const kind = seed === 0 ? 'deer' : 'hare';
          contactShadow(x + .35, z + .65, .26 * fauna[kind].size, .38 * fauna[kind].size);
          rigAnimal(mesh, x + .35, z + .65, x * .7 + z * 1.4, kind, fauna[kind].size, 0, motion?.reducedEffects ? 0 : time * .0018 + x + z);
        }
      }
    }
    for (const entry of active.enemies ?? []) marker(entry, ['#b56f59', '#6e3639', '#854d49'], true,
      entry.name ?? window.AfterglowRpgContent.enemies[entry.type]?.name, false, true);
    for (const entry of active.items ?? []) if (!entry.hidden) {
      const name = window.AfterglowRpgContent.items.find(item => item.id === entry.definitionId)?.name;
      marker(entry, ['#e2cc86', '#715034', '#9a7949'], false, name);
    }
    for (const entry of active.features ?? []) {
      if (!entry.opened && !entry.secretDoor) marker(entry, ['#829f9c', '#3d5759', '#587874'], false);
    }
    for (const entry of active.decorations ?? []) {
      if (entry.kind === 'rug' || entry.kind === 'carpet') continue;
      if (!visibleBounds(entry.x + .5, entry.y + .5, .45, .9)) continue;
      shadeObject(entry.x + .5, entry.y + .5, .22);
      propVolume(entry.x + .5, entry.y + .5, entry.kind);
      mesh.setExposure(1);
    }
    for (const id of party) {
      const point = session.campaign.followerPositions?.[id];
      const follower = followers?.get(id);
      if (point?.map === actorMap) marker({ ...point, x: follower?.x ?? point.x, y: follower?.z ?? point.y, follower, id: `companion-${id}`, name: window.AfterglowRpgContent.campaign.companions.find(entry => entry.id === id)?.name }, ['#9295bf', '#535981', '#6d719f'], true);
    }
    marker({ x: playerX, y: playerZ }, ['#80c8ad', '#326e68', '#498e84'], true, '', true);
    paint(ctx, width, height);
    if (!motion?.reducedEffects) drawCampaignEffects(ctx, project, active, playerX, playerZ, motion, time);
    ctx.font = '600 11px system-ui';
    ctx.textAlign = 'center';
    for (const { head, label, opacity } of labels) {
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = '#101c23';
      ctx.lineWidth = 3;
      ctx.strokeText(label, head[0], head[1] - 5);
      ctx.fillStyle = '#f0e5cc';
      ctx.fillText(label, head[0], head[1] - 5);
    }
    ctx.globalAlpha = 1;
    if (reveal) drawReveal(ctx, width, height, reveal, time);
    if (chase && motion.action === 'recover' && motion.elapsed < .16 && !motion.reducedEffects) {
      const progress = motion.elapsed / .16;
      const heading = Math.atan2(motion.fz, motion.fx);
      const reach = playerReach * (.68 + progress * .32) / (world ? outdoorScale : 1);
      ctx.save();
      ctx.globalAlpha = (1 - progress) * .75;
      ctx.strokeStyle = '#e9f6d9';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 12; i++) {
        const angle = heading + .86 - i * .14;
        const [x, y, depth] = project([camera.x + Math.cos(angle) * reach, .55 + i * .012, camera.z + Math.sin(angle) * reach]);
        if (depth < .35) { started = false; continue; }
        if (started) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        started = true;
      }
      ctx.stroke();
      ctx.restore();
    }
    return (u, v) => {
      if (chase && v < height * .40) {
        const side = (u - width * .5) / (Math.min(width * 1.14, height * 1.5) * (.64 - tight * .24));
        const length = Math.hypot(side, 1);
        return { x: (side * Math.cos(yaw) - Math.sin(yaw)) / length, z: (-side * Math.sin(yaw) - Math.cos(yaw)) / length };
      }
      return groundAim(project, u, v, camera, () => 0);
    };
  }

  function render(content, widget, { node, button, save }, openCampaign) {
    const arena = makeArena();
    let game = newEncounter(arena);
    const camera = { x: game.player.x, z: game.player.z };
    const root = node('section', 'descend-3d');
    const canvas = node('canvas', 'descend-3d-map');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Dungeon arena. Move with WASD or arrows. Attack with J or left click. Dodge with Space.');
    const header = node('div', 'descend-3d-hud');
    const title = node('strong', '', 'The Warden’s Landing');
    const replay = button('Restart encounter');
    replay.type = 'button';
    const campaign = button('Play campaign');
    campaign.type = 'button';
    campaign.addEventListener('click', openCampaign);
    const controls = node('p', 'descend-3d-controls', 'WASD / arrows · Move     J / left click · Strike     Space · Dodge');
    const status = node('div', 'descend-3d-status');
    status.setAttribute('role', 'status');
    const meters = node('div', 'descend-3d-meters');
    function meter(name, color) {
      const label = node('label', '', name);
      const progress = node('progress');
      progress.max = 100;
      progress.style.accentColor = color;
      label.append(progress);
      meters.append(label);
      return progress;
    }
    const health = meter('Health', '#c96551');
    const stamina = meter('Stamina', '#71b398');
    const wardenHealth = meter('Warden', '#b38764');
    header.append(title, campaign, replay);
    const touch = window.AfterglowTouch;
    const touchPanel = touch.controls(canvas, node, button, [...touch.movement,
      ['Strike', 'j', 'KeyJ'], ['Dodge', ' ', 'Space']]);
    root.append(header, meters, canvas, touchPanel, status, controls);
    content.replaceChildren(root);
    const ctx = canvas.getContext('2d');
    const held = new Set();
    let attack = false, aim = null, dodge = false, previousTime = null, frame;

    function clearInput() {
      held.clear();
      attack = false;
      aim = null;
      dodge = false;
      previousTime = null;
    }
    canvas.addEventListener('blur', clearInput);
    canvas.addEventListener('keydown', event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!Object.hasOwn(keys, event.code) && event.code !== 'KeyJ' && event.code !== 'Space') return;
      event.preventDefault();
      event.stopPropagation();
      if (Object.hasOwn(keys, event.code)) held.add(event.code);
      if (!event.repeat && event.code === 'KeyJ') { attack = true; aim = null; }
      if (!event.repeat && event.code === 'Space') dodge = true;
    });
    canvas.addEventListener('keyup', event => held.delete(event.code));
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      canvas.focus();
      const rect = canvas.getBoundingClientRect();
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const project = projection(width, height, camera, arena.elevation(camera.x) + .33);
      aim = groundAim(project, (event.clientX - rect.left) * width / rect.width,
        (event.clientY - rect.top) * height / rect.height, game.player, arena.elevation);
      attack = true;
    });
    replay.addEventListener('click', () => {
      game = newEncounter(arena);
      camera.x = game.player.x;
      camera.z = game.player.z;
      canvas.focus();
    });

    function animate(time) {
      if (!root.isConnected) return;
      frame = requestAnimationFrame(animate);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const doc = canvas.ownerDocument;
      const focused = doc.activeElement === canvas;
      if (doc.hidden || !width || !height) {
        clearInput();
        return;
      }
      const dt = previousTime === null ? 0 : Math.min((time - previousTime) / 1000, .033);
      previousTime = time;
      if (focused) {
        let x = 0, z = 0;
        for (const key of held) {
          x += keys[key][0];
          z += keys[key][1];
        }
        update(arena, game, { x: Math.sign(x), z: Math.sign(z), attack, aim, dodge }, dt);
        attack = false;
        aim = null;
        dodge = false;
      }
      const follow = 1 - Math.exp(-dt * 10);
      camera.x += (game.player.x - camera.x) * follow;
      camera.z += (game.player.z - camera.z) * follow;
      const ratio = window.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(ctx, width, height, arena, game, camera);
      health.value = game.player.hp;
      stamina.value = game.player.stamina;
      wardenHealth.value = game.enemy.hp;
      const message = game.result || (doc.activeElement !== canvas ? 'Focus the arena to play' :
        game.enemy.action === 'windup' ? 'Warden winding up' : game.enemy.action === 'recover' ? 'Warden recovering' : 'Defeat the Warden');
      if (status.textContent !== message) status.textContent = message;
      if (game.result === 'Warden defeated' && !widget.extra?.wardenDefeated) {
        widget.extra = { ...widget.extra, wardenDefeated: true };
        title.textContent += ' · Cleared';
        save();
      }
    }

    if (widget.extra?.wardenDefeated) title.textContent += ' · Cleared';
    canvas.focus({ preventScroll: true });
    frame = requestAnimationFrame(animate);
    // The renderer can replace widget contents after a layout or settings change.
    const removal = new MutationObserver(() => {
      if (root.isConnected) return;
      cancelAnimationFrame(frame);
      removal.disconnect();
    });
    removal.observe(content, { childList: true });
  }

  return Object.freeze({ render, paintCampaign, paintPortrait, driveCampaign, walkCampaign, strikeTarget, startStrike, tickStrike, cueCampaign, animateEffects });
})();
