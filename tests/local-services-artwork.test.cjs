const test = require('node:test')
const assert = require('node:assert/strict')
const { createLocalServices } = require('../local-services.cjs')

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function makeServices({ coverStatus = 200, contentType = 'image/png', contentLength, imageBytes = png,
  historyRecords } = {}) {
  const state = { value: {} }
  const requests = []
  const fetch = async (url, init = {}) => {
    const parsed = new URL(url)
    requests.push({ url: parsed, init })
    if (parsed.pathname.endsWith('/queue')) {
      const id = parsed.port === '8686' ? 9 : parsed.port === '8989' ? 8 : 7
      const mediaType = parsed.port === '8686' ? 'artist' : parsed.port === '8989' ? 'series' : 'movie'
      const filename = mediaType === 'artist' ? 'cover.jpg' : 'poster.jpg'
      const coverType = mediaType === 'artist' ? 'cover' : 'poster'
      return Response.json({
        totalRecords: 1,
        records: [{
          title: 'Artwork fixture', size: 100, sizeleft: 25,
          [mediaType]: { id, images: [{ coverType, url: `/MediaCover/${id}/${filename}?lastWrite=1` }] },
        }],
      })
    }
    if (parsed.pathname.endsWith('/health')) return Response.json([])
    if (parsed.pathname.endsWith('/calendar')) return Response.json([])
    if (parsed.pathname.endsWith('/history')) {
      const id = parsed.port === '8686' ? 9 : parsed.port === '8989' ? 8 : 7
      const mediaType = parsed.port === '8686' ? 'artist' : parsed.port === '8989' ? 'series' : 'movie'
      const coverType = mediaType === 'artist' ? 'cover' : 'poster'
      const records = historyRecords || [{ eventType: 'movieFileImported', sourceTitle: 'Downloaded fixture', date: '2026-11-25T08:00:00Z',
        [mediaType]: { id, images: [{ coverType, url: `/MediaCover/${id}/${coverType}.jpg?lastWrite=1` }] } }]
      return Response.json({ records })
    }
    if (/\/MediaCover\//i.test(parsed.pathname)) {
      return new Response(coverStatus === 200 ? imageBytes : null, {
        status: coverStatus,
        headers: { 'content-type': contentType, ...(contentLength ? { 'content-length': String(contentLength) } : {}) },
      })
    }
    throw new Error(`Unexpected request ${parsed.pathname}`)
  }
  const storage = { isAsyncEncryptionAvailable: async () => false }
  const services = createLocalServices({ safeStorage: storage, fetch, readConfig: () => state.value, writeConfig: value => { state.value = value } })
  return { services, requests }
}

for (const [id, expectedPath] of [
  ['radarr', '/MediaCover/7/poster.jpg'],
  ['sonarr', '/MediaCover/8/poster.jpg'],
  ['lidarr', '/MediaCover/9/cover.jpg'],
]) {
  test(`${id} returns a local cover as bounded data without exposing service metadata`, async () => {
    const { services, requests } = makeServices()
    await services.setConfig({ id, port: { radarr: 7878, sonarr: 8989, lidarr: 8686 }[id], secret: 'api-key' })
    const result = await services.load(id)
    assert.equal(result.queue[0].artwork, `data:image/png;base64,${png.toString('base64')}`)
    assert.equal(Object.hasOwn(result.queue[0], id === 'radarr' ? 'movie' : id === 'sonarr' ? 'series' : 'artist'), false)
    const cover = requests.find(({ url }) => /\/MediaCover\//i.test(url.pathname))
    assert.ok(cover)
    assert.equal(cover.url.pathname, expectedPath)
    assert.equal(cover.url.search, '')
    assert.equal(cover.init.headers['X-Api-Key'], 'api-key')
    assert.equal(cover.init.redirect, 'error')
    assert.equal(result.recent[0].title, 'Downloaded fixture')
    assert.equal(result.recent[0].artwork, `data:image/png;base64,${png.toString('base64')}`)
    assert.equal(requests.find(({ url }) => url.pathname.endsWith('/history')).url.searchParams.get('pageSize'), '50')
  })
}

test('downloader recent cards prefer Jellyfin artwork while the queue keeps its Arr cover', async () => {
  const jellyfinId = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
  const jellyfinImage = Buffer.from([1, 2, 3, 4])
  const arrImage = Buffer.from([5, 6, 7, 8])
  const state = { value: {} }
  const requests = []
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    readConfig: () => state.value,
    writeConfig: (value) => { state.value = value },
    fetch: async (input, init = {}) => {
      const url = new URL(String(input))
      requests.push({ url, init })
      if (url.pathname.endsWith('/queue')) return Response.json({ totalRecords: 1, records: [
        { title: 'Queue item', size: 10, sizeleft: 5, movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
      ] })
      if (url.pathname.endsWith('/health') || url.pathname.endsWith('/calendar')) return Response.json([])
      if (url.pathname.endsWith('/history')) return Response.json({ records: [
        { eventType: 'movieFileImported', sourceTitle: 'Downloaded movie', movie: { id: 7, title: 'Downloaded movie', year: 2020,
          images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
      ] })
      if (url.pathname === '/Items') {
        assert.match(init.headers.Authorization, /Token="jellyfin-api-key"/)
        assert.equal(url.searchParams.get('includeItemTypes'), 'Movie')
        assert.equal(url.searchParams.get('searchTerm'), 'Downloaded movie')
        return Response.json({ Items: [{ Id: jellyfinId, Name: 'Downloaded movie', Type: 'Movie', ProductionYear: 2020 }] })
      }
      if (url.pathname === `/Items/${jellyfinId}/Images/Primary`) return new Response(jellyfinImage, { headers: { 'content-type': 'image/png' } })
      if (url.pathname === '/MediaCover/7/poster.jpg') return new Response(arrImage, { headers: { 'content-type': 'image/png' } })
      throw new Error(`Unexpected request ${url.pathname}`)
    },
  })
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'radarr-api-key' })
  await services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfin-api-key' })

  const result = await services.load('radarr')
  assert.equal(result.recent[0].artwork, `data:image/png;base64,${jellyfinImage.toString('base64')}`)
  assert.equal(result.queue[0].artwork, `data:image/png;base64,${arrImage.toString('base64')}`)
  assert.equal(requests.filter(({ url }) => url.pathname === '/MediaCover/7/poster.jpg').length, 1,
    'Arr cover fallback remains available for queued cards, while recent Jellyfin artwork avoids a redundant Arr image fetch')
})

