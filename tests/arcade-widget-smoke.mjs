import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const card = '[data-widget-type="prototype-arcade"]';
const status = `document.querySelector('${card} .prototype-arcade-status').textContent`;
const picker = `${card} select`;
const hud = `${card} .prototype-arcade-hud`;
const hardware = process.env.ARCADE_HARDWARE === '1';
const mock = `
  globalThis.overlayAPI = { getHotkey: async () => "Shift+Tab" };
  globalThis.raceFrames = [];
  globalThis.raceRenderTimes = [];
  globalThis.racePixels = null;
  globalThis.raceBackend = '';
  globalThis.raceSamples = 0;
  globalThis.raceGLError = 0;
  globalThis.worldUploads = 0;
  globalThis.cubeFaces = 0;
  globalThis.particleDraws = 0;
  globalThis.themeSamples = null;
  globalThis.survivalPanels = new Set();
  globalThis.extractionSummaries = new Set();
  globalThis.racePanels = new Set();
  globalThis.arcadePad = null;
  Object.defineProperty(navigator, 'getGamepads', { value: () => arcadePad ? [arcadePad] : [] });
  globalThis.useArcadePad = (buttons, axes = [0, 0, 0, 0]) => {
    arcadePad = { connected: true, mapping: 'standard', axes,
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), value: Number(buttons.includes(i)) })) };
  };
  globalThis.practiceSeen = false;
  globalThis.parkourCueSeen = false;
  globalThis.parkourMapSeen = false;
  globalThis.finishParkour = false;
  globalThis.parkourReplayLoaded = false;
  globalThis.finishDrill = false;
  globalThis.drillReplayLoaded = false;
  globalThis.drillCleanGhostPreserved = false;
  globalThis.parkourMouseMoved = false;
  globalThis.survivalMouseMoved = false;
  globalThis.survivalObserved = false;
  globalThis.courierExtras = new Set();
  globalThis.parkourCrouched = false;
  globalThis.parkourClickCrouched = false;
  globalThis.parkourRightClickTuck = false;
  globalThis.checkParkourClick = false;
  globalThis.finishCupRound = false;
  globalThis.finishSurvivalAt = 0;
  Object.defineProperty(globalThis, 'AfterglowRaceRenderer', { configurable: true, set(renderer) {
    Object.defineProperty(globalThis, 'AfterglowRaceRenderer', { value: renderer, writable: true, configurable: true });
    const create = renderer.create;
    renderer.create = canvas => {
      const graphics = create(canvas);
      if (!graphics) return graphics;
      const draw = graphics.draw;
      graphics.draw = (...args) => {
        const start = performance.now();
        draw(...args);
        raceRenderTimes.push(performance.now() - start);
      };
      return graphics;
    };
  }});
  Object.defineProperty(globalThis, 'AfterglowArcade', { configurable: true, set(core) {
    Object.defineProperty(globalThis, 'AfterglowArcade', { value: core, writable: true, configurable: true });
    const drive = core.step;
    core.step = (run, ...input) => {
      if (run.state.cup && finishCupRound) {
        finishCupRound = false;
        const { route, car } = run.state;
        const grid = route.samples[0];
        Object.assign(car, { x: grid.x, y: grid.y, z: grid.z, yaw: grid.yaw, s: route.length * route.laps });
        run.state.time = run.state.startDelay + 21;
      }
      if (run.mode.survivalInput && finishSurvivalAt && input[1].includes('interact')) {
        const { route, car, bag } = run.state;
        Object.assign(car, route.byId.ferry);
        bag.fuel = 1;
        run.state.time = finishSurvivalAt;
        finishSurvivalAt = 0;
      }
      if (run.mode.survivalInput && input[2]?.lookX) survivalMouseMoved = true;
      if (run.mode.survivalInput && input[0].has('observe')) survivalObserved = true;
      if (run.mode.parkourInput) {
        if (input[2]?.lookX) parkourMouseMoved = true;
        if (input[0].has('skill')) parkourCrouched = true;
        if (checkParkourClick && input[0].has('skill') && input[1].includes('skill')) parkourClickCrouched = true;
        if (input[0].has('tuck') && input[1].includes('tuck')) parkourRightClickTuck = true;
        if (run.state.ghost?.length >= 2 && run.state.bestDelivery > 0) parkourReplayLoaded = true;
        if (run.state.drill && run.state.ghost?.length >= 2 && run.state.drillBest > 0) drillReplayLoaded = true;
        if (run.state.drill && run.state.ghost?.length >= 2 && run.state.drillGhostTime > run.state.drillBest) {
          drillCleanGhostPreserved = true;
        }
        if (finishDrill && run.state.drill && run.state.trail.length >= 2) {
          const target = run.state.route.stations[run.state.practiceTarget];
          Object.assign(run.state.car, target, { z: target.z + .1, grounded: true });
          if (finishDrill === 'restore') {
            run.state.restores = 1;
            run.state.time = run.state.drillBest / 2;
          }
          finishDrill = false;
        }
        if (finishParkour) {
          Object.assign(run.state.car, run.state.route.finish, { grounded: true });
          finishParkour = false;
        }
      }
      return drive(run, ...input);
    };
  }});
  const fillText = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function(value, ...args) {
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        typeof value === 'string' && /^(Pack ·|Region map)/.test(value)) survivalPanels.add(value.split(' ·')[0]);
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        typeof value === 'string' && value.includes(' · Extractions ')) extractionSummaries.add(value);
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        typeof value === 'string' && value.includes('PRACTICE')) practiceSeen = true;
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        value === 'Space · Vault the service barrier') parkourCueSeen = true;
    if (this.canvas.classList.contains('prototype-arcade-hud') && value === 'Route · M') parkourMapSeen = true;
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        ['Checkpoint splits · H', 'Sound on', 'Sound off'].includes(value)) courierExtras.add(value);
    if (this.canvas.classList.contains('prototype-arcade-hud') &&
        ['Standings', 'Gate card', 'Regatta standings'].includes(value)) racePanels.add(value);
    return fillText.call(this, value, ...args);
  };
  const counted = new WeakSet();
  const texImage = WebGL2RenderingContext.prototype.texImage2D;
  WebGL2RenderingContext.prototype.texImage2D = function(target, ...args) {
    if (target >= this.TEXTURE_CUBE_MAP_POSITIVE_X && target <= this.TEXTURE_CUBE_MAP_NEGATIVE_Z &&
        this.canvas.classList.contains('prototype-arcade-world')) cubeFaces++;
    return texImage.call(this, target, ...args);
  };
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function(mask) {
    if (mask & this.COLOR_BUFFER_BIT) counted.delete(this);
    return clear.call(this, mask);
  };
  globalThis.sampleTheme = false;
  const upload = WebGL2RenderingContext.prototype.bufferData;
  WebGL2RenderingContext.prototype.bufferData = function(target, data, usage) {
    if (this.canvas.classList.contains('prototype-arcade-world') && usage === this.STATIC_DRAW && data.byteLength > 60000) worldUploads++;
    return upload.apply(this, arguments);
  };
  const draw = WebGL2RenderingContext.prototype.drawArrays;
  WebGL2RenderingContext.prototype.drawArrays = function(...params) {
    draw.apply(this, params);
    if (!this.canvas.classList.contains('prototype-arcade-world') || params[0] !== this.TRIANGLE_STRIP) return;
    if (counted.has(this)) { particleDraws++; return; }
    counted.add(this);
    raceFrames.push(performance.now());
    if (sampleTheme && !themeSamples) {
      themeSamples = [.18, .32, .49, .68, .83].map(height => {
        const row = new Uint8Array(this.canvas.width * 4);
        this.readPixels(0, Math.floor(this.canvas.height * height), this.canvas.width, 1,
          this.RGBA, this.UNSIGNED_BYTE, row);
        return [...row];
      });
    }
    if (!racePixels) {
      const debug = this.getExtension('WEBGL_debug_renderer_info');
      raceBackend = debug ? this.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'WebGL';
      raceSamples = this.getParameter(this.SAMPLES);
      const pixel = new Uint8Array(4);
      this.readPixels(Math.floor(this.canvas.width / 2), Math.floor(this.canvas.height * .8),
        1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
      raceGLError = this.getError();
      racePixels = [...pixel];
    }
  };
`;

