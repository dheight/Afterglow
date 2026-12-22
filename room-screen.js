'use strict';

let captureGeneration = 0;
let stopCurrentCapture = () => {};
window.stopRoomScreenCapture = () => {
  captureGeneration++;
  stopCurrentCapture();
};
window.addEventListener('pagehide', window.stopRoomScreenCapture);
window.addEventListener('beforeunload', window.stopRoomScreenCapture);

window.startRoomScreenCapture = async (captureMethod = 'stream') => {
  window.stopRoomScreenCapture();
  const generation = captureGeneration;
  // Retain support for older callers that passed a boolean.
  if (typeof captureMethod === 'boolean') captureMethod = captureMethod ? 'frame' : 'stream';
  const frameDriven = captureMethod === 'frame' || captureMethod === 'frame60';
  const targetFps = captureMethod === 'frame60' || captureMethod === 'stream60' ? 60 : 30;
  const targetInterval = 1000 / targetFps;
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: false,
    video: { width: { ideal: 320 }, height: { ideal: 180 }, frameRate: { ideal: targetFps, max: targetFps } } });
  if (generation !== captureGeneration) {
    stream.getTracks().forEach(track => track.stop());
    return;
  }
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  if (frameDriven) document.body.append(video);
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const context = canvas.getContext('2d', { willReadFrequently: true });

  // Keep the latest decoded picture, and send only the small color-analysis frame.
  let sending = false;
  let stopped = false;
  let timer;
  let frameCallback;
  let lastVideoFrame = performance.now();
  const useVideoFrames = frameDriven && typeof video.requestVideoFrameCallback === 'function';
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (frameCallback !== undefined) video.cancelVideoFrameCallback(frameCallback);
    stream.getTracks().forEach((track) => track.stop());
    video.pause();
    video.srcObject = null;
    video.remove();
    canvas.width = canvas.height = 0;
  }
  stopCurrentCapture = stop;
  try { await video.play(); } catch (error) { stop(); throw error; }
  if (stopped || generation !== captureGeneration) { stop(); return; }

  async function publish(producer) {
    if (stopped || sending || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    sending = true;
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index];
        pixels[index] = pixels[index + 2];
        pixels[index + 2] = red;
      }
      await window.roomScreenCapture.sendFrame(new Uint8Array(pixels.buffer), producer);
    } catch {
      stop();
    } finally {
      sending = false;
    }
  }

  function onVideoFrame() {
    if (stopped) return;
    lastVideoFrame = performance.now();
    frameCallback = video.requestVideoFrameCallback(onVideoFrame);
    if (lastVideoFrame - lastPublished >= targetInterval) {
      lastPublished = lastVideoFrame;
      void publish('frame');
    }
  }

  let lastPublished = -Infinity;
  if (useVideoFrames) frameCallback = video.requestVideoFrameCallback(onVideoFrame);
  timer = setInterval(() => {
    if (!useVideoFrames || performance.now() - lastVideoFrame >= 200) void publish('polling');
  }, targetInterval);
  stream.getVideoTracks()[0].addEventListener('ended', stop, { once: true });
};