test('Arr recent downloads exclude grabbed and failed history events', async () => {
  const historyRecords = [
    { eventType: 'grabbed', sourceTitle: 'Queued only', movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
    { eventType: 'downloadFailed', sourceTitle: 'Failed item', movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
    { eventType: 'movieFileImported', sourceTitle: 'Imported movie', movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
    { eventType: 'downloaded', sourceTitle: 'Completed download', movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
  ]
  const { services } = makeServices({ historyRecords })
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  const result = await services.load('radarr')
  assert.deepEqual(result.recent.map(({ title }) => title), ['Imported movie', 'Completed download'])
  assert.deepEqual(Object.keys(result.recent[0]).sort(), ['artwork', 'title'])
})

test('Arr widget fetches the requested month and uses a separate cache entry per month', async () => {
  const { services, requests } = makeServices()
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  for (const range of [
    { start: '2026-11-01', end: '2026-12-01' },
    { start: '2026-12-01', end: '2027-01-01' },
  ]) await services.load('radarr', { range })
  const calendars = requests.filter(({ url }) => url.pathname.endsWith('/calendar')).map(({ url }) => [
    url.searchParams.get('start'), url.searchParams.get('end'),
  ])
  assert.deepEqual(calendars, [['2026-11-01', '2026-12-01'], ['2026-12-01', '2027-01-01']])
})

test('missing covers, oversized images, and non-raster MIME types keep a safe text fallback', async () => {
  const missing = makeServices({ coverStatus: 404 })
  await missing.services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  const missingData = await missing.services.load('radarr')
  assert.equal(missingData.queue[0].artwork, undefined)

  const oversized = makeServices({ contentLength: 500_000 })
  await oversized.services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  const oversizedData = await oversized.services.load('radarr')
  assert.equal(oversizedData.queue[0].artwork, undefined)

  const svg = makeServices({ contentType: 'image/svg+xml' })
  await svg.services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  const svgData = await svg.services.load('radarr')
  assert.equal(svgData.queue[0].artwork, undefined)
})

test('external or malformed cover URLs are never fetched or returned to the renderer', async () => {
  const state = { value: {} }
  const requests = []
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    readConfig: () => state.value,
    writeConfig: value => { state.value = value },
    fetch: async url => {
      const parsed = new URL(url)
      requests.push(parsed)
      if (parsed.pathname.endsWith('/queue')) return Response.json({ totalRecords: 1, records: [{
        title: 'Untrusted image path', movie: { id: 4, images: [{ coverType: 'poster', url: 'https://outside.example/cover.jpg' }] },
      }] })
      if (parsed.pathname.endsWith('/health')) return Response.json([])
      if (parsed.pathname.endsWith('/history')) return Response.json({ records: [] })
      throw new Error(`Unexpected fetch: ${url}`)
    },
  })
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'api-key' })
  const result = await services.load('radarr')
  assert.equal(result.queue[0].artwork, undefined)
  assert.equal(requests.some(url => url.hostname !== '10.0.0.231'), false)
})

