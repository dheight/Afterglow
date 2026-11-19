'use strict';

window.createAfterglowCanvas = (workspace, scene, reset, cancelWidgetGesture, onChange = () => {}) => {
  let x = 0;
  let y = 0;
  let scale = 1;
  let leftAlt = false;
  let pan;
  let suppressMenuUntil = 0;
  let suppressClick = false;

  function draw(notify = true) {
    scene.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    reset.textContent = `${+(scale * 100).toPrecision(3)}%`;
    if (notify) onChange();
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
    draw();
  }, { capture: true, passive: false });

  const wantsPan = (event) => !event.ctrlKey && ((event.buttons & 4) || (event.buttons & 3) === 3);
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
    if (pan || !inWorkspace(event) || !wantsPan(event)) return;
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
    draw();
  }, true);
  window.addEventListener('mouseup', (event) => {
    if (!wantsPan(event)) endPan();
  }, true);
  window.addEventListener('blur', () => {
    leftAlt = false;
    endPan();
  });
  workspace.addEventListener('contextmenu', (event) => {
    if (performance.now() < suppressMenuUntil || wantsPan(event) || event.ctrlKey) event.preventDefault();
  }, true);
  workspace.addEventListener('auxclick', (event) => {
    if (event.button === 1) event.preventDefault();
  });
  reset.addEventListener('click', () => dispatchShortcut('reset-view'));
  draw(false);
  return {
    toWorld, getView, setView, fitBounds, resetView,
    get scale() { return scale; },
    get panning() { return Boolean(pan); },
  };
};
