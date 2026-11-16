'use strict';

window.createAfterglowCanvas = (workspace, scene, reset, cancelWidgetGesture) => {
  let x = 0;
  let y = 0;
  let scale = 1;
  let leftAlt = false;
  let pan;
  let suppressMenuUntil = 0;

  function draw() {
    scene.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    workspace.style.setProperty('--grid-x', `${x}px`);
    workspace.style.setProperty('--grid-y', `${y}px`);
    // Keep the grid legible when the view crosses a power of two.
    workspace.style.setProperty('--grid-size', `${32 * scale / 2 ** Math.floor(Math.log2(scale))}px`);
    reset.textContent = `${+(scale * 100).toPrecision(3)}%`;
  }

  function toWorld(clientX, clientY) {
    const bounds = workspace.getBoundingClientRect();
    return { x: (clientX - bounds.left - x) / scale, y: (clientY - bounds.top - y) / scale };
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'AltLeft') leftAlt = true;
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'AltLeft') leftAlt = false;
  });
  workspace.addEventListener('wheel', (event) => {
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

  // Mouse events report each button transition, including chords during pointer capture.
  const wantsPan = (event) => !event.ctrlKey && ((event.buttons & 4) || (event.buttons & 3) === 3);
  const inWorkspace = (event) => workspace.contains(event.target) ||
    workspace.contains(document.elementFromPoint(event.clientX, event.clientY));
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
    if (performance.now() < suppressMenuUntil || wantsPan(event)) event.preventDefault();
  }, true);
  workspace.addEventListener('auxclick', (event) => {
    if (event.button === 1 && !event.ctrlKey) event.preventDefault();
  });
  reset.addEventListener('click', () => {
    x = y = 0;
    scale = 1;
    draw();
  });
  draw();
  return { toWorld, get scale() { return scale; }, get panning() { return Boolean(pan); } };
};
