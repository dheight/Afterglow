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
  assert.equal(requests.length, 3)
  assert.ok(requests.some(({ url }) => url.includes('/Items?includeItemTypes=Movie%2CSeries%2CMusicAlbum')))
  assert.ok(requests.every(({ init }) => init.headers.Authorization.endsWith('Token="apitoken1"')))
  await assert.rejects(services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096,
    secret: 'apitoken\r\nInjected: yes' }), /valid credential/)
  assert.equal(requests.length, 3, 'rejected credentials must not reach the service')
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
    assert.equal(calls, 3)
    for (const delay of [30_000, 60_000, 120_000]) {
      const failedCalls = calls
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls, 'cached failure must not retry before its backoff expires')
      now += delay - 1
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls, 'failure backoff must remain active until expiry')
      now += 1
      await assert.rejects(services.load('jellyfin'), /did not respond/)
      assert.equal(calls, failedCalls + 3)
    }

    mode = 'success'
    const beforeManual = calls
    const result = await services.load('jellyfin', { refresh: true })
    assert.equal(result.movies, 3, 'manual refresh bypasses the active failure backoff')
    assert.equal(calls, beforeManual + 3)

    mode = 'network'
    now += 8_000
    const beforeResetFailure = calls
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, beforeResetFailure + 3)
    const afterResetFailure = calls
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure, 'successful load clears the exponential backoff counter')
    now += 29_999
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure)
    now += 1
    await assert.rejects(services.load('jellyfin'), /did not respond/)
    assert.equal(calls, afterResetFailure + 3, 'backoff restarts at 30 seconds after a success')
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
  assert.equal(calls, 3)
  const automatic = services.load('jellyfin')
  const manual = services.load('jellyfin', { refresh: true })
  assert.strictEqual(automatic, first)
  assert.strictEqual(manual, first)
  assert.equal(calls, 3, 'only counts, sessions, and the latest-items query should be in flight')
  release()
  assert.equal((await manual).movies, 3)
})

test('Jellyfin returns a bounded mixed-media art grid without leaking its key', async () => {
  const ids = {
    movie: '11111111-1111-1111-1111-111111111111',
    series: '22222222-2222-2222-2222-222222222222',
    album: '33333333-3333-3333-3333-333333333333',
  }
  const requests = []
  const items = [
    { Id: ids.movie, Name: 'A Movie', Type: 'Movie', ProductionYear: 2024, DateCreated: '2026-11-20T12:00:00Z',
      ImageTags: { Primary: 'movie-primary', Thumb: 'movie-thumb' } },
    { Id: ids.series, Name: 'A Series', Type: 'Series', ProductionYear: 2022, DateCreated: '2026-11-19T12:00:00Z',
      ImageTags: { Primary: 'series-primary' } },
    { Id: ids.album, Name: 'An Album', Type: 'MusicAlbum', ProductionYear: 2025, DateCreated: '2026-11-18T12:00:00Z',
      ImageTags: { Primary: 'album-primary' } },
    { Id: '44444444-4444-4444-4444-444444444444', Name: 'An Episode', Type: 'Episode', ProductionYear: 2025 },
  ]
  const { services } = fixture(async (input, init = {}) => {
    const url = new URL(String(input))
    requests.push({ url, init })
    if (url.pathname === '/Items/Counts') return Response.json({ MovieCount: 172, SeriesCount: 59, EpisodeCount: 1303 })
    if (url.pathname === '/Sessions') return Response.json([])
    if (url.pathname === '/Items') {
      assert.match(init.headers.Authorization, /Token="apitoken"/)
      assert.equal(url.searchParams.get('includeItemTypes'), 'Movie,Series,MusicAlbum')
      assert.equal(url.searchParams.get('limit'), '12')
      assert.equal(url.searchParams.get('sortBy'), 'DateCreated')
      assert.equal(url.searchParams.get('sortOrder'), 'Descending')
      assert.match(url.searchParams.get('fields'), /ImageTags/)
      return Response.json({ Items: items })
    }
    const imageMatch = url.pathname.match(/^\/Items\/([a-f0-9-]{36})\/Images\/Primary$/i)
    if (imageMatch) {
      assert.match(init.headers.Authorization, /Token="apitoken"/)
      if (imageMatch[1] === ids.movie) return new Response(null, { status: 404 })
      if (imageMatch[1] === ids.album && url.searchParams.get('maxWidth') === '360') {
        return new Response(Buffer.alloc(400 * 1024, 1), { headers: { 'content-type': 'image/jpeg' } })
      }
      return new Response(Uint8Array.from([1, 2, 3, 4]), { headers: { 'content-type': 'image/jpeg' } })
    }
    const thumbMatch = url.pathname.match(/^\/Items\/([a-f0-9-]{36})\/Images\/Thumb$/i)
    if (thumbMatch) {
      assert.equal(thumbMatch[1], ids.movie)
      assert.equal(url.searchParams.get('tag'), 'movie-thumb')
      return new Response(Uint8Array.from([5, 6, 7, 8]), { headers: { 'content-type': 'image/png' } })
    }
    throw new Error('Unexpected Jellyfin request: ' + url)
  })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
  const result = await services.load('jellyfin')

  assert.deepEqual(result.library.map(({ title, type, year }) => ({ title, type, year })), [
    { title: 'A Movie', type: 'movie', year: 2024 },
    { title: 'A Series', type: 'series', year: 2022 },
    { title: 'An Album', type: 'album', year: 2025 },
  ])
  assert.ok(result.library.every((item) => /^data:image\/(?:jpeg|png);base64,/.test(item.artwork || '')))
  assert.equal(result.libraryUnavailable, false)
  assert.ok(!JSON.stringify(result).includes('apitoken'))
  assert.equal(requests.filter(({ url }) => /\/Images\/Primary$/.test(url.pathname)).length, 12)
  assert.equal(requests.filter(({ url }) => /\/Images\/Thumb$/.test(url.pathname)).length, 1)
  assert.ok(requests.some(({ url }) => url.pathname.endsWith('/Images/Primary') && url.searchParams.get('maxWidth') === '220'),
    'oversized art is retried at a smaller response size')
})

test('Jellyfin keeps counts and sessions when latest-item artwork query fails', async () => {
  const { services } = fixture(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === '/Items/Counts') return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 })
    if (url.pathname === '/Sessions') return Response.json([])
    if (url.pathname === '/Items') return new Response(null, { status: 503 })
    throw new Error('Unexpected Jellyfin request: ' + url)
  })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'apitoken' })
  const result = await services.load('jellyfin')
  assert.equal(result.movies, 1)
  assert.equal(result.series, 2)
  assert.equal(result.libraryUnavailable, true)
  assert.deepEqual(result.library, [])
})
