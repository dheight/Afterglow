'use strict';

(() => {
  const ns = window.AdsbMap3d;
  const status = document.querySelector('#status');
  const detail = document.querySelector('#detail');
  const layers = document.querySelector('#layers');
  const worldMonitor = new URLSearchParams(location.search).get('view') === 'world-monitor';
  const north = document.querySelector('#north');
  const needle = document.querySelector('#north-needle');
  let direction;
  let lastHeading;
  function updateNorth() {
    camera.updateMatrixWorld();
    camera.getWorldDirection(direction);
    const heading = (Math.atan2(direction.x, -direction.z) * 180 / Math.PI + 360) % 360;
    if (lastHeading !== undefined && Math.abs(heading - lastHeading) < .3) return;
    lastHeading = heading;
    needle.style.transform = 'rotate(' + (-heading) + 'deg)';
    north.title = 'Heading ' + Math.round(heading) % 360 + '° · align north';
  }
  const send = (message) => parent.postMessage({ type: 'afterglow-terrain', ...message }, '*');
  let renderer, scene, camera, controls, terrain, shared, libs, labels, palette;
  let center, records = [], selected, follow = false, trails = true, external = true, active = true;
  let cockpit = false, requestedCenter, lookYaw = 0, lookPitch = 0, cockpitFov = 65, receivedAt = 0;
  const cockpitPanel = document.querySelector('#cockpit');
  const cockpitFields = Object.fromEntries(['callsign', 'aircraft-type', 'speed', 'altitude', 'heading-tape'].map(id => [id, document.getElementById(id)]));
  let cameraGoal;
  let craft = new Map(), frame, last = 0, observer;
  let placeLabels = [], lastLabelLayout = 0;
  let terrainRevision = 0;
  const markerTextures = new Map();
  function eventTexture(color, fire) {
    const key = color + ':' + fire;
    if (markerTextures.has(key)) return markerTextures.get(key);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#09121eee'; ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(32, 32, 25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
    if (fire) {
      ctx.beginPath(); ctx.moveTo(32, 10); ctx.bezierCurveTo(39, 24, 49, 29, 46, 39);
      ctx.bezierCurveTo(43, 53, 22, 53, 18, 40); ctx.bezierCurveTo(14, 29, 27, 24, 32, 10); ctx.fill();
    } else { ctx.beginPath(); ctx.arc(32, 32, 10, 0, Math.PI * 2); ctx.fill(); }
    const texture = new libs.THREE.Texture(canvas);
    texture.needsUpdate = true;
    markerTextures.set(key, texture);
    return texture;
  }
  const home = () => {
    if (!camera) return;
    lookYaw = lookPitch = 0; cockpitFov = 65;
    if (cockpit) return;
    camera.position.set(-35, 78, 115);
    controls.target.set(0, 2, 0);
    controls.update();
  };
  function disposeCraft(item) {
    scene.remove(item.group);
    item.label.remove();
    if (item.model) { item.model.skin.dispose(); item.model.wire.dispose(); item.depthMaterial?.dispose(); }
    if (item.marker) { item.marker.geometry.dispose(); item.marker.material.dispose(); }
    if (item.drop) {
      scene.remove(item.drop);
      item.drop.geometry.dispose(); item.drop.material.dispose();
    }
    item.trail?.dispose();
  }
  function rebuild() {
    if (!center || !scene) return;
    for (const label of placeLabels) { scene.remove(label); label.element.remove(); }
    placeLabels = [];
    for (const item of craft.values()) disposeCraft(item);
    craft.clear();
    terrain?.dispose();
    ns.geo.setHome(center.latitude, center.longitude);
    terrain = new libs.Terrain(scene, renderer, shared, { external });
    status.textContent = external ? 'Loading terrain…' : 'Flat grid';
    const current = terrain;
    const seenPlaces = new Set();
    current.onPlaces = places => {
      if (terrain !== current) return;
      for (const place of places) {
        const key = place.kind + ':' + place.name + ':' + Math.round(place.x) + ':' + Math.round(place.z);
        if (seenPlaces.has(key) || placeLabels.length >= 350) continue;
        seenPlaces.add(key);
        const el = document.createElement('div');
        el.className = 'terrain-place ' + place.kind;
        el.textContent = place.code || place.name;
        const label = new libs.CSS2DObject(el);
        const height = current.height(place.x, place.z) || 0;
        label.position.set(place.x, cockpit ? height * .001 - (place.x ** 2 + place.z ** 2) / 12742 + .08 : height * .003 + .3, place.z);
        label.userData.place = place;
        scene.add(label); placeLabels.push(label);
      }
    };
    current.onProgress = (done, total) => {
      if (terrain === current) terrainRevision++;
      if (terrain === current && done === total) for (const label of placeLabels) {
        const { x, z } = label.position, h = current.height(x, z) || 0;
        label.position.y = cockpit ? h * .001 - (x*x + z*z) / 12742 + .08 : h * .003 + .3;
      }
      if (terrain === current) status.textContent = done === total
        ? (external ? (current.demLoaded || current.streetLoaded
          ? 'Terrain ' + (current.demLoaded || 0) + ' · streets ' + (current.streetLoaded || 0)
          : 'Tile sources unavailable · flat grid') : 'Flat grid · drag to orbit')
        : 'Terrain ' + Math.round(done / total * 100) + '%';
      if (terrain === current) document.querySelector('#cockpit-note').textContent =
        'Terrain simulation · drag to look · ' + (external ? status.textContent : 'tiles off');
    };
    home();
    update();
  }
  function make(record) {
    const T = libs.THREE, group = new T.Group();
    const kind = record.kind === 'flight' ? ns.identity.modelClass(record) : null;
    const model = kind ? libs.createAircraftModel(kind, record.color || '#2fe6ff', shared.uTime) : null;
    let marker, depthMaterial;
    if (model) {
      model.skin.depthTest = true; model.skin.polygonOffset = true;
      model.skin.polygonOffsetFactor = 1; model.skin.polygonOffsetUnits = 1;
      model.wire.depthTest = true; model.wire.depthWrite = false;
      model.wire.polygonOffset = true; model.wire.polygonOffsetFactor = -1; model.wire.polygonOffsetUnits = -1;
      // Write the aircraft silhouette to depth before its transparent hologram.
      depthMaterial = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      model.group.add(new T.Mesh(model.group.children[0].geometry, depthMaterial));
      group.add(model.group);
    }
    else {
      const fire = /wildfire|fire/i.test([record.title, record.detail, record.category].join(' '));
      const quad = new T.BufferGeometry();
      quad.setAttribute('position', new T.BufferAttribute(new Float32Array([-.5,0,0, .5,0,0, -.5,1,0, .5,1,0]), 3));
      quad.setAttribute('uv', new T.BufferAttribute(new Float32Array([0,0, 1,0, 0,1, 1,1]), 2));
      quad.setIndex([0,1,2, 2,1,3]);
      marker = new T.Mesh(quad, new T.MeshBasicMaterial({
        map: eventTexture(record.color || '#ffb65c', fire), transparent: true, depthTest: true, depthWrite: false,
      }));
      marker.renderOrder = 5;
      group.add(marker);
    }
    scene.add(group);
    const el = document.createElement('div'); el.className = 'flight-label';
    const label = new libs.CSS2DObject(el); group.add(label);
    let drop;
    if (model || !worldMonitor) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
      drop = new T.Line(geo, new T.LineBasicMaterial({ color: '#22dce9', transparent: true, opacity: .5 }));
      drop.frustumCulled = false; scene.add(drop);
    }
    const trail = kind ? new libs.Trail(scene, shared) : null;
    return { group, model, marker, depthMaterial, label: el, labelObject: label, drop, trail, kind, pos: new T.Vector3(), initialized: false };
  }
  function layoutLabels(time) {
    if (time - lastLabelLayout < 150) return;
    lastLabelLayout = time;
    const T = libs.THREE, p = new T.Vector3(), occupied = [];
    camera.updateMatrixWorld();
    const candidates = [
      ...Array.from(craft.values(), item => ({ label: item.labelObject, pos: item.pos,
        priority: item.record.key === selected ? 0 : 1 })),
      ...placeLabels.map(label => ({ label, pos: label.position,
        priority: label.userData.place.kind === 'city' ? 2 : label.userData.place.major ? 3 : 4 }))
    ].sort((a, b) => a.priority - b.priority);
    for (const { label, pos } of candidates) {
      p.copy(pos).project(camera);
      const x = (p.x + 1) * innerWidth / 2, y = (1 - p.y) * innerHeight / 2;
      const width = Math.min(190, label.element.textContent.length * 6 + 12);
      const box = { l: x - width / 2, r: x + width / 2, t: y - 8, b: y + 8 };
      const visible = p.z >= -1 && p.z <= 1 && box.l >= 0 && box.r <= innerWidth &&
        box.t > 32 && box.b < innerHeight - 15 &&
        !occupied.some(b => box.l < b.r && box.r > b.l && box.t < b.b && box.b > b.t);
      label.visible = visible;
      if (visible) occupied.push(box);
    }
  }
  function update() {
    if (!scene || !center) return;
    const local = records.filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lon) &&
      ns.geo.distanceMiles(r.lat, r.lon) < 400);
    const ids = new Set(local.map(r => r.key));
    for (const [id, item] of craft) if (!ids.has(id)) { disposeCraft(item); craft.delete(id); }
    for (const r of local) {
      if (!Number.isFinite(r.lat) || !Number.isFinite(r.lon)) continue;
      let item = craft.get(r.key);
      if (!item) { item = make(r); craft.set(r.key, item); }
      item.record = r;
      if (worldMonitor) {
        item.x = localX(r.lon);
        item.z = ns.geo.toZ(r.lat);
        item.groundRevision = -1;
      }
      if (item.model && r.color) {
        item.model.uniforms.uColor.value.set(r.color);
        item.model.wire.color.set(r.color);
        item.model.uniforms.uBoost.value = r.key === selected ? 1 : 0;
        item.drop.material.color.set(r.color);
      }
      item.label.textContent = (r.title || r.key) + (Number.isFinite(r.altitude) ? ' ' + Math.round(r.altitude).toLocaleString() : '');
      item.label.classList.toggle('selected', r.key === selected);
      if (item.trail && Array.isArray(r.trail)) {
        item.trail.points.length = 0;
        for (const p of r.trail) if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
          item.trail.add(localX(p.lon), ns.geo.toZ(p.lat), p.altitude || 0, p.time || Date.now());
        }
        item.trail.rebuild(Date.now());
        item.trailHead = undefined;
      }
    }
    showDetail();
  }
  function localX(lon) {
    const delta = ((lon - center.longitude + 540) % 360) - 180;
    return ns.geo.toX(center.longitude + delta);
  }
  function setCockpit(value) {
    cockpit = value;
    document.body.classList.toggle('cockpit-mode', value);
    cockpitPanel.hidden = !value;
    controls.enabled = !value;
    shared.uCockpit.value = value ? 1 : 0;
    shared.uExag.value = value ? 1 : 3;
    scene.background = value ? null : new libs.THREE.Color('#03060b');
    renderer.setClearColor(0x000000, value ? 0 : 1);
    const natural = { uLow:[.19,.30,.23], uMid:[.31,.34,.25], uHigh:[.47,.45,.39], uSlope:[.09,.08,.07],
      uMinor:[0,0,0], uMajor:[0,0,0], uSea:[.09,.23,.31], uSeaGrid:[0,0,0], uSeaWave:[0,0,0],
      uStreet:[.12,.11,.08], uMotorway:[.22,.19,.12] };
    for (const [key, rgb] of Object.entries(value ? natural : palette)) shared.palette[key].value.set(...rgb);
    camera.near = value ? .001 : .05;
    camera.fov = value ? cockpitFov : 48;
    camera.updateProjectionMatrix();
    lookYaw = lookPitch = 0;
    cameraGoal = undefined;
  }
  function showDetail() {
    const r = records.find(r => r.key === selected);
    detail.replaceChildren(); detail.hidden = !r;
    if (!r) return;
    const title = document.createElement('strong'); title.textContent = r.title;
    detail.append(title);
    if (r.kind === 'flight' && Number.isFinite(r.track)) {
      const compass = document.createElement('div'); compass.className = 'flight-compass';
      const heading = document.createElement('span'); heading.textContent = '✈';
      heading.style.transform = 'rotate(' + r.track + 'deg)';
      compass.append(heading); compass.setAttribute('aria-label', 'Heading ' + Math.round(r.track) + ' degrees');
      detail.append(compass);
    }
    for (const value of r.details || []) { const line = document.createElement('span'); line.textContent = value; detail.append(line); }
    const close = document.createElement('button'); close.textContent = 'Close';
    close.onclick = () => { selected = undefined; showDetail(); send({ action: 'select', key: null }); };
    detail.append(close);
  }
  function resumeWorldFrame() {
    if (worldMonitor && active && !document.hidden && center && frame === undefined) frame = requestAnimationFrame(draw);
  }
  function draw(time) {
    frame = undefined;
    if (worldMonitor && (!active || document.hidden || !center)) {
      last = 0;
      return;
    }
    frame = requestAnimationFrame(draw);
    if (!active || document.hidden || !center) { last = time; return; }
    const dt = Math.min(.1, (time - (last || time)) / 1000); last = time;
    shared.uTime.value = time / 1000;
    const T = libs.THREE;
    if (cockpit) {
      const r = records.find(item => item.key === selected);
      if (r) {
        const x = localX(r.lon), z = ns.geo.toZ(r.lat);
        if (Math.hypot(x, z) > 25) {
          center = { latitude: r.lat, longitude: r.lon };
          rebuild();
          return;
        }
        const seconds = Math.min(1.5, Math.max(0, (performance.now() - receivedAt) / 1000));
        const travel = (r.speed || 0) * ns.geo.KT2KMS * seconds;
        const track = (r.track || 0) * Math.PI / 180;
        const cx = x + Math.sin(track) * travel, cz = z - Math.cos(track) * travel;
        const ground = (terrain?.height(x, z) || 0) * .001;
        const altitude = Math.max(ground + .015, (r.altitude || 0) * ns.geo.FT2KM);
        const heading = ((Number.isFinite(r.track) ? r.track : 0) + lookYaw + 360) % 360;
        const pitch = Math.max(-65, Math.min(35, -5 + lookPitch)) * Math.PI / 180;
        const angle = heading * Math.PI / 180;
        const eyeY = altitude - (cx*cx + cz*cz) / 12742;
        camera.position.set(cx, eyeY, cz);
        camera.up.set(0, 1, 0);
        camera.lookAt(cx + Math.sin(angle) * Math.cos(pitch), eyeY + Math.sin(pitch), cz - Math.cos(angle) * Math.cos(pitch));
        if (camera.fov !== cockpitFov) { camera.fov = cockpitFov; camera.updateProjectionMatrix(); }
        cockpitFields.callsign.textContent = r.title || r.key;
        cockpitFields['aircraft-type'].textContent = r.type || '';
        cockpitFields.speed.textContent = Number.isFinite(r.speed) ? Math.round(r.speed) + ' kt' : '—';
        cockpitFields.altitude.textContent = Number.isFinite(r.altitude) ? Math.round(r.altitude).toLocaleString() + ' ft' : '—';
        const base = Math.round(heading / 10) * 10;
        cockpitFields['heading-tape'].textContent = [-2,-1,0,1,2].map(n => String((base + n * 10 + 360) % 360).padStart(3, '0')).join('     │     ');
        for (const [key, item] of craft) { item.group.visible = key !== selected; if (item.drop) item.drop.visible = false; if (item.trail) item.trail.visible = false; }
        for (const label of placeLabels) {
          const d = label.position.distanceTo(camera.position);
          label.visible = d < 65 && (label.userData.place.kind === 'city' || label.userData.place.major);
        }
        updateNorth(); renderer.render(scene, camera); labels.render(scene, camera);
        return;
      }
    }
    const blend = 1 - Math.exp(-dt * 3);
    const target = new T.Vector3();
    for (const item of craft.values()) {
      const r = item.record, x = worldMonitor ? item.x : localX(r.lon), z = worldMonitor ? item.z : ns.geo.toZ(r.lat);
      item.group.visible = true;
      if (item.drop) item.drop.visible = !!item.model;
      let ground = item.ground;
      if (!worldMonitor || item.groundRevision !== terrainRevision) {
        ground = (terrain?.height(x, z) || 0) * .003;
        item.ground = ground;
        item.groundRevision = terrainRevision;
      }
      const y = Math.max(ground + (item.marker ? .15 : .02), (r.altitude || 0) * ns.geo.FT2KM * 3);
      if (!item.initialized) { item.pos.set(x, y, z); item.initialized = true; }
      item.pos.lerp(target.set(x, y, z), blend);
      if (worldMonitor && item.pos.distanceToSquared(target) < 1e-8) item.pos.copy(target);
      item.group.position.copy(item.pos);
      if (item.model) {
        const scale = Math.max(.1, Math.min(22, camera.position.distanceTo(item.pos) * .03)) * item.model.size;
        item.model.group.rotation.y = -(r.track || 0) * Math.PI / 180;
        if (item.model.rotor) item.model.rotor.rotation.y -= dt * 20;
        item.model.group.scale.setScalar(scale);
      } else if (item.marker) {
        const distance = camera.position.distanceTo(item.pos);
        const size = 22 * 2 * distance * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, innerHeight);
        item.marker.scale.set(size, size, 1);
        item.marker.quaternion.copy(camera.quaternion);
      }
      if (!worldMonitor) item.label.style.transform = '';
      if (item.drop) {
        const a = item.drop.geometry.attributes.position;
        const { x, y, z } = item.pos;
        if (!worldMonitor || a.getX(0) !== Math.fround(x) || a.getY(0) !== Math.fround(y) ||
            a.getZ(0) !== Math.fround(z) || a.getY(1) !== Math.fround(ground)) {
          a.setXYZ(0, x, y, z); a.setXYZ(1, x, ground, z); a.needsUpdate = true;
        }
      }
      if (item.trail) {
        item.trail.visible = trails;
        const altitude = r.altitude || 0;
        if (!worldMonitor) item.trail.head(item.pos, altitude);
        else if (trails && (altitude !== item.trailAltitude || !item.trailHead?.equals(item.pos))) {
          item.trailHead ??= new T.Vector3();
          item.trailHead.copy(item.pos);
          item.trailAltitude = altitude;
          item.trail.head(item.pos, altitude);
        }
      }
    }
    const tracked = craft.get(selected);
    if (follow && tracked) {
      const delta = tracked.pos.clone().sub(controls.target);
      controls.target.add(delta); camera.position.add(delta);
    }
    if (cameraGoal && !follow) {
      const delta = cameraGoal.clone().sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 5));
      controls.target.add(delta); camera.position.add(delta);
      if (delta.lengthSq() < .0001) cameraGoal = undefined;
    }
    controls.update(); updateNorth(); layoutLabels(time); renderer.render(scene, camera); labels.render(scene, camera);
  }
  try {
    const v = ns.vendor, T = v.THREE;
    direction = new T.Vector3();
    libs = { ...v, ...ns.createScene(T, v.mergeGeometries, v.mvt) };
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    document.querySelector('#scene').append(renderer.domElement);
    scene = new T.Scene(); scene.background = new T.Color('#03060b');
    camera = new T.PerspectiveCamera(48, 1, .001, 5000);
    controls = new v.OrbitControls(camera, renderer.domElement);
    Object.assign(controls, { enableDamping: true, dampingFactor: .08, maxPolarAngle: Math.PI * .49, minDistance: .5, maxDistance: 650 });
    const labelLayer = document.createElement('div'); labelLayer.id = 'labels'; document.body.append(labelLayer);
    labels = new v.CSS2DRenderer({ element: labelLayer });
    palette = { uLow:[.012,.035,.055],uMid:[.085,.03,.13],uHigh:[.16,.05,.17],uSlope:[0,.10,.13],
      uMinor:[0,.55,.62],uMajor:[.1,.6,.75],uSea:[.004,.016,.03],uSeaGrid:[0,.14,.2],uSeaWave:[0,.05,.08],
      uStreet:[0,.5,.62],uMotorway:[.95,.18,.62] };
    if (worldMonitor) {
      Object.assign(palette, {
        uLow: [.078, .088, .075], uMid: [.13, .115, .085], uHigh: [.19, .145, .105], uSlope: [.055, .05, .035],
        uSea: [.025, .17, .265], uSeaGrid: [0, .11, .13], uSeaWave: [0, .045, .06],
      });
    }
    shared = { uTime:{value:0}, uExag:{value:3}, uCockpit:{value:0}, uStreets:{value:1}, palette:{} };
    for (const [key, rgb] of Object.entries(palette)) shared.palette[key] = { value: new T.Vector3(...rgb) };
    const resize = () => {
      const w = innerWidth || 1, h = innerHeight || 1;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); labels.setSize(w, h);
    };
    observer = new ResizeObserver(resize); observer.observe(document.body); resize(); home();
    let down;
    renderer.domElement.addEventListener('pointerdown', e => {
      cameraGoal = undefined; down = [e.clientX, e.clientY];
      if (cockpit) renderer.domElement.setPointerCapture(e.pointerId);
    });
    renderer.domElement.addEventListener('pointermove', e => {
      if (!cockpit || !down) return;
      lookYaw = (lookYaw + (e.clientX - down[0]) * .18) % 360;
      lookPitch = Math.max(-60, Math.min(40, lookPitch - (e.clientY - down[1]) * .18));
      down = [e.clientX, e.clientY];
    });
    renderer.domElement.addEventListener('pointercancel', () => { down = undefined; });
    renderer.domElement.addEventListener('pointerup', e => {
      if (cockpit) { down = undefined; return; }
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const T = libs.THREE, p = new T.Vector3(); let nearest, distance = 24;
      for (const [id, item] of craft) {
        p.copy(item.pos).project(camera);
        if (p.z < -1 || p.z > 1) continue;
        const d = Math.hypot((p.x + 1) * innerWidth / 2 - e.clientX, (1 - p.y) * innerHeight / 2 - e.clientY);
        if (d < distance) { distance = d; nearest = id; }
      }
      if (nearest) { selected = nearest; showDetail(); send({ action:'select', key: nearest }); }
    });
    renderer.domElement.addEventListener('wheel', e => {
      if (!cockpit) return;
      e.preventDefault(); cockpitFov = Math.max(40, Math.min(85, cockpitFov + Math.sign(e.deltaY) * 3));
    }, { passive: false });
    document.querySelector('#look-reset').onclick = () => { home(); };
    north.onclick = () => {
      if (cockpit) {
        const r = records.find(item => item.key === selected);
        lookYaw = -(r?.track || 0);
      } else {
        const radius = Math.hypot(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
        camera.position.x = controls.target.x;
        camera.position.z = controls.target.z + Math.max(.01, radius);
        controls.update();
      }
    };
    document.querySelector('#cockpit-full').onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { cockpitFields['aircraft-type'].textContent = 'Fullscreen unavailable in this window'; }
    };
    if (!worldMonitor) frame = requestAnimationFrame(draw);
    send({ action:'ready' });
  } catch (error) { send({ action:'error', message: String(error.message || error) }); }
  window.addEventListener('message', e => {
    if (e.source !== parent || e.data?.type !== 'afterglow-terrain' || !scene) return;
    const data = e.data;
    if (data.action !== 'state') return;
    const input = data.center;
    const c = input && { latitude: Math.max(-85, Math.min(85, input.latitude)), longitude: input.longitude };
    const changed = c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude) &&
      (!requestedCenter || Math.abs(requestedCenter.latitude - c.latitude) > .001 || Math.abs(requestedCenter.longitude - c.longitude) > .001);
    const modeChanged = cockpit !== (data.view === 'cockpit');
    if (modeChanged) setCockpit(data.view === 'cockpit');
    records = Array.isArray(data.records) ? data.records : [];
    receivedAt = performance.now();
    if (selected !== data.selected && data.selected) {
      const r = records.find(r => r.key === data.selected);
      if (r && c && Number.isFinite(r.lat) && Number.isFinite(r.lon)) {
        cameraGoal = new libs.THREE.Vector3(
          ((r.lon - c.longitude + 540) % 360 - 180) * Math.PI / 180 * Math.cos(c.latitude * Math.PI / 180) * ns.geo.EARTH,
          (r.altitude || 0) * ns.geo.FT2KM * 3,
          -(r.lat - c.latitude) * Math.PI / 180 * ns.geo.EARTH);
      }
    }
    selected = data.selected; follow = !!data.follow; trails = data.trails !== false; active = data.active !== false;
    if (changed || modeChanged) { requestedCenter = c; center = c; rebuild(); }
    else update();
    resumeWorldFrame();
  });
  if (worldMonitor) document.addEventListener('visibilitychange', resumeWorldFrame);
  document.querySelector('#home').onclick = home;
    const toggleTiles = () => {
    external = !external; layers.textContent = 'Map tiles ' + (external ? 'on' : 'off');
      document.querySelector('#cockpit-tiles').textContent = 'Tiles ' + (external ? 'on' : 'off');
    rebuild();
  };
    layers.onclick = toggleTiles;
    document.querySelector('#cockpit-tiles').onclick = toggleTiles;
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(frame); observer?.disconnect(); controls?.dispose(); terrain?.dispose();
    for (const texture of markerTextures.values()) texture.dispose();
    renderer?.dispose();
  });
})();
