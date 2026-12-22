'use strict';

(function (root, factory) {
  const layout = factory();
  if (typeof module === 'object' && module.exports) module.exports = layout;
  else root.AfterglowLifxRoomLayout = layout;
})(typeof window === 'object' ? window : globalThis, function () {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const defaultRoomDimensions = Object.freeze({ x: 15 * .3048, y: 20 * .3048, z: 2.5 });
  const rooms = [
    { id: 'living-room', name: 'Living room', x1: .05, y1: .57, x2: .43, y2: .97, color: '#507793', living: true },
    { id: 'kitchen', name: 'Kitchen', x1: .05, y1: .16, x2: .30, y2: .57, color: '#577f7d' },
    { id: 'bedroom-1', name: 'Bedroom 1', x1: .30, y1: .03, x2: .48, y2: .48, color: '#726298' },
    { id: 'bedroom-2', name: 'Bedroom 2', x1: .48, y1: .03, x2: .64, y2: .48, color: '#726298' },
    { id: 'bedroom-3', name: 'Bedroom 3', x1: .64, y1: .06, x2: .96, y2: .47, color: '#726298' },
    { id: 'hall', name: 'Hall', x1: .30, y1: .48, x2: .80, y2: .65, color: '#587387',
      floor: [[.30,.48],[.80,.48],[.80,.65],[.43,.65],[.43,.57],[.30,.57]] },
    { id: 'utility', name: 'Utility', x1: .43, y1: .65, x2: .60, y2: .97, color: '#526e78' },
    { id: 'bath-1', name: 'Bath 1', x1: .60, y1: .65, x2: .80, y2: .97, color: '#4c827e' },
    { id: 'bath-2', name: 'Bath 2', x1: .80, y1: .47, x2: .96, y2: .76, color: '#4c827e' },
    { id: 'storage', name: 'Storage', x1: .80, y1: .76, x2: .96, y2: .97, color: '#526e78' },
  ];
  const apartmentOutline = [[.05,.16],[.30,.16],[.30,.03],[.64,.03],[.64,.06],[.96,.06],[.96,.97],[.05,.97]];
  const apartmentWalls = [
    [.30,.16,.30,.48], [.48,.03,.48,.48], [.64,.06,.64,.48],
    [.30,.48,.40,.48], [.45,.48,.55,.48], [.60,.48,.69,.48],
    [.75,.47,.83,.47], [.90,.47,.96,.47],
    [.43,.65,.49,.65], [.54,.65,.66,.65], [.71,.65,.80,.65],
    [.43,.65,.43,.97], [.60,.65,.60,.97], [.80,.47,.80,.97],
    [.80,.76,.87,.76], [.94,.76,.96,.76],
  ];
  const byId = new Map(rooms.map(room => [room.id, room]));
  const living = byId.get('living-room');

  function roomFloor(room) {
    return room.floor || [[room.x1,room.y1],[room.x2,room.y1],[room.x2,room.y2],[room.x1,room.y2]];
  }

  function normalizedRoomPosition(place, room, legacy = false) {
    let x = clamp(Number.isFinite(place.roomX) ? place.roomX : legacy && Number.isFinite(place.x) ? place.x : .5, 0, 1);
    if (room.id === 'hall' && place.hallLayoutVersion !== 1) x = (.43 + .37 * x - .30) / .50;
    return { roomX: x, ...(room.id === 'hall' ? { hallLayoutVersion: 1 } : {}) };
  }

  function normalizeFixture(place = {}) {
    if (!place || typeof place !== 'object') place = {};
    const room = byId.get(place.roomId) || living;
    const legacy = !byId.has(place.roomId);
    return {
      ...place,
      roomId: room.id,
      ...normalizedRoomPosition(place, room, legacy),
      roomY: clamp(Number.isFinite(place.roomY) ? place.roomY : legacy && Number.isFinite(place.y) ? place.y : .5, 0, 1),
      includeInEffect: place.includeInEffect !== false,
    };
  }

  const topologyTypes = new Set(['ethernet-jack', 'network-device', 'pc', 'tv', 'steam-link', 'ps5', 'ps4', 'switch', 'vive', 'valve-index',
    'modem', 'router', 'switch-5port', 'reolink-camera']);
  const cableTypes = new Set(['ethernet', 'hdmi', 'usb', 'wifi']);

  function normalizeTopologyDevice(device = {}, fallback = {}) {
    const room = byId.get(device.roomId) || byId.get(fallback.roomId) || living;
    const type = topologyTypes.has(device.type) ? device.type : 'pc';
    return {
      ...device,
      id: typeof device.id === 'string' && device.id ? device.id : fallback.id,
      type,
      label: typeof device.label === 'string' && device.label.trim() ? device.label.trim().slice(0, 64) : type,
      roomId: room.id,
      ...normalizedRoomPosition(device, room),
      roomY: clamp(Number.isFinite(device.roomY) ? device.roomY : .5, 0, 1),
      z: clamp(Number.isFinite(device.z) ? device.z : .16, 0, 1),
    };
  }

  function normalizeTopology(topology = {}, fixtureIds = []) {
    const devices = Array.isArray(topology.devices) ? topology.devices.map((device) => normalizeTopologyDevice(device))
      .filter((device) => typeof device.id === 'string' && device.id) : [];
    const deviceIds = new Set([...devices.map((device) => device.id), ...fixtureIds.filter((id) => typeof id === 'string')]);
    const seenLinks = new Set();
    const links = (Array.isArray(topology.links) ? topology.links : []).filter((link) => {
      if (!link || typeof link.id !== 'string' || !link.id || !deviceIds.has(link.from) || !deviceIds.has(link.to) ||
        link.from === link.to || !cableTypes.has(link.kind)) return false;
      const key = [link.from, link.to, link.kind].sort().join('|');
      if (seenLinks.has(key)) return false;
      seenLinks.add(key);
      return true;
    }).map((link) => ({ id: link.id, from: link.from, to: link.to, kind: link.kind,
      ...(typeof link.label === 'string' && link.label.trim() ? { label: link.label.trim().slice(0, 48) } : {}) }));
    return { ...topology, devices, links, fixtureIds: fixtureIds.filter((id) => typeof id === 'string') };
  }

  function seedTopologyJacks(topology = {}) {
    const result = { ...topology, devices: [...(topology.devices || [])] };
    for (const room of rooms) {
      const id = `ethernet-jack:${room.id}`;
      if (result.devices.some((device) => device.id === id)) continue;
      result.devices.push(normalizeTopologyDevice({ id, type: 'ethernet-jack', label: `${room.name} Ethernet`, roomId: room.id,
        roomX: .92, roomY: .52, z: .11 }));
    }
    return result;
  }

  function upsertNetworkTopologyDevice(topology = {}, input = {}, type = 'network-device') {
    const mac = String(input.mac || input.macAddress || input.address || '').trim().toLowerCase().replace(/[^a-f0-9]/g, '');
    const ip = String(input.ip || input.ipAddress || '').trim();
    const id = mac ? `network:${mac}` : (ip ? `network-ip:${ip.toLowerCase()}` : '');
    if (!id) return normalizeTopology(topology);
    const result = { ...topology, devices: [...(topology.devices || [])] };
    const index = result.devices.findIndex((device) => device.id === id || (mac && String(device.mac || '').toLowerCase().replace(/[^a-f0-9]/g, '') === mac) ||
      (mac && ip && String(device.ip || '').toLowerCase() === ip.toLowerCase()));
    const prior = index >= 0 ? result.devices[index] : undefined;
    const network = { ...(prior || {}), id: prior?.id || id, type: prior?.type || (topologyTypes.has(type) ? type : 'network-device'),
      label: prior?.label || input.label || input.name || input.hostname || input.vendor || ip || 'Network device',
      roomId: prior?.roomId || 'living-room', roomX: prior?.roomX ?? .5, roomY: prior?.roomY ?? .5, z: prior?.z ?? .2,
      mac: input.mac || input.macAddress || input.address || prior?.mac || '', ip, hostname: input.hostname || input.name || '',
      vendor: input.vendor || '', source: input.source || 'network', lastSeen: input.lastSeen || input.lastSeenAt || '' };
    const normalized = normalizeTopologyDevice(network);
    if (index >= 0) result.devices[index] = normalized; else result.devices.push(normalized);
    return normalizeTopology(result);
  }

  function topologyWorldPosition(device) {
    const room = byId.get(device?.roomId) || living;
    const apartment = roomLocalToApartment(room.id, device?.roomX, device?.roomY);
    return { x: apartment.x, y: apartment.y, z: clamp(Number.isFinite(device?.z) ? device.z : .16, 0, 1) };
  }

  function apartmentToLivingRoom(x, y) {
    return { x: (y - .97) / (.57 - .97), y: (x - .05) / (.43 - .05) };
  }

  function livingRoomToApartment(x, y) {
    return { x: .05 + y * (.43 - .05), y: .97 + x * (.57 - .97) };
  }

  function topologyProject(point) {
    return { x: 150 + point.x * 670 - point.y * 140,
      y: 104 + point.x * 210 + point.y * 270 - (point.z || 0) * 120 };
  }

  function topologyUnproject(point, z = 0) {
    const px = point.x - 150;
    const py = point.y - 104 + z * 120;
    const det = 670 * 270 - (-140 * 210);
    return { x: clamp((px * 270 - (-140) * py) / det, 0, 1),
      y: clamp((670 * py - 210 * px) / det, 0, 1) };
  }

  function roomLocalToApartment(roomId, roomX, roomY) {
    const room = byId.get(roomId) || living;
    const x = clamp(roomX, 0, 1);
    const y = clamp(roomY, 0, 1);
    if (room.living) {
      return { x: room.x1 + y * (room.x2 - room.x1), y: room.y2 - x * (room.y2 - room.y1) };
    }
    const point = { x: room.x1 + x * (room.x2 - room.x1), y: room.y1 + y * (room.y2 - room.y1) };
    if (room.id === 'hall' && point.x < .43 && point.y > .57) {
      if (.43 - point.x < point.y - .57) point.x = .43;
      else point.y = .57;
    }
    return point;
  }

  function apartmentToWorld(x, y) {
    return { x: (y - .97) / (.57 - .97), y: (x - .05) / (.43 - .05) };
  }

  function worldToApartment(x, y) {
    return { x: .05 + y * (.43 - .05), y: .97 + x * (.57 - .97) };
  }

  // Camera coordinates are in meters. Pitch rotates both depth and height.
  function firstPersonBasis(dx, dy, dz, yaw, pitch) {
    const forward = dx * Math.sin(yaw) + dy * Math.cos(yaw);
    return { right: -dx * Math.cos(yaw) + dy * Math.sin(yaw),
      depth: forward * Math.cos(pitch) + dz * Math.sin(pitch),
      up: dz * Math.cos(pitch) - forward * Math.sin(pitch) };
  }

  function firstPersonRay(right, up, yaw, pitch) {
    const forward = Math.cos(pitch) - up * Math.sin(pitch);
    return { x: -right * Math.cos(yaw) + forward * Math.sin(yaw),
      y: right * Math.sin(yaw) + forward * Math.cos(yaw),
      z: up * Math.cos(pitch) + Math.sin(pitch) };
  }

  function fixtureWorldPosition(place) {
    const normalized = normalizeFixture(place);
    const apartment = roomLocalToApartment(normalized.roomId, normalized.roomX, normalized.roomY);
    return apartmentToWorld(apartment.x, apartment.y);
  }

  function roomAtApartmentPoint(x, y, tolerance = .004) {
    return rooms.find(room => x >= room.x1 - tolerance && x <= room.x2 + tolerance &&
      y >= room.y1 - tolerance && y <= room.y2 + tolerance &&
      (room.id !== 'hall' || x >= .43 - tolerance || y <= .57 + tolerance));
  }

  function fixtureAtApartmentPoint(x, y) {
    const room = roomAtApartmentPoint(x, y);
    if (!room) return undefined;
    let roomX, roomY;
    if (room.living) {
      roomX = (room.y2 - y) / (room.y2 - room.y1);
      roomY = (x - room.x1) / (room.x2 - room.x1);
    } else {
      roomX = (x - room.x1) / (room.x2 - room.x1);
      roomY = (y - room.y1) / (room.y2 - room.y1);
    }
    return { roomId: room.id, roomX: clamp(roomX, 0, 1), roomY: clamp(roomY, 0, 1),
      ...(room.id === 'hall' ? { hallLayoutVersion: 1 } : {}) };
  }

  function fixtureAtWorldPoint(x, y) {
    const apartment = worldToApartment(x, y);
    return fixtureAtApartmentPoint(apartment.x, apartment.y);
  }

  function worldFromCanvasPoint(point, view) {
    const { x, y, width, height, zoom, minX, maxX, minY, maxY, dimensions, rotation, rearView, tilt, z } = view || {};
    if (![x, y, width, height, zoom, minX, maxX, minY, maxY, dimensions?.x, dimensions?.y,
      dimensions?.z, rotation, tilt, z].every(Number.isFinite) || width <= 0 || height <= 0 ||
      zoom <= 0 || dimensions.x <= 0 || dimensions.y <= 0 || Math.abs(Math.sin(tilt)) < .001) return undefined;
    const horizontal = ((point.x - x - width / 2) / zoom) + (minX + maxX) / 2;
    const vertical = ((height / 2 - (point.y - y)) / zoom) + (minY + maxY) / 2;
    const angle = rotation + (rearView ? Math.PI : 0);
    const dz = (z - .5) * dimensions.z;
    const depth = (vertical + dz * Math.cos(tilt)) / Math.sin(tilt);
    const dx = horizontal * Math.cos(angle) + depth * Math.sin(angle);
    const dy = -horizontal * Math.sin(angle) + depth * Math.cos(angle);
    return { x: dx / dimensions.x + .5, y: dy / dimensions.y + .5 };
  }

  function worldToCanvasPoint(point, view) {
    const { x, y, width, height, zoom, minX, maxX, minY, maxY, dimensions, rotation, rearView, tilt } = view || {};
    if (![point?.x, point?.y, point?.z, x, y, width, height, zoom, minX, maxX, minY, maxY,
      dimensions?.x, dimensions?.y, dimensions?.z, rotation, tilt].every(Number.isFinite) ||
      width <= 0 || height <= 0 || zoom <= 0 || dimensions.x <= 0 || dimensions.y <= 0) return undefined;
    const angle = rotation + (rearView ? Math.PI : 0);
    const dx = (point.x - .5) * dimensions.x;
    const dy = (point.y - .5) * dimensions.y;
    const dz = (point.z - .5) * dimensions.z;
    const horizontal = dx * Math.cos(angle) - dy * Math.sin(angle);
    const depth = dx * Math.sin(angle) + dy * Math.cos(angle);
    const vertical = depth * Math.sin(tilt) - dz * Math.cos(tilt);
    return { x: x + width / 2 + (horizontal - (minX + maxX) / 2) * zoom,
      y: y + height / 2 - (vertical - (minY + maxY) / 2) * zoom };
  }

  return { rooms, roomFloor, apartmentOutline, apartmentWalls, defaultRoomDimensions, normalizeFixture, normalizeTopologyDevice, normalizeTopology, seedTopologyJacks, upsertNetworkTopologyDevice,
    topologyTypes: [...topologyTypes], cableTypes: [...cableTypes], topologyWorldPosition, topologyProject, topologyUnproject,
    roomLocalToApartment, apartmentToLivingRoom, livingRoomToApartment, apartmentToWorld, worldToApartment,
    fixtureWorldPosition, roomAtApartmentPoint, fixtureAtApartmentPoint, fixtureAtWorldPoint,
    worldFromCanvasPoint, worldToCanvasPoint, firstPersonBasis, firstPersonRay };
});
