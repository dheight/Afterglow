'use strict';

window.AfterglowSpace = {
  definition: { title:'Space', icon:'◉', caption:'ISS, launches and orbital catalog on one globe', width:475, height:450, category:'Live feeds' },
  render(content, widget, { node, button, api, save }) {
    const state = widget.extra ??= {};
    const globe = window.AfterglowQuakeGlobe.create({node,button,mode:'space'});
    const viewport = globe.root.querySelector('.quake-globe-view');
    const overlays = node('div','space-hud');
    const tools = node('div','space-hud-tools');
    const readout = node('div','space-hud-readout');
    const status = node('div','widget-caption');
    status.setAttribute('role','status');
    const layer = {};
    const values = {};
    const pending = new Set();
    const failures = {};
    const labels = {spaceIss:'ISS',spaceLaunches:'Launches',spaceCatalog:'Catalog'};
    let launchIndex = 0;
    for (const [type,label] of Object.entries(labels)) {
      const toggle=button(label);
      layer[type]=state.spaceLayers?.[type] ?? type==='spaceIss';
      toggle.setAttribute('aria-pressed', String(layer[type]));
      toggle.addEventListener('click',()=>{
        layer[type]=!layer[type];
        toggle.setAttribute('aria-pressed', String(layer[type]));
        state.spaceLayers={...layer};
        save();
        draw();
        if(layer[type])void load(type);
      });
      tools.append(toggle);
    }
    const pick=node('select');
    pick.setAttribute('aria-label','Catalog object');
    for (const [key,label] of [['hubble','Hubble'],['tiangong','Tiangong']]) {
      const option=node('option','',label);option.value=key;pick.append(option);
    }
    pick.value=state.satellite==='tiangong'?'tiangong':'hubble';
    pick.addEventListener('change',()=>{state.satellite=pick.value;delete values.spaceCatalog;save();draw();void load('spaceCatalog');});
    overlays.append(tools,status,readout);
    viewport.append(overlays);
    content.append(globe.root);
    const metric=(value,unit)=>Number.isFinite(value)?Math.round(value).toLocaleString()+' '+unit:'—';
    function draw() {
      const selectedLaunch=values.spaceLaunches?.[launchIndex];
      const markers=[];
      if(layer.spaceIss && values.spaceIss) markers.push({...values.spaceIss,key:'iss',title:'International Space Station'});
      if(layer.spaceLaunches && selectedLaunch && Number.isFinite(selectedLaunch.lat) && Number.isFinite(selectedLaunch.lon)) {
        markers.push({...selectedLaunch,key:'launch',title:selectedLaunch.name});
      }
      globe.setEvents(markers);
      readout.replaceChildren();
      if(layer.spaceIss && values.spaceIss) {
        const iss=values.spaceIss;
        readout.append(node('div','', 'ISS · '+metric(iss.altitude,'km')+' · '+metric(iss.velocity,'km/h')));
      }
      if(layer.spaceLaunches && selectedLaunch) {
        const date=Number.isFinite(Date.parse(selectedLaunch.net))?new Date(selectedLaunch.net).toLocaleString():'Time TBD';
        const next=button('Next launch');
        next.addEventListener('click',()=>{launchIndex=(launchIndex+1)%values.spaceLaunches.length;draw();const marker=markerFor('launch');if(marker)globe.locate(marker);});
        readout.append(node('div','',selectedLaunch.name+' · '+date),next);
        if(selectedLaunch.url) {
          const stream=button('Stream');
          stream.addEventListener('click',()=>void api.openLink(selectedLaunch.url).catch(()=>{status.textContent='Could not open stream.';}));
          readout.append(stream);
        }
      } else if(layer.spaceLaunches && values.spaceLaunches) readout.append(node('div','','No upcoming launches returned.'));
      if(layer.spaceCatalog) {
        readout.append(pick);
        const object=values.spaceCatalog;
        if(object)readout.append(node('div','',object.name+' · NORAD '+object.id+' · '+metric(object.period,'min')+' orbit'));
      }
      status.textContent=Object.keys(labels).filter(key=>layer[key]&&failures[key]).map(key=>labels[key]+': '+failures[key]).join(' · ');
      currentMarkers=markers;
    }
    let currentMarkers=[];
    const markerFor=(key)=>currentMarkers.find(marker=>marker.key===key);
    async function load(type) {
      if(pending.has(type))return;
      const object=pick.value;
      pending.add(type);
      try {
        if(!api?.fetchWidget)throw new Error('Desktop data service unavailable.');
        const payload=await api.fetchWidget(type,type==='spaceCatalog'?{object}:undefined);
        if(type==='spaceCatalog'&&pick.value!==object)return;
        values[type]=payload;
        delete failures[type];
        if(type==='spaceLaunches')launchIndex=Math.min(launchIndex,Math.max(0,payload.length-1));
        draw();
        if(type==='spaceIss'&&layer.spaceIss){const marker=markerFor('iss');if(marker)globe.locate(marker);}
        if(type==='spaceLaunches'&&!layer.spaceIss&&layer.spaceLaunches){const marker=markerFor('launch');if(marker)globe.locate(marker);}
      }catch(error){failures[type]=String(error?.message||'Feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/,'');draw();}
      finally {
        pending.delete(type);
        if(type==='spaceCatalog'&&layer[type]&&pick.value!==object)void load(type);
      }
    }
    draw();
    for(const type of Object.keys(layer))if(layer[type])void load(type);
    let tick=0;
    const timer=setInterval(()=>{
      if(!globe.root.isConnected){clearInterval(timer);return;}
      if(document.hidden||globe.root.closest('.widget')?.hidden)return;
      tick++;
      if(layer.spaceIss)void load('spaceIss');
      if(layer.spaceLaunches&&tick%24===0)void load('spaceLaunches');
    },25000);
  },
};
