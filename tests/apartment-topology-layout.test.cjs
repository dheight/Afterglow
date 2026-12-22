'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const layout = require('../lifx-room-layout.js');

test('topology migration preserves devices; default room jacks seed once and remain removable', () => {
  const saved = { devices: [{ id: 'pc-1', type: 'pc', label: 'Gaming PC', roomId: 'bedroom-2', roomX: .2, roomY: .8 }], links: [] };
  const normalized = layout.normalizeTopology(layout.seedTopologyJacks(layout.normalizeTopology(saved)));
  assert.equal(normalized.devices.find((device) => device.id === 'pc-1').label, 'Gaming PC');
  assert.equal(normalized.devices.find((device) => device.id === 'pc-1').roomId, 'bedroom-2');
  for (const room of layout.rooms) {
    const jack = normalized.devices.find((device) => device.id === `ethernet-jack:${room.id}`);
    assert.ok(jack, `${room.name} has a jack`);
    assert.equal(jack.type, 'ethernet-jack');
  }
  const removed = { ...normalized, devices: normalized.devices.filter((device) => device.id !== 'ethernet-jack:bedroom-2') };
  assert.equal(layout.normalizeTopology(removed).devices.some((device) => device.id === 'ethernet-jack:bedroom-2'), false,
    'normalization does not respawn a removed jack');
  assert.equal(layout.seedTopologyJacks(removed).devices.some((device) => device.id === 'ethernet-jack:bedroom-2'), true,
    'only the one-time migration explicitly seeds defaults');
});

test('topology movement maps room-local device positions to the apartment plan', () => {
  for (const room of layout.rooms) {
    const device = layout.normalizeTopologyDevice({ id: `node-${room.id}`, type: 'router', roomId: room.id, roomX: .23, roomY: .71 });
    const point = layout.topologyWorldPosition(device);
    const dropped = layout.fixtureAtApartmentPoint(point.x, point.y);
    assert.equal(dropped.roomId, room.id);
    assert.ok(Math.abs(dropped.roomX - device.roomX) < 1e-9);
    assert.ok(Math.abs(dropped.roomY - device.roomY) < 1e-9);
  }
});

test('apartment device coordinates use the same Room Studio world transform', () => {
  for (const room of layout.rooms) {
    const device = layout.normalizeTopologyDevice({ id:`map-${room.id}`, type:'pc', roomId:room.id, roomX:.27, roomY:.68, z:.42 });
    const apartment = layout.topologyWorldPosition(device);
    const roomWorld = layout.apartmentToLivingRoom(apartment.x, apartment.y);
    const restored = layout.livingRoomToApartment(roomWorld.x, roomWorld.y);
    assert.ok(Math.abs(restored.x-apartment.x)<1e-9 && Math.abs(restored.y-apartment.y)<1e-9);
  }
});

test('device and light render positions share the Room Studio apartment conversion', () => {
  const device = layout.normalizeTopologyDevice({ id:'shared-device', type:'pc', roomId:'bedroom-3', roomX:.31, roomY:.72, z:.44 });
  const deviceApartment = layout.topologyWorldPosition(device);
  const deviceRoomWorld = layout.apartmentToLivingRoom(deviceApartment.x, deviceApartment.y);
  const light = layout.normalizeFixture({ roomId:'bedroom-3', roomX:.31, roomY:.72, z:.44 });
  const lightWorld = layout.fixtureWorldPosition(light);
  const lightApartment = layout.worldToApartment(lightWorld.x, lightWorld.y);
  const lightRoomWorld = layout.apartmentToLivingRoom(lightApartment.x, lightApartment.y);
  assert.deepEqual(deviceRoomWorld, lightRoomWorld, 'same apartment placement projects to the same 3D location');
  const restoredApartment = layout.livingRoomToApartment(deviceRoomWorld.x, deviceRoomWorld.y);
  assert.equal(restoredApartment.x, deviceApartment.x);
  assert.equal(restoredApartment.y, deviceApartment.y);
});

