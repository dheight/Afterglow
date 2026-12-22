'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const { runInNewContext } = require('node:vm')

const captureSource = readFileSync(join(__dirname, '..', 'room-screen.js'), 'utf8')

async function startCapture(captureMethod) {
  let now = 0
  let callback
  let poll
  let resolveSend
  let pixel = [255, 0, 128, 255]
  const packets = []
  let stops = 0
  let pauses = 0
  let removals = 0
  let canvas
  let constraints
  let intervalMs
  const video = {
    pause() { pauses++ }, remove() { removals++ },
    play: async () => {}, readyState: 2,
    requestVideoFrameCallback(run) { callback = run; return 1 },
    cancelVideoFrameCallback() {},
  }
  const track = { addEventListener() {}, stop() { stops++ } }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const context = { drawImage() {}, getImageData: () => ({ data: Uint8ClampedArray.from(pixel) }) }
  const window = { addEventListener() {}, roomScreenCapture: { sendFrame(bitmap, producer) {
    packets.push({ bitmap: Array.from(bitmap), producer })
    return new Promise((resolve) => { resolveSend = resolve })
  } } }
  runInNewContext(captureSource, {
    window,
    document: { body: { append() {} }, createElement: (tag) => tag === 'video' ? video : (canvas = { getContext: () => context }) },
    navigator: { mediaDevices: { getDisplayMedia: async value => { constraints = value; return stream } } },
    HTMLMediaElement: { HAVE_CURRENT_DATA: 2 }, performance: { now: () => now },
    setInterval(run, delay) { poll = run; intervalMs = delay; return 1 }, clearInterval() {},
  })
  await window.startRoomScreenCapture(captureMethod)
  return {
    packets,
    constraints: () => constraints,
    intervalMs: () => intervalMs,
    resources: () => ({ stops, pauses, removals, detached: video.srcObject === null, width: canvas.width, height: canvas.height }),
    stop: () => window.stopRoomScreenCapture(),
    frame(at) { now = at; callback() },
    poll(at) { now = at; poll() },
    setPixel(value) { pixel = value },
    async finishSend() { resolveSend(); await new Promise(setImmediate) },
  }
}

test('stopping capture prevents further frame and polling publications', async () => {
  const capture = await startCapture('frame')
  capture.stop()
  capture.stop()
  capture.frame(33)
  capture.poll(400)
  assert.equal(capture.packets.length, 0)
  assert.deepEqual(capture.resources(), { stops: 1, pauses: 1, removals: 1, detached: true, width: 0, height: 0 })
})

test('a stream arriving after cancellation is released without creating capture resources', async () => {
  let resolveMedia
  let stops = 0
  const window = { addEventListener() {} }
  runInNewContext(captureSource, {
    window,
    navigator: { mediaDevices: { getDisplayMedia: () => new Promise(resolve => { resolveMedia = resolve }) } },
    document: { createElement() { throw new Error('Late stream must not create a video') } },
  })
  const starting = window.startRoomScreenCapture()
  window.stopRoomScreenCapture()
  resolveMedia({ getTracks: () => [{ stop() { stops++ } }] })
  await starting
  assert.equal(stops, 1)
})

test('frame-driven capture skips queued frames and falls back to polling if callbacks stall', async () => {
  const capture = await startCapture('frame')
  capture.frame(33)
  assert.deepEqual(capture.packets, [{ bitmap: [128, 0, 255, 255], producer: 'frame' }])
  capture.setPixel([255, 0, 0, 255])
  capture.frame(66)
  assert.equal(capture.packets.length, 1)
  await capture.finishSend()
  capture.setPixel([0, 255, 0, 255])
  capture.frame(99)
  assert.deepEqual(capture.packets.at(-1), { bitmap: [0, 255, 0, 255], producer: 'frame' })
  await capture.finishSend()
  capture.poll(300)
  assert.equal(capture.packets.at(-1).producer, 'polling')
})

test('legacy continuous capture still polls without video-frame callbacks', async () => {
  const capture = await startCapture('stream')
  capture.poll(33)
  assert.equal(capture.packets.at(-1).producer, 'polling')
})

test('continuous 60 fps requests 60 fps capture and polls on a 60 Hz timer', async () => {
  const capture = await startCapture('stream60')
  assert.equal(capture.constraints().video.frameRate.ideal, 60)
  assert.equal(capture.constraints().video.frameRate.max, 60)
  assert.ok(Math.abs(capture.intervalMs() - 1000 / 60) < .01)
  capture.poll(17)
  assert.equal(capture.packets.at(-1).producer, 'polling')
})

test('frame-driven 60 fps requests 60 fps capture and accepts new frames at 60 Hz', async () => {
  const capture = await startCapture('frame60')
  assert.equal(capture.constraints().video.frameRate.ideal, 60)
  assert.equal(capture.constraints().video.frameRate.max, 60)
  assert.ok(Math.abs(capture.intervalMs() - 1000 / 60) < .01)
  capture.frame(0)
  assert.equal(capture.packets.length, 1)
  await capture.finishSend()
  capture.frame(16)
  assert.equal(capture.packets.length, 1, 'do not exceed the selected target rate')
  capture.frame(17)
  assert.equal(capture.packets.length, 2)
})