test('NZBGet artwork requires an exact drone GUID match in configured Arr history', async () => {
  const state = { value: {} }
  const requests = []
  const matchingId = '11111111111141118111111111111111'
  const recentId = '22222222222242228222222222222222'
  const unmatchedId = '33333333333343338333333333333333'
  const fetch = async (url, init = {}) => {
    const parsed = new URL(url)
    requests.push({ url: parsed, init })
    if (parsed.port === '6789' && parsed.pathname === '/jsonrpc') {
      const { method } = JSON.parse(init.body)
      const params = (value) => [{ Name: 'drone', Value: value }]
      if (method === 'listgroups') return Response.json({ result: [
        { NZBName: 'Queue title that is unrelated', Parameters: params(matchingId), FileSizeMB: 100, RemainingSizeMB: 25 },
        { NZBName: 'Unmatched queue item', Parameters: params(unmatchedId), FileSizeMB: 100, RemainingSizeMB: 50 },
      ] })
      if (method === 'history') return Response.json({ result: [
        { NZBName: 'Recent title that is unrelated', Parameters: params(recentId), HistoryTime: 1700000000, Status: 'SUCCESS' },
      ] })
      throw new Error(`Unexpected NZBGet RPC ${method}`)
    }
    if (parsed.port === '7878' && parsed.pathname === '/api/v3/history') {
      assert.equal(parsed.searchParams.get('includeMovie'), 'true')
      assert.equal(init.headers['X-Api-Key'], 'radarr-key')
      return Response.json({ records: [
        { downloadId: matchingId, sourceTitle: 'Different Radarr title', movie: { id: 7, images: [{ coverType: 'poster', url: '/MediaCover/7/poster.jpg' }] } },
        { downloadId: recentId, sourceTitle: 'Another different title', movie: { id: 8, images: [{ coverType: 'poster', url: '/MediaCover/8/poster.jpg' }] } },
        { downloadId: '44444444444444448444444444444444', sourceTitle: 'Same Queue title that is unrelated', movie: { id: 9, images: [{ coverType: 'poster', url: '/MediaCover/9/poster.jpg' }] } },
      ] })
    }
    if (parsed.port === '7878' && /\/MediaCover\//i.test(parsed.pathname)) {
      return new Response(png, { headers: { 'content-type': 'image/png' } })
    }
    throw new Error(`Unexpected request ${url}`)
  }
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch, readConfig: () => state.value, writeConfig: value => { state.value = value },
  })
  await services.setConfig({ id: 'nzbget', port: 6789, secret: 'nzbget-password' })
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'radarr-key' })
  const result = await services.load('nzbget')
  const expected = `data:image/png;base64,${png.toString('base64')}`
  assert.equal(result.queue[0].artwork, expected)
  assert.equal(result.queue[1].artwork, undefined)
  assert.equal(result.recent[0].artwork, expected)
  assert.equal(result.queue[0]._droneId, undefined)
  assert.equal(Object.hasOwn(result.queue[0], 'Parameters'), false)
  const coverPaths = requests.filter(({ url }) => /\/MediaCover\//i.test(url.pathname)).map(({ url }) => url.pathname)
  assert.deepEqual(coverPaths, ['/MediaCover/7/poster.jpg', '/MediaCover/8/poster.jpg'])
  assert.equal(requests.some(({ url }) => url.port === '8989' || url.port === '8686'), false)
})

test('NZBGet without a valid drone GUID does not query *arr history', async () => {
  const state = { value: {} }
  const requests = []
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    readConfig: () => state.value,
    writeConfig: value => { state.value = value },
    fetch: async (url, init = {}) => {
      const parsed = new URL(url)
      requests.push(parsed)
      if (parsed.pathname !== '/jsonrpc') throw new Error('Unexpected Arr lookup without a correlation ID.')
      const { method } = JSON.parse(init.body)
      return Response.json({ result: method === 'listgroups'
        ? [{ NZBName: 'No exact ID', Parameters: [{ Name: 'drone', Value: 'not-a-guid' }] }]
        : [] })
    },
  })
  await services.setConfig({ id: 'nzbget', port: 6789, secret: 'password' })
  await services.setConfig({ id: 'radarr', port: 7878, secret: 'radarr-key' })
  const result = await services.load('nzbget')
  assert.equal(result.queue[0].artwork, undefined)
  assert.equal(requests.some((url) => url.port !== '6789'), false)
})
