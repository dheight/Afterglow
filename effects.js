'use strict';

window.AfterglowEffects = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const themes = {
    forest: ['leaves', 'critter', 'branches', 'rockfall'],
    everforest: ['fireflies', 'branches', 'leaves'],
    mountain: ['rockfall', 'grass', 'clouds', 'snow'],
    music: ['spotlights', 'spotlights', 'equalizer', 'mirrorball'],
    cyber: ['matrix', 'gears', 'scanner'],
    cyberpunk: ['glitch', 'scanner', 'gears'],
    nord: ['snow', 'clouds', 'aurora'],
    dracula: ['bats', 'embers', 'mist'],
    aqua: ['bubbles', 'current', 'ripple'],
    desert: ['sand', 'dune', 'rockfall'],
    holiday: ['snow', 'stars', 'garland'],
    spectrum: ['aurora', 'prism', 'stars'],
    'sleep-token': ['mist', 'embers', 'bats'],
    'rise-against': ['fire', 'rockfall', 'prism'],
    slipknot: ['rockfall', 'fire', 'gears', 'glitch'],
    'poison-the-well': ['rockfall', 'fire', 'mist'],
    'alice-in-chains': ['branches', 'mist', 'embers'],
    'nothing-more': ['gears', 'spotlights', 'fire'],
    cky: ['rockfall', 'sand', 'prism'],
    metallica: ['fire', 'gears', 'embers'],
    'iron-maiden': ['embers', 'bats', 'rockfall'],
    korn: ['glitch', 'mist', 'branches'],
    deftones: ['mist', 'prism', 'wind'],
    tool: ['prism', 'gears', 'aurora'],
    gojira: ['waterfall', 'rockfall', 'wind'],
    mastodon: ['rockfall', 'embers', 'branches'],
    'foo-fighters': ['spotlights', 'prism', 'wind'],
    muse: ['spotlights', 'aurora', 'gears'],
    radiohead: ['rain', 'mist', 'prism'],
    nirvana: ['rain', 'branches', 'glitch'],
    soundgarden: ['rain', 'embers', 'branches'],
    'pearl-jam': ['wind', 'rain', 'spotlights'],
    'avatar-fire': ['fire', 'embers', 'rockfall'],
    'avatar-water': ['waterfall', 'bubbles', 'current'],
    'avatar-earth': ['rockfall', 'grass', 'wind'],
    'avatar-air': ['wind', 'clouds', 'aurora'],
  };
  let layer;
  let seismic;
  const lastScene = new Map();
  let maskFrame;
  let lastHover = -Infinity;
  let lastCrossWidget = -Infinity;

  function trackWidgetMask(workspace) {
    if (maskFrame) return;
    let previous;
    function draw() {
      maskFrame = undefined;
      if (!layer?.childElementCount || document.hidden) return;
      const bounds = workspace.getBoundingClientRect();
      const rectangle = (left, top, right, bottom) => `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`;
      const visible = [...workspace.querySelectorAll(
        '.widget:not([hidden]):not(.leaving), .layout-widget-preview[data-widget-id]:not([hidden]):not(.leaving)',
      )].map((widget) => {
        const box = widget.getBoundingClientRect();
        return {
          left: Math.max(0, Math.round(box.left - bounds.left)),
          right: Math.min(bounds.width, Math.round(box.right - bounds.left)),
          top: Math.max(0, Math.round(box.top - bounds.top)),
          bottom: Math.min(bounds.height, Math.round(box.bottom - bounds.top)),
        };
      }).filter(({ left, right, top, bottom }) => right > left && bottom > top);
      const signature = JSON.stringify([bounds.width, bounds.height, visible]);
      maskFrame = setTimeout(draw, 83);
      if (signature === previous) return;
      const edges = [...new Set(visible.flatMap(({ left, right }) => [left, right]))].sort((a, b) => a - b);
      let shape = rectangle(0, 0, bounds.width, bounds.height);
      // Cut disjoint slices so overlapping cards never expose an effect through their overlap.
      for (let index = 1; index < edges.length; index++) {
        const left = edges[index - 1];
        const right = edges[index];
        const column = visible.filter((box) => box.left <= left && box.right >= right).sort((a, b) => a.top - b.top);
        let top;
        let bottom;
        for (const box of column) {
          if (top === undefined || box.top > bottom) {
            if (top !== undefined) shape += rectangle(left, top, right, bottom);
            top = box.top;
            bottom = box.bottom;
          } else bottom = Math.max(bottom, box.bottom);
        }
        if (top !== undefined) shape += rectangle(left, top, right, bottom);
      }
      layer.style.clipPath = `path(evenodd, "${shape}")`;
      previous = signature;
    }
    draw();
  }

  function widgetFrames(workspace) {
    const workspaceBox = workspace.getBoundingClientRect();
    return [...workspace.querySelectorAll('.widget:not([hidden]):not(.leaving), .layout-widget-preview[data-widget-id]')]
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0 && box.right > workspaceBox.left &&
        box.left < workspaceBox.right && box.bottom > workspaceBox.top && box.top < workspaceBox.bottom);
  }

  function edgePoint(box, toward) {
    const center = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    let dx = toward.x - center.x;
    let dy = toward.y - center.y;
    if (Math.abs(dx) + Math.abs(dy) < 1) { dx = 1; dy = 0; }
    const scaleX = Math.abs(dx) ? box.width / 2 / Math.abs(dx) : Infinity;
    const scaleY = Math.abs(dy) ? box.height / 2 / Math.abs(dy) : Infinity;
    const scale = Math.min(scaleX, scaleY);
    return { x: center.x + dx * scale, y: center.y + dy * scale };
  }

  function emitCrossWidget(workspace, context, theme) {
    const now = performance.now();
    if (now - lastCrossWidget < 1500 || layer.childElementCount > 50) return false;
    const widgets = widgetFrames(workspace);
    if (widgets.length < 2) return false;
    const fromPoint = Number.isFinite(context.x) && Number.isFinite(context.y)
      ? { x: context.x, y: context.y } : null;
    const source = widgets.find(({ element, box }) => {
      if (context.frame) return Math.abs(box.left - context.frame.left) < 1 &&
        Math.abs(box.top - context.frame.top) < 1 && Math.abs(box.width - context.frame.width) < 1 &&
        Math.abs(box.height - context.frame.height) < 1;
      return fromPoint && fromPoint.x >= box.left && fromPoint.x <= box.right &&
        fromPoint.y >= box.top && fromPoint.y <= box.bottom;
    });
    if (!source) return false;
    const sourceLayout = source.element.closest('.layout-region')?.dataset.layoutId;
    let destinations = widgets.filter((entry) => entry.element !== source.element);
    if (sourceLayout) {
      const otherLayouts = destinations.filter(({ element }) => {
        const layoutId = element.closest('.layout-region')?.dataset.layoutId;
        return layoutId && layoutId !== sourceLayout;
      });
      if (otherLayouts.length) destinations = otherLayouts;
    }
    const destination = destinations[Math.floor(Math.random() * destinations.length)];
    const sourceCenter = { x: (source.box.left + source.box.right) / 2, y: (source.box.top + source.box.bottom) / 2 };
    const destinationCenter = { x: (destination.box.left + destination.box.right) / 2,
      y: (destination.box.top + destination.box.bottom) / 2 };
    const start = edgePoint(source.box, destinationCenter);
    const finish = edgePoint(destination.box, sourceCenter);
    const workspaceBox = workspace.getBoundingClientRect();
    const dx = finish.x - start.x;
    const dy = finish.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 40) return false;
    const bend = (Math.random() < .5 ? -1 : 1) * Math.min(28, length * .08);
    const middleX = dx * .5 - (dy / length) * bend;
    const middleY = dy * .5 + (dx / length) * bend;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const traveler = document.createElement('i');
    traveler.className = 'theme-effect stream';
    traveler.dataset.scene = 'cross-widget';
    traveler.style.left = (start.x - workspaceBox.left) + 'px';
    traveler.style.top = (start.y - workspaceBox.top) + 'px';
    layer.append(traveler);
    const duration = context.intensity === 'soft' ? 1450 : 1100;
    const animation = traveler.animate([
      { transform: `translate(-50%,-50%) rotate(${angle}deg) scale(.45)`, opacity: 0 },
      { transform: `translate(calc(-50% + ${middleX}px),calc(-50% + ${middleY}px)) rotate(${angle}deg) scale(1)`,
        opacity: .9, offset: .52 },
      { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(${angle}deg) scale(.65)`, opacity: .15 },
    ], { duration, easing: 'ease-in-out', fill: 'both' });
    animation.finished.then(() => traveler.remove(), () => traveler.remove());

    // The widget mask cuts the cards themselves out of the effect layer, so the
    // arrival glints sit just outside the destination edge in the open gutter.
    const arrivalX = finish.x - dx / length * 8 - workspaceBox.left;
    const arrivalY = finish.y - dy / length * 8 - workspaceBox.top;
    for (let index = 0; index < 3 && layer.childElementCount < 55; index++) {
      const spark = document.createElement('i');
      spark.className = 'theme-effect star-dust';
      spark.dataset.scene = 'cross-widget';
      spark.style.left = (arrivalX + (index - 1) * 8) + 'px';
      spark.style.top = arrivalY + (index % 2 ? 5 : -5) + 'px';
      layer.append(spark);
      const glint = spark.animate([
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.1)', opacity: .9, offset: .35 },
        { transform: 'translate(-50%,-50%) scale(.25)', opacity: 0 },
      ], { duration: 520, delay: duration - 280 + index * 35, fill: 'both' });
      glint.finished.then(() => spark.remove(), () => spark.remove());
    }
    lastCrossWidget = now;
    return true;
  }

  function trigger(theme, event, context = {}) {
    if (reduced.matches || context.intensity === 'off' || !context.workspace) return;
    if (event === 'hover') {
      const now = performance.now();
      if (now - lastHover < 160) return;
      lastHover = now;
    }
    if (event === 'select') clear();
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'theme-effects';
      layer.setAttribute('aria-hidden', 'true');
      context.workspace.prepend(layer);
    }
    layer.dataset.intensity = context.intensity || 'full';
    layer.dataset.theme = theme;
    const bounds = context.workspace.getBoundingClientRect();
    const target = context.frame || (Number.isFinite(context.x) && Number.isFinite(context.y)
      ? document.elementFromPoint(context.x, context.y)?.closest('.widget')?.getBoundingClientRect()
      : null);
    const x = (target ? (target.left + target.right) / 2 : context.x ?? bounds.width / 2 + bounds.left) - bounds.left;
    const y = (target ? (target.top + target.bottom) / 2 : context.y ?? bounds.height / 2 + bounds.top) - bounds.top;
    if (theme === 'synthwave') {
      seismic ??= window.createSeismicRipple(layer, context.workspace);
      seismic.emit(!context.frame && Number.isFinite(context.x) ? context.x - bounds.left : x,
        !context.frame && Number.isFinite(context.y) ? context.y - bounds.top : y, context.intensity === 'soft', context.frame ? Math.min(context.frame.width,context.frame.height) * .44 : 0);
      trackWidgetMask(context.workspace);
      return;
    }
    const choices = (themes[theme] || themes.nord).filter(scene => scene !== lastScene.get(theme));
    const scene = choices[Math.floor(Math.random() * choices.length)];
    lastScene.set(theme, scene);
    if (Math.random() < .32 && emitCrossWidget(context.workspace, context, theme)) {
      trackWidgetMask(context.workspace);
      return;
    }
    const rand = (min,max) => min + Math.random() * (max-min);
    const frame = (dx,dy,scale,opacity,turn=0) => ({
      transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(${turn}deg) scale(${scale})`, opacity,
    });
    const span = target ? Math.max(target.width,target.height) / 2 + 25 : 145;
    const high = (target?.height || 180) / 2;
    const side = Math.random() < .5 ? -1 : 1;
    function emit(shape, frames, duration, delay=0, glyph='') {
      if (layer.childElementCount >= 55) {
        const first = [...layer.children].find(child => child.matches('.theme-effect'));
        if (!first) return;
        first.remove();
      }
      const element = document.createElement('i');
      element.className = 'theme-effect ' + shape;
      element.dataset.scene = scene;
      element.style.left = x + 'px';
      element.style.top = y + 'px';
      element.textContent = glyph;
      layer.append(element);
      const animation = element.animate(frames, {duration, delay, fill:'both'});
      animation.finished.then(() => element.remove(), () => element.remove());
    }

    if (scene === 'critter' || scene === 'bats') {
      const bat = scene === 'bats';
      for (let i=0;i<(bat?3:1);i++) {
        const dy = (bat ? -1 : 1) * (high + 24 + i*14);
        const flip = frame(-side*span,dy,side,0);
        emit(bat?'scene-bat':'scene-critter', [flip,frame(-side*span*.65,dy-5,side,.85),
          frame(side*span*.25,dy-16,side,1),frame(side*span*.55,dy,side,.9),frame(side*span,dy+4,side,0)],bat?1300:1050,i*170);
      }
    } else if (scene === 'branches' || scene === 'grass' || scene === 'garland') {
      const dy = scene === 'grass' ? high+20 : -high-23;
      for(let i=0;i<4;i++){
        const dx=(i-1.5)*span*.48;
        emit('scene-'+scene,[frame(dx,dy,.8,0,-9),frame(dx,dy,1,.9,12*side),frame(dx,dy,1,.8,-5*side),frame(dx,dy,1,0,4)],1500,i*65);
      }
    } else if (scene === 'fire') {
      for (let i=0;i<7;i++) {
        const dx=(i-3)*span*.19+rand(-12,12), dy=high+24+rand(0,18);
        emit('scene-fire',[frame(dx,dy,.35,0,-8),frame(dx+side*rand(8,24),dy*.25,1,.96,rand(-24,24)),
          frame(dx+side*rand(18,54),-high*.78,.72,0,rand(-36,36))],rand(780,1240),i*42);
      }
    } else if (scene === 'waterfall') {
      for (let i=0;i<5;i++) {
        const dx=(i-2)*span*.36+rand(-8,8), dy=-high-34-rand(0,26);
        emit('scene-waterfall',[frame(dx,dy,.65,0),frame(dx+rand(-7,7),-high*.28,1,.88),
          frame(dx+rand(-12,12),high+42,1.1,0)],rand(880,1320),i*72);
      }
    } else if (scene === 'wind') {
      for (let i=0;i<5;i++) {
        const dy=(i-2)*Math.max(13,high*.34), dx=-side*(span+35);
        emit('scene-wind',[frame(dx,dy,.65,0,side*8),frame(dx*.25,dy-8,1,.82,side*3),
          frame(-dx,dy+rand(-9,9),1.25,0,-side*8)],rand(900,1450),i*64);
      }
    } else if (scene === 'rain') {
      for (let i=0;i<9;i++) {
        const dx=rand(-span,span), dy=-high-rand(15,55);
        emit('scene-rain',[frame(dx,dy,.6,0,12),frame(dx-10,0,1,.8,12),frame(dx-24,high+35,1,0,12)],rand(800,1250),i*35);
      }
    } else if (scene === 'spotlights' || scene === 'mirrorball') {
      for(let i=0;i<3;i++){
        const dx=(i-1)*span*.57;
        emit('scene-beam',[frame(dx,-high,1,0,-28+i*15),frame(dx,-high,1,.62,24-i*18),frame(dx,-high,1,0,-18+i*18)],1900,i*110);
      }
      if(scene==='mirrorball'){
        emit('scene-mirrorball',[frame(0,-high-24,.65,0),frame(0,-high-24,1,1,35),frame(0,-high-24,.9,0,90)],2100);
        for(let i=0;i<12;i++){
          const angle=i*Math.PI/6;
          emit('scene-reflection',[frame(0,-high-24,.3,0),frame(Math.cos(angle)*span,Math.sin(angle)*span,.85,.85),frame(Math.cos(angle)*span*1.4,Math.sin(angle)*span*1.4,.3,0)],1300,120+i*32);
        }
      }
    } else if (scene === 'matrix') {
      for(let i=0;i<5;i++)emit('scene-code',[frame(side*(span-30+i*13),-high-65,1,0),
        frame(side*(span-30+i*13),-30,1,.9),frame(side*(span-30+i*13),high+92,1,0)],1300+i*100,i*50,
        Array.from({length:7},()=>Math.random()<.5?'0':'1').join('​'));
    } else if (scene === 'gears' || scene === 'scanner' || scene === 'equalizer' || scene === 'glitch') {
      for(let i=0;i<4;i++){
        const dx=(i-1.5)*span*.5, dy=side*(high+23);
        const scale=scene==='equalizer'?rand(.35,1.4):1;
        emit('scene-'+scene,[frame(dx-20,dy,.6,0),frame(dx,dy,scale,.9,scene==='gears'?90:0),
          frame(dx+35,dy,scene==='equalizer'?.35:1,0,scene==='gears'?220:0)],1250,i*85);
      }
    } else if (scene === 'clouds' || scene === 'mist' || scene === 'sand' || scene === 'aurora' || scene === 'current') {
      for(let i=0;i<3;i++){
        const dy=(i-1)*(high+30);
        emit('scene-'+scene,[frame(-side*span,dy,.7,0),frame(0,dy-12,1,.78,side*6),frame(side*span*1.4,dy+12,1.3,0,side*12)],1800+i*250,i*180);
      }
    } else if (scene === 'ripple' || scene === 'dune') {
      for(let i=0;i<3;i++)emit(scene,[frame(0,0,.8,0),frame(0,0,span/19,.7),frame(0,0,span/11,0)],1400,i*160);
    } else {
      const shapes={leaves:'leaf',snow:'flake',fireflies:'spore',embers:'ember',stars:'star',prism:'prism'};
      const shape=shapes[scene] || 'scene-'+scene;
      const rising=['bubbles','embers','fireflies'].includes(scene);
      for(let i=0;i<8;i++){
        const dx=rand(-span,span);
        const start=rising?high+35:-high-34;
        const end=-start+rand(-30,30);
        const drift=rand(-64,64);
        const rock=scene==='rockfall';
        emit(shape,[frame(dx,start,.65,0),frame(dx+drift*.25,start*.55,1,.95,rock?90:35),
          frame(dx+drift,end,rock?.72:.95,0,rock?370:175)],rand(850,1800),i*60,scene==='snow'?'✻':'');
      }
    }
    trackWidgetMask(context.workspace);
  }

  function clear() {
    clearTimeout(maskFrame);
    maskFrame = undefined;
    seismic?.clear();
    layer?.replaceChildren();
  }
  window.addEventListener('blur', clear);
  return { trigger, clear };
})();
