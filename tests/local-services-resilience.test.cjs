'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createLocalServices } = require('../local-services.cjs')

function fixture(fetch) {
  const state = { value: {} }
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch,
    readConfig: () => state.value,
    writeConfig: value => { state.value = value },
  })
  return { services, state }
}

const validResponse = url => url.endsWith('/Items/Counts')
  ? Response.json({ MovieCount: 3, SeriesCount: 2, EpisodeCount: 8 })
  : Response.json([])

test('credentials are trimmed before use and embedded CRLF is rejected', async () => {
  const requests = []
  const { services } = fixture(async (url, init) => {
    requests.push({ url: String(url), init })
    return validResponse(String(url))
  })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: '  apitoken1 \t' })
  assert.equal((await services.config()).jellyfin.configured, true)
  await services.load('jellyfin')
  assert.equal(requests.length, 2)
  assert.ok(requests.every(({ init }) => init.headers.Authorization.endsWith('Token="apitoken1"')))
  await assert.rejects(services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096,
    secret: 'apitoken\r\nInjected: yes' }), /valid credential/)
  assert.equal(requests.length, 2, 'rejected credentials must not reach the service')
})

for (const status of [401, 403]) {
  test(`HTTP ${status} remains a credential/permission error`, async () => {
    const { services } = fixture(async () => new Response(null, { status }))
    await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
    await assert.rejects(services.load('jellyfin'), /Jellyfin rejected the credential or its permissions/)
  })
}

test('network failure is reported separately from service authentication rejection', async () => {
  const { services } = fixture(async () => { throw new TypeError('connection reset') })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
  await assert.rejects(services.load('jellyfin'), /Jellyfin did not respond at 192\.168\.1\.20:8096/)
})

test('failed-load backoff grows 30→60→120 seconds, refresh bypasses it, and success resets it', async () => {
  const originalNow = Date.now
  let now = 100_000
  Date.now = () => now
  let mode = 'network'
  let calls = 0
  const { services } = fixture(async url => {
    calls++
    if (mode === 'network') throw new TypeError('connection refused')
    return validResponse(String(url))
  })
  try {
    await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, 2)
    for (const delay of [30_000, 60_000, 120_000]) {
      const failedCalls = calls
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls, 'cached failure must not retry before its backoff expires')
      now += delay - 1
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls, 'failure backoff must remain active until expiry')
      now += 1
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls + 2)
    }

    mode = 'success'
    const beforeManual = calls
    const result = await services.load('jellyfin', { refresh: true })
    assert.equal(result.movies, 3, 'manual refresh bypasses the active failure backoff')
    assert.equal(calls, beforeManual + 2)

    mode = 'network'
    now += 8_000
    const beforeResetFailure = calls
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, beforeResetFailure + 2)
    const afterResetFailure = calls
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure, 'successful load clears the exponential backoff counter')
    now += 29_999
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure)
    now += 1
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure + 2, 'backoff restarts at 30 seconds after a success')
  } finally {
    Date.now = originalNow
  }
})

test('concurrent automatic and manual loads share the same in-flight request', async () => {
  let calls = 0
  let release
  const gate = new Promise(resolve => { release = resolve })
  const { services } = fixture(async url => {
    calls++
    await gate
    return validResponse(String(url))
  })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
  const first = services.load('jellyfin')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls, 2)
  const automatic = services.load('jellyfin')
  const manual = services.load('jellyfin', { refresh: true })
  assert.strictEqual(automatic, first)
  assert.strictEqual(manual, first)
  assert.equal(calls, 2, 'only the original paired Jellyfin requests should be in flight')
  release()
  assert.equal((await manual).movies, 3)
})
