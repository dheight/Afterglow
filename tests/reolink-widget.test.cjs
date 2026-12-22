'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { createReolink, privateAddress, sanitizeRecord, readImageBody, MAX_IMAGE_BYTES } = require('../reolink.cjs')

function fakeStorage() {
  const values = new Map()
  return {
    values,
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (value) => Buffer.from(`encrypted:${value}`),
    decryptStringAsync: async (value) => value.toString().replace(/^encrypted:/, ''),
  }
}

function makeResponse(body = Buffer.from([0xff, 0xd8, 0xff]), type = 'image/jpeg', status = 200, headers = {}) {
  return new Response(body, { status, headers: { 'content-type': type, ...headers } })
}

test('Reolink accepts canonical private IPv4 only, rejecting DNS and WHATWG alternate IPv4 forms', () => {
  for (const host of ['10.0.0.8', '172.16.0.5', '172.31.255.254', '192.168.1.50', '127.0.0.1']) assert.equal(privateAddress(host), true, host)
  for (const host of ['010.0.0.1', '001.002.003.004', '8.8.8.8', '172.15.0.1', '172.32.0.1', '192.167.1.1',
    '2130706433', '127.1', 'camera.local', 'camera.lan', 'http://192.168.1.5']) assert.equal(privateAddress(host), false, host)
  assert.equal(sanitizeRecord({ host: '010.0.0.1' }).host, '')
})

test('Reolink encrypts passwords and never returns credentials or endpoint data to the renderer', async () => {
  const storage = fakeStorage()
  let config = {}
  const requests = []
  const reolink = createReolink({ safeStorage: storage, readConfig: () => config, writeConfig: (value) => { config = value },
    fetch: async (url, init) => { requests.push({ url: new URL(url), init }); return makeResponse() } })
  const camera = await reolink.save({ name: 'Living room', host: '192.168.1.50', port: 80, protocol: 'http', username: 'operator',
    password: 'sensitive pass', channel: 2, intervalSeconds: 2 })
  assert.equal(camera.configured, true)
  assert.equal(camera.persistent, true)
  assert.equal(JSON.stringify(camera).includes('sensitive'), false)
  assert.equal(JSON.stringify(camera).includes('192.168.1.50'), false)
  assert.equal(JSON.stringify(camera).includes('operator'), false)
  assert.equal(JSON.stringify(config).includes('sensitive pass'), false)
  assert.match(config[camera.id].protectedSecret, /^ZW5jcnlwdGVk/)
  const listed = await reolink.list()
  assert.deepEqual(Object.keys(listed[0]).sort(), ['channel', 'configured', 'id', 'intervalSeconds', 'model', 'name', 'persistent'].sort())
  const image = await reolink.snapshot(camera.id)
  assert.deepEqual(Object.keys(image).sort(), ['capturedAt', 'id', 'image'])
  assert.match(image.image, /^data:image\/jpeg;base64,/)
  assert.equal(requests[0].init.redirect, 'manual')
  assert.equal(requests[0].url.hostname, '192.168.1.50')
  assert.equal(requests[0].url.searchParams.get('user'), 'operator')
  assert.equal(requests[0].url.searchParams.get('password'), 'sensitive pass')
  assert.equal(requests[0].init.signal instanceof AbortSignal, true)
})

test('Reolink rejects redirects instead of following a credentialed request', async () => {
  const storage = fakeStorage()
  let config = {}
  let requested = 0
  const reolink = createReolink({ safeStorage: storage, readConfig: () => config, writeConfig: (value) => { config = value },
    fetch: async (_url, init) => { requested++; assert.equal(init.redirect, 'manual'); return new Response(null, { status: 302, headers: { location: 'https://8.8.8.8/snapshot' } }) } })
  const camera = await reolink.save({ name: 'Camera', host: '10.0.0.12', username: 'user', password: 'pw', intervalSeconds: 2 })
  await assert.rejects(reolink.snapshot(camera.id), /HTTP 302/)
  assert.equal(requested, 1)
})

test('Reolink bounds snapshot request time and reports a local timeout without exposing the URL', async () => {
  const storage = fakeStorage()
  let config = {}
  let timeoutMs = 0
  const reolink = createReolink({ safeStorage: storage, readConfig: () => config, writeConfig: (value) => { config = value },
    timeout: (ms) => { timeoutMs = ms; return AbortSignal.timeout(1) },
    fetch: async (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) })
  const camera = await reolink.save({ name: 'Slow camera', host: '192.168.1.53', username: 'admin', password: 'secret' })
  await assert.rejects(reolink.snapshot(camera.id), /Could not reach the camera/)
  assert.equal(timeoutMs, 9000)
})

test('Reolink accepts bounded JPEG/PNG snapshots and rejects unexpected MIME and oversized bodies', async () => {
  const png = await readImageBody(makeResponse(Buffer.alloc(32), 'image/png'))
  assert.equal(png.length, 32)
  await assert.rejects(readImageBody(makeResponse(Buffer.alloc(0), 'image/jpeg')), /empty/i)
  const storage = fakeStorage()
  let config = {}
  const reolink = createReolink({ safeStorage: storage, readConfig: () => config, writeConfig: (value) => { config = value },
    fetch: async () => makeResponse('{}', 'application/json') })
  const camera = await reolink.save({ name: 'Bad MIME', host: '192.168.1.54', username: 'admin', password: 'secret' })
  await assert.rejects(reolink.snapshot(camera.id), /did not return a JPEG/)
  const tooLarge = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(MAX_IMAGE_BYTES + 1)); controller.close() } }),
    { status: 200, headers: { 'content-type': 'image/jpeg' } })
  await assert.rejects(readImageBody(tooLarge), /larger than 3 MiB/)
})

test('Reolink enforces visible-widget polling intervals from 1 through 30 seconds', () => {
  assert.equal(sanitizeRecord({ intervalSeconds: 2 }).intervalSeconds, 2)
  assert.equal(sanitizeRecord({ intervalSeconds: 1 }).intervalSeconds, 1)
  assert.equal(sanitizeRecord({ intervalSeconds: 30 }).intervalSeconds, 30)
  assert.equal(sanitizeRecord({ intervalSeconds: 0 }).intervalSeconds, 1)
  assert.equal(sanitizeRecord({ intervalSeconds: 90 }).intervalSeconds, 30)
})

test('Reolink requires OS encryption and allows an encrypted password replacement without disclosing host', async () => {
  const storage = fakeStorage()
  let config = {}
  const reolink = createReolink({ safeStorage: storage, readConfig: () => config, writeConfig: (value) => { config = value }, fetch: async () => makeResponse() })
  const camera = await reolink.save({ name: 'Bedroom', host: '192.168.1.51', username: 'admin', password: 'first' })
  await reolink.setPassword({ id: camera.id, password: 'second' })
  assert.equal((await reolink.snapshot(camera.id)).id, camera.id)
  assert.equal(JSON.stringify(await reolink.list()).includes('192.168.1.51'), false)
  const insecure = createReolink({ safeStorage: { isAsyncEncryptionAvailable: async () => false }, readConfig: () => ({}), writeConfig() {} })
  await assert.rejects(insecure.save({ name: 'No secret storage', host: '192.168.1.52', username: 'admin', password: 'secret' }), /secure credential storage/i)
})
