'use strict'

const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { join } = require('node:path')

function createLiveStemMixer() {
  const python = join(__dirname, '.venv-live-stems', 'Scripts', 'python.exe')
  const worker = join(__dirname, 'live-stem-worker.py')
  const modelCache = join(__dirname, '.venv-live-stems', 'models')
  const setup = 'Set up live separation with npm run setup:live-stems, then refresh the devices.'
  const channels = ['vocals', 'drums', 'bass', 'guitar', 'guitarLeft', 'guitarRight', 'piano', 'other', 'master']
  let active
  let stopping
  let state = {}
  let lightingListener
  let lightingOwner
  let lastRoute
  const lightingTimers = new Set()
  let lightingLeadMs = 55

  function setLightingTiming(leadMs) {
    if (Number.isFinite(leadMs)) lightingLeadMs = Math.max(-200, Math.min(250, leadMs))
  }

  function setLightingListener(listener) {
    lightingListener = listener
    for (const timer of lightingTimers) clearTimeout(timer)
    lightingTimers.clear()
    if (active?.stdin.writable) active.stdin.write(JSON.stringify({ lighting: Boolean(listener) }) + '\n')
  }

  async function startLighting(listener, owner, leadMs) {
    setLightingTiming(leadMs ?? 55)
    setLightingListener(listener)
    if (stopping) await stopping
    if (lightingListener !== listener || active) return
    const choices = await devices()
    if (lightingListener !== listener || active) return
    const virtual = /CABLE Input|Virtual (?:Audio )?Cable|VoiceMeeter(?: AUX)? Input/i
    const current = choices.find(device => device.default)
    const capture = choices.find(device => device.id === lastRoute?.capture) ??
      (current && virtual.test(current.name) ? current : choices.find(device => /VoiceMeeter AUX Input/i.test(device.name))) ??
      choices.find(device => virtual.test(device.name))
    const output = choices.find(device => device.id === lastRoute?.output && device.id !== capture?.id) ??
      choices.find(device => device.default && device.id !== capture?.id && !virtual.test(device.name)) ??
      choices.find(device => /sony tv/i.test(device.name)) ??
      choices.find(device => device.id !== capture?.id && !virtual.test(device.name))
    if (!capture || !output) throw new Error('Enable a Voicemeeter or virtual cable input and a playback device for synchronized lights.')
    lightingOwner = owner
    start({ owner, capture: capture.id, output: output.id })
  }

  function stopLighting() {
    setLightingListener(undefined)
    const owner = lightingOwner
    lightingOwner = undefined
    if (owner && state.owner === owner) return stop(owner)
  }

  function launch(args, onMessage, onEnd) {
    const child = spawn(python, ['-B', '-u', worker, ...args], { windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', TORCH_HOME: modelCache } })
    child.stdin.on('error', () => {})
    child.stderr.resume()
    const lines = createInterface({ input: child.stdout })
    lines.on('line', line => {
      let message
      try { message = JSON.parse(line) } catch { return }
      onMessage(message)
    })
    child.once('error', () => onEnd(setup))
    child.once('close', () => onEnd())
    return child
  }

  async function devices() {
    if (process.platform !== 'win32') throw new Error('Live system mixing is available on Windows.')
    return new Promise((resolve, reject) => {
      const child = launch(['devices'], message => {
        if (message.devices) resolve(message.devices)
        else if (message.error) reject(new Error(message.error))
      }, error => reject(new Error(error || 'Windows audio devices could not be listed.')))
      const timeout = setTimeout(() => child.kill(), 10000)
      timeout.unref()
      child.once('close', () => clearTimeout(timeout))
    })
  }

  function start({ capture, output, owner, mix } = {}) {
    if (process.platform !== 'win32') throw new Error('Live system mixing is available on Windows.')
    if (![capture, output, owner].every(value => typeof value === 'string' && value && value.length < 250) || capture === output) {
      throw new Error('Choose two different Windows playback devices.')
    }
    if (active || stopping) throw new Error('A live mix is already running or restoring playback.')
    if (owner !== lightingOwner) lastRoute = { capture, output }
    state = { owner, capture, output, loading: true, stems: [], levels: {} }
    const child = launch(['mix', capture, output], message => {
      if (active !== child) return
      if (message.error) state = { owner, error: message.error }
      if (message.stems) state = { ...state, stems: message.stems, loading: false, device: message.device,
        windowSeconds: message.windowSeconds }
      if (typeof message.buffering === 'boolean') state.buffering = message.buffering
      if (Number.isInteger(message.underruns)) state.underruns = message.underruns
      if (Number.isInteger(message.captureGaps)) state.captureGaps = message.captureGaps
      if (Number.isFinite(message.inputPeak)) state.inputPeak = message.inputPeak
      if (Number.isInteger(message.inputFullScaleSamples)) state.inputFullScaleSamples = message.inputFullScaleSamples
      if (message.levels) state.levels = message.levels
      if (message.lighting && lightingListener) {
        const signals = message.lighting
        const bands = message.bands
        const delay = Number.isFinite(message.playbackMs) ? Math.max(0, Math.min(400, message.playbackMs - lightingLeadMs)) : 0
        const timer = setTimeout(() => {
          lightingTimers.delete(timer)
          if (active === child) lightingListener?.(signals, bands)
        }, delay)
        timer.unref()
        lightingTimers.add(timer)
      }
      if (message.output) Object.assign(state, { output: message.output, outputError: message.outputError })
    }, error => {
      if (active !== child) return
      active = undefined
      state = { owner, error: error || state.error || 'The live audio stream ended.' }

    })
    active = child
    setLightingListener(lightingListener)
    setMix(owner, mix)
    return state
  }

  function setMix(owner, mix) {
    if (owner !== state.owner || !active || !mix || typeof mix !== 'object') return false
    const gains = Object.fromEntries(channels.map(channel => {
      const value = mix[channel]
      return [channel, Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1]
    }))
    if (!active.stdin.writable || active.stdin.writableNeedDrain) return false
    active.stdin.write(JSON.stringify({ mix: { ...gains, dry: mix.dry === true } }) + '\n')
    return true
  }

  function selectOutput(owner, output) {
    if (owner !== state.owner || !active?.stdin.writable || !state.stems?.length || output === state.capture ||
        typeof output !== 'string' || !output || output.length >= 250) return false
    active.stdin.write(JSON.stringify({ output }) + '\n')
    return true
  }

  function stop(owner) {
    if (owner !== undefined && owner !== state.owner) return
    if (stopping) return stopping
    const child = active
    if (!child) { state = {}; return }
    stopping = new Promise(resolve => {
      const timeout = setTimeout(() => child.kill(), 10000)
      timeout.unref()
      child.once('close', () => {
        clearTimeout(timeout)
        state = state.error?.includes('restore Windows playback') ? state : {}
        stopping = undefined

        resolve()
      })
      child.stdin.end()
    })
    return stopping
  }

  function lightingStatus() {
    if (active) return { ready: Boolean(state.stems?.length && !state.buffering), starting: !state.error, error: state.error }
    return { ready: false, error: state.error }
  }

  return { devices, start, setMix, selectOutput, stop, startLighting, stopLighting, setLightingTiming, lightingStatus, status: () => state }
}

module.exports = { createLiveStemMixer }
