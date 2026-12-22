'use strict';

window.AfterglowDashboardTouch = (() => {
  const workspace = document.getElementById('workspace');
  const scene = document.getElementById('canvas-scene');
  const zoomIn = document.getElementById('dashboard-zoom-in');
  const zoomOut = document.getElementById('dashboard-zoom-out');
  const reset = document.getElementById('dashboard-zoom-reset');
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let scale = 1;
  let pinch;

  function zoom(next, point) {
    const bounds = workspace.getBoundingClientRect();
    const { x, y } = point ?? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    const before = scene.getBoundingClientRect();
    const localX = (x - before.left) / scale;
    const localY = (y - before.top) / scale;
    scale = clamp(next, .5, 2);
    scene.style.zoom = scale;
    const after = scene.getBoundingClientRect();
    workspace.scrollLeft += after.left + localX * scale - x;
    workspace.scrollTop += after.top + localY * scale - y;
    reset.textContent = Math.round(scale * 100) + '%';
    zoomIn.disabled = scale >= 2;
    zoomOut.disabled = scale <= .5;
  }

  new ResizeObserver(() => {
    scene.style.setProperty('--dashboard-width', Math.min(1200, workspace.clientWidth) + 'px');
  }).observe(workspace);
  zoomIn.addEventListener('click', () => zoom(Math.round((scale + .125) * 1000) / 1000));
  zoomOut.addEventListener('click', () => zoom(Math.round((scale - .125) * 1000) / 1000));
  reset.addEventListener('click', () => zoom(1));

  function pinchPoint(touches) {
    const [a, b] = touches;
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
  }
  workspace.addEventListener('touchstart', event => {
    if (event.touches.length !== 2) { pinch = undefined; return; }
    event.preventDefault();
    pinch = pinchPoint(event.touches);
  }, { passive: false });
  workspace.addEventListener('touchmove', event => {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    const next = pinchPoint(event.touches);
    if (pinch.distance > 0) zoom(scale * next.distance / pinch.distance, pinch);
    workspace.scrollLeft += pinch.x - next.x;
    workspace.scrollTop += pinch.y - next.y;
    pinch = next;
  }, { passive: false });
  for (const name of ['touchend', 'touchcancel']) workspace.addEventListener(name, () => { pinch = undefined; });

  function applySize(card, size) {
    card.style.setProperty('--dashboard-card-width', size ? size.width + '%' : '100%');
    if (size) card.style.setProperty('--dashboard-card-height', size.height + 'px');
    else card.style.removeProperty('--dashboard-card-height');
    card.toggleAttribute('data-dashboard-sized', Boolean(size));
  }

  function resizeHandle(card, widget, handle, save) {
    let drag;
    const set = size => {
      widget.extra ??= {};
      if (size) widget.extra.dashboardSize = size;
      else delete widget.extra.dashboardSize;
      applySize(card, size);
      save();
    };
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const bounds = card.getBoundingClientRect();
      const previous = widget.extra?.dashboardSize;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width,
        height: bounds.height / scale, column: bounds.width / ((previous?.width ?? 100) / 100), scale, previous };
    });
    handle.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const width = (drag.width + event.clientX - drag.x) / drag.column * 100;
      drag.next = { width: Math.round(clamp(width, 65, 100)),
        height: Math.round(clamp(drag.height + (event.clientY - drag.y) / drag.scale, 140, 1200)) };
      applySize(card, drag.next);
    });
    function finish(event, commit) {
      if (drag?.id !== event.pointerId) return;
      const { next, previous } = drag;
      drag = undefined;
      if (commit && next) set(next);
      else applySize(card, previous);
    }
    handle.addEventListener('pointerup', event => finish(event, true));
    for (const name of ['pointercancel', 'lostpointercapture']) handle.addEventListener(name, event => finish(event, false));
    handle.addEventListener('click', event => {
      if (event.detail === 0) set(undefined);
    });
  }
  return { applySize, resizeHandle };
})();
