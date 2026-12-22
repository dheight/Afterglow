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

test('built-in color themes stay visibly saturated throughout the preview cycle', () => {
  let time = 0
  const engine = createLifxRoomEngine({ now: () => time })
  const fixtures = Array.from({ length: 11 }, (_, i) => ({
    id: String(i).padStart(12, '0'), x: 0, y: 0, z: i / 10,
  }))
  const themes = ['aurora', 'dusk', 'embers', 'ocean', 'ultraviolet', 'forest', 'rose', 'glacier',
    'candlelight', 'sunset', 'candy', 'burningforest', 'complementary', 'opposing', 'pastels',
    'peachmint', 'lavendercitrus', 'tealcoral', 'purpleorange', 'berrylime', 'arcticfire', 'tropical']
  for (const theme of themes) {
    for (time = 0; time <= 30000; time += 250) {
      const colors = Object.values(engine.preview('palette-preview', { theme, fixtures, strength: 1 }))
      assert.equal(colors.length, fixtures.length)
      assert.ok(colors.every(color => color.saturation >= 58 - 1e-6), `${theme} at ${time} ms`)
    }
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

test('sunset theme spans purple, pink, blue, and orange across fixtures and time', async () => {
  let time = 0
  let tick
  const sent = []
  const ids = Array.from({ length: 8 }, (_, index) => `00000000000${index + 1}`)
  const fixtures = ids.map((id, index) => ({ id, x: index / 7, y: (index % 3) / 2, z: .5 }))
  const engine = createLifxRoomEngine({
    now: () => time,
    schedule: run => { tick = run; return 'tick' },
    clear() {},
    lifx: {
      lights: async () => ({ lights: ids.map(id => ({ id, power: true })) }),
      setLight: async change => { sent.push(change) },
    },
  })
  engine.start({ roomId: 'sunset-palette', mode: 'breathe', theme: 'sunset', fixtures })
  tick()
  await new Promise(setImmediate)
  const firstFrame = new Map(sent.map(({ id, color }) => [id, color.hue]))
  const family = hue => {
    if (hue >= 250 && hue < 315) return 'purple'
    if (hue >= 315 || hue < 10) return 'pink'
    if (hue >= 195 && hue < 250) return 'blue'
    if (hue >= 10 && hue < 60) return 'orange'
    return 'other'
  }
  const observed = new Set([...firstFrame.values()].map(family))
  time = 900
  tick()
  await new Promise(setImmediate)
  const laterFrame = new Map(sent.slice(-ids.length).map(({ id, color }) => [id, color.hue]))
  for (const name of ['purple', 'pink', 'blue', 'orange']) {
    assert.ok(observed.has(name) || [...laterFrame.values()].some(hue => family(hue) === name), `sunset includes ${name}`)
  }
  assert.ok(ids.some(id => Math.abs(laterFrame.get(id) - firstFrame.get(id)) > 0.1), 'palette varies over time')
  for (const [id, hue] of [...firstFrame, ...laterFrame]) {
    assert.ok(Number.isFinite(hue) && hue >= 0 && hue < 360, `valid hue for ${id}`)
  }
  engine.stop()
})

test('lights excluded from the effect are never refreshed or sent effect colors', async () => {
  let tick
  const sent = []
  const discovered = []
  const included = '000000000001'
  const excluded = '000000000002'
  const engine = createLifxRoomEngine({
    schedule: run => { tick = run; return 'tick' },
    clear() {},
    lifx: {
      lights: async () => { discovered.push('refresh'); return { lights: [
        { id: included, power: true }, { id: excluded, power: true },
      ] } },
      setLight: async change => { sent.push(change.id) },
    },
  })
  engine.start({ roomId: 'effect-membership', mode: 'breathe', fixtures: [
    { id: included, x: 1.8, y: 1.05, z: .5, includeInEffect: true },
    { id: excluded, x: .7, y: .5, z: .5, includeInEffect: false },
  ] })
  tick()
  await new Promise(setImmediate)
  assert.deepEqual(discovered, ['refresh'])
  assert.deepEqual(sent, [included])
  assert.equal(engine.status().updating, 1)
  engine.stop()
  assert.throws(() => engine.start({ roomId: 'none-included', mode: 'breathe', fixtures: [
    { id: excluded, x: .7, y: .5, z: .5, includeInEffect: false },
  ] }), /Place a LIFX light to start/)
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

function screenHarness(screenDefault, mode = 'screen', fixtureOptions = {}) {
  let time = 0
  let tick
  let pixels = [[0, 0, 255, 255]]
  const sent = []
  const id = fixtureOptions.id || '000000000001'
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
      sendScreenColor: async (change, transitionMs, options) => { sent.push({ ...change, transitionMs, options }); return true },
    },
  })
  engine.start({ roomId: 'noise', mode, displayId: '1', captureMethod: 'frame', screenDefault,
    fixtures: [{ id, x: .5, y: .5, z: .5, screenX: .5, screenY: .5, ...fixtureOptions }] })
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

test('H6076 tall-lamp profile requests smooth per-fixture Govee retargeting only for Govee IDs', async () => {
  const options = { id: 'govee:1f80c5323236724e', screenProfile: 'govee-h6076-tall' }
  const { engine, sent, frame } = screenHarness(false, 'screen', options)
  await frame([[0, 0, 255, 255]], 33)
  await frame([[255, 0, 0, 255]], 66)
  assert.equal(sent.length, 2)
  assert.deepEqual(sent.at(-1).options, { smooth: true })
  engine.stop()

  const lifx = screenHarness(false, 'screen', { screenProfile: 'govee-h6076-tall' })
  await lifx.frame([[0, 0, 255, 255]], 33)
  await lifx.frame([[255, 0, 0, 255]], 66)
  assert.deepEqual(lifx.sent.at(-1).options, { smooth: false })
  lifx.engine.stop()
})

test('H6076 segmented screen profile samples vertical bands in explicit bottom-first or top-first order', async () => {
  const width = 2, height = 14
  const pixels = Buffer.from(Array.from({ length: height }, (_, row) => Array.from({ length: width }, () =>
    row < 7 ? [0, 0, 255, 255] : [255, 0, 0, 255]).flat()).flat())
  const makeEngine = (segmentFirst) => {
    let tick
    let time = 33
    const sent = []
    const engine = createLifxRoomEngine({
      schedule: run => { tick = run; return 1 }, clear() {}, now: () => time,
      screen: { getAllDisplays: () => [{ id: 1 }] },
      screenCapture: { takeFrame: () => ({ width, height, bitmap: pixels, capturedAt: time }), setFrameListener() {}, stop() {} },
      lifx: {
        lights: async () => ({ lights: [{ id: 'govee:1f80c5323236724e', power: true }] }),
        sendScreenSegments: async update => { sent.push(update); return true },
      },
    })
    engine.start({ roomId: `segment-${segmentFirst}`, mode: 'screen', displayId: '1', captureMethod: 'frame',
      screenPlacement: { left: 0, right: 1, bottom: 0, top: 1 },
      fixtures: [{ id: 'govee:1f80c5323236724e', sku: 'H6076', x: .5, y: .5, z: .5,
        screenX: .5, screenY: .5, sampleRegion: { shape: 'box', width: 1, height: 1 },
        screenProfile: 'govee-h6076-segmented', segmentZones: 14, segmentFirst }],
      strength: 1, minimum: 0,
    })
    return { engine, sent, async frame(at) { time = at; tick(); await new Promise(setImmediate) } }
  }
  const bottom = makeEngine('bottom')
  await bottom.frame(33)
  assert.equal(bottom.sent.length, 1)
  assert.equal(bottom.sent[0].colors.length, 14)
  assert.ok(bottom.sent[0].colors[0].hue > 220 && bottom.sent[0].colors[0].hue < 250, 'first packet band samples the bottom blue half')
  assert.ok(bottom.sent[0].colors.at(-1).hue < 20 || bottom.sent[0].colors.at(-1).hue > 340, 'last packet band samples the top red half')
  bottom.engine.stop()

  const top = makeEngine('top')
  await top.frame(33)
  assert.ok(top.sent[0].colors[0].hue < 20 || top.sent[0].colors[0].hue > 340, 'top-first makes the first packet band sample the screen top')
  assert.ok(top.sent[0].colors.at(-1).hue > 220 && top.sent[0].colors.at(-1).hue < 250)
  top.engine.stop()
})

test('H6076 segmented screen easing advances per frame and reaches the latest stable target', async () => {
  const width = 14, height = 14
  let pixels = Buffer.from(Array.from({ length: height }, () => Array.from({ length: width }, () => [0, 0, 255, 255]).flat()).flat())
  let time = 33
  let tick
  const sent = []
  const engine = createLifxRoomEngine({
    schedule: run => { tick = run; return 1 }, clear() {}, now: () => time,
    screen: { getAllDisplays: () => [{ id: 1 }] },
    screenCapture: { takeFrame: () => ({ width, height, bitmap: pixels, capturedAt: time }), setFrameListener() {}, stop() {} },
    lifx: {
      lights: async () => ({ lights: [{ id: 'govee:1f80c5323236724e', power: true }] }),
      sendScreenSegments: async update => { sent.push(update.colors); return true },
    },
  })
  engine.start({ roomId: 'segment-ease', mode: 'screen', displayId: '1', captureMethod: 'frame',
    screenPlacement: { left: 0, right: 1, bottom: 0, top: 1 },
    fixtures: [{ id: 'govee:1f80c5323236724e', sku: 'H6076', x: .5, y: .5, z: .5,
      screenX: .5, screenY: .5, sampleRegion: { shape: 'box', width: 1, height: 1 },
      screenProfile: 'govee-h6076-segmented', segmentZones: 1, segmentFirst: 'bottom' }],
    strength: 1, minimum: 0,
  })
  const frame = async (at) => { time = at; tick(); await new Promise(setImmediate) }
  await frame(33)
  const initial = sent[0][0]
  pixels = Buffer.from(Array.from({ length: height }, () => Array.from({ length: width }, () => [255, 0, 0, 255]).flat()).flat())
  await frame(66)
  assert.equal(sent.length, 1, 'new target begins from the current color with a short easing interval')
  await frame(99)
  assert.equal(sent.length, 2)
  assert.notEqual(sent.at(-1)[0].hue, initial.hue)
  await frame(132)
  await frame(165)
  await frame(198)
  assert.ok(sent.at(-1)[0].hue > 220 && sent.at(-1)[0].hue < 250, 'the eased output lands on the full latest blue target')
  engine.stop()
})

test('both screen profiles reject tiny jitter, release accumulated ramps, and send clear changes immediately', async () => {
  for (const screenDefault of [false, true]) {
    const { engine, sent, frame } = screenHarness(screenDefault)
    await frame([[0, 0, 255, 255]], 33)
    assert.equal(sent.length, 1)
    await frame([[2, 0, 255, 255]], 66)
    await frame([[0, 2, 255, 255]], 99)
    assert.equal(sent.length, 1, 'small jitter remains inside the deadband')
    await frame([[0, 0, 252, 255]], 132)
    assert.equal(sent.length, 1, 'a small one-frame change remains suppressed')
    await frame([[0, 0, 248, 255]], 165)
    assert.equal(sent.length, 2, 'a meaningful accumulated ramp escapes the deadband immediately')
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
    assert.equal(sent.at(-1).transitionMs, 75,
      'both profiles preserve capture timing while using a short retargetable fade')
    engine.stop()
  }
})

test('screen sync retargets each captured color immediately with a short per-frame fade', async () => {
  const { engine, sent, frame } = screenHarness(false)
  await frame([[0, 0, 255, 255]], 33)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].color.hue, 0)
  assert.equal(sent[0].transitionMs, 0, 'there is no previous target to transition from')

  await frame([[255, 0, 0, 255]], 66)
  assert.equal(sent.length, 2, 'the new target is sent on the same captured frame')
  assert.equal(sent[1].color.hue, 240, 'the sampled target is not blended toward the prior hue')
  assert.equal(sent[1].transitionMs, 50, '30 fps frames get a short overlapping hardware fade')

  await frame([[0, 255, 0, 255]], 99)
  assert.equal(sent.length, 3, 'rapid changes do not wait for the prior hardware fade')
  assert.equal(sent[2].color.hue, 120, 'the latest frame replaces intermediate targets')
  assert.equal(sent[2].transitionMs, 50)

  await frame([[255, 0, 0, 255]], 219)
  assert.equal(sent.length, 4)
  assert.equal(sent[3].color.hue, 240)
  assert.equal(sent[3].transitionMs, 75, '120 ms snapshots use a capped fade')
  engine.stop()
})

test('screen sync holds sub-threshold gradual noise for 500 ms while decisive changes remain immediate', async () => {
  const { engine, sent, frame } = screenHarness(false)
  await frame([[240, 240, 240, 255]], 33)
  assert.equal(sent.length, 1)
  await frame([[238, 238, 238, 255]], 66)
  await frame([[236, 236, 236, 255]], 99)
  assert.equal(sent.length, 1, 'the small deadband still filters early jitter')
  await frame([[235, 235, 235, 255]], 132)
  await frame([[235, 235, 235, 255]], 198)
  await frame([[235, 235, 235, 255]], 300)
  await frame([[235, 235, 235, 255]], 531)
  assert.equal(sent.length, 1, 'repeated sub-threshold pixel noise stays quiet before the 500 ms refresh')
  await frame([[255, 0, 0, 255]], 532)
  assert.equal(sent.length, 2, 'a clear color change sends on the current frame')
  assert.equal(sent.at(-1).transitionMs, 45)
  await frame([[255, 0, 0, 255]], 1031)
  assert.equal(sent.length, 2, 'a static target does not resend before 500 ms')
  await frame([[255, 0, 0, 255]], 1032)
  assert.equal(sent.length, 3, 'periodic refresh remains at 500 ms')
  engine.stop()
})

test('Concert keeps its frame-based adaptive transition instead of Screen Sync fade', async () => {
  const { engine, sent, frame } = screenHarness(false, 'concert')
  await frame([[0, 0, 255, 255]], 33)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].transitionMs, 120)
  engine.stop()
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
  assert.equal(sent[0].transitionMs, 0, 'the first target does not wait for a prior color')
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
  assert.equal(sent.at(-1).transitionMs, 75, 'slower captures use the capped firmware fade')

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

test('stream screen sync targets each light per frame independently when another light send is pending', async () => {
  let time = 0
  let scheduled
  let latestFrame
  let notifyFrame
  let releaseFirst
  const sends = []
  const [first, second] = ['000000000001', '000000000002']
  const engine = createLifxRoomEngine({
    now: () => time,
    schedule: run => { scheduled = run; return 'frame-tick' },
    clear: () => { scheduled = undefined },
    screen: { getAllDisplays: () => [{ id: 1 }] },
    screenCapture: {
      takeFrame() {
        const frame = latestFrame
        latestFrame = undefined
        return frame
      },
      setFrameListener(listener) { notifyFrame = listener },
      stop() {},
    },
    lifx: {
      async lights() { return { lights: [first, second].map(id => ({ id, power: true })) } },
      async sendScreenColor({ id, color }) {
        sends.push({ id, time, hue: color.hue })
        if (id === first && sends.filter(send => send.id === first).length === 1) {
          await new Promise(resolve => { releaseFirst = resolve })
        }
        return true
      },
    },
  })

  engine.start({ roomId: 'independent-stream', mode: 'screen', displayId: '1', captureMethod: 'frame',
    fixtures: [
      { id: first, x: .25, y: .5, z: .5, screenX: .25, screenY: .5 },
      { id: second, x: .75, y: .5, z: .5, screenX: .75, screenY: .5 },
    ] })

  const frameAt = async (at, left, right) => {
    time = at
    latestFrame = { width: 2, height: 1,
      bitmap: Buffer.from([...left, 255, ...right, 255]), capturedAt: at, producer: 'frame' }
    if (at !== 33) notifyFrame('1')
    const run = scheduled
    scheduled = undefined
    assert.equal(typeof run, 'function', `frame at ${at}ms schedules a lighting tick`)
    run()
    await new Promise(setImmediate)
  }

  await frameAt(33, [0, 0, 255], [255, 0, 0])
  await frameAt(66, [0, 255, 0], [0, 255, 0])
  await frameAt(99, [255, 0, 0], [0, 0, 255])
  await frameAt(132, [0, 0, 255], [255, 0, 0])

  assert.deepEqual(sends.filter(send => send.id === first).map(send => send.time), [33],
    'a delayed send blocks only its own light')
  assert.deepEqual(sends.filter(send => send.id === second).map(send => send.time), [33, 66, 99, 132],
    'the other light receives each meaningful 33 ms stream frame')
  assert.ok(sends.filter(send => send.id === second).every(send => [0, 120, 240].includes(send.hue)))
  releaseFirst()
  engine.stop()
})

test('60 fps stream methods keep their higher cadence through the Room Studio scheduler', async () => {
  let time = 0
  let scheduled
  let delay
  let usedMethod
  const sends = []
  const id = '000000000001'
  const engine = createLifxRoomEngine({
    now: () => time,
    schedule(run, ms) { scheduled = run; delay = ms; return 'tick' },
    clear() { scheduled = undefined },
    screen: { getAllDisplays: () => [{ id: 1 }] },
    screenCapture: {
      takeFrame(_displayId, method) {
        usedMethod = method
        return { width: 1, height: 1, bitmap: Buffer.from([0, 0, 255, 255]), capturedAt: time, producer: 'frame' }
      },
      stop() {}, setFrameListener() {},
    },
    lifx: {
      async lights() { return { lights: [{ id, power: true }] } },
      async sendScreenColor(change) { sends.push(change); return true },
    },
  })

  for (const method of ['frame60', 'stream60']) {
    engine.start({ roomId: `target-${method}`, mode: 'screen', displayId: '1', captureMethod: method,
      fixtures: [{ id, x: .5, y: .5, z: .5 }] })
    assert.ok(Math.abs(delay - 1000 / 60) < .01, `${method} schedules at a 60 fps interval`)
    scheduled()
    await new Promise(setImmediate)
    assert.equal(usedMethod, method, 'the capture pipeline receives the selected method')
    assert.ok(sends.length >= 1)
    engine.stop()
  }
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
  assert.deepEqual(commands.at(-1), [off, 2280, 0], 'newly powered lights receive the current color directly')
  assert.equal(bitmapReads, captures.length)

  powered = [first, second]
  await advance(4320)
  assert.deepEqual(commands.slice(-2), [[first, 4320, 75], [second, 4320, 75]])
  engine.stop('test')
  await advance(5000)
  assert.deepEqual(commands.at(-1), [second, 4320, 75])
  assert.equal(engine.status().roomId, '')

  engine.deferScreenCapture()
  engine.start({ roomId: 'test', mode: 'screen', displayId: '1', fixtures: [{ id: first, x: .1, y: .9, z: .5 }] })
  const capturesBeforeReveal = captures.length
  await advance(5239)
  assert.equal(captures.length, capturesBeforeReveal)
  await advance(5240)
  assert.equal(captures.at(-1), 5240)
})
