'use strict';

window.createAfterglowCanvas = (workspace, scene, reset, cancelWidgetGesture, onChange = () => {}) => {
  let x = 0;
  let y = 0;
  let scale = 1;
  let drawnScale = scale;
  let leftAlt = false;
  let pan;
  let roomMapChordCanvas;
  let suppressMenuUntil = 0;
  let suppressClick = false;
  const zoomControl = reset.parentElement;
  const zoomPopover = document.getElementById('canvas-zoom-popover');
  const zoomNumber = document.getElementById('canvas-zoom-number');
  const zoomSlider = document.getElementById('canvas-zoom-slider');
  const zoomValue = document.getElementById('canvas-zoom-value');
  const minScale = .015625;
  const maxScale = 64;
  const sliderMax = Number(zoomSlider?.max) || 1000;

  function sliderToScale(value) {
    const amount = Math.max(0, Math.min(sliderMax, Number(value) || 0)) / sliderMax;
    return minScale * Math.pow(maxScale / minScale, amount);
  }

  function scaleToSlider(value) {
    return Math.round(Math.log(Math.max(minScale, Math.min(maxScale, value)) / minScale) /
      Math.log(maxScale / minScale) * sliderMax);
  }

  function syncZoomInputs() {
    const percent = scale * 100;
    const inputValue = Number(percent.toFixed(2));
    if (zoomNumber && document.activeElement !== zoomNumber) zoomNumber.value = String(inputValue);
    if (zoomSlider && document.activeElement !== zoomSlider) zoomSlider.value = String(scaleToSlider(scale));
    if (zoomValue) zoomValue.value = `${+(percent.toPrecision(3))}%`;
    reset.setAttribute('aria-label', `Canvas zoom: ${+(percent.toPrecision(3))} percent`);
  }

  function draw(notify = true, source = 'programmatic') {
    scene.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    if (scale !== drawnScale) {
      drawnScale = scale;
      window.dispatchEvent(new Event('afterglow-canvas-zoom'));
    }
    reset.textContent = `${+(scale * 100).toPrecision(3)}%`;
    syncZoomInputs();
    if (notify) onChange(source);
  }

  function toWorld(clientX, clientY) {
    const bounds = workspace.getBoundingClientRect();
    return { x: (clientX - bounds.left - x) / scale, y: (clientY - bounds.top - y) / scale };
  }

  function getView() {
    return { x, y, scale };
  }

  function setView(view = {}, notify = true) {
    x = Number.isFinite(view.x) ? view.x : 0;
    y = Number.isFinite(view.y) ? view.y : 0;
    scale = Number.isFinite(view.scale) ? Math.max(.015625, Math.min(64, view.scale)) : 1;
    draw(notify);
  }

  function setScaleAtCenter(percent, notify = true) {
    const numeric = Number(percent);
    if (!Number.isFinite(numeric)) return false;
    const nextScale = Math.max(minScale, Math.min(maxScale, numeric / 100));
    const bounds = workspace.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    const world = toWorld(centerX, centerY);
    scale = nextScale;
    x = bounds.width / 2 - world.x * scale;
    y = bounds.height / 2 - world.y * scale;
    draw(notify, 'programmatic');
    return true;
  }

  function resetView() {
    setView({ x: 0, y: 0, scale: 1 });
  }

  function fitBounds(bounds, maximumScale = 64) {
    if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
        !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) || bounds.width <= 0 || bounds.height <= 0) return;
    const availableWidth = Math.max(1, workspace.clientWidth - 48);
    const availableHeight = Math.max(1, workspace.clientHeight - 48);
    scale = Math.max(.015625, Math.min(maximumScale, availableWidth / bounds.width, availableHeight / bounds.height));
    x = (workspace.clientWidth - bounds.width * scale) / 2 - bounds.x * scale;
    y = (workspace.clientHeight - bounds.height * scale) / 2 - bounds.y * scale;
    draw();
  }

  function dispatchShortcut(action, widgetId, layoutId) {
    workspace.dispatchEvent(new CustomEvent('afterglow-canvas-shortcut', { detail: { action, widgetId, layoutId } }));
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'AltLeft') leftAlt = true;
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'AltLeft') leftAlt = false;
  });
  workspace.addEventListener('wheel', (event) => {
    if (document.body.classList.contains('adjusting-opacity')) return;
    if (!leftAlt || !event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    cancelWidgetGesture();
    const world = toWorld(event.clientX, event.clientY);
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    scale = Math.max(.015625, Math.min(64, scale * Math.exp(-delta * .0018)));
    const bounds = workspace.getBoundingClientRect();
    x = event.clientX - bounds.left - world.x * scale;
    y = event.clientY - bounds.top - world.y * scale;
    draw(true, 'gesture');
  }, { capture: true, passive: false });

  const wantsPan = (event) => !event.ctrlKey && ((event.buttons & 4) || (event.buttons & 3) === 3);
  const roomMapAt = (event) => document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.lifx-room-map') ?? null;
  const inWorkspace = (event) => workspace.contains(event.target) ||
    workspace.contains(document.elementFromPoint(event.clientX, event.clientY));
  window.addEventListener('mousedown', (event) => {
    const shortcutHeld = event.ctrlKey || (event.altKey && event.button === 1);
    if (!shortcutHeld || pan || !inWorkspace(event) || ![0, 1, 2].includes(event.button)) return;
    // Prefer the original event path so Ctrl-clicks on titlebar buttons and text
    // still resolve to their containing widget before title peek or pointer routing changes.
    const card = event.composedPath().find((entry) =>
      entry instanceof Element && entry.matches('.widget')
    ) || event.target?.closest?.('.widget') ||
      document.elementFromPoint(event.clientX, event.clientY)?.closest('.widget');
    if (event.button === 1 && event.ctrlKey && card &&
        !event.target?.closest?.('button,input,select,textarea,a,[contenteditable="true"],.widget-tabs,.resize-grip')) return;
    const region = !card && scene.dataset.focus === 'overview'
      ? event.target?.closest?.('.layout-region:not(.active)') : null;
    const action = event.button === 0 ? (card ? 'fit-widget' : region ? 'focus-layout' : '') :
      event.button === 1 ? 'reset-canvas' : 'fit-layout';
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelWidgetGesture();
    suppressClick = event.button === 0;
    suppressMenuUntil = performance.now() + 500;
    dispatchShortcut(action, card?.dataset?.widgetId, region?.dataset?.layoutId);
  }, true);

  workspace.addEventListener('click', (event) => {
    if (!suppressClick || !event.ctrlKey) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.addEventListener('mousedown', (event) => {
    const roomMap = roomMapAt(event);
    if (event.buttons === 1 || event.buttons === 2) roomMapChordCanvas = roomMap;
    if (!inWorkspace(event) || !wantsPan(event)) return;
    if (!pan && (event.buttons & 3) === 3 && roomMap && roomMap === roomMapChordCanvas) {
      // Let the Room Studio map handle a chord that began and remains inside its own canvas.
      event.afterglowRoomMapPan = true;
      return;
    }
    if (pan) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelWidgetGesture();
    pan = { x: event.clientX, y: event.clientY };
    workspace.classList.add('panning');
    suppressMenuUntil = Infinity;
  }, true);
  function endPan() {
    if (!pan) return;
    pan = undefined;
    workspace.classList.remove('panning');
    suppressMenuUntil = performance.now() + 350;
  }
  window.addEventListener('mousemove', (event) => {
    if (!pan) return;
    if (!wantsPan(event)) return endPan();
    x += event.clientX - pan.x;
    y += event.clientY - pan.y;
    pan = { x: event.clientX, y: event.clientY };
    draw(true, 'gesture');
  }, true);
  window.addEventListener('mouseup', (event) => {
    if (event.buttons === 0) roomMapChordCanvas = null;
    if (!wantsPan(event)) endPan();
  }, true);
  window.addEventListener('blur', () => {
    leftAlt = false;
    roomMapChordCanvas = null;
    endPan();
  });
  workspace.addEventListener('contextmenu', (event) => {
    if (performance.now() < suppressMenuUntil || wantsPan(event) || event.ctrlKey) event.preventDefault();
  }, true);
  workspace.addEventListener('auxclick', (event) => {
    if (event.button === 1) event.preventDefault();
  });
  function setZoomPopover(open) {
    if (!zoomPopover) return;
    zoomPopover.hidden = !open;
    reset.setAttribute('aria-expanded', String(open));
    if (open) {
      syncZoomInputs();
      zoomNumber?.focus();
      zoomNumber?.select();
    }
  }
  reset.addEventListener('click', (event) => {
    event.preventDefault();
    setZoomPopover(Boolean(zoomPopover?.hidden));
  });
  reset.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    setZoomPopover(false);
    setScaleAtCenter(100);
  });
  zoomNumber?.addEventListener('input', () => {
    const value = Number(zoomNumber.value);
    if (!Number.isFinite(value)) return;
    if (zoomSlider) zoomSlider.value = String(scaleToSlider(Math.max(minScale, Math.min(maxScale, value / 100))));
    if (zoomValue) zoomValue.value = `${+(value.toPrecision(3))}%`;
    setScaleAtCenter(value);
  });
  zoomNumber?.addEventListener('change', () => {
    const value = Number(zoomNumber.value);
    if (Number.isFinite(value)) {
      const clamped = Math.max(minScale * 100, Math.min(maxScale * 100, value));
      zoomNumber.value = String(Number(clamped.toFixed(2)));
      setScaleAtCenter(clamped);
    }
  });
  zoomSlider?.addEventListener('input', () => {
    const next = sliderToScale(zoomSlider.value) * 100;
    if (zoomNumber) zoomNumber.value = String(Number(next.toFixed(2)));
    if (zoomValue) zoomValue.value = `${+(next.toPrecision(3))}%`;
    setScaleAtCenter(next);
  });
  document.addEventListener('pointerdown', (event) => {
    if (zoomControl?.contains(event.target)) return;
    if (zoomPopover && !zoomPopover.hidden) setZoomPopover(false);
  });
  zoomPopover?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    setZoomPopover(false);
    reset.focus();
  });
  draw(false);
  return {
    toWorld, getView, setView, setScaleAtCenter, fitBounds, resetView,
    get scale() { return scale; },
    get panning() { return Boolean(pan); },
  };
};
