'use strict';

let audioGeneration = 0;
let releaseAudio = () => {};
window.stopRoomAudio = () => {
  audioGeneration++;
  releaseAudio();
};
window.addEventListener('pagehide', window.stopRoomAudio);
window.addEventListener('beforeunload', window.stopRoomAudio);

window.roomAudioBands = (values, sampleRate, fftSize) => [[45, 220], [220, 2400], [2400, 9000]].map(([low, high]) => {
  const first = Math.min(values.length, Math.floor(low * fftSize / sampleRate));
  const last = Math.min(values.length, Math.ceil(high * fftSize / sampleRate));
  let total = 0;
  for (let index = first; index < last; index++) total += values[index];
  return Math.min(1, total / Math.max(1, last - first) / 175);
});

window.startRoomAudio = async ({ instruments = false } = {}) => {
  window.stopRoomAudio();
  const generation = audioGeneration;
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true,
    video: { width: 1, height: 1, frameRate: 1 } });
  if (generation !== audioGeneration) {
    stream.getTracks().forEach(track => track.stop());
    return false;
  }
  let context;
  let source;
  let timer;
  let stopped = false;
  const releasedTracks = new Set();
  const releaseTrack = track => {
    if (releasedTracks.has(track)) return;
    releasedTracks.add(track);
    track.stop();
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    source?.disconnect();
    stream.getTracks().forEach(releaseTrack);
    void context?.close().catch(() => {});
  };
  releaseAudio = stop;
  try {
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('Windows system audio is unavailable.');
    // getDisplayMedia requires video, but the audio analyser needs only loopback.
    stream.getVideoTracks().forEach(releaseTrack);
    context = new AudioContext();
    await context.resume();
    if (stopped || generation !== audioGeneration) { stop(); return false; }
    // Analyse the loopback without connecting it to the speakers.
    source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = instruments ? 4096 : 1024;
    analyser.smoothingTimeConstant = instruments ? 0 : .35;
    source.connect(analyser);
    const values = new Uint8Array(analyser.frequencyBinCount);
    const detect = instruments && createRoomMusicDetector(context.sampleRate, analyser.fftSize);
    const spectrum = instruments && new Float32Array(analyser.frequencyBinCount);
    const wave = instruments && new Float32Array(analyser.fftSize);
    let sending = false;
    timer = setInterval(async () => {
      if (stopped || sending) return;
      sending = true;
      try {
        if (detect) {
          analyser.getFloatFrequencyData(spectrum);
          analyser.getFloatTimeDomainData(wave);
          await window.roomAudio.sendInstruments(detect(spectrum, wave, performance.now()));
        } else {
          analyser.getByteFrequencyData(values);
          await window.roomAudio.sendBands(window.roomAudioBands(values, context.sampleRate, analyser.fftSize));
        }
      } catch {
        stop();
        window.roomAudio.ended();
      } finally { sending = false; }
    }, instruments ? 20 : 40);
    track.addEventListener('ended', () => { stop(); window.roomAudio.ended(); }, { once: true });
    return true;
  } catch (error) { stop(); throw error; }
};
