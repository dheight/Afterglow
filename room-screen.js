'use strict';

window.startRoomScreenCapture = async (frameDriven = false) => {
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: false,
    video: { width: { ideal: 320 }, height: { ideal: 180 }, frameRate: { ideal: 30, max: 30 } } });
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  if (frameDriven) document.body.append(video);
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 54;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  await video.play();

  // Keep the latest decoded picture, and send only the small color-analysis frame.
  let sending = false;
  let stopped = false;
  let timer;
  let frameCallback;
  let lastVideoFrame = performance.now();
  const useVideoFrames = frameDriven && typeof video.requestVideoFrameCallback === 'function';
  function stop() {
    stopped = true;
    clearInterval(timer);
    if (frameCallback !== undefined) video.cancelVideoFrameCallback(frameCallback);
    stream.getTracks().forEach((track) => track.stop());
  }

  async function publish(producer) {
    if (sending || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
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
    if (lastVideoFrame - lastPublished >= 30) {
      lastPublished = lastVideoFrame;
      void publish('frame');
    }
  }

  let lastPublished = -Infinity;
  if (useVideoFrames) frameCallback = video.requestVideoFrameCallback(onVideoFrame);
  timer = setInterval(() => {
    if (!useVideoFrames || performance.now() - lastVideoFrame >= 200) void publish('polling');
  }, 1000 / 30);
  stream.getVideoTracks()[0].addEventListener('ended', stop, { once: true });
};
