'use strict';

window.AfterglowRoomConcert = (() => {
  const floors = ['#333039', '#302a32', '#292d37', '#343039', '#272b35'];
  const objectLooks = {
    tv: [.95, .15, .55, '#252c3e'],
    pc: [.25, .47, .44, '#394252'],
    'ethernet-jack': [.10, .04, .09, '#606175'],
    'network-device': [.23, .17, .09, '#394456'],
  };

  function draw(ctx, { p, toWorld, width, height, zoom, dimensions, outline, rooms, walls, tv, devices, lamps }) {
    const point = ([x, y, z]) => p(x, y, z);
    const world = ([x, y], z = 0) => [...toWorld(x, y), z];
    const lightColor = ({ hue, saturation }, alpha) => `hsla(${hue || 0}, ${saturation || 0}%, 57%, ${alpha})`;
    const wallSegments = walls.map(([x1, y1, x2, y2]) => [world([x1, y1]), world([x2, y2])]);
    const spread = 2.3;
    const lightSources = lamps.filter(light => light.brightness > 0).map(light => ({
      ...light, energy: (light.brightness / 100) ** .65,
    }));
    ctx.fillStyle = '#11121e';
    ctx.fillRect(0, 0, width, height);

    function trace(points) {
      ctx.beginPath();
      points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
    }

    function distance(a, b) {
      return Math.hypot((a[0] - b[0]) * dimensions.x, (a[1] - b[1]) * dimensions.y,
        (a[2] - b[2]) * dimensions.z);
    }

    function crossesWall(from, to, ownWall) {
      const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      return wallSegments.some(([a, b], index) => {
        if (index === ownWall) return false;
        const wx = b[0] - a[0], wy = b[1] - a[1];
        const determinant = dx * wy - dy * wx;
        if (Math.abs(determinant) < 1e-7) return false;
        const ax = a[0] - from[0], ay = a[1] - from[1];
        const along = (ax * wy - ay * wx) / determinant;
        const across = (ax * dy - ay * dx) / determinant;
        return along > .03 && along < .96 && across > .02 && across < .98;
      });
    }

    function paintSurface(vertices, base, nearest, wallIndex, floor = false) {
      const points = vertices.map(point);
      const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
      const x = Math.min(...xs), y = Math.min(...ys);
      const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
      if (x > width || y > height || x + w < 0 || y + h < 0) return;
      trace(points);
      ctx.fillStyle = base;
      ctx.fill();
      ctx.save();
      ctx.clip();
      if (floor && vertices.length === 4) {
        const [origin, east, , south] = vertices;
        ctx.strokeStyle = 'rgba(255,233,214,.055)';
        ctx.lineWidth = .65;
        for (let i = 1; i < 14; i++) {
          const t = i / 14;
          const a = point(origin.map((value, axis) => value + (south[axis] - value) * t));
          const b = point(east.map((value, axis) => value + (vertices[2][axis] - value) * t));
          ctx.beginPath();
          ctx.moveTo(...a);
          ctx.lineTo(...b);
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'screen';
      for (const light of lightSources) {
        const at = nearest(light.at);
        const meters = distance(at, light.at);
        if (meters > spread || crossesWall(light.at, at, wallIndex)) continue;
        const [u, v] = point(at);
        const opacity = light.energy * Math.exp(-meters * .83) * (floor ? .57 : .83);
        const radius = Math.max(5, zoom * spread * (floor ? .78 : .92));
        const pool = ctx.createRadialGradient(u, v, 0, u, v, radius);
        pool.addColorStop(0, lightColor(light, opacity));
        pool.addColorStop(.45, lightColor(light, opacity * .38));
        pool.addColorStop(1, lightColor(light, 0));
        ctx.fillStyle = pool;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(171,168,194,.24)';
      ctx.lineWidth = .75;
      trace(points);
      ctx.stroke();
    }

    function floorPatch(vertices, color) {
      const xs = vertices.map(([x]) => x), ys = vertices.map(([, y]) => y);
      paintSurface(vertices, color, ([x, y]) => [
        Math.max(Math.min(...xs), Math.min(Math.max(...xs), x)),
        Math.max(Math.min(...ys), Math.min(Math.max(...ys), y)), 0,
      ], undefined, true);
    }
    trace(outline.map(value => point(world(value))));
    ctx.fillStyle = '#262535';
    ctx.fill();
    rooms.forEach((room, index) =>
      floorPatch(window.AfterglowLifxRoomLayout.roomFloor(room).map(value => world(value)), floors[index % floors.length]));
    floorPatch([[0,0,0],[1,0,0],[1,1,0],[0,1,0]], '#343039');

    const faces = [];
    const depth = ([x, y]) => p(x, y, 0)[1];
    const wallDepths = wallSegments.map(([a, b]) => (depth(a) + depth(b)) / 2);
    const middleDepth = (Math.min(...wallDepths) + Math.max(...wallDepths)) / 2;
    wallSegments.forEach(([a, b], index) => {
      const height = wallDepths[index] > middleDepth ? .15 : .38;
      const cap = v => [v[0], v[1], height];
      const nearest = ([x, y, z]) => {
        const dx = (b[0] - a[0]) * dimensions.x, dy = (b[1] - a[1]) * dimensions.y;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dimensions.x * dx +
          (y - a[1]) * dimensions.y * dy) / (dx * dx + dy * dy || 1)));
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.max(0, Math.min(height, z))];
      };
      faces.push({ z: wallDepths[index], render: () => paintSurface([a, b, cap(b), cap(a)],
        height > .2 ? '#414457' : '#2e3044', nearest, index) });
    });

    function box(at, meters, finishes) {
      const [x,y,z] = at;
      const [hx,hy,h] = meters.map((size, index) => size / [dimensions.x * 2, dimensions.y * 2, dimensions.z][index]);
      const bottom = [[x-hx,y-hy,z],[x+hx,y-hy,z],[x+hx,y+hy,z],[x-hx,y+hy,z]];
      const top = bottom.map(([u,v,w]) => [u,v,w+h]);
      const surface = (vertices, color, sortDepth) => {
        const center = vertices[0].map((_, axis) => vertices.reduce((sum, item) => sum + item[axis], 0) / vertices.length);
        faces.push({ z: sortDepth, render: () => paintSurface(vertices, color, () => center) });
      };
      const depths = bottom.map(depth);
      const middle = depths.reduce((sum, value) => sum + value, 0) / 4;
      bottom.forEach((a, i) => {
        const j = (i + 1) % 4;
        const edge = (depths[i] + depths[j]) / 2;
        if (edge > middle) surface([a,bottom[j],top[j],top[i]], finishes[1 + i % 2], edge + .02);
      });
      surface(top, finishes[0], Math.max(...depths) + .04);
    }

    box([.49,.73,0], [2.2,.82,.4], ['#514654','#3d3546','#484052']);
    box([.49,.83,.15], [2.2,.25,.35], ['#635160','#4e4357','#594758']);
    box([.49,.48,0], [1.18,.62,.37], ['#65504b','#483b42','#54434a']);
    for (const device of devices) {
      const [w,d,h,color] = objectLooks[device.type] || objectLooks['network-device'];
      box(device.at, [w,d,h], [color, '#303344', '#373a4b']);
    }
    faces.sort((a, b) => a.z - b.z).forEach(face => face.render());
    // The wall-mounted TV sits above the cutaway wall layer. Its cabinet
    // has visible depth even when the camera looks straight along the wall.
    faces.length = 0;
    const cabinetDepth = .13;
    const front = cabinetDepth / dimensions.y;
    const center = (tv.left + tv.right) / 2;
    box([center, front / 2, tv.bottom], [(tv.right - tv.left) * dimensions.x,
      cabinetDepth, (tv.top - tv.bottom) * dimensions.z], ['#586880', '#29374d', '#44546c']);
    faces.sort((a, b) => a.z - b.z).forEach(face => face.render());
    if (depth([center, front]) > depth([center, 0])) {
      const insetX = Math.min(.004, (tv.right - tv.left) / 8);
      const insetZ = Math.min(.012, (tv.top - tv.bottom) / 8);
      const panel = [[tv.left + insetX,front,tv.bottom + insetZ],[tv.right - insetX,front,tv.bottom + insetZ],
        [tv.right - insetX,front,tv.top - insetZ],[tv.left + insetX,front,tv.top - insetZ]];
      paintSurface(panel, '#171c2c', () => [center,front,(tv.bottom + tv.top)/2]);
    }
  }

  return { draw };
})();
