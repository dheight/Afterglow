'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { createRoomMusicDetector } = require('../room-music.js')
const { createLifxRoomEngine } = require('../lifx-room-engine.cjs')

test('dominant note follows pitch while signal level follows waveform amplitude', () => {
  const sampleRate = 48000
  const fftSize = 4096
  const analyse = createRoomMusicDetector(sampleRate, fftSize)
  const spectrum = new Float32Array(fftSize / 2).fill(-Infinity)
  const wave = (hz, amplitude) => Float32Array.from({ length: fftSize },
    (_, i) => amplitude * Math.sin(2 * Math.PI * hz * i / sampleRate))
  const quiet = analyse(spectrum, wave(293.665, .05), 0).mix
  const loud = analyse(spectrum, wave(587.33, .2), 20).mix
  assert.equal(quiet.note, 2)
  assert.equal(loud.note, 2)
  assert.ok(loud.level > quiet.level)
  assert.equal(analyse(spectrum, wave(440, .1), 40).mix.note, 9)
  assert.deepEqual(analyse(spectrum, wave(440, 0), 60).mix, { level: 0, note: null })
})

test('Live Mix fixtures wait for stem signals and reject direct loopback packets', async () => {
  let now = 0
  let tick
  const writes = []
  const id = '000000000001'
  const engine = createLifxRoomEngine({
    now: () => now, schedule(fn) { tick = fn }, clear() {},
    lifx: {
      lights: async () => ({ lights: [{ id, power: true }] }),
      async sendScreenColor(change) { writes.push(change); return true },
    },
  })
  engine.start({ roomId: 'room', mode: 'stem-lights',
    fixtures: [{ id, x: .5, y: .5, z: 0, musicChannel: 'guitar', stemSensitivity: 200 }] })
  now = 20000
  tick()
  await new Promise(setImmediate)
  assert.equal(engine.status().mode, 'stem-lights')
  const signals = { guitar: { level: .8, note: 2 } }
  assert.equal(engine.pushInstruments({ roomId: 'room', signals }), false)
  assert.equal(engine.pushInstruments({ roomId: 'room', source: 'stem-lights', signals }), true)
  tick()
  await new Promise(setImmediate)
  assert.deepEqual(writes.map(({ brightness, color }) => [brightness, color.hue]), [[5, 122], [49, 60]])
})

test('Live Mix custom, theme and screen colors keep brightness tied to the assigned instrument', async () => {
  let now = 0
  let tick
  const writes = []
  const fixtures = ['custom', 'theme', 'screen'].map((stemColor, index) =>
    ({ id: '00000000000' + (index + 1), x: .5, y: .5, z: 0, musicChannel: 'guitar', stemColor, stemTint: '#00ff00' }))
  const engine = createLifxRoomEngine({
    now: () => now, schedule(fn) { tick = fn }, clear() {},
    screen: { getAllDisplays: () => [{ id: 1 }] },
    desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: {
      isEmpty: () => false, getSize: () => ({ width: 8, height: 8 }),
      toBitmap: () => Buffer.from(Array.from({ length: 64 }, () => [255, 0, 0, 255]).flat()),
    } }] },
    lifx: {
      lights: async () => ({ lights: fixtures.map(({ id }) => ({ id, power: true })) }),
      async sendScreenColor(change) { writes.push(change); return true },
    },
  })
  engine.start({ roomId: 'room', mode: 'stem-lights', displayId: '1', theme: 'forest', fixtures })
  tick()
  await new Promise(setImmediate)
  writes.length = 0
  now = 40
  engine.pushInstruments({ roomId: 'room', source: 'stem-lights', signals: { guitar: { level: .8, note: 2 } } })
  tick()
  await new Promise(setImmediate)
  assert.deepEqual(writes.map(({ brightness }) => brightness), [49, 49, 49])
  assert.deepEqual(writes[0].color, { hue: 120, saturation: 100 })
  assert.notEqual(writes[1].color.hue, 60)
  assert.deepEqual(writes[2].color, { hue: 240, saturation: 100 })
})

test('routed system audio produces a visible bass pulse even on a treble-side light', async () => {
  let now = 0
  let tick
  const writes = []
  const id = '000000000001'
  const engine = createLifxRoomEngine({
    now: () => now, schedule(fn) { tick = fn }, clear() {},
    lifx: {
      lights: async () => ({ lights: [{ id, power: true }] }),
      async sendScreenColor(change) { writes.push(change.brightness); return true },
    },
  })
  engine.start({ roomId: 'room', mode: 'audio', routedAudio: true, strength: 1, minimum: 0,
    fixtures: [{ id, x: .9, y: .5, z: 0 }] })
  tick()
  await new Promise(setImmediate)
  now = 46
  engine.pushAudio({ roomId: 'room', bands: [1, 0, 0] })
  tick()
  await new Promise(setImmediate)
  now = 180
  engine.pushAudio({ roomId: 'room', bands: [0, 0, 0] })
  tick()
  await new Promise(setImmediate)
  assert.ok(writes[1] > writes[0] + 20)
  assert.ok(writes[2] < writes[1] - 15)
})

