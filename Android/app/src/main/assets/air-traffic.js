'use strict';

window.AfterglowAirTraffic = {
  definition: {title:'Air Traffic', icon:'✦', caption:'Live ADS-B aircraft and regional map', width:530, height:485, category:'Live feeds'},
  render(content, widget, {node, button, api, save, getLayoutWidgets}) {
    const state = widget.extra ??= {};
    const home = () => getLayoutWidgets?.().find(w => w.type === 'weather')?.location ??
      {name:'Boardman, OR', latitude:45.8399, longitude:-119.7006};
    let center = state.airCenter || home();
    let records = [];
    let hits = [];
    let selected;
    let request = 0;
    let retryAt = 0;
    let drag;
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
    toolbar.append(range,reset,refresh);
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
    root.append(toolbar,status,viewport,list);
    content.append(root);
    const ctx = canvas.getContext('2d');
    const wrap = (value) => ((value + 540) % 360) - 180;
    const label = (item) => item.flight || item.registration || item.id.toUpperCase();
    const degrees = () => +range.value / 60;
    const longitudeScale = () => Math.max(.18, Math.cos(center.latitude * Math.PI / 180));
    function paint() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || !ctx) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      ctx.scale(ratio,ratio);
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
        const px=x(item.lon),py=y(item.lat);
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
    function showSelection() {
      const item = records.find(a=>a.id===selected);
      if (!item) { details.textContent='Select an aircraft on the map.'; return; }
      const unit = (value, u) => value===null ? '—' : Math.round(value).toLocaleString()+' '+u;
      details.textContent=[label(item),item.type||'',item.altitude===0?'Ground':unit(item.altitude,'ft'),
        unit(item.speed,'kt'),unit(item.track,'°'),unit(item.distance,'NM')].filter(Boolean).join('  ·  ');
    }
    async function load() {
      const id=++request;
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
        if (!records.some(item=>item.id===selected)) selected=undefined;
        const placeholder=node('option','','Select an aircraft');
        placeholder.value='';
        list.replaceChildren(placeholder,...records.map(item=>{
          const option=node('option','',label(item));option.value=item.id;return option;
        }));
        list.value=selected||'';
        status.textContent=records.length+' tracked · '+(result.provider || 'adsb.lol')+' · '+new Date(result.receivedAt).toLocaleTimeString();
        showSelection();paint();
      } catch(error) {
        if(id===request)status.textContent=(records.length?'Last snapshot retained · ':'')+
          String(error?.message||'Aircraft feed unavailable.').replace(/^Error invoking remote method .*?: (?:Error: )?/,'');
      }
    }
    function recenter(next) {
      center=next;records=[];selected=undefined;list.replaceChildren();
      state.airCenter=center;save();showSelection();paint();void load();
    }
    list.addEventListener('change',()=>{selected=list.value;showSelection();paint();});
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
        if(hit?.d<=12){selected=hit.item.id;list.value=selected;showSelection();paint();}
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
    const timer=setInterval(()=>{
      if(!root.isConnected){clearInterval(timer);observer.disconnect();}
      else if(Date.now() >= retryAt && !document.hidden && !root.closest('.widget')?.hidden)void load();
    },20000);
    void load();
  },
};