test('shared projection and z-aware inverse recover a dragged device apartment coordinate', () => {
  const device = layout.normalizeTopologyDevice({ id:'drag-roundtrip', type:'pc', roomId:'bedroom-3', roomX:.31, roomY:.72, z:.44 });
  const apartment = layout.topologyWorldPosition(device);
  const roomLocal = layout.apartmentToLivingRoom(apartment.x, apartment.y);
  const projectedApartment = layout.livingRoomToApartment(roomLocal.x, roomLocal.y);
  const view = { x:0, y:0, width:1100, height:700, zoom:90, minX:-4, maxX:4, minY:-2, maxY:2,
    dimensions:{x:8,y:4,z:2.5}, rotation:.63, rearView:false, tilt:.72 };
  const base = layout.worldToCanvasPoint({ ...projectedApartment, z:device.z }, view);
  const camera = { zoom:1.4, x:-73, y:39 }, center = {x:550,y:350};
  const screen = { x:center.x+camera.zoom*(base.x-center.x)+camera.x,
    y:center.y+camera.zoom*(base.y-center.y)+camera.y };
  const unzoomed = { x:center.x+(screen.x-center.x-camera.x)/camera.zoom,
    y:center.y+(screen.y-center.y-camera.y)/camera.zoom };
  const restored = layout.worldFromCanvasPoint(unzoomed, { ...view, z:device.z });
  assert.ok(Math.abs(restored.x-apartment.x)<1e-9);
  assert.ok(Math.abs(restored.y-apartment.y)<1e-9);
});

test('network import upserts by MAC while refreshing IP and retaining hand-edited placement', () => {
  let topology = layout.normalizeTopology({ devices:[] });
  topology = layout.upsertNetworkTopologyDevice(topology, { mac:'AA:BB:CC:DD:EE:FF', ip:'192.168.1.4', label:'Office PC', source:'network' }, 'pc');
  const imported = topology.devices.find((device) => device.id === 'network:aabbccddeeff');
  Object.assign(imported, { label:'My renamed PC', roomId:'bedroom-2', roomX:.2, roomY:.7, z:.5, type:'router' });
  topology = layout.upsertNetworkTopologyDevice(topology, { mac:'aa-bb-cc-dd-ee-ff', ip:'192.168.1.9', label:'Updated hostname', source:'network' }, 'pc');
  assert.equal(topology.devices.filter((device) => device.id.startsWith('network:')).length, 1);
  const updated = topology.devices.find((device) => device.id.startsWith('network:'));
  assert.equal(updated.ip, '192.168.1.9');
  assert.equal(updated.label, 'My renamed PC');
  assert.equal(updated.type, 'router');
  assert.equal(updated.roomId, 'bedroom-2');
  assert.equal(updated.roomX, .2);
});

test('drag inverse compensates for elevated device height', () => {
  for (const point of [{ x: .12, y: .22, z: .08 }, { x: .37, y: .79, z: .62 }, { x: .91, y: .51, z: .96 }]) {
    const projected = layout.topologyProject(point);
    const restored = layout.topologyUnproject(projected, point.z);
    assert.ok(Math.abs(restored.x - point.x) < 1e-9, `x round trip at height ${point.z}`);
    assert.ok(Math.abs(restored.y - point.y) < 1e-9, `y round trip at height ${point.z}`);
  }
});

test('orbit camera inverse preserves apartment drag points across rotation and elevation', () => {
  const center = { x: 550, y: 350 };
  for (const camera of [{ rotation: .4, tilt: .45, zoom: 1.7, x: -80, y: 42 },
    { rotation: -1.1, tilt: 1.12, zoom: .7, x: 120, y: -70 }]) {
    const point = layout.topologyProject({ x: .42, y: .73, z: .37 });
    const dx = point.x - center.x, dy = (point.y - center.y) * camera.tilt;
    const cos = Math.cos(camera.rotation), sin = Math.sin(camera.rotation);
    const screen = { x: center.x + camera.zoom * (dx * cos - dy * sin) + camera.x,
      y: center.y + camera.zoom * (dx * sin + dy * cos) + camera.y };
    const inverseX = (screen.x - center.x - camera.x) / camera.zoom;
    const inverseY = (screen.y - center.y - camera.y) / camera.zoom;
    const projected = { x: center.x + inverseX * cos + inverseY * sin,
      y: center.y + (-inverseX * sin + inverseY * cos) / camera.tilt };
    const restored = layout.topologyUnproject(projected, .37);
    assert.ok(Math.abs(restored.x - .42) < 1e-9);
    assert.ok(Math.abs(restored.y - .73) < 1e-9);
  }
});

