'use strict';

window.AfterglowTouch = {
  controls(canvas, node, button, actions) {
    const toolbar = node('div', 'android-game-touch');
    const keyEvent = (type, key, code) => {
      canvas.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
    };
    for (const [label, key, code] of actions) {
      const control = button(label);
      control.type = 'button';
      let pointer;
      control.addEventListener('pointerdown', event => {
        if (pointer !== undefined) return;
        event.preventDefault();
        pointer = event.pointerId;
        control.setPointerCapture(pointer);
        canvas.focus({ preventScroll: true });
        keyEvent('keydown', key, code);
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        control.addEventListener(name, event => {
          if (pointer !== event.pointerId) return;
          pointer = undefined;
          keyEvent('keyup', key, code);
        });
      }
      control.addEventListener('click', event => {
        if (event.detail !== 0) return;
        canvas.focus({ preventScroll: true });
        keyEvent('keydown', key, code);
        setTimeout(() => keyEvent('keyup', key, code), 130);
      });
      toolbar.append(control);
    }
    return toolbar;
  },
  movement: [['↑', 'ArrowUp', 'ArrowUp'], ['←', 'ArrowLeft', 'ArrowLeft'],
    ['↓', 'ArrowDown', 'ArrowDown'], ['→', 'ArrowRight', 'ArrowRight']],
};
