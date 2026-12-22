'use strict';

window.AfterglowAirTraffic = {
  definition: {title:'Air Traffic', icon:'✦', caption:'Live ADS-B aircraft and regional map', width:530, height:485, category:'Live feeds'},
  render(content, widget, {node, button, api, save, getLayoutWidgets}) {
    const state = widget.extra ??= {};
    const home = () => getLayoutWidgets?.().find(w => w.type === 'weather')?.location ??
      {name:'Boardman, OR', latitude:45.8399, longitude:-119.7006};
    let center = state.airCenter || home();
    let records = [];
    let snapshotAt = 0;
    let hits = [];
    let selected;
    let cockpitAnchor, cockpitAircraft;
    let request = 0;
    let lastRequestAt = 0;
    let retryAt = 0;
    let drag;
    const flightHistory = new Map();
    let showTrails = state.airTrails !== false;
    let followFlight = state.airFollow === true;
    const root = node('div', 'air-traffic');
    const toolbar = node('div','feed-toolbar');
    const range = node('select');
    range.setAttribute('aria-label','Air traffic radius');
    for (const n of [50,100,180,250]) {
      const option = node('option','',n + ' NM');
      option.value = n;
      range.append(option);
    }
    range.value = [50,100,180,250].includes(state.airRadius) ? state.airRadius : 180;
    const refresh = button('Refresh');
    const reset = button('Recenter');
    const cockpitToggle = button(state.airView === 'cockpit' ? 'Map view' : 'First-person sim');
    cockpitToggle.type = 'button';
    cockpitToggle.title = 'Show a simulated forward view using the selected aircraft’s live track data';
    const mapStyle = button('Regional map');
    const terrainToggle = button('3D terrain');
    let terrainEnabled = state.airTerrain !== false;
    mapStyle.type = 'button';
    const trailsToggle = button('Trails');
    const followToggle = button('Follow');
    trailsToggle.title = 'Show observed flight trails colored by altitude';
    followToggle.title = 'Keep the selected aircraft centered';
    toolbar.append(range,reset,refresh,terrainToggle,mapStyle,trailsToggle,followToggle,cockpitToggle);
    const status = node('div','air-status');
    status.setAttribute('role','status');
    const viewport = node('div','air-viewport');
    const canvas = node('canvas','air-map');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label','Air traffic map. Drag or use arrow keys to pan. Select aircraft from the list below.');
    const north = node('span','air-north','↑ N');
    const centerLabel = node('span','air-center');
    viewport.append(canvas,north,centerLabel);
    const details = node('div','air-detail','Select an aircraft on the map.');
    const list = node('select');
    list.setAttribute('aria-label','Aircraft on map');
    viewport.append(details);
    details.classList.add('air-map-detail');
    let globeEvents = [];
    const globe = window.AfterglowQuakeGlobe?.create({ node, button, mode: 'air',
      initialView: { lat: center.latitude, lon: center.longitude }, onSelect: (event) => {
        if (!event) return;
        selected = event.key; list.value = selected; showSelection();
      } });
    if (!globe) state.airMapStyle = 'regional';
    const terrain = window.AfterglowTerrainView?.create({
      onSelect: (key) => { selected = key || undefined; list.value = selected || ''; showSelection(); terrain?.select(selected); },
      onAvailability: (ok, reason) => {
        if (!ok) {
          terrainEnabled = false; status.textContent = '3D terrain unavailable · ' + reason;
          if (state.airView === 'cockpit') startCockpitAnimation();
        }
        updateMapStyle();
      }
    });
    if (!terrain) terrainEnabled = false;
    const terrainLayout = node('div', 'air-terrain-layout');
    const flightSidebar = node('aside', 'air-flight-sidebar');
    const flightHeading = node('div', 'air-flight-heading');
    const flightRows = node('div', 'air-flight-rows');
    const sortFlights = button('Altitude');
    let sortBy = 'altitude';
    sortFlights.addEventListener('click', () => {
      sortBy = sortBy === 'altitude' ? 'callsign' : 'altitude';
      sortFlights.textContent = sortBy === 'altitude' ? 'Altitude' : 'Callsign';
      renderFlightRows();
    });
    flightHeading.append(node('strong', '', 'Aircraft'), sortFlights);
    flightSidebar.append(flightHeading, flightRows);
    if (terrain) terrainLayout.append(flightSidebar, terrain.frame);
    root.append(toolbar,status,...(terrain ? [terrainLayout] : []),...(globe ? [globe.root] : []),viewport,list);

    function renderFlightRows() {
      const ordered = [...records].sort((a, b) => sortBy === 'altitude'
        ? (b.altitude ?? -1) - (a.altitude ?? -1) : label(a).localeCompare(label(b)));
      flightRows.replaceChildren();
      for (const item of ordered) {
        const row = button('');
        row.className = 'air-flight-row';
        row.setAttribute('aria-pressed', String(item.id === selected));
        row.append(node('span', 'air-flight-icon', '✈'), node('strong', '', label(item)),
          node('small', '', [item.type, Number.isFinite(item.altitude) ? Math.round(item.altitude).toLocaleString() + ' ft' : ''].filter(Boolean).join(' · ')));
        row.addEventListener('click', () => {
          selected = item.id; list.value = selected; showSelection(); renderFlightRows();
          terrain?.select(selected);
        });
        flightRows.append(row);
      }
    }
    content.append(root);
    const ctx = canvas.getContext('2d');
    const wrap = (value) => ((value + 540) % 360) - 180;
    const label = (item) => item.flight || item.registration || item.id.toUpperCase();
    const degrees = () => +range.value / 60;
    const longitudeScale = () => Math.max(.18, Math.cos(center.latitude * Math.PI / 180));
    function updateMapStyle() {
      const cockpit = state.airView === 'cockpit';
      const showTerrain = !!terrain?.available && (terrainEnabled || cockpit);
      terrain?.enable(showTerrain);
      terrainLayout.hidden = !showTerrain;
      terrainLayout.classList.toggle('cockpit-layout', cockpit);
      flightSidebar.hidden = cockpit;
      terrainToggle.setAttribute('aria-pressed', String(showTerrain));
      terrainToggle.hidden = !terrain || !terrain.available || cockpit;
      const showGlobe = !showTerrain && !!globe && state.airMapStyle !== 'regional' && state.airView !== 'cockpit';
      if (globe) globe.root.hidden = !showGlobe;
      viewport.hidden = showGlobe || showTerrain;
      mapStyle.hidden = !globe || state.airView === 'cockpit';
      mapStyle.textContent = showTerrain ? 'Globe view' : showGlobe ? 'Regional map' : 'Globe view';
      trailsToggle.hidden = followToggle.hidden = !(showGlobe || showTerrain);
      trailsToggle.setAttribute('aria-pressed', String(showTrails));
      followToggle.setAttribute('aria-pressed', String(followFlight));
    }
    function updateGlobe() {
      if (!globe) return;
      globeEvents = records.map(item => {
        const position = estimatedPosition(item);
        const altitudeColors = ['#ffb65c', '#9ce57b', '#56e5d0', '#69baff', '#c19aff'];
        return { key: item.id, title: label(item), lat: position.lat, lon: position.lon,
          track: item.track, altitude: item.altitude,
          details: [item.type, Number.isFinite(item.altitude) ? (item.altitude === 0 ? 'Ground' : Math.round(item.altitude).toLocaleString() + ' ft') : '',
            Number.isFinite(item.speed) ? Math.round(item.speed) + ' kt' : '',
            Number.isFinite(item.track) ? 'Heading ' + Math.round(item.track) + '°' : '',
            Number.isFinite(item.distance) ? Math.round(item.distance) + ' NM away' : ''].filter(Boolean),
          trail: showTrails ? flightHistory.get(item.id) : undefined,
          color: altitudeColors[Math.max(0, Math.min(4, Math.floor((item.altitude || 0) / 10000)))] };
      });
      globe.setEvents(globeEvents);
      const cockpit = state.airView === 'cockpit';
      const current = records.find(r => r.id === selected);
      if (cockpit && current && (!cockpitAnchor || cockpitAircraft !== selected)) {
        const p = estimatedPosition(current);
        cockpitAnchor = { latitude: p.lat, longitude: p.lon };
        cockpitAircraft = selected;
      }
      terrain?.setState({ center: cockpit && cockpitAnchor ? cockpitAnchor : center, selected,
        view: cockpit ? 'cockpit' : 'map', follow: followFlight, trails: showTrails,
        records: globeEvents.map(e => {
          const item = records.find(r => r.id === e.key);
          return { ...e, kind:'flight', type: item?.type, speed: item?.speed, registration: item?.registration };
        }) });
    }
    function recordFlights() {
      const time = Date.now();
      for (const [id, history] of flightHistory) {
        if (!history.length || time - history.at(-1).time > 1800000) flightHistory.delete(id);
      }
      for (const item of records) {
        if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
        const history = flightHistory.get(item.id) || [];
        const last = history.at(-1);
        if (!last || last.lat !== item.lat || last.lon !== item.lon) {
          history.push({ lat: item.lat, lon: item.lon, altitude: item.altitude, time });
          if (history.length > 120) history.shift();
        }
        flightHistory.set(item.id, history);
      }
    }
    updateMapStyle();
    function estimatedPosition(item) {
      if (!Number.isFinite(item.track) || !Number.isFinite(item.speed) || item.speed <= 0) return item;
      const age = Math.min(45, Math.max(0, (Date.now() - snapshotAt) / 1000 + (item.positionAge || 0)));
      const distance = item.speed * age / 3600;
      const bearing = item.track * Math.PI / 180;
      const lat1 = item.lat * Math.PI / 180;
      const lon1 = item.lon * Math.PI / 180;
      const angular = distance / 3440.065;
      const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
      const lon2 = lon1 + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
      return { ...item, lat: lat2 * 180 / Math.PI, lon: wrap(lon2 * 180 / Math.PI) };
    }
    function paint() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || !ctx) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(w * ratio), pixelHeight = Math.round(h * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth; canvas.height = pixelHeight;
      }
      ctx.setTransform(ratio,0,0,ratio,0,0);
      const cockpitItem = state.airView === 'cockpit' && records.find(a=>a.id===selected);
      if (cockpitItem) { paintCockpit(cockpitItem,w,h); return; }
      north.hidden=false;centerLabel.hidden=false;details.hidden=false;
      const scale = Math.min(w,h) / (2 * degrees());
      const x = (lon) => w/2 + wrap(lon-center.longitude)*scale*longitudeScale();
      const y = (lat) => h/2 - (lat-center.latitude)*scale;
      ctx.fillStyle='#0d1729';ctx.fillRect(0,0,w,h);
      ctx.strokeStyle='#382434';ctx.lineWidth=1;
      const step=Math.max(.25, degrees()/3);
      for (let i=-12;i<=12;i++) {
        ctx.beginPath();ctx.moveTo(w/2+i*step*scale,0);ctx.lineTo(w/2+i*step*scale,h);
        ctx.moveTo(0,h/2+i*step*scale);ctx.lineTo(w,h/2+i*step*scale);ctx.stroke();
      }
      ctx.strokeStyle='#a85864';ctx.lineWidth=1.25;
      for (const ring of window.AfterglowQuakeLand || []) {
        ctx.beginPath();let last, split=false;
        for (let i=0;i<ring.length;i+=2) {
          const px=x(ring[i]), py=y(ring[i+1]);
          if (last===undefined || Math.abs(px-last)>180*scale*longitudeScale()) { if(last!==undefined) split=true;ctx.moveTo(px,py); }
          else ctx.lineTo(px,py);
          last=px;
        }
        if (!split) { ctx.fillStyle='#372633'; ctx.fill(); }
        ctx.stroke();
      }
      const boundaries = (paths, color) => {
        ctx.strokeStyle=color;
        ctx.lineWidth=.7;
        ctx.beginPath();
        for (const path of paths || []) {
          let prior;
          for (let i=0;i<path.length;i+=2) {
            const px=x(path[i]),py=y(path[i+1]);
            if (prior===undefined || Math.abs(prior-px)>180*scale*longitudeScale())ctx.moveTo(px,py);
            else ctx.lineTo(px,py);
            prior=px;
          }
        }
        ctx.stroke();
      };
      if (+range.value <= 100) boundaries(window.AfterglowBoundaries?.counties,'#604c63');
      boundaries(window.AfterglowBoundaries?.states,'#926d82');
      ctx.strokeStyle='#bb5965';ctx.setLineDash([5,5]);ctx.beginPath();ctx.arc(w/2,h/2,degrees()*scale,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#e78c86';ctx.fillRect(w/2-7,h/2,14,1);ctx.fillRect(w/2,h/2-7,1,14);
      hits=[];
      for (const item of records) {
        const moving = estimatedPosition(item);
        const px=x(moving.lon),py=y(moving.lat);
        if (px<0||px>w||py<0||py>h) continue;
        hits.push({px,py,item});
        const active=item.id===selected;
        ctx.save();ctx.translate(px,py);ctx.rotate((item.track ?? 0)*Math.PI/180);
        ctx.fillStyle=active?'#fff085':item.altitude===0?'#ff886f':'#64fce5';
        ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(5,6);ctx.lineTo(0,3);ctx.lineTo(-5,6);ctx.closePath();ctx.fill();
        ctx.restore();
        if(active){
          ctx.strokeStyle='#fff085';ctx.strokeRect(px-10,py-10,20,20);
          ctx.fillStyle='#fff085';ctx.font='bold 11px monospace';ctx.fillText(label(item),Math.min(w-64,px+13),Math.max(12,py-7));
        }
      }
      centerLabel.textContent = center.name || center.latitude.toFixed(2)+'°, '+center.longitude.toFixed(2)+'°';
    }
    function paintCockpit(item,w,h) {
      const now = Date.now();
      const heading = Number.isFinite(item.track) ? item.track : 0;
      const altitude = Number.isFinite(item.altitude) ? item.altitude : 0;
      const speed = Number.isFinite(item.speed) ? item.speed : 0;
      const horizon = h * .43 + Math.sin(now / 5500) * 2;
      const sky = ctx.createLinearGradient(0,0,0,horizon);
      sky.addColorStop(0,'#071321'); sky.addColorStop(1,'#6e91a1');
      ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
      const land = ctx.createLinearGradient(0,horizon,0,h);
      land.addColorStop(0,'#536353');land.addColorStop(.35,'#303e39');land.addColorStop(1,'#0c1721');
      ctx.fillStyle=land;ctx.fillRect(0,horizon,w,h-horizon);
      ctx.fillStyle='#d6f5ef';ctx.globalAlpha=.45;
      for(let i=0;i<4;i++){
        const cx=((i*0.293*w + now/95*(i%2?1:-1))%(w+120)+w+120)%(w+120)-60;
        const cy=horizon*(.25+i*.13);
        ctx.beginPath();ctx.ellipse(cx,cy,26+i*8,3+i,0,0,Math.PI*2);ctx.fill();
      }
      ctx.globalAlpha=1;
      ctx.beginPath();ctx.moveTo(0,horizon);
      for(let x=0;x<=w;x+=8) ctx.lineTo(x,horizon+Math.sin(x*.012+heading*.02)*5+Math.sin(x*.027)*2);
      ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();ctx.fillStyle=land;ctx.fill();
      ctx.strokeStyle='rgba(157,220,215,.23)';ctx.lineWidth=1;
      const motion=((now/1000)*(speed/18))%1;
      for(let i=0;i<9;i++){
        const t=((i/9+motion)%1);const y=horizon+(t*t)*(h-horizon);
        ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
      }
      for(let i=-5;i<=5;i++){
        ctx.beginPath();ctx.moveTo(w/2+i*2,horizon);ctx.lineTo(w/2+i*w*.12,h);ctx.stroke();
      }
      const panel=(x,y,width,height)=>{ctx.fillStyle='rgba(5,13,21,.76)';ctx.fillRect(x,y,width,height);ctx.strokeStyle='rgba(100,252,229,.42)';ctx.strokeRect(x+.5,y+.5,width-1,height-1);};
      panel(8,8,Math.min(230,w*.42),42);panel(w-112,8,104,42);panel(8,h-46,Math.min(230,w*.42),38);panel(w-116,h-46,108,38);
      ctx.fillStyle='#64fce5';ctx.font='bold 10px ui-monospace,monospace';ctx.fillText('SIMULATED FLIGHT VIEW',16,22);
      ctx.fillStyle='#e7f5f3';ctx.font='bold 15px ui-monospace,monospace';ctx.fillText(label(item).slice(0,22),16,40);
      ctx.textAlign='right';ctx.fillStyle='#64fce5';ctx.font='9px ui-monospace,monospace';ctx.fillText('HDG',w-102,23);
      ctx.fillStyle='#e7f5f3';ctx.font='bold 15px ui-monospace,monospace';ctx.fillText(String(Math.round(heading)).padStart(3,'0')+'°',w-16,41);
      ctx.textAlign='left';ctx.fillStyle='#64fce5';ctx.font='9px ui-monospace,monospace';ctx.fillText('GROUND SPEED',16,h-31);ctx.fillText('ALTITUDE',w-106,h-31);
      ctx.fillStyle='#e7f5f3';ctx.font='bold 14px ui-monospace,monospace';ctx.fillText(`${Math.round(speed)} kt`,16,h-13);ctx.textAlign='right';ctx.fillText(`${Math.round(altitude).toLocaleString()} ft`,w-16,h-13);ctx.textAlign='left';
      ctx.strokeStyle='rgba(100,252,229,.56)';ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(w/2,horizon-24);ctx.lineTo(w/2,horizon+26);ctx.moveTo(w/2-25,horizon);ctx.lineTo(w/2+25,horizon);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#d3e5e8';ctx.font='9px ui-monospace,monospace';ctx.fillText('Forward scene is simulated from ADS-B track data; no onboard camera feed.',16,h-58);
      ctx.fillStyle='rgba(234,245,242,.78)';ctx.textAlign='center';
      for(let i=-2;i<=2;i++){
        const deg=(Math.round(heading/10)*10+i*10+360)%360;
        const x=w/2+i*Math.min(42,w*.085);ctx.fillRect(x-1,58,2,i===0?11:6);ctx.fillText(({0:'N',90:'E',180:'S',270:'W'})[deg%360]||String(deg).padStart(3,'0'),x,79);
      }
      ctx.textAlign='left';
      north.textContent='SIM';north.hidden=true;centerLabel.hidden=true;details.hidden=true;
    }
    function showSelection() {
      renderFlightRows();
      terrain?.select(selected);
      const item = records.find(a=>a.id===selected);
      if (!item) { details.textContent='Select an aircraft on the map.'; cockpitToggle.disabled = !records.length; return; }
      cockpitToggle.disabled = false;
      north.hidden=state.airView==='cockpit';centerLabel.hidden=state.airView==='cockpit';details.hidden=state.airView==='cockpit';
      const unit = (value, u) => value===null ? '—' : Math.round(value).toLocaleString()+' '+u;
      details.textContent=[label(item),item.type||'',item.altitude===0?'Ground':unit(item.altitude,'ft'),
        unit(item.speed,'kt'),unit(item.track,'°'),unit(item.distance,'NM')].filter(Boolean).join('  ·  ');
    }
    async function load() {
      const id=++request;
      lastRequestAt = Date.now();
      const {latitude,longitude}=center;
      status.textContent='Updating…';
      try {
        if (!api?.fetchWidget) throw new Error('Air Traffic requires the desktop app.');
        const result=await api.fetchWidget('airtraffic',{latitude,longitude,radius:+range.value});
        if(id!==request)return;
        if (result.error) {
          retryAt = Number.isFinite(result.retryAt) ? result.retryAt : Date.now() + 60000;
          status.textContent = (records.length ? 'Last snapshot retained · ' : '') + result.error;
          return;
        }
        retryAt = 0;
        records=result.aircraft;
        recordFlights();
        snapshotAt = Number.isFinite(result.receivedAt) ? result.receivedAt : Date.now();
        if (!records.some(item=>item.id===selected)) {
          selected=undefined;
          if(state.airView==='cockpit') { state.airView='map'; cockpitToggle.textContent='First-person sim'; }
        }
        const placeholder=node('option','','Select an aircraft');
        placeholder.value='';
        list.replaceChildren(placeholder,...records.map(item=>{
          const option=node('option','',label(item));option.value=item.id;return option;
        }));
        list.value=selected||'';
        updateGlobe();
        if (followFlight && selected) {
          const item = records.find(aircraft => aircraft.id === selected);
          if (item) { const position = estimatedPosition(item); globe?.focus(position.lon, position.lat); }
        }
        status.textContent=records.length+' tracked · '+(result.provider || 'adsb.lol')+' · '+new Date(result.receivedAt).toLocaleTimeString();
        showSelection();paint();
      } catch(error) {
        if(id===request) {
          retryAt = Date.now() + 20000;
          status.textContent=(records.length?'Last snapshot retained · ':'')+
            String(error?.message||'Aircraft feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/,'');
        }
      }
    }
    function recenter(next) {
      center=next;records=[];selected=undefined;list.replaceChildren();
      globe?.clearSelection(); globe?.focus(center.longitude, center.latitude); updateGlobe();
      state.airCenter=center;save();showSelection();paint();void load();
    }
    function locateGlobe(id) {
      const event = globeEvents.find(item => item.key === id);
      if (event) globe?.locate(event);
    }
    list.addEventListener('change',()=>{selected=list.value; if (selected) locateGlobe(selected); else globe?.clearSelection(); showSelection();paint();});
    terrainToggle.addEventListener('click', () => {
      terrainEnabled = !terrainEnabled; state.airTerrain = terrainEnabled;
      updateMapStyle(); updateGlobe(); save();
    });
    mapStyle.addEventListener('click', () => {
      if (terrainEnabled) { terrainEnabled = false; state.airTerrain = false; state.airMapStyle = 'globe'; updateMapStyle(); save(); return; }
      state.airMapStyle = state.airMapStyle === 'regional' ? 'globe' : 'regional';
      updateMapStyle();
      if (state.airMapStyle === 'globe' && selected) locateGlobe(selected);
      save(); paint();
    });
    trailsToggle.addEventListener('click', () => {
      showTrails = !showTrails; state.airTrails = showTrails;
      updateMapStyle(); updateGlobe(); save();
    });
    followToggle.addEventListener('click', () => {
      followFlight = !followFlight; state.airFollow = followFlight;
      const item = records.find(aircraft => aircraft.id === selected);
      if (followFlight && item) { const position = estimatedPosition(item); globe?.focus(position.lon, position.lat); }
      updateMapStyle(); save();
    });
    cockpitToggle.addEventListener('click',()=>{
      if(!selected) { const airborne=records.find(item=>item.altitude>0) || records[0]; if(airborne){selected=airborne.id;list.value=selected;} }
      if(!selected){status.textContent='Select an aircraft to simulate a first-person flight view.';return;}
      state.airView=state.airView==='cockpit'?'map':'cockpit';
      cockpitAnchor = undefined; cockpitAircraft = undefined;
      cockpitToggle.textContent=state.airView==='cockpit'?'Map view':'First-person sim';
      if(state.airView==='cockpit' && !terrain?.available) startCockpitAnimation();
      else stopCockpitAnimation();
      updateMapStyle(); save();showSelection();updateGlobe();paint();
    });
    reset.addEventListener('click',()=>recenter(home()));
    refresh.addEventListener('click',()=>void load());
    range.addEventListener('change',()=>{state.airRadius=+range.value;save();paint();void load();});
    canvas.addEventListener('pointerdown',(event)=>{
      if(event.button!==0)return;
      drag={x:event.clientX,y:event.clientY};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointercancel',()=>{drag=undefined;});
    canvas.addEventListener('pointerup',(event)=>{
      if(!drag)return;
      const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      drag=undefined;
      const bounds=canvas.getBoundingClientRect();
      if(Math.hypot(dx,dy)>6){
        const u=2*degrees()/Math.min(bounds.width,bounds.height);
        recenter({latitude:Math.max(-85,Math.min(85,center.latitude+dy*u)),longitude:wrap(center.longitude-dx*u/longitudeScale())});
      }else{
        const hit=hits.map(p=>({...p,d:Math.hypot(p.px-(event.clientX-bounds.left)*canvas.clientWidth/bounds.width,p.py-(event.clientY-bounds.top)*canvas.clientHeight/bounds.height)})).sort((a,b)=>a.d-b.d)[0];
        if(hit?.d<=12){selected=hit.item.id;list.value=selected;locateGlobe(selected);showSelection();paint();}
      }
    });
    canvas.addEventListener('keydown',(event)=>{
      const delta={ArrowUp:[1,0],ArrowDown:[-1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
      if(!delta)return;
      event.preventDefault();
      recenter({latitude:Math.max(-85,Math.min(85,center.latitude+delta[0]*degrees()/2)),longitude:wrap(center.longitude+delta[1]*degrees()/2/longitudeScale())});
    });
    const observer=new ResizeObserver(paint);
    observer.observe(canvas);
    let animationFrame=0;
    function animateCockpit(){
      animationFrame=0;
      if(!root.isConnected || state.airView!=='cockpit' || document.hidden || root.closest('.widget')?.hidden) return;
      paint();
      animationFrame=requestAnimationFrame(animateCockpit);
    }
    function startCockpitAnimation(){ if(!animationFrame) animationFrame=requestAnimationFrame(animateCockpit); }
    function stopCockpitAnimation(){ if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;} }
    if(state.airView==='cockpit' && !terrain?.available) startCockpitAnimation();
    const timer=setInterval(()=>{
      if(!root.isConnected){clearInterval(timer);observer.disconnect();stopCockpitAnimation();terrain?.dispose();}
      else if(!document.hidden && !root.closest('.widget')?.hidden) {
        if(state.airView==='cockpit') {
          if (terrain?.available) updateGlobe(); else startCockpitAnimation();
        } else if (state.airMapStyle === 'regional') paint(); else updateGlobe();
        if (Date.now() >= retryAt && Date.now() - lastRequestAt >= 15000 && Date.now() - snapshotAt >= 15000) void load();
      }
    },1000);
    void load();
  },
};