test('an idle Concert View animates the selected theme without sending fixture commands', () => {
  let now = 0
  const id = '000000000001'
  const engine = createLifxRoomEngine({ now: () => now, lifx: {
    sendScreenColor() { assert.fail('A theme preview should not write to a fixture') },
  } })
  const fixture = { id, x: .2, y: .5, z: 0 }
  const settings = { theme: 'tealcoral', fixtures: [fixture], strength: .5 }
  const first = engine.preview('room', settings)
  now = 3000
  const second = engine.preview('room', settings)
  assert.notEqual(first[id].hue, second[id].hue)
  assert.ok(second[id].brightness > 0 && second[id].brightness <= 50)
  assert.deepEqual(engine.preview('room', { ...settings, fixtures: [{ ...fixture, includeInEffect: false }] }), {})
  assert.equal(engine.preview('room', { ...settings, theme: 'original' }), null)
})

test('visual reverb is independently switchable for lights on the same instrument', async () => {
  let now = 0
  let tick
  const outputs = new Map()
  const fixtures = ['000000000001', '000000000002'].map(id => ({ id, x: .5, y: .5, z: 0, musicChannel: 'guitar' }))
  const engine = createLifxRoomEngine({
    now: () => now, schedule(fn) { tick = fn }, clear() {},
    lifx: {
      lights: async () => ({ lights: fixtures.map(({ id }) => ({ id, power: true })) }),
      async sendScreenColor(change) { outputs.set(change.id, change.brightness); return true },
    },
  })
  engine.start({ roomId: 'room', mode: 'stem-lights', fixtures, minimum: 0 })
  const update = { roomId: 'room', id: fixtures[0].id, channel: 'guitar' }
  assert.equal(engine.setLightResponse({ ...update, enabled: true }), true)
  assert.equal(engine.setLightResponse({ ...update, channel: 'bass', enabled: true }), false)
  assert.equal(engine.setLightResponse({ ...update, trigger: 65 }), true)
  engine.pushInstruments({ roomId: 'room', source: 'stem-lights', signals: { guitar: { level: .4 } } })
  tick()
  await new Promise(setImmediate)
  assert.equal(outputs.get(fixtures[0].id), 0)
  assert.equal(outputs.get(fixtures[1].id), 24)
  now = 50
  engine.pushInstruments({ roomId: 'room', source: 'stem-lights', signals: { guitar: { level: 1 } } })
  tick()
  await new Promise(setImmediate)
  assert.deepEqual([...outputs.values()], [60, 60])
  now = 300
  tick()
  await new Promise(setImmediate)
  assert.ok(outputs.get(fixtures[0].id) > 0)
  assert.equal(outputs.get(fixtures[1].id), 0)
  engine.setLightResponse({ ...update, enabled: false })
  tick()
  await new Promise(setImmediate)
  assert.equal(outputs.get(fixtures[0].id), 0)
})

test('a kick-shaped onset produces one pulse and a sustained spectrum does not retrigger it', () => {
  const fftSize = 4096
  const analyse = createRoomMusicDetector(48000, fftSize)
  const spectrum = new Float32Array(fftSize / 2).fill(-Infinity)
  const wave = Float32Array.from({ length: fftSize }, (_, i) => .2 * Math.sin(i * .01))
  spectrum[5] = -12
  spectrum[10] = -31
  const onset = analyse(spectrum, wave, 0)
  assert.ok(onset.kick.level > .5)
  assert.equal(onset.snare, undefined)
  assert.equal(analyse(spectrum, wave, 120).kick, undefined)
})

test('room fixtures follow only their assigned channel and drum pulses return to the brightness floor', async () => {
  const ids = ['000000000001', '000000000002', '000000000003']
  let time = 0
  let next
  const writes = []
  const engine = createLifxRoomEngine({
    now: () => time, schedule(run) { next = run }, clear() {},
    lifx: {
      lights: async () => ({ lights: ids.map(id => ({ id, power: true })) }),
      async sendScreenColor(change) { writes.push(change); return true },
    },
  })
  engine.start({ roomId: 'room', mode: 'instruments', fixtures: ids.map((id, i) =>
    ({ id, x: 0, y: 0, z: 0, musicChannel: ['kick', 'mix'][i] })) })
  assert.equal(engine.pushInstruments({ roomId: 'elsewhere', signals: { kick: { level: 1 } } }), false)
  assert.equal(engine.pushInstruments({ roomId: 'room', signals: {
    kick: { level: 1 }, mix: { level: .5, note: 2 },
  } }), true)
  next()
  await new Promise(setImmediate)
  assert.deepEqual(writes.map(({ id, brightness, color }) => [id, brightness, color.hue]),
    [[ids[0], 60, 8], [ids[1], 32.5, 60]])
  writes.length = 0
  time = 132
  next()
  await new Promise(setImmediate)
  assert.deepEqual(writes.map(({ id, brightness }) => [id, brightness]), [[ids[0], 5]])
})
