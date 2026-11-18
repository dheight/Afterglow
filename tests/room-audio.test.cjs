const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const source = readFileSync(require('node:path').join(__dirname, '..', 'room-audio.js'), 'utf8')
const { EventEmitter } = require('node:events')
const { createRoomAudioCapture } = require('../room-audio-capture.cjs')

test('loopback uses a separate scoped capture session and stops without accepting other senders', async () => {
  const handlers = new Map()
  const ipcMain = new EventEmitter()
  ipcMain.handle = (name, fn) => handlers.set(name, fn)
  ipcMain.removeHandler = name => handlers.delete(name)
  let window
  let requestHandler
  const pushed = []
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super()
      assert.equal(options.webPreferences.partition, 'afterglow-room-audio')
      window = this
      const contents = new EventEmitter()
      contents.mainFrame = {}
      contents.session = { setDisplayMediaRequestHandler(fn) { requestHandler = fn } }
      contents.setWindowOpenHandler = () => {}
      contents.executeJavaScript = async () => true
      this.webContents = contents
    }
    loadFile = async () => {}
    isDestroyed = () => this.destroyed === true
    destroy() { this.destroyed = true; this.emit('closed') }
  }
  const capture = createRoomAudioCapture({
    BrowserWindow: FakeWindow, ipcMain, platform: 'win32',
    desktopCapturer: { getSources: async () => [{ id: 'screen' }] },
    pushBands: update => pushed.push(update), onEnded() {},
  })
  await capture.start('room-one')
  let granted
  requestHandler({ frame: window.webContents.mainFrame, audioRequested: true }, streams => { granted = streams })
  await new Promise(setImmediate)
  assert.equal(granted.audio, 'loopback')
  const bands = handlers.get('room-audio:bands')
  assert.equal(bands({ sender: {} }, [1, 0, 0]), false)
  bands({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, [.1, .2, .3])
  assert.deepEqual(pushed, [{ roomId: 'room-one', bands: [.1, .2, .3] }])
  capture.stop()
  capture.stop()
  assert.equal(requestHandler, null)
  assert.equal(handlers.size, 0)
  await new Promise(setImmediate)
  assert.equal(window.isDestroyed(), true)
})

test('loopback analyser publishes three bands without speaker connection and releases its resources once', async () => {
  let tick
  let stoppedAudio = 0
  let stoppedVideo = 0
  let disconnected = 0
  let closed = 0
  const packets = []
  const audioTrack = { stop() { stoppedAudio++ }, addEventListener() {} }
  const videoTrack = { stop() { stoppedVideo++ } }
  const analyser = { frequencyBinCount: 512, getByteFrequencyData(values) { values.fill(175) } }
  const window = { addEventListener() {}, roomAudio: { sendBands: async bands => packets.push(Array.from(bands)) } }
  const context = {
    window,
    navigator: { mediaDevices: { getDisplayMedia: async () => ({
      getAudioTracks: () => [audioTrack], getVideoTracks: () => [videoTrack],
      getTracks: () => [audioTrack, videoTrack],
    }) } },
    AudioContext: class {
      sampleRate = 48000
      resume = async () => {}
      createMediaStreamSource() { return { connect(target) { assert.equal(target, analyser) }, disconnect() { disconnected++ } } }
      createAnalyser() { return analyser }
      close() { closed++; return Promise.resolve() }
      get destination() { throw new Error('Must never play captured audio back') }
    },
    Uint8Array,
    setInterval(fn, ms) { assert.equal(ms, 40); tick = fn; return 1 },
    clearInterval() {},
  }
  runInNewContext(source, context)
  assert.equal(await window.startRoomAudio(), true)
  assert.equal(stoppedVideo, 1)
  await tick()
  assert.deepEqual(packets, [[1, 1, 1]])
  window.stopRoomAudio()
  window.stopRoomAudio()
  await tick()
  assert.equal(packets.length, 1)
  assert.equal(stoppedAudio, 1)
  assert.equal(stoppedVideo, 1)
  assert.equal(disconnected, 1)
  assert.equal(closed, 1)
  assert.deepEqual(Array.from(window.roomAudioBands(new Uint8Array(512), 48000, 1024)), [0, 0, 0])
})

test('loopback resolving after stop releases all tracks and never starts an analyser', async () => {
  let resolve
  let stopped = 0
  const window = { addEventListener() {} }
  runInNewContext(source, { window, navigator: { mediaDevices: { getDisplayMedia: () => new Promise(done => { resolve = done }) } } })
  const starting = window.startRoomAudio()
  window.stopRoomAudio()
  resolve({ getTracks: () => [{ stop() { stopped++ } }] })
  assert.equal(await starting, false)
  assert.equal(stopped, 1)
})
