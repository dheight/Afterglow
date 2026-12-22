const test = require('node:test')
const assert = require('node:assert/strict')
const { samplingRegion, samplingBands, samplingBandCount, screenPosition, tallLampScreenPreset, contains, hitTestMarker } = require('../room-sampling.js')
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

test('H6076 tall-lamp preset samples nearly the full screen height without changing its horizontal mapping', () => {
  const fixture = { x: .42, y: .5, z: .4 }
  const placement = { left: .2, right: .8, bottom: .1, top: .9 }
  const profile = tallLampScreenPreset(fixture, placement)
  assert.ok(Math.abs(profile.screenX - .3666667) < .001)
  assert.equal(profile.screenY, .5)
  assert.deepEqual(profile.sampleRegion, { shape: 'box', width: .32, height: .92 })
  assert.equal(profile.screenProfile, 'govee-h6076-tall')
  const region = samplingRegion({ ...fixture, ...profile }, placement)
  assert.ok(Math.abs((region.bottom - region.top) - .92) < .001)
})

test('H6076 experimental zones divide the selected screen ROI evenly and allow either packet orientation', () => {
  const fixture = { screenX: .62, screenY: .5, sampleRegion: { shape: 'box', width: .4, height: .8 } }
  const placement = { left: 0, right: 1, bottom: 0, top: 1 }
  const bottomFirst = samplingBands(fixture, placement, 1, 14, 'bottom')
  const topFirst = samplingBands(fixture, placement, 1, 14, 'top')
  assert.equal(bottomFirst.length, 14)
  assert.ok(bottomFirst[0].y > bottomFirst.at(-1).y, 'packet index zero defaults to the bottom sample band')
  assert.ok(topFirst[0].y < topFirst.at(-1).y, 'top-first reverses the vertical mapping')
  assert.equal(bottomFirst[0].x, .62, 'all lamp zones share the selected screen-side horizontal placement')
  assert.ok(Math.abs(bottomFirst[0].bottom - bottomFirst[0].top - .8 / 14) < 1e-10)
  assert.equal(contains(bottomFirst[0], .62, bottomFirst[0].y), true)
  assert.equal(contains(bottomFirst[0], .62, .5), false)
  assert.throws(() => samplingBands(fixture, placement, 1, 55), /1 and 54/)
})

test('H6076 requested screen zones are capped by available analysis rows so no sample band is empty', () => {
  const roi = { top: .04, bottom: .96 }
  assert.equal(samplingBandCount(roi, 54, 54), 49, 'a 92%-height ROI in a 54-row frame has 49 distinct sample rows')
  assert.equal(samplingBandCount({ top: .27, bottom: .73 }, 54, 54), 24, 'smaller sample scale reduces effective screen bands')
  assert.equal(samplingBandCount(roi, 54, 14), 14, 'the default 14 zones remains unchanged')
})

test('H6076 segmented bands respect the user drawn circular sampling region', () => {
  const fixture = { screenX: .5, screenY: .5, sampleRegion: { shape: 'circle', width: .8, height: .8 } }
  const band = samplingBands(fixture, { left: 0, right: 1, bottom: 0, top: 1 }, 1, 4, 'bottom')[0]
  assert.equal(contains(band, .5, band.y), true)
  assert.equal(contains(band, .1, band.y), false, 'band samples stay clipped to a circular ROI')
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
