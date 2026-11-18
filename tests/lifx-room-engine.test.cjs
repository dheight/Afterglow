'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { createLifxRoomEngine, sampleZone, sceneColor, concertPalette } = require('../lifx-room-engine.cjs')

test('new room effects respond to every placement axis and advance with time', () => {
  const origin = { x: .25, y: .25, z: .25 }
  const sampled = [{ hue: 330, saturation: 90, brightness: 75 }]
  for (const mode of ['concert', 'spotlight', 'ripple', 'comet', 'cascade', 'embers', 'ocean', 'ultraviolet']) {
    const initial = sceneColor(mode, origin, .4, undefined, sampled)
    for (const axis of ['x', 'y', 'z']) {
      assert.notDeepEqual(sceneColor(mode, { ...origin, [axis]: .7 }, .4, undefined, sampled), initial, `${mode} reacts to ${axis}`)
    }
    assert.notDeepEqual(sceneColor(mode, origin, .8, undefined, sampled), initial)
  }
})

test('multi-color themes blend continuously and purple-orange keeps both color families', async () => {
  let time = 0
  let tick
  const sent = []
  const ids = ['000000000001', '000000000002']
  const engine = createLifxRoomEngine({
    now: () => time,
    schedule: run => { tick = run; return 'tick' },
    clear() {},
    lifx: {
      lights: async () => ({ lights: ids.map(id => ({ id, power: true })) }),
      setLight: async change => { sent.push(change) },
    },
  })
  engine.start({ roomId: 'palette-blend', mode: 'breathe', theme: 'purpleorange', fixtures: [
    { id: ids[0], x: .1, y: .5, z: .5 }, { id: ids[1], x: .8, y: .5, z: .5 },
  ] })
  tick()
  await new Promise(setImmediate)
  const initial = new Map(sent.map(({ id, color }) => [id, color.hue]))
  assert.ok(initial.get(ids[0]) > 280 && initial.get(ids[0]) < 340, `purple fixture hue was ${initial.get(ids[0])}`)
  assert.ok(initial.get(ids[1]) < 55 || initial.get(ids[1]) > 345, `orange fixture hue was ${initial.get(ids[1])}`)
  assert.notEqual(initial.get(ids[0]), initial.get(ids[1]))
  time = 1000
  tick()
  await new Promise(setImmediate)
  const later = new Map(sent.slice(-2).map(({ id, color }) => [id, color.hue]))
  assert.notEqual(later.get(ids[0]), initial.get(ids[0]), 'palette hues should move between their source colors')
  assert.notEqual(later.get(ids[1]), initial.get(ids[1]), 'palette hues should move between their source colors')
  engine.stop()
})

test('MilkDrop-inspired audio lighting reacts to bass, mids, treble, and fixture position', () => {
  const position = { x: .15, y: .5, z: .5 }
  const bass = sceneColor('visualizer', position, 1, [1, .2, .1])
  const mid = sceneColor('visualizer', position, 1, [.1, 1, .1])
  const treble = sceneColor('visualizer', position, 1, [.1, .2, 1])
  const right = sceneColor('visualizer', { ...position, x: .85 }, 1, [1, .2, .1])
  assert.notDeepEqual(bass, mid)
  assert.notDeepEqual(mid, treble)
  assert.notDeepEqual(bass, right, 'the light show should sweep across room placement')
  assert.ok(bass.brightness > 20)
})

test('concert only uses colors present in the whole frame and treats black as darkness', () => {
  const light = { x: .15, y: .5, z: .5 }
  const paletteFor = (pixels) => concertPalette({ bitmap: Buffer.from(pixels.flat()) })
  const black = [0, 0, 0, 255], red = [0, 0, 255, 255], blue = [255, 0, 0, 255], white = [255, 255, 255, 255]
  for (const elapsed of [.4, 10, 17]) {
    const redWash = sceneColor('concert', light, elapsed, undefined, paletteFor([red, black]))
    const whiteWash = sceneColor('concert', light, elapsed, undefined, paletteFor([white, black]))
    assert.equal(redWash.hue, 0)
    assert.equal(redWash.saturation, 100)
    assert.equal(whiteWash.saturation, 0)
    assert.equal(sceneColor('concert', light, elapsed, undefined, paletteFor([black])).brightness, 0)
  }
  const palette = paletteFor([red, blue, black])
  const left = sceneColor('concert', light, .4, undefined, palette)
  const right = sceneColor('concert', { ...light, x: .85 }, .4, undefined, palette)
  assert.deepEqual([left.hue, right.hue].sort((a, b) => a - b), [0, 240])
  const show = (seed, style) => Array.from({ length: 16 }, (_, index) =>
    sceneColor('concert', light, index * 2.1, undefined, palette, { seed, style }))
  assert.deepEqual(show(417, 'auto'), show(417, 'auto'))
  assert.notDeepEqual(show(417, 'auto'), show(672, 'auto'))
  assert.notDeepEqual(show(417, 'smooth'), show(417, 'energetic'))
  for (const target of show(417, 'energetic')) {
    assert.equal([0, 240].includes(target.hue), true)
    assert.equal(target.brightness >= 0 && target.brightness <= 100, true)
  }
})

