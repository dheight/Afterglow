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
  const wrapAngle = (value) => ((value + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  const createId = () => crypto.randomUUID();
  const objectMeters = { 'ethernet-jack': [.07,.025,.07], pc: [.22,.45,.45], tv: [1.55,.1,.9], 'steam-link': [.15,.12,.03],
    ps5: [.1,.26,.39], ps4: [.05,.29,.33], switch: [.24,.1,.02], vive: [.2,.2,.12], 'valve-index': [.2,.2,.12],
    modem: [.22,.16,.05], router: [.24,.18,.05], 'switch-5port': [.16,.10,.03], 'reolink-camera': [.08,.08,.12], 'network-device': [.18,.12,.06] };
  // Spawn just inside each room, away from shared wall planes so the camera
  // never starts intersecting geometry or gets trapped by the wall collider.
  const roomEntryPoints = { 'living-room':[.39,.61], kitchen:[.27,.52], 'bedroom-1':[.425,.43], 'bedroom-2':[.575,.43],
    'bedroom-3':[.85,.43], hall:[.46,.61], utility:[.515,.69], 'bath-1':[.685,.69], 'bath-2':[.85,.51], storage:[.905,.80] };
  const FIRST_PERSON_FOV = 80; // Horizontal degrees.
  const FIRST_PERSON_NEAR = .06;
  const FIRST_PERSON_PITCH_LIMIT = Math.PI * 80 / 180;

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
    const focusSelected = button('Focus selected');
    focusSelected.title = 'Center the camera on the selected device or light';
    focusSelected.setAttribute('aria-label', 'Focus selected device or light');
    const firstPersonToggle = button('First person');
    firstPersonToggle.title = 'Enter a first-person room view';
    firstPersonToggle.setAttribute('aria-pressed', 'false');
    const placeSelected = button('Place selected');
    placeSelected.title = 'Place the selected object on the floor where you click';
    placeSelected.disabled = true;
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
    toolbar.append(kind, roomChoice, add, wireKind, connect, rotateLeft, rotateRight, tiltDown, tiltUp, zoomOut, zoomIn, fit, focusSelected, firstPersonToggle, placeSelected, resetView, status);

    const stage = node('div', 'apartment-topology-stage');
    const svg = document.createElementNS(svgNS, 'svg');
    svg.classList.add('apartment-topology-map');
    svg.setAttribute('viewBox', '0 0 1100 700');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('role', 'application');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-label', '3D apartment topology map. Drag nodes to reposition them.');
    stage.append(svg);
    const viewReadout = node('span', 'apartment-topology-view-readout');
    viewReadout.setAttribute('aria-live', 'polite');
    const northView = button('N');
    northView.classList.add('apartment-topology-north');
    northView.title = 'Face north from above';
    northView.setAttribute('aria-label', 'Face north from above');
    stage.append(viewReadout, northView);
    const firstPersonControls = node('div', 'apartment-topology-first-person-controls');
    firstPersonControls.setAttribute('aria-label', 'First-person movement controls');
    const moveForward = button('↑'), moveLeft = button('←'), moveBack = button('↓'), moveRight = button('→'), crouchButton = button('C');
    const lookLeft = button('↶'), lookRight = button('↷');
    for (const [control, label] of [[moveForward,'Move forward'],[moveLeft,'Strafe left'],[moveBack,'Move backward'],[moveRight,'Strafe right'],[lookLeft,'Look left'],[lookRight,'Look right'],[crouchButton,'Crouch (C)']]) {
      control.title = label; control.setAttribute('aria-label', label); firstPersonControls.append(control);
    }
    stage.append(firstPersonControls);
    const firstPersonReticle = node('div', 'apartment-topology-reticle');
    firstPersonReticle.setAttribute('aria-live', 'polite');
    const reticleMark = node('span', 'apartment-topology-reticle-mark', '＋');
    const reticleLabel = node('span', 'apartment-topology-reticle-label', 'F pick object · F place');
    firstPersonReticle.append(reticleMark, reticleLabel);
    stage.append(firstPersonReticle);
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
    const heightLabel = node('label', 'apartment-topology-height-label', 'Height above floor');
    const heightSlider = node('input', 'apartment-topology-height');
    heightSlider.type = 'range'; heightSlider.min = '0'; heightSlider.max = '100'; heightSlider.step = '1';
    heightSlider.setAttribute('aria-label', 'Height above floor');
    heightSlider.title = '0% is the floor; 100% is the ceiling';
    const heightValue = node('span', 'apartment-topology-height-value', '—');
    heightLabel.append(heightSlider, heightValue);
    const remove = button('Remove device');
    const selectedType = node('select', 'apartment-topology-selected-type');
    selectedType.setAttribute('aria-label', 'Selected device type');
    for (const [value, label] of deviceTypes) { const option = node('option', '', label); option.value = value; selectedType.append(option); }
    const deviceSearch = node('input', 'apartment-topology-search');
    deviceSearch.type = 'search';
    deviceSearch.placeholder = 'Filter devices and links';
    deviceSearch.setAttribute('aria-label', 'Filter topology devices and links');
    const deviceList = node('div', 'apartment-topology-device-list');
    inspector.append(inspectorTitle, selectedLabel, selectedType, selectedRoom, heightLabel, remove, deviceSearch, deviceList);
    const body = node('div', 'apartment-topology-body');
    body.append(inspector, stage);
    root.append(toolbar, body);
    content.append(root);

    let selectedId = '';
    let dragging;
    let mapRenderFrame = 0;
    let linking = false;
    let linkStart = '';
    let dimensions = { width: 1100, height: 700 };
    const savedView = roomState.topologyViewVersion === 3 ? roomState.topologyView || {} : {};
    const savedDimensions = lifxRoom?.extra?.dimensions || {};
    const roomDimensions = {
      x: Number.isFinite(savedDimensions.x) && savedDimensions.x > 0 ? savedDimensions.x : layout.defaultRoomDimensions.x,
      y: Number.isFinite(savedDimensions.y) && savedDimensions.y > 0 ? savedDimensions.y : layout.defaultRoomDimensions.y,
      z: Number.isFinite(savedDimensions.z) && savedDimensions.z > 0 ? savedDimensions.z : layout.defaultRoomDimensions.z,
    };
    const maxEyeHeight = Math.max(.3, roomDimensions.z - .1);
    const standingEyeHeight = clamp(1.62, .25, maxEyeHeight);
    const camera = { rotation: Number.isFinite(savedView.rotation) ? savedView.rotation : Number.isFinite(roomState.roomRotation) ? roomState.roomRotation : Math.PI * .18,
      tilt: clamp(Number.isFinite(savedView.tilt) ? savedView.tilt : Number.isFinite(roomState.roomTilt) ? roomState.roomTilt : .72, .4, 1.15), zoom: clamp(Number(savedView.zoom) || 1, .08, 4),
      x: clamp(Number(savedView.x) || 0, -4000, 4000), y: clamp(Number(savedView.y) || 0, -4000, 4000), rearView: savedView.rearView === true,
      firstPerson: savedView.firstPerson === true && savedView.firstPersonVersion === 4, eyeX: clamp(Number(savedView.eyeX) || .5, .05, .96), eyeY: clamp(Number(savedView.eyeY) || .55, .03, .97),
      eyeZ: clamp(Number(savedView.eyeZ) || standingEyeHeight, .25, maxEyeHeight), fpPitch: clamp(Number.isFinite(savedView.fpPitch) ? savedView.fpPitch : .12,
        -FIRST_PERSON_PITCH_LIMIT, FIRST_PERSON_PITCH_LIMIT), crouched:savedView.crouched === true };
    let placingSelected = false;
    let savedOrbitView;
    let carriedId = '';
    const firstPersonKeys = new Set();
    let firstPersonFrame = 0, lastFirstPersonFrame = 0;
    let cameraGesture;
    let pointerLockUnavailable = false;
    const cameraCenter = { x: 550, y: 350 };
    let firstPersonHeight = 700;
    const firstPersonCenter = () => ({ x: 550, y: firstPersonHeight / 2 });
    function sizeFirstPersonViewport() {
      if (!camera.firstPerson) { svg.setAttribute('viewBox', '0 0 1100 700'); return; }
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      firstPersonHeight = 1100 * rect.height / rect.width;
      svg.setAttribute('viewBox', `0 0 1100 ${firstPersonHeight}`);
    }
    const viewportObserver = new ResizeObserver(() => {
      if (!root.isConnected) { viewportObserver.disconnect(); return; }
      if (camera.firstPerson) { sizeFirstPersonViewport(); scheduleMapRender(); }
    });
    viewportObserver.observe(stage);
    const firstPersonFocalLength = () => cameraCenter.x / Math.tan(FIRST_PERSON_FOV * Math.PI / 360);
    function firstPersonSpace(point) {
      const local = layout.apartmentToLivingRoom(point.x, point.y);
      const eye = layout.apartmentToLivingRoom(camera.eyeX, camera.eyeY);
      const dx = (local.x - eye.x) * roomDimensions.x;
      const dy = (local.y - eye.y) * roomDimensions.y;
      const dz = (point.z ?? 0) * roomDimensions.z - camera.eyeZ;
      const yaw = camera.rotation + (camera.rearView ? Math.PI : 0);
      const pitch = camera.fpPitch;
      return layout.firstPersonBasis(dx, dy, dz, yaw, pitch);
    }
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
    function scheduleMapRender() {
      if (mapRenderFrame) return;
      mapRenderFrame = requestAnimationFrame(() => { mapRenderFrame = 0; renderMap(false); });
    }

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
      if (camera.firstPerson) {
        const { right, depth, up } = firstPersonSpace(point);
        if (depth <= FIRST_PERSON_NEAR) return undefined;
        const focal = firstPersonFocalLength();
        const center = firstPersonCenter();
        return { x: center.x + right / depth * focal,
          y: center.y - up / depth * focal };
      }
      const base = cameraBasePoint(point);
      if (!base || ![base.x, base.y].every(Number.isFinite)) return undefined;
      return { x: cameraCenter.x + camera.zoom * (base.x - cameraCenter.x) + camera.x,
        y: cameraCenter.y + camera.zoom * (base.y - cameraCenter.y) + camera.y };
    }
    function cameraUnpoint(point, z) {
      if (camera.firstPerson) {
        const yaw = camera.rotation + (camera.rearView ? Math.PI : 0), pitch = camera.fpPitch;
        const focal = firstPersonFocalLength();
        const center = firstPersonCenter();
        const right = (point.x - center.x) / focal;
        const up = -(point.y - center.y) / focal;
        const ray = layout.firstPersonRay(right, up, yaw, pitch);
        if (Math.abs(ray.z) < .001) return undefined;
        const distance = (z * roomDimensions.z - camera.eyeZ) / ray.z;
        if (distance <= FIRST_PERSON_NEAR) return undefined;
        const eye = layout.apartmentToLivingRoom(camera.eyeX, camera.eyeY);
        const localX = eye.x + ray.x * distance / roomDimensions.x;
        const localY = eye.y + ray.y * distance / roomDimensions.y;
        return { ...layout.livingRoomToApartment(localX, localY), z };
      }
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
    function moveFirstPerson(forward, strafe, distance = .22, persist = true) {
      const yaw = camera.rotation + (camera.rearView ? Math.PI : 0);
      const eye = layout.apartmentToLivingRoom(camera.eyeX, camera.eyeY);
      const magnitude = Math.hypot(forward, strafe) || 1;
      const dx = (Math.sin(yaw) * forward - Math.cos(yaw) * strafe) * distance / magnitude;
      const dy = (Math.cos(yaw) * forward + Math.sin(yaw) * strafe) * distance / magnitude;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / .06));
      let x = eye.x, y = eye.y, moved = false;
      for (let i = 0; i < steps; i++) {
        const nx = x + dx / steps / roomDimensions.x, ny = y + dy / steps / roomDimensions.y;
        const next = layout.livingRoomToApartment(nx, ny);
        if (canMoveFirstPerson(next.x, next.y)) { x = nx; y = ny; moved = true; }
        else {
          const slideX = layout.livingRoomToApartment(nx, y);
          if (canMoveFirstPerson(slideX.x, slideX.y)) { x = nx; moved = true; }
          camera.eyeX = layout.livingRoomToApartment(x, y).x;
          camera.eyeY = layout.livingRoomToApartment(x, y).y;
          const slideY = layout.livingRoomToApartment(x, ny);
          if (canMoveFirstPerson(slideY.x, slideY.y)) { y = ny; moved = true; }
        }
        const at = layout.livingRoomToApartment(x, y);
        camera.eyeX = at.x; camera.eyeY = at.y;
      }
      if (moved && persist) { renderMap(); saveCamera(); }
      return moved;
    }
    function canMoveFirstPerson(x, y) {
      if (!layout.roomAtApartmentPoint(x, y, 0)) return false;
      const walls = [...layout.apartmentWalls, ...layout.apartmentOutline.map(([ax,ay],i) => [ax,ay,...layout.apartmentOutline[(i+1)%layout.apartmentOutline.length]])];
      const meters = (ax, ay) => ({ x: (ay - .97) / -.4 * roomDimensions.x, y: (ax - .05) / .38 * roomDimensions.y });
      const from = meters(camera.eyeX, camera.eyeY), to = meters(x, y);
      function wallDistance(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = clamp(((p.x-a.x)*dx + (p.y-a.y)*dy) / (dx*dx + dy*dy || 1), 0, 1);
        return Math.hypot(p.x-a.x-t*dx, p.y-a.y-t*dy);
      }
      for (const [x1,y1,x2,y2] of walls) {
        const a = meters(x1,y1), b = meters(x2,y2);
        const before = wallDistance(from,a,b), after = wallDistance(to,a,b);
        // Allow escape from an existing overlap after loading an old camera.
        if (after < .18 && after < before - 1e-7) return false;
      }
      return true;
    }
    function turnFirstPerson(direction) {
      camera.rotation = wrapAngle(camera.rotation + direction * .12);
      renderMap(); saveCamera();
    }
    function toggleCrouch() {
      camera.crouched = !camera.crouched;
      const standingHeight = standingEyeHeight;
      camera.eyeZ = camera.crouched ? Math.min(.9, standingHeight * .56) : standingHeight;
      crouchButton.setAttribute('aria-pressed',String(camera.crouched));
      status.textContent = camera.crouched ? 'Crouched · C to stand.' : 'Standing · C to crouch.';
      renderMap(); saveCamera();
    }
    function animateFirstPerson(time) {
      firstPersonFrame = 0;
      if (!camera.firstPerson || !firstPersonKeys.size) { lastFirstPersonFrame = 0; return; }
      const dt = lastFirstPersonFrame ? Math.min(.05, (time-lastFirstPersonFrame)/1000) : 0;
      lastFirstPersonFrame = time;
      const forward = Number(firstPersonKeys.has('w')) - Number(firstPersonKeys.has('s'));
      const strafe = Number(firstPersonKeys.has('d')) - Number(firstPersonKeys.has('a'));
      const turn = Number(firstPersonKeys.has('q')) - Number(firstPersonKeys.has('e'));
      const speed = firstPersonKeys.has('shift') ? 3.4 : 1.65;
      if (turn) camera.rotation = wrapAngle(camera.rotation + turn * 1.8 * dt);
      if (forward || strafe) {
        moveFirstPerson(forward, strafe, speed * dt, false);
      }
      renderMap(false); firstPersonFrame = requestAnimationFrame(animateFirstPerson);
    }
    function startFirstPersonMovement() {
      if (!firstPersonFrame) { lastFirstPersonFrame = 0; firstPersonFrame = requestAnimationFrame(animateFirstPerson); }
    }
    function stopFirstPersonMovement() {
      firstPersonKeys.clear();
      if (firstPersonFrame) cancelAnimationFrame(firstPersonFrame);
      firstPersonFrame = 0; lastFirstPersonFrame = 0;
      if (camera.firstPerson) saveCamera();
    }
    function doFirstPersonF() {
      if (!camera.firstPerson) return;
      if (placingSelected) { placingSelected = false; placeSelected.textContent = 'Place selected'; placeSelected.setAttribute('aria-pressed','false'); }
      if (carriedId) {
        const point = cameraUnpoint(firstPersonCenter(), 0);
        const room = point && layout.roomAtApartmentPoint(point.x, point.y, .003);
        if (!room) { status.textContent = 'Look down at a room floor, then press F to place.'; return; }
        const place = localPlacement(point.x, point.y, room.id);
        const device = roomFor(carriedId), fixture = fixtureFor(carriedId);
        if (device) Object.assign(device, place, { z:0 });
        if (fixture) Object.assign(fixture, place, { z:0 });
        selectedId = carriedId; carriedId = '';
        status.textContent = `${labelFor(selectedId)} placed on the ${room.name} floor.`;
        save(); renderMap(); return;
      }
      const candidates = [...topology.devices.map((item) => item.id), ...Object.keys(fixtureState)].map((id) => {
        const p = apartmentPosition(id), screen = project(p.x,p.y,p.z ?? .18);
        const apt = layout.livingRoomToApartment(p.x,p.y);
        return { id, screen, hidden:camera.firstPerson && isOccluded(apt,p.z ?? 0) };
      }).filter((item) => item.screen && !item.hidden).map((item) => ({...item,distance:Math.hypot(item.screen.x-firstPersonCenter().x,item.screen.y-firstPersonCenter().y)}))
        .sort((a,b) => a.distance-b.distance);
      const aimed = candidates[0]?.distance <= 68 ? candidates[0].id : '';
      const id = aimed || (endpointExists(selectedId) ? selectedId : '');
      if (!id) { status.textContent = 'Aim the reticle at an object or select one in the list, then press F.'; return; }
      selectedId = id; carriedId = id;
      status.textContent = `${labelFor(id)} picked up. Aim at a floor and press F to place.`;
      renderMap();
    }
    function enterFirstPerson() {
      if (!camera.firstPerson) savedOrbitView = { rotation:camera.rotation, tilt:camera.tilt, zoom:camera.zoom, x:camera.x, y:camera.y, rearView:camera.rearView };
      const device = roomFor(selectedId), fixture = fixtureFor(selectedId);
      const room = roomById.get(device?.roomId || fixture?.roomId || roomChoice.value) || layout.rooms[0];
      camera.eyeX = (room.x1 + room.x2) / 2; camera.eyeY = (room.y1 + room.y2) / 2;
      camera.crouched = false; camera.eyeZ = standingEyeHeight; camera.fpPitch = .02;
      crouchButton.setAttribute('aria-pressed','false');
      const doorway = roomEntryPoints[room.id] || [.5,.5];
      const eye = layout.apartmentToLivingRoom(camera.eyeX, camera.eyeY);
      const entrance = layout.apartmentToLivingRoom(doorway[0], doorway[1]);
      camera.rotation = Math.atan2((entrance.x - eye.x) * roomDimensions.x, (entrance.y - eye.y) * roomDimensions.y);
      camera.firstPerson = true; camera.rearView = false; camera.zoom = 1; camera.x = 0; camera.y = 0;
      sizeFirstPersonViewport();
      zoomIn.disabled = true; zoomOut.disabled = true;
      placingSelected = false; placeSelected.textContent = 'Place selected'; placeSelected.setAttribute('aria-pressed','false');
      firstPersonToggle.textContent = 'Exit first person'; firstPersonToggle.setAttribute('aria-pressed','true');
      firstPersonControls.hidden = false; firstPersonReticle.hidden = false; placeSelected.disabled = !endpointExists(selectedId);
      status.textContent = 'WASD move · click room to capture mouse · mouse look · Esc release · C crouch · F pick/place.';
      saveCamera(); renderMap();
    }
    function exitFirstPerson() {
      if (document.pointerLockElement === svg) document.exitPointerLock?.();
      placingSelected = false; placeSelected.textContent = 'Place selected'; placeSelected.setAttribute('aria-pressed','false');
      camera.firstPerson = false;
      sizeFirstPersonViewport();
      zoomIn.disabled = false; zoomOut.disabled = false;
      if (savedOrbitView) Object.assign(camera, savedOrbitView);
      else { camera.rotation = Math.PI * .18; camera.tilt = .72; camera.zoom = 1; camera.x = 0; camera.y = 0; }
      firstPersonToggle.textContent = 'First person'; firstPersonToggle.setAttribute('aria-pressed','false');
      firstPersonControls.hidden = true; firstPersonReticle.hidden = true; placeSelected.disabled = true; carriedId = ''; firstPersonKeys.clear();
      status.textContent = 'First-person view closed. Drag objects to reposition them.';
      saveCamera(); renderMap();
    }
    function placeSelectedAtEvent(event) {
      if (!endpointExists(selectedId)) return;
      const point = pointFromEvent(event, selectedId);
      if (!point) { status.textContent = 'Aim at a visible room floor to place the selected object.'; return; }
      const target = layout.roomAtApartmentPoint(point.x, point.y, .006);
      if (!target) { status.textContent = 'Aim at a room floor to place the selected object.'; return; }
      const place = localPlacement(point.x, point.y, target.id);
      const device = roomFor(selectedId), fixture = fixtureFor(selectedId);
      if (device) Object.assign(device, place, { z:0 });
      if (fixture) Object.assign(fixture, place, { z:0 });
      placingSelected = false; placeSelected.textContent = 'Place selected'; placeSelected.setAttribute('aria-pressed','false');
      status.textContent = `${labelFor(selectedId)} placed on the ${target.name} floor.`;
      save(); renderMap();
    }
    // Floor plan geometry is already in apartment coordinates. Only device
    // positions are stored room-local and need conversion before projection.
    const projectApartment = (x, y, z = 0) => cameraPoint({ x, y, z });
    const project = (x, y, z = 0) => cameraPoint({ ...layout.livingRoomToApartment(x, y), z });
    function saveCamera() { roomState.topologyView = { ...camera, firstPersonVersion:4 }; roomState.topologyViewVersion = 4; save(); }
    function focusNode(id) {
      const point = apartmentPosition(id);
      // Selections should recenter using the same local-space projection as
      // rendered nodes. Keep focus zoom bounded so a saved close-up cannot
      // make the selected item appear to jump into empty space.
      camera.zoom = clamp(camera.zoom, .45, 1.2);
      const projected = project(point.x, point.y, point.z ?? .2);
      if (!projected) return;
      camera.x = clamp(camera.x + cameraCenter.x - projected.x, -4000, 4000);
      camera.y = clamp(camera.y + cameraCenter.y - projected.y, -4000, 4000);
      saveCamera();
    }
    function setCamera(next, persist = true) {
      Object.assign(camera, next);
      camera.zoom = clamp(camera.zoom, .08, 4); camera.rotation = clamp(camera.rotation, -Math.PI, Math.PI);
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
      camera.zoom = clamp(Math.min((1100 - margin * 2) / width, (700 - margin * 2) / height), .08, 4);
      const target = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
      camera.x = cameraCenter.x - camera.zoom * (target.x - cameraCenter.x);
      camera.y = cameraCenter.y - camera.zoom * (target.y - cameraCenter.y);
      renderMap(); saveCamera();
    }

    function zoomAt(anchor, nextZoom) {
      if (camera.firstPerson) return;
      const oldZoom = camera.zoom;
      nextZoom = clamp(nextZoom, .08, 4);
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

    function projectPolygon(points) {
      if (!camera.firstPerson) return points.map((point) => cameraPoint(point)).filter(Boolean);
      const vertices = points.map(firstPersonSpace);
      const clipped = [];
      for (let i = 0; i < vertices.length; i++) {
        const current = vertices[i], previous = vertices[(i + vertices.length - 1) % vertices.length];
        const inside = current.depth > FIRST_PERSON_NEAR, wasInside = previous.depth > FIRST_PERSON_NEAR;
        if (inside !== wasInside) {
          const t = (FIRST_PERSON_NEAR - previous.depth) / (current.depth - previous.depth);
          clipped.push({ right: previous.right + (current.right - previous.right) * t, depth: FIRST_PERSON_NEAR,
            up: previous.up + (current.up - previous.up) * t });
        }
        if (inside) clipped.push(current);
      }
      const focal = firstPersonFocalLength();
      const center = firstPersonCenter();
      return clipped.map((point) => ({ x: center.x + point.right / point.depth * focal,
        y: center.y - point.up / point.depth * focal }));
    }

    function floorPolygon(points, color) {
      const bottom = projectPolygon(points.map(([x,y]) => ({ x, y, z: 0 })));
      if (bottom.length < 3) return;
      svg.append(polygon(bottom, { class: 'apartment-topology-room', fill: color }));
    }

    function wallSegment(segment, exterior = false) {
      const [x1, y1, x2, y2] = segment;
      const heightMeters = camera.firstPerson ? roomDimensions.z * .96 : .32;
      const lift = heightMeters / roomDimensions.z;
      const face = projectPolygon([{x:x1,y:y1,z:0},{x:x2,y:y2,z:0},{x:x2,y:y2,z:lift},{x:x1,y:y1,z:lift}]);
      if (face.length >= 3) svg.append(polygon(face, { class: `apartment-topology-wall${exterior ? ' exterior' : ''}` }));
      const topA = projectApartment(x1, y1, lift), topB = projectApartment(x2, y2, lift);
      if (topA && topB) svg.append(element('line', { x1: topA.x, y1: topA.y, x2: topB.x, y2: topB.y, class: 'apartment-topology-wall-cap' }));
    }

    function physicalModel(type, tone, position, origin) {
      const [width, depth, height] = objectMeters[type] || objectMeters['network-device'];
      const model = element('g', { class: `apartment-topology-solid solid-${tone}` });
      const point = (dx, dy, dz) => project(position.x + dx / roomDimensions.x, position.y + dy / roomDimensions.y,
        (position.z ?? 0) + dz / roomDimensions.z);
      const corners = [[-width/2,-depth/2,0],[width/2,-depth/2,0],[width/2,depth/2,0],[-width/2,depth/2,0]];
      const bottom = corners.map(([x,y,z]) => point(x,y,z));
      const top = corners.map(([x,y]) => point(x,y,height));
      if ([...bottom, ...top].some((vertex) => !vertex || !Number.isFinite(vertex.x) || !Number.isFinite(vertex.y))) return model;
      const local = vertices => vertices.map(vertex => ({ x: vertex.x - origin.x, y: vertex.y - origin.y }));
      const face = (coords, cls) => model.append(polygon(local(coords), { class: `apartment-topology-solid-face ${cls}` }));
      face(top, 'solid-top');
      const yaw = camera.rotation + (camera.rearView ? Math.PI : 0);
      const depths = camera.firstPerson
        ? (() => {
          const center = layout.livingRoomToApartment(position.x, position.y);
          const centerDepth = firstPersonSpace({ ...center, z:position.z ?? 0 }).depth;
          return corners.map(([x,y]) => centerDepth + x*Math.sin(yaw) + y*Math.cos(yaw));
        })()
        : bottom.map(vertex => vertex.y);
      const middle = (Math.min(...depths) + Math.max(...depths)) / 2;
      for (let index = 0; index < 4; index++) {
        const next = (index + 1) % 4;
        const sideDepth = (depths[index] + depths[next]) / 2;
        if (camera.firstPerson ? sideDepth >= middle : sideDepth <= middle) continue;
        face([bottom[index], bottom[next], top[next], top[index]], index % 2 ? 'solid-side' : 'solid-front');
      }
      return model;
    }

    function isOccluded(point, z = 0) {
      if (!camera.firstPerson || !point) return false;
      const rx = point.x-camera.eyeX, ry = point.y-camera.eyeY;
      const targetZ = z * roomDimensions.z;
      const wallSegments = [...layout.apartmentWalls, ...layout.apartmentOutline.map(([ax,ay],i) => [ax,ay,...layout.apartmentOutline[(i+1)%layout.apartmentOutline.length]])];
      const wallHeight = roomDimensions.z * .96;
      for (const [x1,y1,x2,y2] of wallSegments) {
        const sx=x2-x1, sy=y2-y1, denominator=rx*sy-ry*sx;
        if (Math.abs(denominator)<1e-9) continue;
        const qx=x1-camera.eyeX, qy=y1-camera.eyeY;
        const t=(qx*sy-qy*sx)/denominator, u=(qx*ry-qy*rx)/denominator;
        if (t>.015 && t<.985 && u>.005 && u<.995 && camera.eyeZ+(targetZ-camera.eyeZ)*t<wallHeight) return true;
      }
      return false;
    }

    function renderDevice(id, title, type, position, isLight = false, occupied = [], nodePoints = []) {
      const apartment = layout.livingRoomToApartment(position.x,position.y);
      if (camera.firstPerson && isOccluded(apartment, position.z ?? .18)) return;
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

    function renderMap(refresh = true) {
      root.classList.toggle('first-person', camera.firstPerson);
      firstPersonReticle.hidden = !camera.firstPerson;
      firstPersonControls.hidden = !camera.firstPerson;
      firstPersonReticle.classList.toggle('carrying', Boolean(carriedId));
      reticleLabel.textContent = carriedId ? `Moving: ${labelFor(carriedId)} · F to place` : 'F pick object · F place';
      const heading = ((Math.round(camera.rotation * 180 / Math.PI) % 360) + 360) % 360;
      viewReadout.textContent = camera.firstPerson ? `First person · ${String(heading).padStart(3,'0')}° · eye ${camera.eyeZ.toFixed(1)} m`
        : `${camera.rearView ? 'Rear' : 'Front'} · ${String(heading).padStart(3,'0')}° · ${Math.round(camera.tilt * 57.3)}° · ${Math.round(camera.zoom * 100)}%`;
      svg.replaceChildren();
      const outline = layout.apartmentOutline;
      const shell = projectPolygon(outline.map(([x,y]) => ({x,y,z:0})));
      if (shell.length >= 3) svg.append(polygon(shell, { class: 'apartment-topology-shell' }));
      const occupiedLabels = [];
      const roomLabelNodes = [];
      for (const room of layout.rooms) {
        floorPolygon(layout.roomFloor(room), room.color);
        const centerPoint = { x:(room.x1+room.x2)/2, y:(room.y1+room.y2)/2 };
        if (camera.firstPerson && isOccluded(centerPoint,.075)) continue;
        const center = projectApartment(centerPoint.x, centerPoint.y, .075);
        if (!center) continue;
        const text = element('text', { x: center.x, y: center.y, class: 'apartment-topology-room-label', 'text-anchor': 'middle' });
        text.textContent = room.name;
        roomLabelNodes.push(text);
        const width = room.name.length * 7.2;
        occupiedLabels.push({ left:center.x-width/2, right:center.x+width/2, top:center.y-15, bottom:center.y+3 });
      }
      const exteriorSegments = outline.map(([x,y], index) => [x,y,...outline[(index + 1) % outline.length]]);
      const wallSegments = [...exteriorSegments, ...layout.apartmentWalls];
      if (camera.firstPerson) {
        const depthOf = ([x1,y1,x2,y2]) => firstPersonSpace({ x:(x1+x2)/2, y:(y1+y2)/2, z:0 }).depth;
        wallSegments.sort((a,b) => depthOf(b)-depthOf(a));
      }
      for (const link of topology.links) {
        if (!endpointExists(link.from) || !endpointExists(link.to)) continue;
        const start = apartmentPosition(link.from), end = apartmentPosition(link.to);
        const a = project(start.x,start.y,(start.z ?? .2) + .05), b = project(end.x,end.y,(end.z ?? .2) + .05);
        if (!a || !b) continue;
        const curve = `M ${a.x} ${a.y} Q ${(a.x+b.x)/2} ${Math.min(a.y,b.y)-35} ${b.x} ${b.y}`;
        svg.append(element('path', { d: curve, class: `apartment-topology-cable cable-${link.kind}`, 'data-link-id': link.id }));
      }
      wallSegments.forEach((wall) => wallSegment(wall, exteriorSegments.includes(wall)));
      svg.append(...roomLabelNodes);
      const sceneNodes = [
        ...topology.devices.map(device => ({ id:device.id, position:apartmentPosition(device.id) })),
        ...Object.entries(fixtureState).map(([id]) => ({ id, position:apartmentPosition(id) })),
      ].map(item => ({ ...item, screen:project(item.position.x,item.position.y,item.position.z ?? .18) })).filter(item => item.screen);
      const nodePoints = sceneNodes.map(item => ({ id:item.id, x:item.screen.x, y:item.screen.y }));
      for (const device of topology.devices) if (device.id !== carriedId) renderDevice(device.id, device.label, device.type, apartmentPosition(device.id), false, occupiedLabels, nodePoints);
      for (const [id, fixture] of Object.entries(fixtureState)) if (id !== carriedId) renderDevice(id, fixture.label || id, 'light', apartmentPosition(id), true, occupiedLabels, nodePoints);
      if (linkStart) {
        const point = apartmentPosition(linkStart), at = project(point.x,point.y,(point.z ?? .2) + .05);
        if (at && (!camera.firstPerson || !isOccluded(layout.livingRoomToApartment(point.x,point.y),point.z ?? .2)))
          svg.append(element('circle', { cx: at.x, cy: at.y, r: 17, class: 'apartment-topology-link-focus' }));
      }
      if (refresh) refreshInspector();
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
      if (camera.firstPerson) return;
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
      if (!world) return undefined;
      if (camera.firstPerson) return world;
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
      return { roomId: room.id, roomX: clamp(local.roomX,0,1), roomY: clamp(local.roomY,0,1),
        ...(room.id === 'hall' ? { hallLayoutVersion: 1 } : {}) };
    }

    function placeAt(event) {
      if (!dragging) return;
      const point = pointFromEvent(event, dragging.id);
      if (!point) return;
      const currentDevice = roomFor(dragging.id);
      const currentFixture = fixtureFor(dragging.id);
      const preferred = currentDevice?.roomId || currentFixture?.roomId;
      const target = layout.roomAtApartmentPoint(point.x,point.y,.045) || nearestRoom(point.x,point.y);
      const place = localPlacement(point.x,point.y,target?.id || preferred);
      if (!place) return;
      if (currentDevice) Object.assign(currentDevice, place, camera.firstPerson ? { z:0 } : {});
      else if (currentFixture) Object.assign(currentFixture, place, camera.firstPerson ? { z:0 } : {});
      dragging.moved = true;
      scheduleMapRender();
    }

    svg.addEventListener('pointerdown', (event) => {
      if (dragging || linking || event.target.closest?.('.apartment-topology-node')) return;
      if (![0, 1, 2].includes(event.button)) return;
      if (camera.firstPerson && event.button !== 0) { event.preventDefault(); return; }
      if (camera.firstPerson && placingSelected && event.button === 0) { placeSelectedAtEvent(event); return; }
      if (camera.firstPerson && event.button === 0) {
        event.preventDefault();
        if (pointerLockUnavailable) {
          svg.setPointerCapture(event.pointerId);
          const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
          cameraGesture = { pointerId:event.pointerId, mode:'look', start:point.matrixTransform(svg.getScreenCTM().inverse()),
            clientX:event.clientX, clientY:event.clientY,
            rotation:camera.rotation, fpPitch:camera.fpPitch };
          return;
        }
        try {
          if (typeof svg.requestPointerLock !== 'function') {
            pointerLockUnavailable = true; status.textContent = 'Mouse capture unavailable · click and drag to look.';
            return;
          }
          const result = svg.requestPointerLock();
          result?.catch?.(() => { pointerLockUnavailable = true; status.textContent = 'Mouse capture unavailable · click and drag to look.'; });
        } catch { pointerLockUnavailable = true; status.textContent = 'Mouse capture unavailable · click and drag to look.'; }
        return;
      }
      event.preventDefault();
      svg.setPointerCapture(event.pointerId);
      const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
      const start = point.matrixTransform(svg.getScreenCTM().inverse());
      cameraGesture = { pointerId: event.pointerId, mode: camera.firstPerson ? 'look' : event.button === 0 ? 'rotate' : 'pan',
        start, rotation: camera.rotation, tilt: camera.tilt, fpPitch: camera.fpPitch, cameraX: camera.x, cameraY: camera.y };
    });
    document.addEventListener('mousemove', (event) => {
      if (!camera.firstPerson || document.pointerLockElement !== svg) return;
      camera.rotation = wrapAngle(camera.rotation - event.movementX * .0025);
      camera.fpPitch = clamp(camera.fpPitch - event.movementY * .0025, -FIRST_PERSON_PITCH_LIMIT, FIRST_PERSON_PITCH_LIMIT);
      scheduleMapRender();
    });
    document.addEventListener('pointerlockchange', () => {
      if (!root.isConnected && document.pointerLockElement === svg) { document.exitPointerLock?.(); return; }
      root.classList.toggle('pointer-locked', camera.firstPerson && document.pointerLockElement === svg);
      if (camera.firstPerson && document.pointerLockElement !== svg) {
        saveCamera();
        if (root.isConnected) status.textContent = 'Mouse released · click room to capture again.';
      }
    });
    document.addEventListener('pointerlockerror', () => {
      root.classList.remove('pointer-locked');
      if (camera.firstPerson) status.textContent = 'Mouse capture unavailable · drag to look.';
    });
    svg.addEventListener('pointermove', (event) => {
      if (cameraGesture?.pointerId === event.pointerId) {
        const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
        const current = point.matrixTransform(svg.getScreenCTM().inverse());
        const dx = current.x - cameraGesture.start.x;
        const dy = current.y - cameraGesture.start.y;
        if (cameraGesture.mode === 'look') {
          camera.rotation = wrapAngle(cameraGesture.rotation - (event.clientX - cameraGesture.clientX) * .0025);
          camera.fpPitch = clamp(cameraGesture.fpPitch - (event.clientY - cameraGesture.clientY) * .0025, -FIRST_PERSON_PITCH_LIMIT, FIRST_PERSON_PITCH_LIMIT);
        } else if (cameraGesture.mode === 'rotate') {
          camera.rotation = clamp(cameraGesture.rotation - dx * .004, -Math.PI, Math.PI);
          camera.tilt = clamp(cameraGesture.tilt + dy * .0015, .4, 1.15);
        }
        else { camera.x = clamp(cameraGesture.cameraX + dx, -4000, 4000); camera.y = clamp(cameraGesture.cameraY + dy, -4000, 4000); }
        scheduleMapRender();
      } else placeAt(event);
    });
    svg.addEventListener('pointerup', (event) => {
      if (cameraGesture?.pointerId === event.pointerId) {
        cameraGesture = undefined;
        if (mapRenderFrame) { cancelAnimationFrame(mapRenderFrame); mapRenderFrame = 0; renderMap(); }
        saveCamera(); return;
      }
      if (!dragging || dragging.pointerId !== event.pointerId) return;
      const didMove = dragging.moved;
      dragging = undefined;
      if (mapRenderFrame) { cancelAnimationFrame(mapRenderFrame); mapRenderFrame = 0; renderMap(); }
      if (didMove) save();
    });
    svg.addEventListener('pointercancel', () => {
      if (cameraGesture) saveCamera();
      cameraGesture = undefined; dragging = undefined;
      if (mapRenderFrame) { cancelAnimationFrame(mapRenderFrame); mapRenderFrame = 0; }
      renderMap();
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
    tiltDown.addEventListener('click', () => {
      if (!camera.firstPerson) return setCamera({ tilt: camera.tilt - .08 });
      camera.fpPitch = clamp(camera.fpPitch - .08, -FIRST_PERSON_PITCH_LIMIT, FIRST_PERSON_PITCH_LIMIT); renderMap(); saveCamera();
    });
    tiltUp.addEventListener('click', () => {
      if (!camera.firstPerson) return setCamera({ tilt: camera.tilt + .08 });
      camera.fpPitch = clamp(camera.fpPitch + .08, -FIRST_PERSON_PITCH_LIMIT, FIRST_PERSON_PITCH_LIMIT); renderMap(); saveCamera();
    });
    zoomOut.addEventListener('click', () => zoomAt(cameraCenter, camera.zoom / 1.2));
    zoomIn.addEventListener('click', () => zoomAt(cameraCenter, camera.zoom * 1.2));
    firstPersonToggle.addEventListener('click', () => camera.firstPerson ? exitFirstPerson() : enterFirstPerson());
    placeSelected.addEventListener('click', () => {
      if (!camera.firstPerson || !endpointExists(selectedId)) return;
      placingSelected = !placingSelected;
      placeSelected.textContent = placingSelected ? 'Click floor…' : 'Place selected';
      placeSelected.setAttribute('aria-pressed', String(placingSelected));
      status.textContent = placingSelected ? `Click a room floor to place ${labelFor(selectedId)} there.` : 'Floor placement cancelled.';
    });
    moveForward.addEventListener('click', () => moveFirstPerson(1,0));
    moveBack.addEventListener('click', () => moveFirstPerson(-1,0));
    moveLeft.addEventListener('click', () => moveFirstPerson(0,-1));
    moveRight.addEventListener('click', () => moveFirstPerson(0,1));
    lookLeft.addEventListener('click', () => turnFirstPerson(1));
    lookRight.addEventListener('click', () => turnFirstPerson(-1));
    crouchButton.addEventListener('click', toggleCrouch);
    resetView.addEventListener('click', () => {
      if (camera.firstPerson) { exitFirstPerson(); return; }
      camera.rotation = Math.PI * .18; camera.tilt = .72; camera.rearView = false;
      camera.zoom = 1; camera.x = 0; camera.y = 0;
      fitCamera();
    });
    const firstPersonKeyDown = (event) => {
      if (!camera.firstPerson) return;
      if (!root.isConnected) {
        window.removeEventListener('keydown',firstPersonKeyDown,true);
        window.removeEventListener('keyup',firstPersonKeyUp,true);
        window.removeEventListener('blur',stopFirstPersonMovement);
        return;
      }
      if (event.target.matches?.('input,select,textarea,[contenteditable="true"]')) return;
      const active = document.activeElement;
      if (active && active !== document.body && !root.contains(active)) return;
      const key = event.key.toLowerCase();
      if (key === 'c' && !event.repeat) { event.preventDefault(); toggleCrouch(); return; }
      if (key === 'f' && !event.repeat) { event.preventDefault(); doFirstPersonF(); return; }
      if (['w','a','s','d','q','e','shift'].includes(key)) {
        event.preventDefault(); firstPersonKeys.add(key); startFirstPersonMovement();
      }
    };
    const firstPersonKeyUp = (event) => {
      if (!root.isConnected) {
        window.removeEventListener('keydown',firstPersonKeyDown,true);
        window.removeEventListener('keyup',firstPersonKeyUp,true);
        window.removeEventListener('blur',stopFirstPersonMovement);
        return;
      }
      const key = event.key.toLowerCase();
      if (!firstPersonKeys.delete(key)) return;
      if (!firstPersonKeys.size) stopFirstPersonMovement();
    };
    window.addEventListener('keydown', firstPersonKeyDown, true);
    window.addEventListener('keyup', firstPersonKeyUp, true);
    window.addEventListener('blur', stopFirstPersonMovement);
    root.addEventListener('keydown', (event) => {
      if (event.target.matches?.('input,select,textarea,[contenteditable="true"]')) return;
      if (event.key === 'Home') { event.preventDefault(); if (camera.firstPerson) exitFirstPerson(); fitCamera(); }
      else if (event.key === '0') { event.preventDefault(); resetView.click(); }
      else if (!camera.firstPerson && event.key.toLowerCase() === 'f' && endpointExists(selectedId)) { event.preventDefault(); focusSelected.click(); }
      else if (event.key === 'Escape' && placingSelected) { event.preventDefault(); placeSelected.click(); }
      else if (event.key === 'Escape' && linking) { event.preventDefault(); connect.click(); }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomAt(cameraCenter,camera.zoom*1.2); }
      else if (event.key === '-') { event.preventDefault(); zoomAt(cameraCenter,camera.zoom/1.2); }
      else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const step = event.shiftKey ? 48 : 20;
        setCamera({ x: camera.x + (event.key === 'ArrowLeft' ? step : event.key === 'ArrowRight' ? -step : 0),
          y: camera.y + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0) });
      }
    });

    function chooseNode(id) {
      selectedId = id;
      focusSelected.disabled = false;
      status.textContent = `${labelFor(id)} selected. Focus selected to center the view.`;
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
      focusSelected.disabled = !device && !fixture;
      heightSlider.disabled = !device && !fixture;
      placeSelected.disabled = !camera.firstPerson || Boolean(carriedId) || (!device && !fixture);
      selectedLabel.value = device?.label || fixture?.label || (fixture ? selectedId : '');
      selectedType.value = device?.type || 'pc';
      selectedRoom.value = device?.roomId || fixture?.roomId || layout.rooms[0].id;
      const height = device?.z ?? fixture?.z ?? .2;
      heightSlider.value = String(Math.round(clamp(height, 0, 1) * 100));
      heightValue.textContent = `${(Number(heightSlider.value) / 100 * roomDimensions.z).toFixed(2)} m`;
      inspectorTitle.textContent = device ? (device.type === 'ethernet-jack' ? 'Wall Ethernet jack' : deviceTypes.find(([type]) => type === device.type)?.[1] || 'Device')
        : fixture ? 'Light fixture' : 'Device details';
      deviceList.replaceChildren();
      const filter = deviceSearch.value.trim().toLocaleLowerCase('en-US');
      let visibleCount = 0;
      for (const room of layout.rooms) {
        const group = node('section', 'apartment-topology-room-group');
        const entries = [...topology.devices.filter((item) => item.roomId === room.id).map((item) => ({ id:item.id, label:item.label,
          details:item.ip && item.ip.trim().toLocaleLowerCase('en-US') !== item.label.trim().toLocaleLowerCase('en-US') ? item.ip : '', type:item.type })), ...Object.entries(fixtureState).filter(([,item]) => item.roomId === room.id)
          .map(([id,item]) => ({id,label:item.label || id,details:'Light',type:'light'}))];
        const visibleEntries = entries.filter((entry) => !filter || `${entry.label} ${entry.details} ${room.name} ${deviceTypes.find(([type]) => type === entry.type)?.[1] || entry.type}`.toLocaleLowerCase('en-US').includes(filter));
        if (!visibleEntries.length) continue;
        group.append(node('strong', 'apartment-topology-room-heading', `${room.name} · ${visibleEntries.length}`));
        for (const entry of visibleEntries) {
          visibleCount++;
          const deviceTitle = deviceTypes.find(([type]) => type === entry.type)?.[1] || (entry.type === 'light' ? 'Light fixture' : 'Device');
          const item = button(`${entry.type === 'ethernet-jack' ? '⌁ ' : entry.type === 'light' ? '● ' : '▪ '}${entry.label}${entry.details ? ` · ${entry.details}` : ''}`);
          item.classList.add('apartment-topology-list-item'); item.setAttribute('aria-pressed', String(selectedId === entry.id));
          item.title = `${entry.label} · ${deviceTitle}${entry.details ? ' · ' + entry.details : ''}`;
          item.addEventListener('click', () => chooseNode(entry.id)); group.append(item);
        }
        deviceList.append(group);
      }
      for (const link of topology.links) {
        if (filter && !`${labelFor(link.from)} ${labelFor(link.to)} ${cableNames[link.kind]}`.toLocaleLowerCase('en-US').includes(filter)) continue;
        const item = button(`× ${labelFor(link.from)} ↔ ${labelFor(link.to)} · ${cableNames[link.kind]}`);
        item.classList.add('apartment-topology-list-item','apartment-topology-link-item');
        item.title = 'Remove cable';
        item.addEventListener('click', () => {
          topology.links = topology.links.filter((entry) => entry.id !== link.id);
          save(); renderMap();
        });
        deviceList.append(item);
        visibleCount++;
      }
      if (!visibleCount) deviceList.append(node('div', 'apartment-topology-empty', filter ? 'No matching devices or links.' : 'No devices or links yet.'));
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
    heightSlider.addEventListener('input', () => {
      const device = roomFor(selectedId), fixture = fixtureFor(selectedId);
      if (!device && !fixture) return;
      const z = Number(heightSlider.value) / 100;
      if (device) device.z = z;
      if (fixture) fixture.z = z;
      heightValue.textContent = `${(z * roomDimensions.z).toFixed(2)} m`;
      renderMap();
    });
    heightSlider.addEventListener('change', () => save());
    selectedType.addEventListener('change', () => {
      const device = roomFor(selectedId); if (!device || !layout.topologyTypes.includes(selectedType.value)) return;
      device.type = selectedType.value; save(); renderMap();
    });
    deviceSearch.addEventListener('input', refreshInspector);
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
      const occupants = [...topology.devices.filter((device) => device.roomId === roomId), ...Object.values(fixtureState).filter((fixture) => fixture.roomId === roomId)];
      const candidates = [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75],[.5,.18],[.5,.82],[.18,.5],[.82,.5]];
      const placement = candidates.map(([x,y]) => ({ roomX:x, roomY:y, clearance: occupants.length
        ? Math.min(...occupants.map((item) => (x-(item.roomX ?? .5))**2 + (y-(item.roomY ?? .5))**2)) : 1 }))
        .sort((a,b) => b.clearance-a.clearance)[0] || { roomX:.5, roomY:.5 };
      const device = layout.normalizeTopologyDevice({ id: createId(), type, label: count ? `${base} ${count + 1}` : base,
        roomId, roomX:placement.roomX, roomY:placement.roomY, z:0 });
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
    fit.addEventListener('click', () => { if (camera.firstPerson) exitFirstPerson(); fitCamera(); });
    northView.addEventListener('click', () => {
      if (camera.firstPerson) { camera.rotation = 0; camera.rearView = false; renderMap(); saveCamera(); }
      else setCamera({ rotation:0, tilt:.95, rearView:false });
    });
    focusSelected.addEventListener('click', () => {
      if (!endpointExists(selectedId)) return;
      focusNode(selectedId);
      status.textContent = `${labelFor(selectedId)} centered in view.`;
      renderMap();
    });
    new ResizeObserver(() => {
      dimensions = { width: svg.clientWidth, height: svg.clientHeight };
      renderMap();
    }).observe(stage);
    window.addEventListener('afterglow-network-device-imported', (event) => {
      const id = event.detail?.id;
      if (!id || !roomFor(id)) return;
      selectedId = id; focusNode(id); renderMap();
    });
    firstPersonControls.hidden = !camera.firstPerson;
    firstPersonReticle.hidden = !camera.firstPerson;
    crouchButton.setAttribute('aria-pressed',String(camera.crouched));
    if (camera.firstPerson) {
      zoomIn.disabled = true; zoomOut.disabled = true;
      firstPersonToggle.textContent = 'Exit first person'; firstPersonToggle.setAttribute('aria-pressed','true');
      status.textContent = 'WASD move · click room to capture mouse · mouse look · Esc release · C crouch · F pick/place.';
    }
    sizeFirstPersonViewport();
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