await withBrowser(root, mock, async ({ evaluate, waitFor, click, errors, command }) => {
  await waitFor('document.readyState === "complete"');
  await click('#layout-tabs button[aria-selected="true"]');
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  await click('#widget-add');
  await evaluate(`(() => {
    const search = document.querySelector('#widget-search');
    search.value = 'Prototype Arcade';
    search.dispatchEvent(new Event('input'));
  })()`);
  await click('[data-add-widget="prototype-arcade"]');
  await waitFor(`!!document.querySelector('${picker}') && racePixels !== null`);
  assert.deepEqual(await evaluate(`[...document.querySelector('${picker}').options].map(o => o.value)`),
    ['cinder-span', 'lantern-pass', 'tidewire', 'long-watch', 'glassline-courier']);
  assert.equal(await evaluate('racePixels[3]'), 255);
  assert.ok(await evaluate('racePixels.slice(0, 3).some(Boolean)'));
  assert.equal(await evaluate('raceGLError'), 0);
  assert.ok(await evaluate('cubeFaces >= 6'), 'Cinder Span must upload six skybox faces');
  const samples = await evaluate('raceSamples');
  console.log(await evaluate('raceBackend') + ' · MSAA samples ' + samples);
  if (hardware) assert.ok(samples >= 2, 'hardware WebGL should multisample polygon edges');
  if (process.env.ARCADE_SCREENSHOT) {
    const { data } = await command('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.ARCADE_SCREENSHOT, Buffer.from(data, 'base64'));
  }

  const beforeTheme = await evaluate('racePixels');
  await evaluate(`racePixels = null; document.querySelector('#theme-options [data-theme="synthwave"]').click()`);
  await waitFor('racePixels !== null');
  assert.notDeepEqual(await evaluate('racePixels'), beforeTheme);
  await evaluate('sampleTheme = true; themeSamples = null');
  await evaluate(`document.querySelector('#theme-options [data-theme="aqua"]').click()`);
  await waitFor('themeSamples !== null');
  const aqua = await evaluate('themeSamples');
  const uploads = await evaluate('worldUploads');
  await evaluate(`themeSamples = null; document.querySelector('#theme-options [data-theme="synthwave"]').click()`);
  await waitFor('themeSamples !== null');
  assert.notDeepEqual(await evaluate('themeSamples[1]'), aqua[1], 'world colors must follow the theme');
  assert.equal(await evaluate('worldUploads'), uploads, 'a theme change must reuse the baked scene');
  await evaluate('sampleTheme = false');
  const rules = `${card} .prototype-arcade-rule`;
  assert.deepEqual(await evaluate(`[...document.querySelector('${rules}').options].map(o => o.value)`),
    ['standard', 'expert', 'practice', 'reverse', 'trial', 'sprint', 'endurance', 'cup']);
  const chooseRule = value => evaluate(`(() => {
    const selector = document.querySelector('${rules}');
    selector.value = '${value}';
    selector.dispatchEvent(new Event('change'));
  })()`);
  await chooseRule('practice');
  await waitFor('practiceSeen');
  await chooseRule('cup');
  for (let round = 0; round < 3; round++) {
    await evaluate(`(() => {
      finishCupRound = true;
      const canvas = document.querySelector('${hud}');
      canvas.focus();
      canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
      canvas.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    })()`);
    await waitFor(`${status}.includes(${JSON.stringify(round === 2 ? 'Cup complete' : '+12 pts')})`);
  }
  await chooseRule('standard');
  await chooseRule('cup');
  assert.match(await evaluate(status), /Cup complete · 36 pts/);
  await chooseRule('standard');

  await evaluate(`document.querySelector('${hud}').focus(); useArcadePad([9])`);
  await waitFor(`${status} === 'Playing'`);
  await evaluate('useArcadePad([11]); raceFrames.length = 0');
  await waitFor('racePanels.has("Standings") && raceFrames.length >= 3');
  await evaluate('useArcadePad([9])');
  await waitFor(`${status} === 'Paused'`);
  await evaluate('useArcadePad([])');
  await evaluate('new Promise(resolve => setTimeout(resolve, 140))');
  await evaluate('useArcadePad([9])');
  await waitFor(`${status} === 'Playing'`);
  await evaluate(`arcadePad = null; document.querySelector('${hud}').dispatchEvent(
    new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))`);
  assert.equal(await evaluate(status), 'Paused');

  const ids = await evaluate(`[...document.querySelector('${picker}').options].slice(2).map(o => o.value)`);
  for (const id of ids) {
    const beforeCube = id === 'tidewire' ? await evaluate('cubeFaces') : 0;
    await evaluate(`(() => {
      raceFrames.length = 0;
      const picker = document.querySelector('${picker}');
      picker.value = '${id}';
      picker.dispatchEvent(new Event('change'));
      if ('${id}' === 'tidewire') {
        const rulePicker = document.querySelector('${rules}');
        rulePicker.value = 'regatta';
        rulePicker.dispatchEvent(new Event('change'));
      }
      const canvas = document.querySelector('${hud}');
      canvas.focus();
      canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
      canvas.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    })()`);
    await waitFor(`${status} === 'Playing' && raceFrames.length >= 4`).catch(error => {
      throw new Error(id + ' did not render. ' + errors.join('\n'), { cause: error });
    });
    if (id === 'tidewire') {
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        for (const code of ['ArrowUp', 'KeyH']) canvas.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      })()`);
      assert.deepEqual(await evaluate(`[...document.querySelector('${rules}').options].map(o => o.value)`),
        ['standard', 'rough', 'practice', 'reverse', 'marathon', 'precision', 'regatta', 'cup']);
      assert.ok(await evaluate('cubeFaces >= ' + (beforeCube + 6)), 'Tidewire must use its own skybox');
      await evaluate('particleDraws = 0');
      await waitFor('particleDraws >= 4', 12000);
      await waitFor(`racePanels.has('Regatta standings')`);
      if (process.env.ARCADE_TIDE_SCREENSHOT) {
        const { data } = await command('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.ARCADE_TIDE_SCREENSHOT, Buffer.from(data, 'base64'));
      }
    }
    if (id === 'long-watch') {
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        canvas.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 0, movementX: 7 }));
        canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: 2, buttons: 2 }));
        useArcadePad([8, 15], [0, -.65, 0, 0]);
        for (const code of ['KeyL', 'KeyJ']) canvas.dispatchEvent(
          new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
      })()`);
      await waitFor('survivalMouseMoved && survivalObserved');
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new PointerEvent('pointerup', { pointerType: 'mouse', button: 2, buttons: 0 }))`);
      await waitFor('survivalPanels.has("Pack") && survivalPanels.has("Region map")');
      if (process.env.ARCADE_SURVIVAL_SCREENSHOT) {
        const { data } = await command('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.ARCADE_SURVIVAL_SCREENSHOT, Buffer.from(data, 'base64'));
      }
    }
    if (id === 'glassline-courier') {
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        for (const code of ['KeyW', 'ShiftLeft', 'KeyM']) canvas.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      })()`);
      await waitFor('parkourCueSeen && parkourMapSeen');
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        canvas.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 0, movementX: 7 }));
        canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', bubbles: true }));
      })()`);
      await waitFor('parkourMouseMoved && parkourCrouched');
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        canvas.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', bubbles: true }));
        checkParkourClick = true;
        canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: 0, buttons: 1 }));
      })()`);
      await waitFor('parkourClickCrouched');
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new PointerEvent('pointerup', { pointerType: 'mouse', button: 0, buttons: 0 }))`);
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new PointerEvent('pointerdown', { pointerType: 'mouse', button: 2, buttons: 2 }))`);
      await waitFor('parkourRightClickTuck');
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new PointerEvent('pointerup', { pointerType: 'mouse', button: 2, buttons: 0 }))`);
    }
    if (['tidewire', 'long-watch', 'glassline-courier'].includes(id)) {
      await waitFor('raceFrames.length >= ' + (['tidewire', 'long-watch'].includes(id) ? 162 : 71), 12500);
      const timing = await evaluate(`({
        fps: 70000 / (raceFrames.at(-1) - raceFrames.at(-71)),
        width: document.querySelector('.prototype-arcade-world').width,
        cpuP95: raceRenderTimes.slice(-70).sort((a, b) => a - b).at(66)
      })`);
      console.log(id + ' rendered ' + timing.fps.toFixed(1) + ' FPS at ' + timing.width + ' px, render submission p95 ' +
        timing.cpuP95.toFixed(1) + ' ms');
    }
    if (id === 'glassline-courier') {
      await evaluate('finishParkour = true');
      await waitFor(`${status}.startsWith('Delivered')`);
      await click(`${card} .prototype-arcade-bar button:first-of-type`);
      await waitFor('parkourReplayLoaded');
      await chooseRule('practice-finish');
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyT', bubbles: true }))`);
      await waitFor(`${status} === 'Playing'`);
      await evaluate('finishParkour = true');
      await waitFor(`${status}.startsWith('Practice complete')`);
      await chooseRule('standard');
      await click(`${card} .prototype-arcade-bar button:first-of-type`);
    }
    await evaluate(`document.querySelector('${hud}').dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))`);
    if (id === 'long-watch') await evaluate('arcadePad = null');
    assert.equal(await evaluate(status), 'Paused');
    if (id === 'tidewire') {
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }))`);
      await waitFor(`${status} === 'Playing'`);
      await evaluate(`(() => {
        const canvas = document.querySelector('${hud}');
        canvas.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
        canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
      })()`);
      assert.equal(await evaluate(status), 'Paused');
    }
  }

  for (const game of ['cinder-span', 'lantern-pass']) {
    await evaluate(`(() => {
      const picker = document.querySelector('${picker}');
      picker.value = '${game}';
      picker.dispatchEvent(new Event('change'));
    })()`);
    if (game === 'lantern-pass') {
      await click(`${card} .prototype-arcade-bar button:nth-of-type(3)`);
      assert.equal(await evaluate(status), 'Ready · Course 43');
    } else {
      await click(`${card} .prototype-arcade-bar button:nth-of-type(3)`);
      assert.equal(await evaluate(status), 'Ready · Glass Meridian');
    }
    const dashboard = `(() => {
      const canvas = document.querySelector('${hud}');
      return canvas.getContext('2d').getImageData(
        Math.round(canvas.width * .12), Math.round(canvas.height * .96), 1, 1).data[3];
    })()`;
    assert.equal(await evaluate(dashboard), 0);
    await evaluate(`document.querySelector('${card} .prototype-arcade-bar button:first-of-type').click()`);
    await waitFor(`${status} === 'Playing'`);
    const key = code => `document.querySelector('${hud}').dispatchEvent(
      new KeyboardEvent('keydown', { code: '${code}', bubbles: true }))`;
    await evaluate(key('ArrowUp'));
    await evaluate(key('KeyC'));
    await evaluate(key(game === 'cinder-span' ? 'ShiftLeft' : 'KeyF'));
    await waitFor(`${dashboard} > 240`);
    if (game === 'cinder-span') {
      await evaluate(`document.querySelector('${hud}').dispatchEvent(
        new KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true }))`);
    }
    await evaluate('raceFrames.length = 0');
    await waitFor('raceFrames.length >= 155', 12500);
    const timings = await evaluate(`(() => {
      const recent = raceFrames.slice(-90);
      const gaps = recent.slice(1).map((now, i) => now - recent[i]).sort((a, b) => a - b);
      return { fps: (recent.length - 1) * 1000 / (recent.at(-1) - recent[0]),
        p95: gaps[Math.floor(gaps.length * .95)], width: document.querySelector('.prototype-arcade-world').width,
        cpuP95: raceRenderTimes.slice(-90).sort((a, b) => a - b).at(85) };
    })()`);
    console.log(game + ' rendered ' + timings.fps.toFixed(1) + ' FPS at ' + timings.width +
      ' px, p95 interval ' + timings.p95.toFixed(1) + ' ms, render submission p95 ' + timings.cpuP95.toFixed(1) + ' ms');
    await evaluate(key('Escape'));
    assert.equal(await evaluate(status), 'Paused');
    await click(`${card} .prototype-arcade-bar button:nth-of-type(2)`);
    await waitFor(`${status} === 'Playing' && ${dashboard} === 0`);
    await evaluate(key('Escape'));
  }
  await evaluate(`(() => {
    const picker = document.querySelector('${picker}');
    picker.value = 'long-watch';
    picker.dispatchEvent(new Event('change'));
  })()`);
  for (const time of [26, 31]) {
    await click(`${card} .prototype-arcade-bar button:first-of-type`);
    await waitFor(`${status} === 'Playing'`);
    await evaluate(`(() => {
      finishSurvivalAt = ${time};
      const canvas = document.querySelector('${hud}');
      canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }));
      canvas.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', bubbles: true }));
    })()`);
    await waitFor(`${status} === 'Extracted · Ferry Landing'`);
  }
  const extractions = await evaluate('[...extractionSummaries]');
  assert.match(extractions.at(-2), /26\.02 s · New record · Extractions 1/);
  assert.match(extractions.at(-1), /31\.02 s · Best 26\.02 s · Extractions 2/);
  await click(`${card} .prototype-arcade-bar button:nth-of-type(3)`);
  await waitFor(`${status} === 'Ready · Expedition 43'`);
  await chooseRule('medic');
  assert.equal(await evaluate(`document.querySelector('${rules}').selectedOptions[0].textContent`), 'Medic kit');
  await evaluate(`(() => {
    // Headless Edge does not provide a native cursor to lock.
    let locked = null;
    Object.defineProperty(document, 'pointerLockElement', { get: () => locked });
    const setLock = element => {
      locked = element;
      queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
    };
    document.exitPointerLock = () => setLock(null);
    document.querySelector('${hud}').requestPointerLock = function () {
      setLock(this);
      return Promise.resolve();
    };
    const picker = document.querySelector('${picker}');
    picker.value = 'glassline-courier';
    picker.dispatchEvent(new Event('change'));
  })()`);
  await chooseRule('reverse');
  assert.equal(await evaluate(`document.querySelector('${rules}').selectedOptions[0].textContent`), 'Return route');
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  const pointerLocked = `document.pointerLockElement === document.querySelector('${hud}')`;
  await waitFor(pointerLocked);
  await evaluate('document.exitPointerLock()');
  await waitFor(`${status} === 'Paused' && !(${pointerLocked})`);
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  await waitFor(pointerLocked);
  await evaluate(`document.querySelector('${hud}').dispatchEvent(
    new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))`);
  await waitFor(`${status} === 'Paused' && !(${pointerLocked})`);
  await chooseRule('canal');
  assert.equal(await evaluate(`document.querySelector('${rules}').selectedOptions[0].textContent`), 'Canal district');
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  await evaluate('raceFrames.length = 0');
  await waitFor('raceFrames.length >= 77', 12500);
  const canalFps = await evaluate('70000 / (raceFrames.at(-1) - raceFrames.at(-71))');
  console.log('Canal District rendered ' + canalFps.toFixed(1) + ' FPS');
  if (process.env.ARCADE_CANAL_SCREENSHOT) {
    const { data } = await command('Page.captureScreenshot', { format: 'png' });
    await writeFile(process.env.ARCADE_CANAL_SCREENSHOT, Buffer.from(data, 'base64'));
  }
  await evaluate(`document.querySelector('${hud}').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', bubbles: true }))`);
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
  await waitFor("courierExtras.has('Checkpoint splits · H') && courierExtras.has('Sound on')");
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
  await waitFor("courierExtras.has('Sound off')");
  await evaluate('document.exitPointerLock()');
  await waitFor(`${status} === 'Paused'`);
  const atlasBar = `${card} .prototype-arcade-atlas-bar`;
  const atlasToggle = `${card} .prototype-arcade-bar [aria-expanded]`;
  for (const id of ['glassline-courier', 'long-watch', 'cinder-span', 'tidewire']) {
    await evaluate(`(() => {
      const select = document.querySelector('${picker}');
      select.value = '${id}';
      select.dispatchEvent(new Event('change'));
    })()`);
    await click(atlasToggle);
    await waitFor(`!document.querySelector('${atlasBar}').hidden`);
    assert.ok(await evaluate(`document.querySelector('${atlasBar} select').options.length > 2`));
    await evaluate(`(() => {
      const select = document.querySelector('${atlasBar} select');
      select.selectedIndex = 2;
      select.dispatchEvent(new Event('change'));
    })()`);
    if (id === 'cinder-span' || id === 'tidewire') {
      await click(`${atlasBar} button:last-of-type`);
      await waitFor(`Number(document.querySelector('${atlasBar} input').value) > 0`);
    } else {
      await click(`${atlasBar} [aria-label="Next atlas stop"]`);
      assert.equal(await evaluate(`document.querySelector('${atlasBar} select').selectedIndex`), 3);
      await click(`${atlasBar} [aria-label="Previous atlas stop"]`);
      assert.equal(await evaluate(`document.querySelector('${atlasBar} select').selectedIndex`), 2);
      await click(`${atlasBar} button:last-of-type`);
      await waitFor(`document.querySelector('${atlasBar} select').selectedIndex > 2`);
    }
    if (id === 'long-watch') {
      await evaluate(`(() => {
        const destination = document.querySelector('${atlasBar} select');
        destination.selectedIndex = [...destination.options].findIndex(option => option.textContent === 'Old Pump');
        destination.dispatchEvent(new Event('change'));
      })()`);
      const planExit = `${atlasBar} .prototype-arcade-atlas-plan`;
      await waitFor(`!document.querySelector('${planExit}').disabled`);
      await click(planExit);
      assert.equal(await evaluate(status), 'Waypoint · Old Pump');
      await evaluate(`(() => {
        const select = document.querySelector('${atlasBar} select:last-of-type');
        select.value = 'Night';
        select.dispatchEvent(new Event('change'));
        const destination = document.querySelector('${atlasBar} select');
        destination.selectedIndex = [...destination.options].findIndex(option => option.textContent === 'Ferry Landing');
        destination.dispatchEvent(new Event('change'));
      })()`);
      await waitFor(`!document.querySelector('${planExit}').disabled`);
      await click(planExit);
      assert.equal(await evaluate(status), 'Extraction plan · Ferry Landing');
    }
    await evaluate(`(() => {
      const stage = document.querySelector('${hud}');
      stage.focus();
      stage.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
      stage.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    })()`);
    await waitFor(`document.querySelector('${atlasBar}').hidden && ${status} === 'Playing'`);
    await click(`${card} .prototype-arcade-bar button:first-of-type`);
  }
  await evaluate(`(() => {
    const select = document.querySelector('${picker}');
    select.value = 'glassline-courier';
    select.dispatchEvent(new Event('change'));
  })()`);
  await click(atlasToggle);
  await click(`${atlasBar} [aria-label="Next atlas stop"]`);
  await click(`${atlasBar} [aria-label="Next atlas stop"]`);
  const practiceHere = `${atlasBar} .prototype-arcade-atlas-practice`;
  await waitFor(`!document.querySelector('${practiceHere}').disabled`);
  await click(practiceHere);
  await waitFor(`document.querySelector('${atlasBar}').hidden && ${status} === 'Playing'`);
  assert.equal(await evaluate(`document.querySelector('${rules}').value`), 'drill-canal-east');
  await evaluate('finishDrill = true');
  await waitFor(`${status}.startsWith('Drill complete')`);
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  await waitFor('drillReplayLoaded');
  await evaluate("finishDrill = 'restore'");
  await waitFor(`${status}.startsWith('Drill complete')`);
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  await waitFor('drillCleanGhostPreserved');
  await click(`${card} .prototype-arcade-bar button:first-of-type`);
  assert.deepEqual(errors, []);
  const idleCadence = await evaluate(`new Promise(resolve => {
    let start, frames = 0;
    function frame(now) {
      start ??= now;
      if (frames++ >= 70) resolve(70000 / (now - start));
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })`);
  console.log('Paused browser callback cadence ' + idleCadence.toFixed(1) + ' FPS');
}, { disableGpu: !hardware, browserArgs: hardware ? [] :
  ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

console.log('3D picker, WebGL rendering, live theme, cockpit, pause, and restart passed.');
