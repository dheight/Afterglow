'use strict';

window.AfterglowTerrainView = {
  create({ onSelect, onAvailability, worldMonitor = false }) {
    const frame = document.createElement('iframe');
    frame.className = 'terrain-map-frame';
    frame.title = 'Interactive 3D terrain map';
    frame.allowFullscreen = true;
    frame.hidden = true;
    let ready = false, failed = false, state = {}, enabled = false;
    function send() {
      if (ready && frame.contentWindow) frame.contentWindow.postMessage({
        type: 'afterglow-terrain', action: 'state', ...state, active: enabled && !document.hidden,
      }, '*');
    }
    function receive(event) {
      if (event.source !== frame.contentWindow || event.data?.type !== 'afterglow-terrain') return;
      if (event.data.action === 'ready') { ready = true; send(); onAvailability?.(true); }
      if (event.data.action === 'error') { failed = true; enabled = false; frame.hidden = true; onAvailability?.(false, event.data.message); }
      if (event.data.action === 'select') onSelect?.(event.data.key);
    }
    window.addEventListener('message', receive);
    document.addEventListener('visibilitychange', send);
    return {
      frame,
      setState(next) { state = next; send(); },
      select(key) { state.selected = key; send(); },
      enable(value) {
        enabled = !!value && !failed;
        frame.hidden = !enabled;
        if (enabled && !frame.getAttribute('src')) {
          frame.src = worldMonitor ? 'flight-terrain.html?view=world-monitor' : 'flight-terrain.html';
        }
        send();
        return enabled;
      },
      get available() { return !failed; },
      dispose() {
        window.removeEventListener('message', receive);
        document.removeEventListener('visibilitychange', send);
        frame.remove();
      },
    };
  },
};
