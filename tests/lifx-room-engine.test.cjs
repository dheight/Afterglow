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
  assert.equal(sent[0].color.hue, 120)
  assert.equal(sent[0].transitionMs, 0)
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
  assert.equal(sent.at(-1).transitionMs, 0)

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
  assert.deepEqual(commands, [[first, 120, 0], [second, 120, 0]])
  assert.equal(bitmapReads, 1)
  await advance(240)
  assert.deepEqual(commands, [[first, 120, 0], [second, 120, 0]])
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
  assert.deepEqual(commands.at(-1), [off, 2280, 0])
  assert.equal(bitmapReads, captures.length)

  powered = [first, second]
  await advance(4320)
  assert.deepEqual(commands.slice(-2), [[first, 4320, 0], [second, 4320, 0]])
  engine.stop('test')
  await advance(5000)
  assert.deepEqual(commands.at(-1), [second, 4320, 0])
  assert.equal(engine.status().roomId, '')

  engine.deferScreenCapture()
  engine.start({ roomId: 'test', mode: 'screen', displayId: '1', fixtures: [{ id: first, x: .1, y: .9, z: .5 }] })
  const capturesBeforeReveal = captures.length
  await advance(5239)
  assert.equal(captures.length, capturesBeforeReveal)
  await advance(5240)
  assert.equal(captures.at(-1), 5240)
})