test('screen sampling selects a prominent local color without blending across a boundary', () => {
  const pixels = Array.from({ length: 16 }, (_, index) => index < 8 ? [0, 0, 255, 255] : [255, 0, 0, 255])
  const image = { getSize: () => ({ width: 16, height: 1 }), toBitmap: () => Buffer.from(pixels.flat()) }
  assert.equal(sampleZone(image, 0, .5).hue, 0)
  assert.equal([0, 240].includes(sampleZone(image, .5, .5).hue), true)
  assert.equal(sampleZone(image, 1, .5).hue, 240)
  assert.equal(sampleZone(image, .46, .5).hue, 0)
  assert.equal(sampleZone(image, .54, .5).hue, 240)
  const pinkAndBlack = { getSize: () => ({ width: 2, height: 1 }),
    toBitmap: () => Buffer.from([128, 0, 255, 255, 0, 0, 0, 255]) }
  assert.equal(Math.round(sampleZone(pinkAndBlack, .5, .5).hue), 330)
})

test('bezel sampling can pick up nearby picture color past a dark edge', () => {
  const pixels = Array.from({ length: 40 }, (_, row) => row < 34 ? [0, 0, 255, 255] : [0, 0, 0, 255])
  const image = { getSize: () => ({ width: 1, height: 40 }), toBitmap: () => Buffer.from(pixels.flat()) }
  const sample = sampleZone(image, .5, 1)
  assert.equal(sample.hue, 0)
  assert.equal(sample.saturation, 100)
  assert.equal(sample.brightness > 40, true)
  const black = { ...image, toBitmap: () => Buffer.from(Array(40).fill([0, 0, 0, 255]).flat()) }
  assert.equal(sampleZone(black, .5, 1).saturation, 0)
})

test('near-tied colors hold steady, but a clear new color wins immediately', () => {
  const pixels = Array.from({ length: 16 }, (_, column) => column < 8 ? [0, 0, 255, 255] : [255, 0, 0, 255])
  const image = { getSize: () => ({ width: 16, height: 1 }), toBitmap: () => Buffer.from(pixels.flat()) }
  const blue = { hue: 240, saturation: 100, brightness: 100 }
  assert.equal(sampleZone(image, .5, .5, blue).hue, 240)
  assert.equal(sampleZone(image, .46, .5, blue).hue, 0)
})

function screenHarness(screenDefault) {
  let time = 0
  let tick
  let pixels = [[0, 0, 255, 255]]
  const sent = []
  const id = '000000000001'
  const engine = createLifxRoomEngine({
    now: () => time,
    schedule: run => { tick = run; return 'tick' },
    clear: () => {},
    screen: { getAllDisplays: () => [{ id: 1 }] },
    screenCapture: {
      takeFrame: () => ({ width: pixels.length, height: 1, bitmap: Buffer.from(pixels.flat()), capturedAt: time }),
      setFrameListener() {},
      stop() {},
    },
    lifx: {
      lights: async () => ({ lights: [{ id, power: true }] }),
      sendScreenColor: async (change, transitionMs) => { sent.push({ ...change, transitionMs }); return true },
    },
  })
  engine.start({ roomId: 'noise', mode: 'screen', displayId: '1', captureMethod: 'frame', screenDefault,
    fixtures: [{ id, x: .5, y: .5, z: .5, screenX: .5, screenY: .5 }] })
  return {
    engine, sent,
    async frame(nextPixels, at) {
      pixels = nextPixels
      time = at
      tick()
      await new Promise(setImmediate)
    },
  }
}

