'use strict';

globalThis.AfterglowGame3D = (() => {
  const { W, H, STEP, box, label, clamp, axis, line } = globalThis.AfterglowArcade;
  const point = (x, y, z) => ({ x, y, z });
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
  function mapHeading(ctx, color, x, y, yaw) {
    const forwardX = Math.sin(yaw), forwardY = -Math.cos(yaw);
    const at = (forward, side) => [x + forwardX * forward - forwardY * side,
      y + forwardY * forward + forwardX * side];
    line(ctx, color, 1.5, [at(7, 0), at(-3, 3.4), at(-1.6, 0), at(-3, -3.4), at(7, 0)]);
  }
  function firstPersonLook(actor, keys, aim) {
    actor.yaw += (axis(keys, 'left', 'right') * 2.2 + (aim?.yaw ?? 0) * 2.5) * STEP +
      (aim?.lookX ?? 0) * .005;
    actor.pitch = clamp(actor.pitch + (aim?.lookY ?? 0) * .004 +
      (aim?.pitch ?? 0) * STEP * 1.5, -.85, .85);
  }
  const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const bearing = (origin, yaw, forward, side = 0) =>
    point(origin.x + Math.sin(yaw) * forward + Math.cos(yaw) * side, origin.y,
      origin.z + Math.cos(yaw) * forward - Math.sin(yaw) * side);

  function cuboid(face, x, y, z, width, height, depth, color, shade = color, surface) {
    const a = point(x - width / 2, y, z - depth / 2), b = point(x + width / 2, y, z - depth / 2);
    const c = point(x + width / 2, y, z + depth / 2), d = point(x - width / 2, y, z + depth / 2);
    const upper = [a, b, c, d].map(p => point(p.x, y + height, p.z));
    const base = [a, b, c, d];
    face(color, upper, surface);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(i % 2 ? shade : color, [base[i], base[j], upper[j], upper[i]], surface);
    }
  }

  function field(route, face) {
    for (let z = -10; z < 82; z += 8) {
      for (let x = -36; x < 36; x += 8) {
        const color = ((z + 10 + x + 36) / 8) % 2 ? route.floor : route.ground;
        face(color, [point(x, 0, z), point(x + 8, 0, z), point(x + 8, 0, z + 8), point(x, 0, z + 8)]);
      }
    }
    for (const w of route.walls) cuboid(face, w.x, 0, w.z, w.w, w.h, w.d, route.wall, route.floor);
    for (const p of route.features ?? []) cuboid(face, p.x, 0, p.z, 2.4, 3.3, 2.4, route.accent, route.wall);
  }

  function room(theme, seed, features = []) {
    const walls = [];
    for (let i = 0; i < 11; i++) {
      const side = (i + seed) % 2 ? 1 : -1;
      walls.push({ x: side * (8 + (i * 11 + seed) % 18), z: 8 + (i * 17 + seed * 5) % 65,
        w: 3 + (i + seed) % 7, h: 2.3 + (i * 3 + seed) % 8, d: 3 + i % 6 });
    }
    return { ...theme, walls, features };
  }

  function move(route, actor, dx, dz) {
    const free = (x, z) => Math.abs(x) < 34 && z > -8 && z < 80 && !route.walls.some(w =>
      Math.abs(w.x - x) * 2 < w.w + 1.1 && Math.abs(w.z - z) * 2 < w.d + 1.1);
    if (free(actor.x + dx, actor.z)) actor.x += dx;
    if (free(actor.x, actor.z + dz)) actor.z += dz;
  }

  function clearShot(route, a, b) {
    const steps = Math.ceil(distance(a, b) / 1.2);
    for (let i = 1; i < steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps, z = a.z + (b.z - a.z) * i / steps;
      if (route.walls.some(w => Math.abs(w.x - x) * 2 < w.w && Math.abs(w.z - z) * 2 < w.d)) return false;
    }
    return true;
  }

  function camera(camera, yaw, pitch = 0, zoom = 1) {
    return { camera, yaw, pitch, zoom, roll: 0, sin: Math.sin(yaw), cos: Math.cos(yaw),
      sinPitch: Math.sin(pitch), cosPitch: Math.cos(pitch) };
  }

  function character(face, actor, color, shade = '#313747') {
    const { x, y, z } = actor;
    cuboid(face, x, y + .38, z, 1.14, 1.05, .77, color, shade);
    cuboid(face, x, y + 1.44, z, .62, .56, .56, '#ecd7ad', shade);
    for (const side of [-.29, .29]) cuboid(face, x + side, y, z, .38, .37, .56, shade);
  }

  function hud(ctx, colors, title, detail) {
    ctx.clearRect(0, 0, W, H);
    box(ctx, colors.ground ?? '#172034', 10, 10, 350, 53);
    label(ctx, title, 19, 32, 17, colors.ink ?? '#ffffff');
    label(ctx, detail, 19, 52, 13, colors.accent ?? '#9ee5ed');
  }

  const palettes = [
    { sky: '#29233b', haze: '#8e5748', ground: '#3d343b', floor: '#49414b', wall: '#694952', accent: '#f7a976' },
    { sky: '#143654', haze: '#68a3b1', ground: '#27424d', floor: '#314f5d', wall: '#477788', accent: '#9af1dd' },
    { sky: '#33414a', haze: '#97a697', ground: '#444749', floor: '#545959', wall: '#796e68', accent: '#e5d7a3' },
    { sky: '#1b2937', haze: '#707b66', ground: '#3b463f', floor: '#495748', wall: '#536963', accent: '#cee6aa' },
    { sky: '#315676', haze: '#95a9b7', ground: '#414c57', floor: '#53606a', wall: '#626e83', accent: '#93e6ff' },
    { sky: '#483538', haze: '#ab7c61', ground: '#52443d', floor: '#655446', wall: '#836754', accent: '#fbd88f' },
    { sky: '#22233d', haze: '#68456f', ground: '#423748', floor: '#50435a', wall: '#735473', accent: '#e2a2f5' },
  ];

  return { point, distance, turn, heading, bearing, cuboid, field, room, move, clearShot, camera, character, hud, palettes, firstPersonLook, mapHeading };
})();
