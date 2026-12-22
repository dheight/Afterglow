'use strict'
const { join } = require('node:path')

function createRoomAudioCapture({ BrowserWindow, desktopCapturer, ipcMain, pushBands, pushInstruments, onEnded, platform = process.platform }) {
  let active
  function stop() {
    const capture = active
    active = undefined
    if (!capture) return
    ipcMain.removeHandler(capture.channel)
    ipcMain.removeListener('room-audio:ended', capture.ended)
    capture.session.setDisplayMediaRequestHandler(null)
    const destroy = () => { if (!capture.window.isDestroyed()) capture.window.destroy() }
    const timer = setTimeout(destroy, 150)
    timer.unref?.()
    try {
      Promise.resolve(capture.window.webContents.executeJavaScript('window.stopRoomAudio?.()'))
        .catch(() => {}).finally(() => { clearTimeout(timer); destroy() })
    } catch { clearTimeout(timer); destroy() }
  }
  async function start(roomId, mode) {
    stop()
    if (platform !== 'win32') throw new Error('System-speaker capture is available on Windows.')
    const window = new BrowserWindow({ show: false, skipTaskbar: true, width: 120, height: 80,
      webPreferences: { partition: 'afterglow-room-audio', preload: join(__dirname, 'room-audio-preload.cjs'),
        sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
    const contents = window.webContents
    const instruments = mode === 'instruments'
    const channel = instruments ? 'room-audio:instruments' : 'room-audio:bands'
    const capture = { window, session: contents.session, roomId, channel }
    active = capture
    const trusted = event => active === capture && event.sender === contents && event.senderFrame === contents.mainFrame
    capture.ended = event => {
      if (!trusted(event)) return
      stop()
      onEnded(roomId, 'System audio capture ended. Start the effect to reconnect.')
    }
    ipcMain.on('room-audio:ended', capture.ended)
    ipcMain.handle(channel, (event, data) => {
      if (!trusted(event)) return false
      if (instruments) return pushInstruments({ roomId, signals: data })
      if (!Array.isArray(data) || data.length !== 3 ||
          !data.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return false
      return pushBands({ roomId, bands: data })
    })
    capture.session.setDisplayMediaRequestHandler((request, callback) => {
      if (active !== capture || request.frame !== contents.mainFrame || !request.audioRequested) return callback(null)
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then(sources => callback(active === capture && sources[0] ? { video: sources[0], audio: 'loopback' } : null),
          () => callback(null))
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', event => event.preventDefault())
    const failed = () => {
      if (active !== capture) return
      stop()
      onEnded(roomId, 'System audio capture is unavailable. Start the effect to reconnect.')
    }
    contents.once('render-process-gone', failed)
    window.once('closed', failed)
    try {
      await window.loadFile(join(__dirname, 'room-audio.html'))
      if (active !== capture) return false
      let timeout
      try {
        const started = await Promise.race([
          contents.executeJavaScript(instruments ? 'window.startRoomAudio({ instruments: true })' : 'window.startRoomAudio()', true),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('System audio capture timed out.')), 7000) }),
        ])
        if (active !== capture) return false
        if (!started) throw new Error('System audio capture is unavailable.')
        return true
      } finally { clearTimeout(timeout) }
    } catch (error) {
      if (active === capture) stop()
      throw new Error('Could not capture Windows system audio. Check your output device and start again.')
    }
  }
  return { start, stop }
}
module.exports = { createRoomAudioCapture }