test('fit geometry contains apartment shell, bedroom nodes, and cable bounds with margin', () => {
  const center = { x: 550, y: 350 };
  const camera = { rotation: .7, tilt: .6 };
  const project = (p) => {
    const q = layout.topologyProject(p), dx = q.x - center.x, dy = (q.y - center.y) * camera.tilt;
    const cos = Math.cos(camera.rotation), sin = Math.sin(camera.rotation);
    return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
  };
  const points = [];
  const shell = [[.05,.16],[.30,.16],[.30,.03],[.64,.03],[.64,.06],[.96,.06],[.96,.97],[.05,.97]];
  for (const [x,y] of shell) points.push(project({x,y,z:0}), project({x,y,z:.1}));
  const bedroomNode = layout.normalizeTopologyDevice({ id:'bedroom-3-node', type:'pc', roomId:'bedroom-3', roomX:.5, roomY:.5, z:.2 });
  const nodePoint = project(layout.topologyWorldPosition(bedroomNode));
  const otherNode = project(layout.topologyWorldPosition(layout.normalizeTopologyDevice({id:'other',type:'router',roomId:'living-room',roomX:.5,roomY:.5,z:.2})));
  points.push(nodePoint, otherNode, {x:(nodePoint.x+otherNode.x)/2,y:Math.min(nodePoint.y,otherNode.y)-35});
  const bounds = { minX:Math.min(...points.map(p=>p.x)), maxX:Math.max(...points.map(p=>p.x)),
    minY:Math.min(...points.map(p=>p.y)), maxY:Math.max(...points.map(p=>p.y)) };
  const width = bounds.maxX-bounds.minX, height = bounds.maxY-bounds.minY, margin = 42;
  const zoom = Math.min((1100-2*margin-116)/width,(700-2*margin-68)/height);
  const tx = -zoom*((bounds.minX+bounds.maxX)/2-center.x);
  const ty = -zoom*((bounds.minY+bounds.maxY)/2-center.y);
  for (const p of points) {
    const x = center.x+zoom*(p.x-center.x)+tx, y=center.y+zoom*(p.y-center.y)+ty;
    assert.ok(x >= margin && x <= 1100-margin, `x bound ${x}`);
    assert.ok(y >= margin && y <= 700-margin, `y bound ${y}`);
  }
  assert.ok(center.x+zoom*(nodePoint.x-center.x)+tx-52 >= margin, 'Bedroom 3 card left edge is visible');
});

test('pointer-anchored zoom keeps the same projected point under the cursor', () => {
  const center = {x:550,y:350}, camera = {zoom:1.3,x:-84,y:57};
  const anchor = {x:173,y:126};
  const world = {x:center.x+(anchor.x-center.x-camera.x)/camera.zoom,
    y:center.y+(anchor.y-center.y-camera.y)/camera.zoom};
  const nextZoom = 2.1;
  const next = {x:anchor.x-center.x-(anchor.x-center.x-camera.x)*nextZoom/camera.zoom,
    y:anchor.y-center.y-(anchor.y-center.y-camera.y)*nextZoom/camera.zoom};
  assert.ok(Math.abs(center.x+nextZoom*(world.x-center.x)+next.x-anchor.x)<1e-9);
  assert.ok(Math.abs(center.y+nextZoom*(world.y-center.y)+next.y-anchor.y)<1e-9);
});

test('topology keeps only valid nonduplicate cable links and supports light endpoints', () => {
  const topology = layout.normalizeTopology({
    devices: [{ id: 'router', type: 'router', roomId: 'utility', roomX: .5, roomY: .5 },
      { id: 'tv', type: 'tv', roomId: 'living-room', roomX: .2, roomY: .4 }],
    links: [
      { id: 'good', from: 'router', to: 'tv', kind: 'ethernet' },
      { id: 'duplicate', from: 'tv', to: 'router', kind: 'ethernet' },
      { id: 'bad-kind', from: 'router', to: 'tv', kind: 'coax' },
      { id: 'unknown', from: 'router', to: 'missing', kind: 'hdmi' },
    ],
  }, ['light-1']);
  assert.equal(topology.links.length, 1);
  assert.equal(topology.links[0].id, 'good');
  const withLight = layout.normalizeTopology({ devices: [{ id: 'router', type: 'router' }],
    links: [{ id: 'light-link', from: 'router', to: 'light-1', kind: 'wifi' }] }, ['light-1']);
  assert.equal(withLight.links.length, 1);
});

test('invalid device placement and type are normalized without losing labels', () => {
  const device = layout.normalizeTopologyDevice({ id: 'd1', type: 'not-real', label: 'Custom unit', roomId: 'unknown', roomX: 9, roomY: -1 });
  assert.equal(device.type, 'pc');
  assert.equal(device.label, 'Custom unit');
  assert.equal(device.roomId, 'living-room');
  assert.equal(device.roomX, 1);
  assert.equal(device.roomY, 0);
});
