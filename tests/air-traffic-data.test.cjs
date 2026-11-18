'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const { createAirTraffic } = require('../air-traffic-data.cjs')

const region = { latitude: 45.8399, longitude: -119.7006, radius: 180 }
const apiResult = (_key, _duration, loader) => loader()

test('Air Traffic uses the fallback during the primary feed cooldown', async () => {
  const calls = []
  let time = 1000
  let primaryUp = false
  const load = createAirTraffic({ apiResult, now: () => time, async jsonFetch(url, name, options) {
    calls.push(name)
    assert.ok(url.endsWith('/45.840/-119.701/180'))
    assert.equal(options.retry, false)
    if (name === 'adsb.lol' && !primaryUp) throw new Error('Offline')
    return { ac: [{ hex: 'a12345', lat: 45.8, lon: -119.7, alt_baro: 'ground' }] }
  } })
  const first = await load(region)
  assert.equal(first.provider, 'Airplanes.live')
  assert.equal(first.aircraft[0].altitude, 0)
  assert.equal((await load(region)).provider, 'Airplanes.live')
  assert.deepEqual(calls, ['adsb.lol', 'Airplanes.live', 'Airplanes.live'])
  primaryUp = true
  time += 60000
  assert.equal((await load(region)).provider, 'adsb.lol')
})

test('a dual feed outage resolves as a status without repeating failed requests', async () => {
  let calls = 0
  const load = createAirTraffic({ apiResult, now: () => 1000, async jsonFetch() {
    calls++
    throw new Error('Offline')
  } })
  const outage = { error: 'Aircraft feeds are temporarily unavailable.', retryAt: 61000 }
  assert.deepEqual(await load(region), outage)
  assert.deepEqual(await load(region), outage)
  assert.equal(calls, 2)
})
