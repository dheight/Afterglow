const test = require('node:test')
const assert = require('node:assert/strict')
const { samplingRegion, screenPosition, contains, hitTestMarker } = require('../room-sampling.js')
const { sampleZone, createLifxRoomEngine } = require('../lifx-room-engine.cjs')

test('explicit regions share clipped geometry, manual centers, and a physical circle on 16:9', () => {
  const fixture = { x: .9, y: .1, z: .1, screenX: .2, screenY: .3,
    sampleRegion: { shape: 'circle', width: .3, height: .3 } }
  const placement = { left: .3, right: .7, bottom: .2, top: .8 }
  assert.deepEqual(screenPosition(fixture, placement), { x: .2, y: .3 })
  const region = samplingRegion(fixture, placement, 1.5)
  assert.equal(region.left, 0)
  assert.ok(Math.abs(region.radiusX * 16 - region.radiusY * 9) < 1e-10)
  assert.equal(contains(region, region.x, region.y), true)
  assert.equal(contains(region, region.x + region.radiusX * .9, region.y + region.radiusY * .9), false)
  assert.equal(contains({ ...region, shape: 'box' }, region.x + region.radiusX * .9, region.y + region.radiusY * .9), true)
})

test('TV-map hit testing selects the light under the pointer without hitting distant markers', () => {
  const markers = [
    { id: 'light-a', x: .2, y: .3 },
    { id: 'light-b', x: .8, y: .7 },
  ]
  assert.equal(hitTestMarker(markers, .2, .3, 400, 225), 'light-a')
  assert.equal(hitTestMarker(markers, .8, .7, 400, 225), 'light-b')
  assert.equal(hitTestMarker(markers, .5, .5, 400, 225), '')
  assert.equal(hitTestMarker(markers, .2, .3, 0, 225), '')
})

test('explicit ROI never samples a hidden inset and narrow white regions remain white', () => {
  const width = 96, height = 54
  const image = {
    getSize: () => ({ width, height }),
    toBitmap: () => Buffer.from(Array.from({ length: width * height }, (_, index) =>
      Math.floor(index / width) < height * .85 ? [0, 0, 255, 255] : [0, 0, 0, 255]).flat()),
  }
  const region = { shape: 'box', width: .08, height: .08 }
  const selected = sampleZone(image, .5, 1, undefined, 1, region)
  assert.equal(selected.brightness, 3)
  assert.equal(selected.saturation, 0)
  assert.equal(sampleZone(image, .5, 1).saturation, 100, 'legacy external calls keep their previous edge behavior')
  const white = { ...image, toBitmap: () => Buffer.alloc(width * height * 4, 255) }
  for (const shape of ['box', 'circle']) {
    for (const [x, y] of [[.5, .5], [0, 0], [1, 1], [.337, .283]]) {
      assert.equal(sampleZone(white, x, y, undefined, .5, { shape, width: .02, height: .02 }).brightness, 100)
    }
  }
})

test('palette themes use opposing and pastel hues independently of the selected effect', async () => {
  let tick
  const sent = []
  const ids = ['000000000001', '000000000002']
  const engine = createLifxRoomEngine({
    schedule: run => { tick = run; return 1 }, clear() {}, now: () => 0,
    lifx: {
      lights: async () => ({ lights: ids.map(id => ({ id, power: true })) }),
      setLight: async color => { sent.push(color) },
    },
  })
  engine.start({ roomId: 'palette', mode: 'breathe', theme: 'complementary',
    fixtures: ids.map((id, index) => ({ id, x: index ? .9 : .1, y: .5, z: .5 })) })
  tick()
  await new Promise(setImmediate)
  const hues = sent.map(color => color.color.hue).sort((a, b) => a - b)
  assert.ok(hues[0] < 30 || hues[0] > 345, `warm palette hue was ${hues[0]}`)
  assert.ok(hues[1] > 180 && hues[1] < 235, `blue palette hue was ${hues[1]}`)
  engine.stop()
  sent.length = 0
  engine.start({ roomId: 'palette', mode: 'ripple', theme: 'pastels',
    fixtures: ids.map((id, index) => ({ id, x: index ? .9 : .1, y: .5, z: .5 })) })
  tick()
  await new Promise(setImmediate)
  assert.ok(sent.every(color => color.color.saturation >= 30 && color.color.saturation <= 45))
  assert.notEqual(sent[0].color.hue, sent[1].color.hue)
  engine.stop()
})
