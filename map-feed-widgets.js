'use strict';

window.AfterglowMapFeeds = (() => {
  const registry = {
    rss: {title:'RSS Reader', icon:'◔', caption:'Gaming, technology and world headlines', width:435, height:385, category:'Live feeds'},
    weathermap: {title:'Weather Map', icon:'◈', caption:'Regional wind, temperature and rain layers', width:485, height:416, category:'Live feeds'},
  };
  const feeds = {ars:'Ars Technica',redditGaming:'Reddit · r/gaming',redditTechnology:'Reddit · r/technology',twiv:'This Week in Videogames · Skill Up',bbc:'BBC World',verge:'The Verge'};
  function render(content, widget, { node, button, api, save, getLayoutWidgets }) {
    const root = node('div','feed-widget');
    const tools = node('div','feed-toolbar');
    const select = node('select');
    const status = node('div','widget-caption');
    status.setAttribute('role','status');
    const data = node('div','feed-data');
    const refresh = button('Refresh');
    tools.append(select,refresh);
    root.append(tools,status,data);
    content.append(root);
    const rss = widget.type === 'rss';
    const state = widget.extra ??= {};
    const options = rss ? feeds : {wind:'Wind',temperature:'Temperature',rain:'Precipitation'};
    for (const [value,label] of Object.entries(options)) {
      const option = node('option','',label);
      option.value = value;
      select.append(option);
    }
    select.setAttribute('aria-label',rss ? 'RSS feed' : 'Weather map layer');
    select.value = Object.hasOwn(options,state.choice) ? state.choice : Object.keys(options)[0];
    let location;
    let request = 0;
    let model;
    let disposeMap;
    select.addEventListener('change', () => {
      state.choice = select.value;
      save();
      if (!rss && model) drawMap(model);
      else void load();
    });
    refresh.addEventListener('click', () => void load());
    const preferredLocation = () => getLayoutWidgets?.().find(w => w.type === 'weather')?.location ||
      {name:'Boardman, OR',latitude:45.8399,longitude:-119.7006};
    async function load() {
      const id = ++request;
      status.textContent = 'Updating…';
      try {
        if (!api?.fetchWidget) throw new Error('Live data requires the desktop app.');
        location = preferredLocation();
        const modelNow = await api.fetchWidget(widget.type,rss ? {id:select.value}
          : {latitude:location.latitude,longitude:location.longitude});
        if (id !== request) return;
        model = modelNow;
        status.textContent = '';
        if (rss) drawFeed(model);
        else drawMap(model);
      } catch (error) { if (id === request) status.textContent = String(error?.message || 'Could not load data.').replace(/^Error invoking remote method .*?: (?:Error: )?/, ''); }
    }
    function drawFeed({xml,base}) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('The source did not return a readable RSS or Atom feed.');
      data.replaceChildren();
      let count = 0;
      for (const item of doc.querySelectorAll('item, entry')) {
        const title = item.querySelector('title')?.textContent.trim();
        if (!title || (select.value === 'twiv' && !/this week in video\s*games/i.test(title))) continue;
        const linkElement = item.querySelector('link');
        const raw = linkElement?.getAttribute('href') || linkElement?.textContent.trim();
        let url;
        try { url = raw && new URL(raw,base); } catch {}
        const row = node('article','feed-row');
        if (url?.protocol === 'https:' && !url.username && !url.password) {
          const link = node('a','feed-link',title);
          link.href = url.href;
          link.addEventListener('click',event => { event.preventDefault(); void api.openLink(url.href).catch(() => { status.textContent = 'Could not open link.'; }); });
          row.append(link);
        } else row.append(node('strong','',title));
        const timestamp = Date.parse(item.querySelector('pubDate,published,updated')?.textContent || '');
        if (Number.isFinite(timestamp)) row.append(node('small','widget-caption',new Date(timestamp).toLocaleString()));
        data.append(row);
        if (++count >= 20) break;
      }
      if (!count) data.append(node('p','widget-caption','No matching articles in the current feed.'));
    }
    function drawMap({center,cells}) {
      disposeMap?.();
      const canvas = node('canvas','weather-map');
      canvas.setAttribute('aria-label','Regional weather around ' + location.name);
      canvas.tabIndex = 0;
      const detail = node('div','widget-caption');
      const legend = node('div','widget-caption','Wind vectors · km/h');
      const legends = {wind:'Cyan to pink · wind speed · km/h',temperature:'Blue to orange · temperature · °F',rain:'Violet intensity · precipitation · mm'};
      legend.textContent = legends[select.value];
      const map = node('div','weather-map-frame');
      const hud = node('div','weather-map-hud');
      hud.append(node('strong','',location.name),legend,detail,node('small','','Open-Meteo · Natural Earth'));
      map.append(canvas,hud);
      data.replaceChildren(map);
      const values = {wind:'wind_speed_10m',temperature:'temperature_2m',rain:'precipitation'};
      const xOffset = (lon) => ((lon - center.lon + 540) % 360) - 180;
      let selected = 12;
      let mapRect;
      const updateDetails = () => {
        const cell = cells[selected] || {};
        const metric = (value, suffix) => Number.isFinite(value) ? Math.round(value * 10) / 10 + suffix : '—';
        detail.textContent = [metric(cell.temperature_2m,'°F'),metric(cell.wind_speed_10m,' km/h'),metric(cell.precipitation,' mm')].join(' · ');
      };
      const paint = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(devicePixelRatio || 1,2);
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr,dpr);
        ctx.fillStyle='#06121e';ctx.fillRect(0,0,w,h);
        const aspect = 55 * Math.cos(center.lat * Math.PI / 180) / 34;
        const mapWidth = Math.min(w, h * aspect);
        const mapHeight = mapWidth / aspect;
        const mapLeft = (w - mapWidth) / 2;
        const mapTop = (h - mapHeight) / 2;
        mapRect = { left: mapLeft, top: mapTop, width: mapWidth, height: mapHeight };
        const x = (lon) => mapLeft + mapWidth * (.5 + xOffset(lon) / 55);
        const y = (lat) => mapTop + mapHeight * (.5 - (lat-center.lat) / 34);
        ctx.strokeStyle='#568caa';ctx.lineWidth=1;
        for (const ring of window.AfterglowQuakeLand || []) {
          let last, split=false;
          ctx.beginPath();
          for (let i=0;i<ring.length;i+=2) {
            const px=x(ring[i]),py=y(ring[i+1]);
            if (last===undefined || Math.abs(last-px)>w*3) { if(last!==undefined) split=true;ctx.moveTo(px,py); }
            else ctx.lineTo(px,py);
            last=px;
          }
          if (!split) { ctx.fillStyle='#223544'; ctx.fill(); }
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
              if (prior===undefined || Math.abs(prior-px)>w*3)ctx.moveTo(px,py);
              else ctx.lineTo(px,py);
              prior=px;
            }
          }
          ctx.stroke();
        };
        boundaries(window.AfterglowBoundaries?.states,'#926d82');
        for (const [index,cell] of cells.entries()) {
          const px=x(cell.lon),py=y(cell.lat),value=cell[values[select.value]];
          if (!Number.isFinite(value)) continue;
          const hue = select.value==='temperature' ? 220-Math.max(0,Math.min(1,(value+15)/120))*210
            : select.value==='rain' ? 275 : 180+Math.min(1,value/55)*135;
          const wash = ctx.createRadialGradient(px,py,0,px,py,Math.max(mapWidth/8,mapHeight/6));
          wash.addColorStop(0,`hsla(${hue},100%,55%,${select.value==='rain' ? Math.min(.85,.08+value*.23) : .48})`);
          wash.addColorStop(1,'transparent');
          ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
          ctx.strokeStyle=index===selected?'#ffe177':`hsl(${hue} 90% 75%)`;
          ctx.beginPath();
          if (select.value==='wind' && Number.isFinite(cell.wind_direction_10m)) {
            const angle=(cell.wind_direction_10m+90)*Math.PI/180;
            const v=Math.max(6,Math.min(15,6+value*.13));
            const ax=px+Math.cos(angle)*v,ay=py+Math.sin(angle)*v;
            ctx.moveTo(px,py);ctx.lineTo(ax,ay);
            ctx.lineTo(ax+Math.cos(angle+2.5)*4,ay+Math.sin(angle+2.5)*4);
            ctx.moveTo(ax,ay);ctx.lineTo(ax+Math.cos(angle-2.5)*4,ay+Math.sin(angle-2.5)*4);
          } else ctx.arc(px,py,index===selected?4:2,0,Math.PI*2);
          ctx.stroke();
        }
        updateDetails();
      };
      canvas.addEventListener('click',event => {
        const box=canvas.getBoundingClientRect();
        const row = Math.max(0, Math.min(4, Math.floor((event.clientY - box.top - mapRect.top) / mapRect.height * 5)));
        const column = Math.max(0, Math.min(4, Math.floor((event.clientX - box.left - mapRect.left) / mapRect.width * 5)));
        selected = (4 - row) * 5 + column;
        paint();
      });
      canvas.addEventListener('keydown',event => {
        const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:5,ArrowDown:-5}[event.key];
        if (!delta) return;
        event.preventDefault(); selected=Math.max(0,Math.min(24,selected+delta));paint();
      });
      const observer=new ResizeObserver(paint);
      observer.observe(canvas);
      disposeMap=() => observer.disconnect();
      paint();
    }
    const updateLocation = () => {
      if (!root.isConnected) window.removeEventListener('afterglow-weather-location', updateLocation);
      else if (!root.closest('.widget')?.hidden) void load();
    };
    if (!rss) window.addEventListener('afterglow-weather-location', updateLocation);
    void load();
    const timer=setInterval(() => {
      if (!root.isConnected) { clearInterval(timer); disposeMap?.(); window.removeEventListener('afterglow-weather-location', updateLocation); }
      else if (!document.hidden && !root.closest('.widget')?.hidden) void load();
    },600000);
  }
  return {registry,render};
})();
