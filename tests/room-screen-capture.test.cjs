'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const { runInNewContext } = require('node:vm')

const captureSource = readFileSync(join(__dirname, '..', 'room-screen.js'), 'utf8')

async function startCapture(frameDriven) {
  let now = 0
  let callback
  let poll
  let resolveSend
  let pixel = [255, 0, 128, 255]
  const packets = []
  const video = {
    play: async () => {}, readyState: 2,
    requestVideoFrameCallback(run) { callback = run; return 1 },
    cancelVideoFrameCallback() {},
  }
  const track = { addEventListener() {}, stop() {} }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const context = { drawImage() {}, getImageData: () => ({ data: Uint8ClampedArray.from(pixel) }) }
  const window = { roomScreenCapture: { sendFrame(bitmap, producer) {
    packets.push({ bitmap: Array.from(bitmap), producer })
    return new Promise((resolve) => { resolveSend = resolve })
  } } }
  runInNewContext(captureSource, {
    window,
    document: { body: { append() {} }, createElement: (tag) => tag === 'video' ? video : { getContext: () => context } },
    navigator: { mediaDevices: { getDisplayMedia: async () => stream } },
    HTMLMediaElement: { HAVE_CURRENT_DATA: 2 }, performance: { now: () => now },
    setInterval(run) { poll = run; return 1 }, clearInterval() {},
  })
  await window.startRoomScreenCapture(frameDriven)
  return {
    packets,
    frame(at) { now = at; callback() },
    poll(at) { now = at; poll() },
    setPixel(value) { pixel = value },
    async finishSend() { resolveSend(); await new Promise(setImmediate) },
  }
}

test('frame-driven capture skips queued frames and falls back to polling if callbacks stall', async () => {
  const capture = await startCapture(true)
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
  const capture = await startCapture(false)
  capture.poll(33)
  assert.equal(capture.packets.at(-1).producer, 'polling')
})
