'use strict';

window.AfterglowApartmentTopology = (() => {
  const layout = window.AfterglowLifxRoomLayout;
  const registry = {
    'apartment-topology': { title: 'Apartment Topology', icon: '⌘', caption: 'A shared 3D apartment map for lights, devices, and cabling',
      width: 900, height: 620, fullscreenOnAdd: true, category: 'Smart home' },
  };
  const deviceTypes = [
    ['ethernet-jack', 'Ethernet wall jack', '⌁'], ['pc', 'PC tower', '▣'], ['tv', 'TV', '▱'], ['steam-link', 'Steam Link', '▰'], ['ps5', 'PlayStation 5', '◈'],
    ['ps4', 'PlayStation 4', '◈'], ['switch', 'Nintendo Switch', '▯'], ['vive', 'HTC Vive', '◉'],
    ['valve-index', 'Valve Index', '◉'], ['modem', 'Modem', '▤'], ['router', 'Router', '⌁'],
    ['switch-5port', '5-port switch', '⎓'], ['reolink-camera', 'Reolink camera', '◉'],
  ];
  const cableNames = { ethernet: 'Ethernet', hdmi: 'HDMI', usb: 'USB', wifi: 'Wi-Fi' };
  const roomById = new Map(layout.rooms.map((room) => [room.id, room]));
  const svgNS = 'http://www.w3.org/2000/svg';
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const createId = () => crypto.randomUUID();
  const objectMeters = { 'ethernet-jack': [.07,.025,.07], pc: [.22,.45,.45], tv: [1.55,.1,.9], 'steam-link': [.15,.12,.03],
    ps5: [.1,.26,.39], ps4: [.05,.29,.33], switch: [.24,.1,.02], vive: [.2,.2,.12], 'valve-index': [.2,.2,.12],
    modem: [.22,.16,.05], router: [.24,.18,.05], 'switch-5port': [.16,.10,.03], 'reolink-camera': [.08,.08,.12], 'network-device': [.18,.12,.06] };

  function render(content, widget, { node, button, save, report, lifxRoom, api }) {
    if (lifxRoom && (!lifxRoom.extra || typeof lifxRoom.extra !== 'object')) lifxRoom.extra = {};
    const roomState = lifxRoom?.extra || {};
    const fixtureState = roomState.fixtures ??= {};
    let liveSegments = {};
    for (const [id, place] of Object.entries(fixtureState)) fixtureState[id] = layout.normalizeFixture(place);
    const topology = roomState.topology = layout.normalizeTopology(roomState.topology, Object.keys(fixtureState));
    if (!roomState.topologyInitialized) topology.devices = layout.seedTopologyJacks(topology).devices;
    const root = node('section', 'apartment-topology');
    const toolbar = node('div', 'apartment-topology-toolbar');
    const kind = node('select', 'apartment-topology-type');
    kind.setAttribute('aria-label', 'Device type to add');
    for (const [value, label] of deviceTypes) {
      const option = node('option', '', label);
      option.value = value;
      kind.append(option);
    }
    const roomChoice = node('select', 'apartment-topology-room');
    roomChoice.setAttribute('aria-label', 'Room for new device');
    for (const room of layout.rooms) {
      const option = node('option', '', room.name);
      option.value = room.id;
      roomChoice.append(option);
    }
    const add = button('＋ Add device');
    const wireKind = node('select', 'apartment-topology-wire-kind');
    wireKind.setAttribute('aria-label', 'Cable type');
    for (const [value, label] of Object.entries(cableNames)) {
      const option = node('option', '', label);
      option.value = value;
      wireKind.append(option);
    }
    const connect = button('Link devices');
    connect.type = 'button';
    connect.setAttribute('aria-pressed', 'false');
    const fit = button('Fit view');
    fit.title = 'Fit the full apartment and all devices';
    const resetView = button('Reset view');
    resetView.title = 'Reset camera to Room Studio’s default view';
    resetView.setAttribute('aria-label', 'Reset camera view');
    const rotateLeft = button('↶');
    rotateLeft.title = 'Rotate left'; rotateLeft.setAttribute('aria-label', 'Rotate left');
    const rotateRight = button('↷');
    rotateRight.title = 'Rotate right'; rotateRight.setAttribute('aria-label', 'Rotate right');
    const tiltDown = button('⌄'); tiltDown.title = 'Lower view'; tiltDown.setAttribute('aria-label', 'Lower view');
    const tiltUp = button('⌃'); tiltUp.title = 'Raise view'; tiltUp.setAttribute('aria-label', 'Raise view');
    const zoomOut = button('−'); zoomOut.title = 'Zoom out'; zoomOut.setAttribute('aria-label', 'Zoom out');
    const zoomIn = button('+'); zoomIn.title = 'Zoom in'; zoomIn.setAttribute('aria-label', 'Zoom in');
    const status = node('span', 'apartment-topology-status', 'Drag devices and lights to place them. Select Link devices, then choose two nodes.');
    status.setAttribute('role', 'status');
    toolbar.append(kind, roomChoice, add, wireKind, connect, rotateLeft, rotateRight, tiltDown, tiltUp, zoomOut, zoomIn, fit, resetView, status);

    const stage = node('div', 'apartment-topology-stage');
    const svg = document.createElementNS(svgNS, 'svg');
    svg.classList.add('apartment-topology-map');
    svg.setAttribute('viewBox', '0 0 1100 700');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('role', 'application');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-label', '3D apartment topology map. Drag nodes to reposition them.');
    stage.append(svg);
    const inspector = node('aside', 'apartment-topology-inspector');
    const inspectorTitle = node('strong', '', 'Device details');
    const selectedLabel = node('input', 'apartment-topology-name');
    selectedLabel.placeholder = 'Select a device or light';
    selectedLabel.setAttribute('aria-label', 'Selected device name');
    const selectedRoom = node('select', 'apartment-topology-selected-room');
    selectedRoom.setAttribute('aria-label', 'Selected device room');
    for (const room of layout.rooms) {
      const option = node('option', '', room.name);
      option.value = room.id;
      selectedRoom.append(option);
    }
    const remove = button('Remove device');
    const selectedType = node('select', 'apartment-topology-selected-type');
    selectedType.setAttribute('aria-label', 'Selected device type');
    for (const [value, label] of deviceTypes) { const option = node('option', '', label); option.value = value; selectedType.append(option); }
    const deviceList = node('div', 'apartment-topology-device-list');
    inspector.append(inspectorTitle, selectedLabel, selectedType, selectedRoom, remove, deviceList);
    const body = node('div', 'apartment-topology-body');
    body.append(inspector, stage);
    root.append(toolbar, body);
    content.append(root);

    let selectedId = '';
    let dragging;
    let linking = false;
    let linkStart = '';
    let dimensions = { width: 1100, height: 700 };
    const savedView = roomState.topologyViewVersion === 3 ? roomState.topologyView || {} : {};
    const savedDimensions = lifxRoom?.extra?.dimensions || {};
    const roomDimensions = {
      x: Number.isFinite(savedDimensions.x) && savedDimensions.x > 0 ? savedDimensions.x : 8,
      y: Number.isFinite(savedDimensions.y) && savedDimensions.y > 0 ? savedDimensions.y : 4,
      z: Number.isFinite(savedDimensions.z) && savedDimensions.z > 0 ? savedDimensions.z : 2.5,
    };
    const camera = { rotation: Number.isFinite(savedView.rotation) ? savedView.rotation : Number.isFinite(roomState.roomRotation) ? roomState.roomRotation : Math.PI * .18,
      tilt: clamp(Number.isFinite(savedView.tilt) ? savedView.tilt : Number.isFinite(roomState.roomTilt) ? roomState.roomTilt : .72, .4, 1.15), zoom: clamp(Number(savedView.zoom) || 1, .25, 3),
      x: clamp(Number(savedView.x) || 0, -4000, 4000), y: clamp(Number(savedView.y) || 0, -4000, 4000), rearView: savedView.rearView === true };
    let cameraGesture;
    const cameraCenter = { x: 550, y: 350 };
    const roomFor = (id) => topology.devices.find((device) => device.id === id);
    const fixtureFor = (id) => fixtureState[id];
    const endpointExists = (id) => Boolean(roomFor(id) || fixtureFor(id));
    const labelFor = (id) => {
      const device = roomFor(id);
      if (device) return device.label;
      const fixture = fixtureFor(id);
      return fixture ? (fixture.label || id) : id;
    };
    const roomName = (id) => roomById.get(id)?.name || 'Living room';

    function apartmentPosition(id) {
      const device = roomFor(id);
      if (device) { const apartment = layout.topologyWorldPosition(device); const local = layout.apartmentToLivingRoom(apartment.x, apartment.y);
        return { x: local.x, y: local.y, z: device.z ?? .16 }; }
      const fixture = fixtureFor(id);
      if (fixture) { const fixtureWorld = layout.fixtureWorldPosition(fixture);
        const apartment = layout.worldToApartment(fixtureWorld.x, fixtureWorld.y);
        const local = layout.apartmentToLivingRoom(apartment.x, apartment.y);
        return { x: local.x, y: local.y, z: fixture.z ?? .35 }; }
      return { x: .5, y: .5, z: .2 };
    }
    function cameraBasePoint(point) {
      if (![point?.x, point?.y, point?.z].every(Number.isFinite)) return undefined;
      const local = layout.apartmentToLivingRoom(point.x, point.y);
      // Match Room Studio's projection exactly: positive height moves up-screen.
      const angle = camera.rotation + (camera.rearView ? Math.PI : 0);
      const dx = (local.x - .5) * roomDimensions.x;
      const dy = (local.y - .5) * roomDimensions.y;
      const dz = (point.z - .5) * roomDimensions.z;
      const horizontal = dx * Math.cos(angle) - dy * Math.sin(angle);
      const depth = dx * Math.sin(angle) + dy * Math.cos(angle);
      const vertical = depth * Math.sin(camera.tilt) - dz * Math.cos(camera.tilt);
      return { x: cameraCenter.x + horizontal * 90, y: cameraCenter.y + vertical * 90 };
    }
    function cameraPoint(point) {
      const base = cameraBasePoint(point);
      if (!base || ![base.x, base.y].every(Number.isFinite)) return undefined;
      return { x: cameraCenter.x + camera.zoom * (base.x - cameraCenter.x) + camera.x,
        y: cameraCenter.y + camera.zoom * (base.y - cameraCenter.y) + camera.y };
    }
    function cameraUnpoint(point, z) {
      const base = { x: cameraCenter.x + (point.x-cameraCenter.x-camera.x)/camera.zoom,
        y: cameraCenter.y + (point.y-cameraCenter.y-camera.y)/camera.zoom };
      const horizontal = (base.x - cameraCenter.x) / 90;
      const vertical = (base.y - cameraCenter.y) / 90;
      const angle = camera.rotation + (camera.rearView ? Math.PI : 0);
      const dz = (z - .5) * roomDimensions.z;
      const depth = (vertical + dz * Math.cos(camera.tilt)) / Math.sin(camera.tilt);
      const dx = horizontal * Math.cos(angle) + depth * Math.sin(angle);
      const dy = -horizontal * Math.sin(angle) + depth * Math.cos(angle);
      return { x: dx / roomDimensions.x + .5, y: dy / roomDimensions.y + .5 };
    }
    // Floor plan geometry is already in apartment coordinates. Only device
    // positions are stored room-local and need conversion before projection.
    const projectApartment = (x, y, z = 0) => cameraPoint({ x, y, z });
    const project = (x, y, z = 0) => cameraPoint({ ...layout.livingRoomToApartment(x, y), z });
    function saveCamera() { roomState.topologyView = { ...camera }; roomState.topologyViewVersion = 3; save(); }
    function focusNode(id) {
      const point = apartmentPosition(id);
      // Selections should recenter using the same local-space projection as
      // rendered nodes. Keep focus zoom bounded so a saved close-up cannot
      // make the selected item appear to jump into empty space.
      camera.zoom = Math.min(camera.zoom, 1.2);
      const projected = project(point.x, point.y, point.z ?? .2);
      if (!projected) return;
      camera.x = clamp(camera.x + cameraCenter.x - projected.x, -4000, 4000);
      camera.y = clamp(camera.y + cameraCenter.y - projected.y, -4000, 4000);
      saveCamera();
    }
    function setCamera(next, persist = true) {
      Object.assign(camera, next);
      camera.zoom = clamp(camera.zoom, .25, 3); camera.rotation = clamp(camera.rotation, -Math.PI, Math.PI);
      camera.tilt = clamp(camera.tilt, .4, 1.15);
      camera.x = clamp(camera.x, -4000, 4000); camera.y = clamp(camera.y, -4000, 4000);
      renderMap(); if (persist) saveCamera();
    }

    function fitCamera() {
      const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      const includeProjected = (projected, padX = 0, padY = padX) => {
        if (!projected || ![projected.x, projected.y].every(Number.isFinite)) return;
        bounds.minX = Math.min(bounds.minX, projected.x - padX); bounds.maxX = Math.max(bounds.maxX, projected.x + padX);
        bounds.minY = Math.min(bounds.minY, projected.y - padY); bounds.maxY = Math.max(bounds.maxY, projected.y + padY);
      };
      const includeApartment = (x, y, z, padX = 0, padY = padX) => includeProjected(cameraBasePoint({ x, y, z }), padX, padY);
      const includeLocal = (point, padX = 0, padY = padX) => {
        if (!point) return;
        const apartment = layout.livingRoomToApartment(point.x, point.y);
        includeApartment(apartment.x, apartment.y, point.z ?? .18, padX, padY);
      };
      for (const [x, y] of layout.apartmentOutline) {
        includeApartment(x, y, 0, 4, 4);
        includeApartment(x, y, .18, 4, 4);
      }
      // Include the raised wall caps and labels, not just the floor polygon.
      for (const [x1, y1, x2, y2] of layout.apartmentWalls) {
        includeApartment(x1, y1, .16, 3, 3); includeApartment(x2, y2, .16, 3, 3);
      }
      const pointsById = new Map();
      for (const device of topology.devices) pointsById.set(device.id, apartmentPosition(device.id));
      for (const [id, fixture] of Object.entries(fixtureState)) pointsById.set(id, apartmentPosition(id));
      for (const point of pointsById.values()) includeLocal(point, 32, 24);
      for (const link of topology.links) {
        const start = pointsById.get(link.from), end = pointsById.get(link.to);
        if (!start || !end) continue;
        const aLocal = { ...start, z: (start.z ?? .2) + .05 }, bLocal = { ...end, z: (end.z ?? .2) + .05 };
        const aApartment = layout.livingRoomToApartment(aLocal.x,aLocal.y), bApartment = layout.livingRoomToApartment(bLocal.x,bLocal.y);
        const a = cameraBasePoint({ ...aApartment, z:aLocal.z }), b = cameraBasePoint({ ...bApartment, z:bLocal.z });
        includeProjected(a, 8); includeProjected(b, 8);
        if (a && b) includeProjected({ x:(a.x+b.x)/2, y:(a.y+b.y)/2-20 }, 34, 14);
      }
      if (!Number.isFinite(bounds.minX)) return;
      const width = Math.max(1, bounds.maxX - bounds.minX), height = Math.max(1, bounds.maxY - bounds.minY);
      const margin = 42;
      camera.zoom = clamp(Math.min((1100 - margin * 2) / width, (700 - margin * 2) / height), .25, 3);
      const target = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
      camera.x = cameraCenter.x - camera.zoom * (target.x - cameraCenter.x);
      camera.y = cameraCenter.y - camera.zoom * (target.y - cameraCenter.y);
      renderMap(); saveCamera();
    }

    function zoomAt(anchor, nextZoom) {
      const oldZoom = camera.zoom;
      nextZoom = clamp(nextZoom, .25, 3);
      if (nextZoom === oldZoom) return;
      camera.x = clamp(anchor.x - cameraCenter.x - (anchor.x - cameraCenter.x - camera.x) * nextZoom / oldZoom, -4000, 4000);
      camera.y = clamp(anchor.y - cameraCenter.y - (anchor.y - cameraCenter.y - camera.y) * nextZoom / oldZoom, -4000, 4000);
      camera.zoom = nextZoom; renderMap(); saveCamera();
    }

    function element(tag, attributes = {}) {
      const result = document.createElementNS(svgNS, tag);
      for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, String(value));
      return result;
    }

    function polygon(points, attributes) {
      return element('polygon', { points: points.map((point) => `${point.x},${point.y}`).join(' '), ...attributes });
    }

    function floorPolygon(points, color) {
      const bottom = points.map(([x, y]) => projectApartment(x, y, 0)).filter(Boolean);
      if (bottom.length !== points.length) return;
      svg.append(polygon(bottom, { class: 'apartment-topology-room', fill: color }));
    }

    function wallSegment(segment, exterior = false, depthMiddle = 350) {
      const [x1, y1, x2, y2] = segment;
      const a = projectApartment(x1, y1, 0), b = projectApartment(x2, y2, 0);
      if (!a || !b) return;
      const heightMeters = (a.y + b.y) / 2 > depthMiddle ? .15 : .38;
      const lift = heightMeters / roomDimensions.z;
      const topA = projectApartment(x1, y1, lift), topB = projectApartment(x2, y2, lift);
      if (!topA || !topB) return;
      svg.append(polygon([a, b, topB, topA], { class: `apartment-topology-wall${exterior ? ' exterior' : ''}` }));
      svg.append(element('line', { x1: topA.x, y1: topA.y, x2: topB.x, y2: topB.y, class: 'apartment-topology-wall-cap' }));
    }

    function physicalModel(type, tone, position, origin) {
      const [width, depth, height] = objectMeters[type] || objectMeters['network-device'];
      const model = element('g', { class: `apartment-topology-solid solid-${tone}` });
      const point = (dx, dy, dz) => project(position.x + dx / roomDimensions.x, position.y + dy / roomDimensions.y,
        (position.z ?? 0) + dz / roomDimensions.z);
      const corners = [[-width/2,-depth/2,0],[width/2,-depth/2,0],[width/2,depth/2,0],[-width/2,depth/2,0]];
      const bottom = corners.map(([x,y,z]) => point(x,y,z));
      const top = corners.map(([x,y]) => point(x,y,height));
      const local = vertices => vertices.map(vertex => ({ x: vertex.x - origin.x, y: vertex.y - origin.y }));
      const face = (coords, cls) => model.append(polygon(local(coords), { class: `apartment-topology-solid-face ${cls}` }));
      face(top, 'solid-top');
      const depths = bottom.map(vertex => vertex.y);
      const middle = (Math.min(...depths) + Math.max(...depths)) / 2;
      for (let index = 0; index < 4; index++) {
        const next = (index + 1) % 4;
        if ((depths[index] + depths[next]) / 2 <= middle) continue;
        face([bottom[index], bottom[next], top[next], top[index]], index % 2 ? 'solid-side' : 'solid-front');
      }
      return model;
    }

    function renderDevice(id, title, type, position, isLight = false, occupied = [], nodePoints = []) {
      const point = project(position.x, position.y, position.z ?? .18);
      if (!point || ![point.x, point.y].every(Number.isFinite)) return;
      const group = element('g', { class: `apartment-topology-node${selectedId === id ? ' selected' : ''}${isLight ? ' light-node' : ''}`,
        transform: `translate(${point.x} ${point.y})`, tabindex: '0', role: 'button', 'aria-label': `${title}, ${roomName(roomFor(id)?.roomId || fixtureFor(id)?.roomId)}` });
      const tone = type === 'ethernet-jack' ? 'jack' : isLight ? 'light' : 'device';
      group.classList.add(`node-${tone}`);
      const hit = element('circle', { cx: 0, cy: -7, r: 20, class: 'apartment-topology-hit' }); group.append(hit);
      if (isLight) {
        const zones = Object.hasOwn(liveSegments, id) ? liveSegments[id].zones : roomState.manualSegmentColors?.[id];
        if (zones?.length) {
          for (const [index, color] of zones.entries()) {
            const bottom = project(position.x, position.y, (position.z ?? 0) + index / zones.length * 1.363 / roomDimensions.z);
            const top = project(position.x, position.y, (position.z ?? 0) + (index + 1) / zones.length * 1.363 / roomDimensions.z);
            group.append(element('line', { x1: bottom.x - point.x, y1: bottom.y - point.y, x2: top.x - point.x,
              y2: top.y - point.y, stroke: `hsl(${color.hue} ${color.saturation}% ${Math.max(10, color.brightness * .57)}%)`,
              'stroke-width': 5, 'stroke-linecap': 'round', class: 'apartment-topology-light-segment' }));
          }
        } else group.append(element('circle', { cx:0, cy:-6, r:7, class:'apartment-topology-light-solid' }));
      }
      else group.append(physicalModel(type, tone, position, point));
      const displayTitle = title.length > 20 ? `${title.slice(0, 19)}…` : title;
      const labelWidth = Math.max(20, displayTitle.length * 5.8);
      const options = [
        { x: 11, y: 4, anchor: 'start' }, { x: -11, y: 4, anchor: 'end' },
        { x: 0, y: -17, anchor: 'middle' }, { x: 0, y: 20, anchor: 'middle' },
        { x: 10, y: -13, anchor: 'start' }, { x: -10, y: 17, anchor: 'end' },
      ];
      const overlaps = box => occupied.some(other => box.left < other.right + 3 && box.right + 3 > other.left && box.top < other.bottom + 3 && box.bottom + 3 > other.top) ||
        nodePoints.some(other => other.id !== id && box.left < other.x + 11 && box.right > other.x - 11 && box.top < other.y + 11 && box.bottom > other.y - 11);
      const placement = options.map(option => {
        const left = option.anchor === 'start' ? point.x + option.x : option.anchor === 'end' ? point.x + option.x - labelWidth : point.x + option.x - labelWidth/2;
        return { ...option, box: { left, right: left + labelWidth, top: point.y + option.y - 11, bottom: point.y + option.y + 3 } };
      }).find(option => !overlaps(option.box)) || options[0];
      const box = placement.box || { left: point.x + 11, right: point.x + 11 + labelWidth, top: point.y - 7, bottom: point.y + 7 };
      occupied.push(box);
      const label = element('text', { x: placement.x, y: placement.y, 'text-anchor': placement.anchor, class: 'apartment-topology-node-title' });
      label.textContent = displayTitle; group.append(label);
      group.addEventListener('pointerdown', (event) => beginNodePointer(event, id));
      group.addEventListener('click', (event) => {
        event.stopPropagation();
        if (event.detail === 0) chooseNode(id);
      });
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); chooseNode(id); }
      });
      svg.append(group);
    }

    function renderMap() {
      svg.replaceChildren();
      const outline = layout.apartmentOutline;
      const shell = outline.map(([x,y]) => projectApartment(x,y,0)).filter(Boolean);
      if (shell.length !== outline.length) return refreshInspector();
      svg.append(polygon(shell, { class: 'apartment-topology-shell' }));
      const occupiedLabels = [];
      const roomLabelNodes = [];
      for (const room of layout.rooms) {
        floorPolygon([[room.x1,room.y1],[room.x2,room.y1],[room.x2,room.y2],[room.x1,room.y2]], room.color);
        const center = projectApartment((room.x1 + room.x2) / 2, (room.y1 + room.y2) / 2, .075);
        if (!center) continue;
        const text = element('text', { x: center.x, y: center.y, class: 'apartment-topology-room-label', 'text-anchor': 'middle' });
        text.textContent = room.name;
        roomLabelNodes.push(text);
        const width = room.name.length * 7.2;
        occupiedLabels.push({ left:center.x-width/2, right:center.x+width/2, top:center.y-15, bottom:center.y+3 });
      }
      const wallSegments = [...outline.map(([x,y], index) => [x,y,...outline[(index + 1) % outline.length]]), ...layout.apartmentWalls];
      const wallDepths = wallSegments.map(([x1,y1,x2,y2]) => {
        const a = projectApartment(x1,y1,0), b = projectApartment(x2,y2,0);
        return (a?.y ?? 0) + (b?.y ?? 0);
      });
      const wallMiddle = (Math.min(...wallDepths) + Math.max(...wallDepths)) / 4;
      wallSegments.forEach((wall, index) => wallSegment(wall, index < outline.length, wallMiddle));
      svg.append(...roomLabelNodes);
      for (const link of topology.links) {
        if (!endpointExists(link.from) || !endpointExists(link.to)) continue;
        const start = apartmentPosition(link.from), end = apartmentPosition(link.to);
        const a = project(start.x,start.y,(start.z ?? .2) + .05), b = project(end.x,end.y,(end.z ?? .2) + .05);
        if (!a || !b) continue;
        const curve = `M ${a.x} ${a.y} Q ${(a.x+b.x)/2} ${Math.min(a.y,b.y)-35} ${b.x} ${b.y}`;
        svg.append(element('path', { d: curve, class: `apartment-topology-cable cable-${link.kind}`, 'data-link-id': link.id }));
      }
      const sceneNodes = [
        ...topology.devices.map(device => ({ id:device.id, position:apartmentPosition(device.id) })),
        ...Object.entries(fixtureState).map(([id]) => ({ id, position:apartmentPosition(id) })),
      ].map(item => ({ ...item, screen:project(item.position.x,item.position.y,item.position.z ?? .18) })).filter(item => item.screen);
      const nodePoints = sceneNodes.map(item => ({ id:item.id, x:item.screen.x, y:item.screen.y }));
      for (const device of topology.devices) renderDevice(device.id, device.label, device.type, apartmentPosition(device.id), false, occupiedLabels, nodePoints);
      for (const [id, fixture] of Object.entries(fixtureState)) renderDevice(id, fixture.label || id, 'light', apartmentPosition(id), true, occupiedLabels, nodePoints);
      if (linkStart) {
        const point = apartmentPosition(linkStart), at = project(point.x,point.y,(point.z ?? .2) + .05);
        if (at) svg.append(element('circle', { cx: at.x, cy: at.y, r: 17, class: 'apartment-topology-link-focus' }));
      }
      refreshInspector();
    }

    function beginNodePointer(event, id) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey) return;
      event.stopPropagation();
      event.preventDefault();
      if (linking) {
        chooseNode(id);
        return;
      }
      chooseNode(id);
      const group = event.currentTarget;
      svg.setPointerCapture(event.pointerId);
      dragging = { id, pointerId: event.pointerId, moved: false };
    }

    function pointFromEvent(event, id) {
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const transformed = point.matrixTransform(svg.getScreenCTM().inverse());
      const device = roomFor(id), fixture = fixtureFor(id);
      const z = device?.z ?? fixture?.z ?? 0;
      const world = cameraUnpoint(transformed, z);
      if (!world) return { x: .5, y: .5 };
      return layout.livingRoomToApartment(world.x, world.y);
    }

    function nearestRoom(x, y) {
      return layout.rooms.reduce((best, room) => {
        const centerX = (room.x1 + room.x2) / 2, centerY = (room.y1 + room.y2) / 2;
        const distance = (centerX - x) ** 2 + (centerY - y) ** 2;
        return !best || distance < best.distance ? { room, distance } : best;
      }, undefined)?.room;
    }

    function localPlacement(x, y, preferredRoomId) {
      const room = roomById.get(preferredRoomId) || layout.roomAtApartmentPoint(x,y,.025) || nearestRoom(x,y);
      if (!room) return undefined;
      const local = room.living
        ? { roomX: (room.y2 - y) / (room.y2 - room.y1), roomY: (x - room.x1) / (room.x2 - room.x1) }
        : { roomX: (x - room.x1) / (room.x2 - room.x1), roomY: (y - room.y1) / (room.y2 - room.y1) };
      return { roomId: room.id, roomX: clamp(local.roomX,0,1), roomY: clamp(local.roomY,0,1) };
    }

    function placeAt(event) {
      if (!dragging) return;
      const point = pointFromEvent(event, dragging.id);
      const currentDevice = roomFor(dragging.id);
      const currentFixture = fixtureFor(dragging.id);
      const preferred = currentDevice?.roomId || currentFixture?.roomId;
      const target = layout.roomAtApartmentPoint(point.x,point.y,.045) || nearestRoom(point.x,point.y);
      const place = localPlacement(point.x,point.y,target?.id || preferred);
      if (!place) return;
      if (currentDevice) Object.assign(currentDevice, place);
      else if (currentFixture) Object.assign(currentFixture, place);
      dragging.moved = true;
      renderMap();
    }

    svg.addEventListener('pointerdown', (event) => {
      if (dragging || linking || event.target.closest?.('.apartment-topology-node')) return;
      if (![0, 1, 2].includes(event.button)) return;
      event.preventDefault();
      svg.setPointerCapture(event.pointerId);
      const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
      const start = point.matrixTransform(svg.getScreenCTM().inverse());
      cameraGesture = { pointerId: event.pointerId, mode: event.button === 0 ? 'rotate' : 'pan',
        start, rotation: camera.rotation, tilt: camera.tilt, cameraX: camera.x, cameraY: camera.y };
    });
    svg.addEventListener('pointermove', (event) => {
      if (cameraGesture?.pointerId === event.pointerId) {
        const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
        const current = point.matrixTransform(svg.getScreenCTM().inverse());
        const dx = current.x - cameraGesture.start.x;
        const dy = current.y - cameraGesture.start.y;
        if (cameraGesture.mode === 'rotate') {
          camera.rotation = clamp(cameraGesture.rotation + dx * .004, -Math.PI, Math.PI);
          camera.tilt = clamp(cameraGesture.tilt + dy * .0015, .4, 1.15);
        }
        else { camera.x = clamp(cameraGesture.cameraX + dx, -4000, 4000); camera.y = clamp(cameraGesture.cameraY + dy, -4000, 4000); }
        renderMap();
      } else placeAt(event);
    });
    svg.addEventListener('pointerup', (event) => {
      if (cameraGesture?.pointerId === event.pointerId) { cameraGesture = undefined; saveCamera(); return; }
      if (!dragging || dragging.pointerId !== event.pointerId) return;
      const didMove = dragging.moved;
      dragging = undefined;
      if (didMove) save();
    });
    svg.addEventListener('pointercancel', () => {
      if (cameraGesture) saveCamera();
      cameraGesture = undefined; dragging = undefined; renderMap();
    });
    svg.addEventListener('contextmenu', event => event.preventDefault());
    svg.addEventListener('dblclick', (event) => {
      if (event.target.closest?.('.apartment-topology-node')) return;
      event.preventDefault(); fitCamera();
    });
    svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      const nextZoom = camera.zoom * Math.exp(-event.deltaY * .001);
      const svgPoint = svg.createSVGPoint(); svgPoint.x = event.clientX; svgPoint.y = event.clientY;
      const anchor = svgPoint.matrixTransform(svg.getScreenCTM().inverse());
      zoomAt(anchor, nextZoom);
    }, { passive: false });
    rotateLeft.addEventListener('click', () => setCamera({ rotation: camera.rotation - Math.PI / 12 }));
    rotateRight.addEventListener('click', () => setCamera({ rotation: camera.rotation + Math.PI / 12 }));
    tiltDown.addEventListener('click', () => setCamera({ tilt: camera.tilt - .08 }));
    tiltUp.addEventListener('click', () => setCamera({ tilt: camera.tilt + .08 }));
    zoomOut.addEventListener('click', () => zoomAt(cameraCenter, camera.zoom / 1.2));
    zoomIn.addEventListener('click', () => zoomAt(cameraCenter, camera.zoom * 1.2));
    resetView.addEventListener('click', () => {
      camera.rotation = Math.PI * .18; camera.tilt = .72; camera.rearView = false;
      camera.zoom = 1; camera.x = 0; camera.y = 0;
      fitCamera();
    });
    svg.addEventListener('keydown', (event) => {
      if (event.key === 'Home') { event.preventDefault(); fitCamera(); }
      else if (event.key === '0') { event.preventDefault(); resetView.click(); }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomAt(cameraCenter,camera.zoom*1.2); }
      else if (event.key === '-') { event.preventDefault(); zoomAt(cameraCenter,camera.zoom/1.2); }
    });

    function chooseNode(id) {
      selectedId = id;
      focusNode(id);
      if (linking) chooseLinkEndpoint(id);
      else renderMap();
    }

    function chooseLinkEndpoint(id) {
      if (!linkStart) {
        linkStart = id;
        status.textContent = `Choose a second node to connect to ${labelFor(id)}.`;
        renderMap();
        return;
      }
      if (linkStart === id) {
        status.textContent = 'Choose a different second node.';
        return;
      }
      const from = linkStart, to = id, kindValue = wireKind.value;
      const exists = topology.links.some((link) => link.kind === kindValue &&
        ((link.from === from && link.to === to) || (link.from === to && link.to === from)));
      if (!exists) topology.links.push({ id: createId(), from, to, kind: kindValue });
      linkStart = '';
      linking = false;
      connect.setAttribute('aria-pressed','false');
      connect.textContent = 'Link devices';
      status.textContent = exists ? 'That link already exists.' : `${cableNames[kindValue]} link added.`;
      save();
      renderMap();
    }

    function refreshInspector() {
      const device = roomFor(selectedId);
      const fixture = fixtureFor(selectedId);
      selectedLabel.disabled = !device && !fixture;
      selectedType.disabled = !device;
      selectedRoom.disabled = !device && !fixture;
      remove.disabled = !device;
      selectedLabel.value = device?.label || fixture?.label || (fixture ? selectedId : '');
      selectedType.value = device?.type || 'pc';
      selectedRoom.value = device?.roomId || fixture?.roomId || layout.rooms[0].id;
      inspectorTitle.textContent = device ? (device.type === 'ethernet-jack' ? 'Wall Ethernet jack' : deviceTypes.find(([type]) => type === device.type)?.[1] || 'Device')
        : fixture ? 'Light fixture' : 'Device details';
      deviceList.replaceChildren();
      for (const room of layout.rooms) {
        const group = node('section', 'apartment-topology-room-group');
        group.append(node('strong', 'apartment-topology-room-heading', room.name));
        const entries = [...topology.devices.filter((item) => item.roomId === room.id).map((item) => ({ id:item.id, label:item.label,
          details:item.ip && item.ip.trim().toLocaleLowerCase('en-US') !== item.label.trim().toLocaleLowerCase('en-US') ? item.ip : '', type:item.type })), ...Object.entries(fixtureState).filter(([,item]) => item.roomId === room.id)
          .map(([id,item]) => ({id,label:item.label || id,details:'Light',type:'light'}))];
        for (const entry of entries) {
          const deviceTitle = deviceTypes.find(([type]) => type === entry.type)?.[1] || (entry.type === 'light' ? 'Light fixture' : 'Device');
          const item = button(`${entry.type === 'ethernet-jack' ? '⌁ ' : entry.type === 'light' ? '● ' : '▪ '}${entry.label}${entry.details ? ` · ${entry.details}` : ''}`);
          item.classList.add('apartment-topology-list-item'); item.setAttribute('aria-pressed', String(selectedId === entry.id));
          item.title = `${entry.label} · ${deviceTitle}${entry.details ? ' · ' + entry.details : ''}`;
          item.addEventListener('click', () => chooseNode(entry.id)); group.append(item);
        }
        deviceList.append(group);
      }
      for (const link of topology.links) {
        const item = button(`× ${labelFor(link.from)} ↔ ${labelFor(link.to)} · ${cableNames[link.kind]}`);
        item.classList.add('apartment-topology-list-item','apartment-topology-link-item');
        item.title = 'Remove cable';
        item.addEventListener('click', () => {
          topology.links = topology.links.filter((entry) => entry.id !== link.id);
          save(); renderMap();
        });
        deviceList.append(item);
      }
    }

    selectedLabel.addEventListener('change', () => {
      const device = roomFor(selectedId), fixture = fixtureFor(selectedId);
      if (device) device.label = selectedLabel.value.trim().slice(0,64) || device.type;
      if (fixture) fixture.label = selectedLabel.value.trim().slice(0,64) || selectedId;
      save(); renderMap();
    });
    selectedRoom.addEventListener('change', () => {
      const device = roomFor(selectedId), fixture = fixtureFor(selectedId);
      const room = roomById.get(selectedRoom.value);
      if (!room) return;
      if (device) Object.assign(device, { roomId: room.id, roomX: .5, roomY: .5 });
      if (fixture) Object.assign(fixture, { roomId: room.id, roomX: .5, roomY: .5 });
      save(); renderMap();
    });
    selectedType.addEventListener('change', () => {
      const device = roomFor(selectedId); if (!device || !layout.topologyTypes.includes(selectedType.value)) return;
      device.type = selectedType.value; save(); renderMap();
    });
    remove.addEventListener('click', () => {
      const device = roomFor(selectedId);
      if (!device) return;
      topology.devices = topology.devices.filter((entry) => entry.id !== selectedId);
      topology.links = topology.links.filter((entry) => entry.from !== selectedId && entry.to !== selectedId);
      selectedId = '';
      save(); renderMap();
    });
    add.addEventListener('click', () => {
      const type = kind.value, roomId = roomChoice.value;
      const base = deviceTypes.find(([value]) => value === type)?.[1] || type;
      const count = topology.devices.filter((device) => device.type === type).length;
      const device = layout.normalizeTopologyDevice({ id: createId(), type, label: count ? `${base} ${count + 1}` : base,
        roomId, roomX: .5, roomY: .5, z: .2 });
      topology.devices.push(device);
      selectedId = device.id;
      status.textContent = `${device.label} added. Drag it to its position.`;
      save(); renderMap();
    });
    connect.addEventListener('click', () => {
      linking = !linking;
      linkStart = '';
      connect.setAttribute('aria-pressed', String(linking));
      connect.textContent = linking ? 'Cancel link' : 'Link devices';
      status.textContent = linking ? 'Choose the first endpoint, then the second.' : 'Cable linking cancelled.';
      renderMap();
    });
    fit.addEventListener('click', fitCamera);
    new ResizeObserver(() => {
      dimensions = { width: svg.clientWidth, height: svg.clientHeight };
      renderMap();
    }).observe(stage);
    window.addEventListener('afterglow-network-device-imported', (event) => {
      const id = event.detail?.id;
      if (!id || !roomFor(id)) return;
      selectedId = id; focusNode(id); renderMap();
    });
    renderMap();
    if (!Number.isFinite(savedView.zoom)) fitCamera();
    const redrawSegments = event => {
      if (!root.isConnected) { window.removeEventListener('afterglow-light-segments', redrawSegments); return; }
      if (Object.hasOwn(fixtureState, event.detail?.id)) renderMap();
    };
    window.addEventListener('afterglow-light-segments', redrawSegments);
    if (api?.getLifxRoomPreview && lifxRoom?.id) {
      let pending = false;
      let previous = '';
      const timer = setInterval(async () => {
        if (!root.isConnected) { clearInterval(timer); window.removeEventListener('afterglow-light-segments', redrawSegments); return; }
        if (pending || cameraGesture || dragging || document.hidden || !root.getClientRects().length) return;
        pending = true;
        try {
          const frame = await api.getLifxRoomPreview(lifxRoom.id);
          const colors = Object.fromEntries(Object.entries(frame ?? {}).filter(([id, output]) =>
            Object.hasOwn(fixtureState, id) && (output.zones || roomState.manualSegmentColors?.[id]))
            .map(([id, { zones }]) => [id, { zones }]));
          const key = JSON.stringify(colors);
          if (key !== previous && !cameraGesture && !dragging) {
            liveSegments = colors;
            previous = key;
            renderMap();
          }
        } catch {}
        finally { pending = false; }
      }, 120);
    }
    if (!roomState.topologyInitialized) {
      roomState.topologyInitialized = true;
      save();
    }
  }

  return { registry, render };
})();
