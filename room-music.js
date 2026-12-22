'use strict';

const ROOM_MUSIC_CHANNELS = Object.freeze({
  kick: { label: 'Kick', hue: 8, hold: 85, releaseMs: 18 },
  snare: { label: 'Snare', hue: 290, hold: 110 },
  hat: { label: 'Hi-hat', hue: 52, hold: 85 },
  tom: { label: 'Tom', hue: 22, hold: 125 },
  cymbal: { label: 'Cymbal', hue: 190, hold: 145 },
  drums: { label: 'Full drum track', hue: 18, hold: 175, stem: true },
  bass: { label: 'Bass guitar', hue: 275, hold: 175, stem: true },
  vocals: { label: 'Vocals', hue: 325, hold: 175, stem: true },
  guitar: { label: 'Guitar', hue: 122, hold: 175, stem: true },
  guitarLeft: { label: 'Guitar left', hue: 122, hold: 175, stem: true },
  guitarRight: { label: 'Guitar right', hue: 155, hold: 175, stem: true },
  piano: { label: 'Keys', hue: 208, hold: 175, stem: true },
  other: { label: 'Other instruments', hue: 42, hold: 175, stem: true },
  mix: { label: 'Dominant note', hue: 240, hold: 175 },
});

function createRoomMusicDetector(sampleRate, fftSize) {
  const bands = [[38, 100], [100, 215], [215, 450], [520, 2800], [3200, 6300], [6500, 14500]]
    .map(([low, high]) => [Math.max(1, Math.round(low * fftSize / sampleRate)),
      Math.min(fftSize / 2, Math.round(high * fftSize / sampleRate))]);
  const previous = new Float32Array(fftSize / 2);
  const floor = new Float32Array(bands.length);
  const lastHit = new Map();
  const pitchSamples = new Float32Array(Math.ceil(fftSize / 4));
  const pitchRate = sampleRate / 4;
  const maxLag = Math.ceil(pitchRate / 65);
  const minLag = Math.max(2, Math.floor(pitchRate / 1000));
  const correlation = new Float32Array(maxLag + 2);

  function pitch(wave) {
    for (let i = 0; i < pitchSamples.length; i++) {
      const j = i * 4;
      pitchSamples[i] = (wave[j] + wave[j + 1] + wave[j + 2] + wave[j + 3]) * .25;
    }
    const length = pitchSamples.length - maxLag - 1;
    let running = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let difference = 0;
      for (let i = 0; i < length; i++) difference += (pitchSamples[i] - pitchSamples[i + lag]) ** 2;
      running += difference;
      correlation[lag] = running > 0 ? difference * lag / running : 1;
    }
    for (let lag = minLag; lag <= maxLag; lag++) {
      const left = correlation[lag - 1], center = correlation[lag], right = correlation[lag + 1];
      if (center >= .23 || center > left || center > right) continue;
      const curvature = left - 2 * center + right;
      const period = lag + (curvature > 0 ? .5 * (left - right) / curvature : 0);
      const midi = Math.round(69 + 12 * Math.log2(pitchRate / period / 440));
      return ((midi % 12) + 12) % 12;
    }
    return null;
  }

  return (spectrum, wave, now) => {
    let sum = 0;
    for (const sample of wave) sum += sample * sample;
    const rms = Math.sqrt(sum / wave.length);
    const flux = bands.map(([first, last], band) => {
      let change = 0;
      for (let i = first; i < last; i++) {
        const magnitude = Math.max(0, Math.pow(10, spectrum[i] / 20) - .0001);
        change += Math.max(0, magnitude - previous[i]);
        previous[i] = magnitude;
      }
      change /= Math.max(1, last - first);
      const onset = Math.max(0, change - floor[band] * 1.6);
      floor[band] += (change - floor[band]) * .09;
      return onset;
    });
    const [low, lowMid, body, mid, high, top] = flux;
    const result = {};
    const hit = (name, score, threshold, cooldown) => {
      if (rms < .004 || score < threshold || now - (lastHit.get(name) ?? -Infinity) < cooldown) return;
      lastHit.set(name, now);
      result[name] = { level: Math.min(1, .25 + .35 * Math.log2(score / threshold + 1)), note: null };
    };
    hit('kick', low * Math.min(1, (lowMid + mid) / .0006), .012, 90);
    hit('snare', Math.min(body * .6 + lowMid * .2, mid * 3.5), .0025, 95);
    hit('tom', body - mid * 2 - low * .23, .008, 100);
    hit('hat', top - high * .55, .00065, 65);
    hit('cymbal', Math.min(high, top * 1.4) - mid * .25, .0011, 140);
    result.mix = { level: Math.min(1, Math.max(0, rms - .003) ** .65 * 3), note: rms > .009 ? pitch(wave) : null };
    return result;
  };
}

if (typeof module !== 'undefined') module.exports = { ROOM_MUSIC_CHANNELS, createRoomMusicDetector };
