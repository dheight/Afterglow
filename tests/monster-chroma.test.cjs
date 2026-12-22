'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { createMonsterChroma, toBgr } = require('../monster-chroma.cjs')

function makeBridge(fetch, { now = Date.now } = {}) {
  return createMonsterChroma({ fetch, now, schedule: () => ({ unref() {} }), clear() {} })
}

test('Neon manual control opens a local ChromaLink session and sends the same color to five zones', async () => {
  const requests = []
  const bridge = makeBridge(async (url, options) => {
    requests.push({ url: String(url), options })
    if (options.method === 'POST') return Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' })
    return Response.json({ result: 0 })
  })

  const result = await bridge.setLight({ power: true, color: { hue: 0, saturation: 100 } })
  assert.equal(result.accepted, true)
  assert.equal(bridge.state().label, 'Neon')
  assert.equal(bridge.state().power, true)
  assert.deepEqual(requests.map(({ options }) => options.method), ['POST', 'PUT'])
  const body = JSON.parse(requests[1].options.body)
  assert.equal(requests[1].url, 'http://localhost:54235/razer/chromasdk/session/qa/chromalink')
  assert.equal(body.effect, 'CHROMA_CUSTOM')
  assert.deepEqual(body.param, Array(5).fill(toBgr({ hue: 0, saturation: 100, brightness: 100 })))
})

test('Neon power off sends five black zones while retaining its chosen brightness', async () => {
  const requests = []
  const bridge = makeBridge(async (_url, options) => {
    requests.push(options)
    return options.method === 'POST'
      ? Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' })
      : Response.json({ result: 0 })
  })
  await bridge.setLight({ power: true, brightness: 62, color: { hue: 210, saturation: 84 } })
  await bridge.setLight({ power: false })
  assert.equal(bridge.state().power, false)
  assert.equal(bridge.state().brightness, 62)
  assert.deepEqual(JSON.parse(requests.at(-1).body).param, Array(5).fill(0))
})

test('Neon preview coalesces changes while one Chroma request is still in flight', async () => {
  const requests = []
  let releaseWrite
  const writeBlocked = new Promise(resolve => { releaseWrite = resolve })
  const bridge = makeBridge(async (url, options) => {
    requests.push({ url: String(url), options })
    if (options.method === 'POST') return Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' })
    if (requests.filter(({ options: item }) => item.method === 'PUT').length === 1) await writeBlocked
    return Response.json({ result: 0 })
  })

  const first = bridge.setLight({ power: true, color: { hue: 10, saturation: 80 } })
  await new Promise(resolve => setImmediate(resolve))
  const second = bridge.setLight({ color: { hue: 80, saturation: 90 } })
  const third = bridge.setLight({ color: { hue: 160, saturation: 100 } })
  releaseWrite()
  await Promise.all([first, second, third])
  const writes = requests.filter(({ options }) => options.method === 'PUT')
  assert.equal(writes.length, 2)
  assert.deepEqual(JSON.parse(writes[1].options.body).param,
    Array(5).fill(toBgr({ hue: 160, saturation: 100, brightness: 100 })))
})

test('Neon rejects invalid colors and unsafe Chroma session addresses', async () => {
  const bridge = makeBridge(async () => Response.json({ uri: 'http://example.com/chroma/session' }))
  assert.throws(() => bridge.setLight({ color: { hue: 360, saturation: 80 } }), /valid Neon color/)
  await assert.rejects(bridge.setLight({ power: true }), /unsafe control address/)
})

test('Neon reports Chroma connection failures clearly', async () => {
  const bridge = makeBridge(async () => { throw new TypeError('connection refused') })
  await assert.rejects(bridge.setLight({ power: true }), /Start Monster Smart Desktop and Razer Synapse with Chroma enabled/)
})

test('Neon caches an unavailable Chroma connection briefly, then retries after backoff', async () => {
  let now = 1000
  let online = false
  let requests = 0
  const bridge = makeBridge(async (url, options) => {
    requests++
    if (!online) throw new TypeError('connection refused')
    if (options.method === 'POST') return Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' })
    return Response.json({ result: 0 })
  }, { now: () => now })

  await assert.rejects(bridge.setLight({ power: true }), /Could not reach Razer Chroma/)
  await assert.rejects(bridge.setLight({ color: { hue: 20, saturation: 80 } }), /Could not reach Razer Chroma/)
  assert.equal(requests, 1, 'unavailable drag previews do not hammer localhost during backoff')
  online = true
  now += 5001
  const result = await bridge.setLight({ power: true })
  assert.equal(result.accepted, true)
  assert.equal(requests, 3, 'one session creation and one color write occur after retry backoff')
})

test('rejected Chroma writes do not leave Neon showing a false applied state', async () => {
  const bridge = makeBridge(async (_url, options) => options.method === 'POST'
    ? Response.json({ uri: 'http://localhost:54235/razer/chromasdk/session/qa' })
    : Response.json({ result: 1 }))
  await assert.rejects(bridge.setLight({ power: true, color: { hue: 245, saturation: 85 } }), /rejected the Monster Neon color update/)
  assert.equal(bridge.state().power, false)
  assert.equal(bridge.state().hue, 0)
})
