'use strict';

window.AfterglowEffects = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const motifs = {
    nord:       { shape: 'prism', colors: ['#a4d5eb', '#81a1c1'], reach: 68, spin: 90 },
    dracula:    { shape: 'ember', colors: ['#bd93f9', '#ff79c6'], reach: 57, lift: -55, spin: 150 },
    cyberpunk:  { shape: 'glitch', colors: ['#fcee0a', '#ff2c84'], reach: 110, spin: 0 },
    everforest: { shape: 'spore', colors: ['#d3d89a', '#76ad94'], reach: 37, lift: -47 },
    aqua:       { shape: 'ripple', colors: ['#4ee8ee', '#0bb8fd'], wave: true, reach: 5 },
    synthwave:  { shape: 'horizon', colors: ['#ff70d5', '#865dff'], wave: true, reach: 5 },
    forest:     { shape: 'leaf', colors: ['#9bdb73', '#27a879'], reach: 64, lift: 52, spin: 180 },
    mountain:   { shape: 'flake', colors: ['#b5e7ff', '#dbedff'], reach: 49, lift: 66, spin: 125 },
    desert:     { shape: 'dune', colors: ['#ffb567', '#ff784d'], wave: true, reach: 4 },
    cyber:      { shape: 'packet', colors: ['#42ffac', '#407bff'], reach: 92, spin: 0 },
    music:      { shape: 'equalizer', colors: ['#f0a5ff', '#ffd178'], reach: 46, lift: -18 },
    holiday:    { shape: 'star', colors: ['#f5cd7f', '#62dec5', '#ff6d79'], reach: 71, spin: 75 },
  };
  let layer;
  let lastMotion = 0;

  function trigger(theme, event, context = {}) {
    if (reduced.matches) return;
    const motion = event === 'drag' || event === 'resize';
    const now = performance.now();
    if (motion && now - lastMotion < 85) return;
    if (motion) lastMotion = now;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'theme-effects';
      layer.setAttribute('aria-hidden', 'true');
      document.body.append(layer);
    }
    const motif = motifs[theme] || motifs.nord;
    const x = Number.isFinite(context.x) ? context.x : innerWidth / 2;
    const y = Number.isFinite(context.y) ? context.y : innerHeight / 2;
    const count = motif.wave ? (motion ? 1 : 3) : motion ? 2 : event === 'hover' ? 4 : 8;
    for (let index = 0; index < count; index++) {
      if (layer.childElementCount >= 48) layer.firstElementChild.remove();
      const effect = document.createElement('i');
      effect.className = `theme-effect ${motif.shape}`;
      effect.style.left = `${x}px`;
      effect.style.top = `${y}px`;
      effect.style.color = motif.colors[index % motif.colors.length];
      if (motif.shape === 'flake') effect.textContent = '✻';
      layer.append(effect);
      const angle = index * (2 * Math.PI / count) + now / 850;
      const horizontal = (index - (count - 1) / 2) * 16;
      const aligned = ['glitch', 'packet', 'equalizer'].includes(motif.shape);
      const dx = aligned ? horizontal + (motif.shape === 'equalizer' ? 0 : 50) : Math.cos(angle) * motif.reach;
      const dy = aligned ? (motif.lift ?? (index % 2 ? -24 : 24)) : Math.sin(angle) * motif.reach + (motif.lift || 0);
      const start = { transform: 'translate(-50%, -50%) scale(.3)', opacity: .82 };
      const end = motif.wave
        ? { transform: `translate(-50%, -50%) scale(${motif.reach})`, opacity: 0 }
        : { transform: `translate(${dx}px,${dy}px) rotate(${motif.spin || 0}deg) scale(${motif.shape === 'equalizer' ? '1,3' : '.8'})`, opacity: 0 };
      const animation = effect.animate(event === 'close' ? [{ ...end, opacity: .65 }, { ...start, opacity: 0 }] : [start, end], {
        duration: motion ? 420 : 740, delay: index * (motif.wave ? 85 : 16),
        easing: motif.shape === 'glitch' ? 'steps(5, end)' : 'cubic-bezier(.16,.72,.22,1)', fill: 'both',
      });
      animation.finished.then(() => effect.remove(), () => effect.remove());
    }
  }

  window.addEventListener('blur', () => layer?.replaceChildren());
  return { trigger };
})();