test('both screen profiles reject tiny jitter while cumulative ramps and clear colors send immediately', async () => {
  for (const screenDefault of [false, true]) {
    const { engine, sent, frame } = screenHarness(screenDefault)
    await frame([[0, 0, 255, 255]], 33)
    assert.equal(sent.length, 1)
    await frame([[2, 0, 255, 255]], 66)
    await frame([[0, 2, 255, 255]], 99)
    await frame([[0, 0, 252, 255]], 132)
    assert.equal(sent.length, 1, 'small noise including the hue wrap does not restart transitions')
    await frame([[0, 0, 248, 255]], 165)
    assert.equal(sent.length, 2, 'brightness drift accumulates against the last sent color')
    await frame([[255, 0, 0, 255]], 198)
    assert.equal(sent.length, 3)
    assert.equal(sent.at(-1).color.hue, 240, 'a decisive color sends in the same frame')
    await frame([[0, 255, 0, 255]], 231)
    assert.equal(sent.length, 4, 'actual rapid content changes remain responsive')
    await frame([[235, 237, 236, 255]], 264)
    assert.deepEqual(sent.at(-1).color, { hue: 0, saturation: 0, kelvin: 9000 })
    await frame([[0, 0, 0, 255]], 297)
    assert.equal(sent.at(-1).brightness, 0)
    const count = sent.length
    await frame([[0, 0, 0, 255]], 330)
    assert.equal(sent.length, count)
    await frame([[0, 0, 0, 255]], 797)
    assert.equal(sent.length, count + 1, 'unchanged targets retain the periodic refresh')
    assert.equal(sent.at(-1).transitionMs, screenDefault ? 0 : 45)
    engine.stop()
  }
})

test('Default retains the dominant color across near ties but releases it when absent', async () => {
  const { engine, sent, frame } = screenHarness(true)
  const blue = [255, 0, 0, 255], red = [0, 0, 255, 255]
  await frame(Array(16).fill(blue), 33)
  await frame(Array.from({ length: 16 }, (_, column) => column < 8 ? red : blue), 66)
  assert.equal(sent.length, 1)
  await frame(Array(16).fill(red), 99)
  assert.equal(sent.length, 2)
  assert.equal(sent.at(-1).color.hue, 0)
  engine.stop()
})

test('wider sampling picks up prominent color around a narrow dark band', () => {
  const pixels = Array.from({ length: 100 }, (_, column) =>
    column >= 45 && column < 55 ? [0, 0, 0, 255] : [0, 0, 255, 255])
  const image = { getSize: () => ({ width: 100, height: 1 }), toBitmap: () => Buffer.from(pixels.flat()) }
  const previous = { hue: 0, saturation: 0, brightness: 3 }
  assert.equal(sampleZone(image, .5, .5, previous).saturation, 100)
  assert.equal(sampleZone(image, .5, .5, previous, .5).saturation, 0)
})

test('screen sync uses a stream frame and skips a tick without a new frame', async () => {
  let nextTick
  let tickDelay
  let notifyFrame
  let delivered = false
  let upperColor = [0, 255, 0, 255]
  let time = 120
  let stops = 0
  const sent = []
  const engine = createLifxRoomEngine({
    screen: { getAllDisplays: () => [{ id: 1 }] },
    screenCapture: {
      takeFrame(displayId, method) {
        assert.equal(displayId, '1')
        assert.equal(method, 'frame')
        if (delivered) return undefined
        delivered = true
        const pixels = Array.from({ length: 8 }, (_, row) => row < 4 ? upperColor : [0, 0, 255, 255])
        return { width: 1, height: 8, bitmap: Buffer.from(pixels.flat()), capturedAt: time, producer: 'frame' }
      },
      stop() { stops++ },
      setFrameListener(listener) { notifyFrame = listener },
    },
    schedule: (run, delay) => {
      nextTick = run
      tickDelay = delay
      return 'capture'
    },
    now: () => time,
    clear: (timer) => {
      if (timer === 'capture') nextTick = undefined
    },
    lifx: {
      async lights() { return { lights: ['000000000001', '000000000002'].map((id) => ({ id, power: true })) } },
      async sendScreenColor(change, transitionMs) { sent.push({ ...change, transitionMs }); return true },
    },
  })
  engine.start({ roomId: 'stream', mode: 'screen', displayId: '1', captureMethod: 'frame',
    screenPlacement: { left: .2, right: .8, bottom: .24, top: .58 },
    fixtures: [{ id: '000000000001', x: .5, y: .5, z: .5 },
      { id: '000000000002', x: .5, y: .5, z: .5, screenX: .5, screenY: .9 }] })
  assert.equal(Math.round(tickDelay), 33)
  nextTick()
  await new Promise(setImmediate)
  assert.equal(engine.status().captureMode, 'stream')
  assert.equal(engine.status().captureProducer, 'frame')
  assert.equal(engine.setSamplingArea({ roomId: 'other', percent: 60 }), false)
  assert.equal(engine.setSamplingArea({ roomId: 'stream', percent: 75 }), true)
  assert.equal(engine.setSamplingArea({ roomId: 'stream', percent: 300 }), true)
  assert.equal(engine.setSamplingArea({ roomId: 'stream', percent: 100 }), true)
  assert.equal(sent[0].color.hue, 120)
  assert.equal(sent[0].transitionMs, 45)
  assert.equal(sent[1].color.hue, 0)
  time = 153
  nextTick()
  await new Promise(setImmediate)
  assert.equal(sent.length, 2)
  delivered = false
  upperColor = [255, 0, 255, 255]
  time = 186
  notifyFrame('1')
  assert.equal(tickDelay, 0)
  nextTick()
  await new Promise(setImmediate)
  assert.equal(sent.at(-1).color.hue, 300)
  assert.equal(sent.at(-1).color.saturation, 100)
  assert.equal(sent.at(-1).transitionMs, 45)

  delivered = false
  upperColor = [235, 237, 236, 255]
  time = 219
  nextTick()
  await new Promise(setImmediate)
  assert.deepEqual(sent.at(-1).color, { hue: 0, saturation: 0, kelvin: 9000 })
  delivered = false
  upperColor = [0, 0, 0, 255]
  time = 252
  nextTick()
  await new Promise(setImmediate)
  assert.equal(sent.at(-1).brightness, 0)
  engine.stop('stream')
  assert.equal(nextTick, undefined)
  assert.equal(stops, 2)
})

