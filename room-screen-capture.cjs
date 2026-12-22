'use strict'

const { join } = require('node:path')

const WIDTH = 96
const HEIGHT = 54
const FRAME_BYTES = WIDTH * HEIGHT * 4
const FRAME_CHANNEL = 'room-screen:frame'
const STARTUP_TIMEOUT_MS = 5000
const MAX_FRAME_AGE_MS = 750

function createRoomScreenCapture({ BrowserWindow, desktopCapturer, ipcMain, now = Date.now, reportFailure = () => {} }) {
  let active
  let frameListener

  // Keep this IPC route registered for the controller lifetime. The capture
  // renderer can have an invoke in flight while stop() tears its window down;
  // removing/re-adding the route per capture makes that invoke fail with
  // "No handler registered" and can kill the next capture attempt.
  ipcMain.handle(FRAME_CHANNEL, (event, bitmap, producer) => {
    const capture = active
    const contents = capture?.window?.webContents
    if (!contents || capture.failed || event.sender !== contents || event.senderFrame !== contents.mainFrame ||
        !(bitmap instanceof Uint8Array) || bitmap.byteLength !== FRAME_BYTES) return false
    capture.latest = { width: WIDTH, height: HEIGHT, bitmap, capturedAt: now(), producer: producer === 'frame' ? 'frame' : 'polling' }
    capture.lastFrameAt = capture.latest.capturedAt
    frameListener?.(capture.displayId)
    return true
  })

  function stop() {
    const capture = active
    active = undefined
    if (!capture?.window) return
    const { window, session } = capture
    session.setDisplayMediaRequestHandler(null)
    if (!window.isDestroyed()) {
      const destroy = () => { if (!window.isDestroyed()) window.destroy() }
      const timeout = setTimeout(destroy, 150)
      timeout.unref?.()
      try {
        Promise.resolve(window.webContents.executeJavaScript('window.stopRoomScreenCapture?.()'))
          .catch(() => {}).finally(() => { clearTimeout(timeout); destroy() })
      } catch { clearTimeout(timeout); destroy() }
    }
  }

  function fail(capture) {
    if (active !== capture) return
    stop()
    active = { displayId: capture.displayId, method: capture.method, failed: true }
  }

  function start(displayId, method) {
    const capture = { displayId, method, started: now() }
    active = capture
    try {
      const window = new BrowserWindow({ show: false, skipTaskbar: true, width: 160, height: 100,
        webPreferences: { partition: 'afterglow-room-screen', preload: join(__dirname, 'room-screen-preload.cjs'),
          sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
      const { webContents: contents } = window
      const { session } = contents
      Object.assign(capture, { window, session })
      session.setDisplayMediaRequestHandler((request, callback) => {
        if (active !== capture || request.frame !== contents.mainFrame || !request.videoRequested || request.audioRequested) {
          callback(null)
          return
        }
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then((sources) => {
          const source = active === capture && sources.find((entry) => entry.display_id === displayId)
          callback(source ? { video: source } : null)
        }, () => callback(null))
      })
      contents.on('will-navigate', (event) => event.preventDefault())
      contents.setWindowOpenHandler(() => ({ action: 'deny' }))
      contents.once('render-process-gone', (_event, details) => {
        reportFailure('capture-renderer', { reason: details?.reason, exitCode: details?.exitCode, captureMode: method })
        fail(capture)
      })
      window.once('closed', () => fail(capture))
      window.loadFile(join(__dirname, 'room-screen.html'))
        .then(() => active === capture && contents.executeJavaScript(
          `startRoomScreenCapture(${JSON.stringify(method)})`, true))
        .catch(() => fail(capture))
    } catch {
      fail(capture)
    }
  }

  // undefined means the stream has no new frame. Null requests the thumbnail fallback.
  function takeFrame(displayId, method = 'stream') {
    if (active?.displayId !== displayId || active.method !== method) {
      stop()
      start(displayId, method)
    }
    if (active.failed) return null
    const lastFrame = active.lastFrameAt
    if (lastFrame === undefined ? now() - active.started > STARTUP_TIMEOUT_MS : now() - lastFrame > MAX_FRAME_AGE_MS) {
      fail(active)
      return null
    }
    const frame = active.latest
    active.latest = undefined
    return frame
  }

  return { takeFrame, stop, setFrameListener: (listener) => { frameListener = listener } }
}

module.exports = { createRoomScreenCapture }
