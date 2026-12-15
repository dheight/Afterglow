'use strict';

window.AfterglowStemMixer = (() => {
  const registry = { 'stem-mixer': {
    title: 'Stem Mixer', icon: '≋', caption: 'Mix live Windows audio by instrument', width: 680, height: 360, category: 'Media',
  } };
  const names = { vocals: 'Vocals', drums: 'Drums', bass: 'Bass', guitar: 'Guitar',
    guitarLeft: 'Guitar L', guitarRight: 'Guitar R',
    piano: 'Keys', other: 'Other', master: 'Master' };

  function render(content, widget, { node, api, save }) {
    const board = node('div', 'stem-mixer');
    const toolbar = node('div', 'stem-mixer-toolbar');
    const toggle = node('button', 'stem-mixer-toggle', 'Live Mix');
    toggle.setAttribute('aria-pressed', 'false');
    const light = node('span', 'stem-mixer-indicator');
    light.setAttribute('aria-hidden', 'true');
    toggle.prepend(light);
    const capture = node('select');
    const output = node('select');
    const refresh = node('button', '', 'Refresh devices');
    const status = node('p', 'widget-caption');
    status.setAttribute('role', 'status');
    const bus = node('div', 'stem-mixer-bus');
    const destinations = node('div', 'stem-mixer-destinations');
    const dry = node('button', '', 'Dry input');
    dry.setAttribute('aria-pressed', 'false');
    dry.title = 'Hear the captured mix without the instrument faders.';
    const inputLevel = node('output', 'widget-caption');
    inputLevel.setAttribute('aria-label', 'Captured input level');
    bus.append(node('strong', '', 'Output'), destinations, dry, inputLevel);
    bus.hidden = true;
    const channels = node('div', 'stem-mixer-channels');
    function deviceField(label, select) {
      const field = node('label', 'stem-mixer-device');
      field.append(node('span', '', label), select);
      return field;
    }
    toolbar.append(toggle, deviceField('Capture', capture), deviceField('Playback', output), refresh);
    board.append(toolbar, status, bus, channels);
    content.replaceChildren(board);

    const settings = (widget.extra ??= {});
    const strips = new Map();
    let active = false;
    let busy = false;
    let polling = false;
    let solo;
    let detached = false;
    let lastMix = '';
    let shownError = '';
    let deviceList = [];
    let outputButtons = new Map();

    function showPower(mode) {
      board.dataset.power = mode;
      toggle.setAttribute('aria-pressed', String(mode === 'on'));
      toggle.disabled = busy || !api?.startLiveStems || (mode === 'off' &&
        (!capture.value || !output.value || capture.value === output.value));
      capture.disabled = output.disabled = refresh.disabled = busy || mode !== 'off';
    }

    function fader(channel) {
      const name = names[channel];
      const section = node('div', 'stem-mixer-strip');
      const body = node('div', 'stem-mixer-fader');
      const meter = node('meter');
      meter.min = 0;
      meter.max = 1;
      meter.high = .85;
      meter.optimum = .65;
      meter.setAttribute('aria-label', name + ' output level');
      const slider = node('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      const previous = settings.stemLevels?.[channel];
      slider.value = String(Number.isFinite(previous) ? previous : 100);
      slider.setAttribute('aria-label', name + ' volume');
      const level = node('output', 'stem-mixer-level', slider.value + '%');
      const buttons = node('div', 'stem-mixer-buttons');
      const mute = node('button', '', 'Mute');
      const soloButton = node('button', '', 'Solo');
      if (channel !== 'master') {
        mute.setAttribute('aria-label', 'Mute ' + name);
        soloButton.setAttribute('aria-label', 'Solo ' + name);
        mute.setAttribute('aria-pressed', 'false');
        soloButton.setAttribute('aria-pressed', 'false');
        buttons.append(mute, soloButton);
      }
      slider.addEventListener('input', () => { level.textContent = slider.value + '%'; void pushMix(); });
      slider.addEventListener('change', () => {
        (settings.stemLevels ??= {})[channel] = Number(slider.value);
        save();
      });
      mute.addEventListener('click', () => {
        mute.setAttribute('aria-pressed', String(mute.getAttribute('aria-pressed') !== 'true'));
        void pushMix();
      });
      soloButton.addEventListener('click', () => {
        solo = solo === channel ? undefined : channel;
        for (const [key, strip] of strips) strip.soloButton.setAttribute('aria-pressed', String(key === solo));
        void pushMix();
      });
      body.append(slider, meter);
      section.append(node('strong', 'stem-mixer-name', name), body, level, buttons);
      strips.set(channel, { slider, meter, mute, soloButton });
      channels.append(section);
    }

    for (const channel of Object.keys(names)) fader(channel);

    function faderValues() {
      const guitarSideSolo = solo === 'guitarLeft' || solo === 'guitarRight';
      const values = Object.fromEntries([...strips].map(([key, strip]) => [key,
        key !== 'master' && (strip.mute.getAttribute('aria-pressed') === 'true' ||
          (solo && key !== solo && !(key === 'guitar' && guitarSideSolo) &&
            !(solo === 'guitar' && (key === 'guitarLeft' || key === 'guitarRight'))))
          ? 0 : Number(strip.slider.value) / 100]));
      values.dry = dry.getAttribute('aria-pressed') === 'true';
      return values;
    }
    dry.addEventListener('click', () => {
      dry.setAttribute('aria-pressed', String(dry.getAttribute('aria-pressed') !== 'true'));
      void pushMix();
    });

    async function pushMix() {
      if (!active || detached) return;
      const mix = faderValues();
      const signature = JSON.stringify(mix);
      if (signature === lastMix) return;
      lastMix = signature;
      const accepted = await api.setLiveStemMix(widget.id, mix).catch(() => false);
      if (!accepted && lastMix === signature) lastMix = '';
    }

    function routingStatus() {
      if (shownError) return shownError;
      return 'Live Mix routes Windows through the selected virtual input and restores your previous output when switched off.';
    }

    function renderDestinations() {
      outputButtons = new Map();
      destinations.replaceChildren(...deviceList.filter(device => device.id !== capture.value).map(device => {
        const button = node('button', '', device.name);
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', async () => {
          try {
            if (!await api.selectLiveStemOutput(widget.id, device.id)) throw new Error('The mixer is not ready to change outputs.');
          } catch (error) {
            status.textContent = error.message;
          }
        });
        outputButtons.set(device.id, button);
        return button;
      }));
    }

    async function devices() {
      if (!api?.liveStemDevices) {
        status.textContent = 'Open Afterglow on Windows to use Live Mix.';
        showPower('off');
        return;
      }
      busy = true;
      showPower('off');
      status.textContent = 'Finding Windows playback devices…';
      try {
        const list = await api.liveStemDevices();
        deviceList = list;
        for (const [picker, title] of [[capture, 'Choose capture'], [output, 'Choose playback']]) {
          const placeholder = node('option', '', title);
          placeholder.value = '';
          picker.replaceChildren(placeholder, ...list.map(device => {
            const option = node('option', '', device.name + (device.default ? ' (Windows default)' : ''));
            option.value = device.id;
            return option;
          }));
        }
        const virtual = /CABLE Input|Virtual (?:Audio )?Cable|VoiceMeeter(?: AUX)? Input/i;
        capture.value = list.find(device => device.id === settings.stemCapture)?.id ??
          list.find(device => device.default && virtual.test(device.name))?.id ??
          list.find(device => virtual.test(device.name))?.id ?? '';
        output.value = list.find(device => device.id === settings.stemOutput)?.id ??
          list.find(device => device.default && !virtual.test(device.name))?.id ??
          list.find(device => /Sony TV/i.test(device.name))?.id ?? '';
        renderDestinations();
        shownError = list.length < 2 ? 'Two playback devices are needed. Use a virtual audio cable for capture.' : '';
      } catch (error) {
        shownError = error.message;
      } finally {
        busy = false;
        status.textContent = routingStatus();
        showPower('off');
      }
    }

    for (const picker of [capture, output]) picker.addEventListener('change', () => {
      settings.stemCapture = capture.value;
      settings.stemOutput = output.value;
      save();
      renderDestinations();
      showPower('off');
    });
    refresh.addEventListener('click', () => void devices());
    toggle.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const running = board.dataset.power !== 'off';
      showPower(running ? board.dataset.power : 'starting');
      try {
        if (running) await api.stopLiveStems(widget.id);
        else {
          shownError = '';
          status.textContent = 'Starting live separation…';
          await api.startLiveStems({ capture: capture.value, output: output.value, owner: widget.id, mix: faderValues() });
          if (detached) await api.stopLiveStems(widget.id);
        }
      } catch (error) {
        shownError = error.message;
      } finally {
        busy = false;
        await poll();
      }
    });

    async function poll() {
      if (polling || busy || !api?.liveStemStatus) return;
      polling = true;
      try {
        const state = await api.liveStemStatus();
        const mine = state.owner === widget.id;
        active = mine && Boolean(state.stems?.length);
        if (!active) lastMix = '';
        const mode = active ? 'on' : mine && state.loading ? 'starting' : 'off';
        showPower(mode);
        bus.hidden = !active;
        const peak = state.inputPeak;
        inputLevel.textContent = Number.isFinite(peak) ?
          (peak > 0 ? `Input ${(20 * Math.log10(peak)).toFixed(1)} dBFS` : 'Input silent') +
            (state.inputFullScaleSamples ? ` · ${state.inputFullScaleSamples} full-scale samples` : '') : '';
        for (const [id, button] of outputButtons) button.setAttribute('aria-pressed', String(id === state.output));
        if (mine && state.error) shownError = state.error;
        status.textContent = mode === 'on' ? state.outputError ||
          ((state.buffering ? 'Buffering live audio…' : 'Live · ' + state.device.toUpperCase() + ' · ' + state.windowSeconds + ' s analysis window') +
            (state.captureGaps ? ' · Capture gaps ' + state.captureGaps : '') +
            (state.underruns ? ' · Playback gaps ' + state.underruns : ''))
          : mode === 'starting' ? 'Starting live separation…' : routingStatus();
        for (const [key, strip] of strips) {
          strip.meter.value = active ? state.levels?.[key] ?? 0 : 0;
        }
        await pushMix();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        polling = false;
      }
    }

    showPower('off');
    void devices();
    const timer = setInterval(() => {
      if (!board.isConnected) {
        detached = true;
        clearInterval(timer);
        void api?.stopLiveStems?.(widget.id).catch(() => {});
      } else void poll();
    }, 150);
  }

  return { registry, render };
})();