test('screen sync sends each captured frame without waiting for slow fixtures', async () => {
  let time = 0
  const timers = new Map()
  const schedule = (run, delay) => {
    const id = Symbol()
    timers.set(id, { run, at: time + delay })
    return id
  }
  async function advance(target) {
    while (timers.size) {
      const [id, next] = [...timers].sort(([, a], [, b]) => a.at - b.at)[0]
      if (next.at > target) break
      time = next.at
      timers.delete(id)
      next.run()
      await new Promise(setImmediate)
    }
    time = target
  }

  const [first, second, off] = ['000000000001', '000000000002', '000000000003']
  let powered = [first, second]
  let discoveries = 0
  let bitmapReads = 0
  const captures = []
  const commands = []
  const engine = createLifxRoomEngine({
    now: () => time, schedule, clear: (id) => timers.delete(id),
    screen: { getAllDisplays: () => [{ id: 1 }] },
    desktopCapturer: {
      async getSources() {
        captures.push(time)
        return [{ display_id: '1', thumbnail: {
          isEmpty: () => false,
          getSize: () => ({ width: 2, height: 1 }),
          toBitmap: () => { bitmapReads++; return Buffer.from([0, 0, 255, 255, 255, 0, 0, 255]) },
        } }]
      },
    },
    lifx: {
      async lights() {
        discoveries++
        return { lights: [first, second, off].map((id) => ({ id, power: powered.includes(id) })) }
      },
      async sendScreenColor({ id, color }, transitionMs) {
        if (id === first) assert.equal(color.hue, 0)
        if (id === second) assert.equal(color.hue, 240)
        commands.push([id, time, transitionMs])
        if (id === first && time === 120) await new Promise((resolve) => schedule(resolve, 440))
        return true
      },
    },
  })

  engine.start({ roomId: 'test', mode: 'screen', displayId: '1',
    fixtures: [first, second, off, 'monster-neon'].map((id, index) => ({ id, x: [.1, .9, .5, .5][index], y: .9, z: .5 })) })
  await advance(120)
  assert.deepEqual(commands, [[first, 120, 45], [second, 120, 45]])
  assert.equal(bitmapReads, 1)
  await advance(240)
  assert.deepEqual(commands, [[first, 120, 45], [second, 120, 45]])
  assert.deepEqual(captures, [120, 240])
  assert.equal(engine.status().frameIntervalMs, 120)
  assert.equal(discoveries, 1)

  powered = [off]
  await advance(2159)
  assert.equal(discoveries, 1)
  await advance(2160)
  assert.equal(discoveries, 2)
  await advance(2280)
  assert.equal(engine.status().updating, 1)
  assert.deepEqual(commands.at(-1), [off, 2280, 45])
  assert.equal(bitmapReads, captures.length)

  powered = [first, second]
  await advance(4320)
  assert.deepEqual(commands.slice(-2), [[first, 4320, 45], [second, 4320, 45]])
  engine.stop('test')
  await advance(5000)
  assert.deepEqual(commands.at(-1), [second, 4320, 45])
  assert.equal(engine.status().roomId, '')

  engine.deferScreenCapture()
  engine.start({ roomId: 'test', mode: 'screen', displayId: '1', fixtures: [{ id: first, x: .1, y: .9, z: .5 }] })
  const capturesBeforeReveal = captures.length
  await advance(5239)
  assert.equal(captures.length, capturesBeforeReveal)
  await advance(5240)
  assert.equal(captures.at(-1), 5240)
})
