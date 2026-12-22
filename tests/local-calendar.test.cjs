'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createLocalServices } = require('../local-services.cjs')

const month = { start: '2026-11-01', end: '2026-12-01' }
const jellyfinId = '0123456789abcdef0123456789abcdef'
const image = () => new Response(Uint8Array.from([1, 2, 3, 4]), { headers: { 'content-type': 'image/jpeg' } })

function setup(fetch) {
  const state = { value: {} }
  const local = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch,
    readConfig: () => state.value,
    writeConfig: (value) => { state.value = value },
  })
  return { local, state }
}

async function configure(local, ids = ['radarr', 'sonarr', 'lidarr']) {
  for (const [id, port] of [['radarr', 7878], ['sonarr', 8989], ['lidarr', 8686]]) {
    if (ids.includes(id)) await local.setConfig({ id, port, secret: `${id}-api-key` })
  }
}

test('normalizes bounded Radarr/Sonarr/Lidarr calendar records and prefers matching Jellyfin art', async () => {
  const requests = []
  const { local } = setup(async (input, init = {}) => {
    const url = new URL(String(input))
    requests.push({ url, init })
    if (url.pathname.endsWith('/api/v3/calendar') && url.port === '7878') {
      assert.equal(url.searchParams.get('start'), month.start)
      assert.equal(url.searchParams.get('end'), month.end)
      return Response.json([
        { id: 10, title: 'Movie title', year: 2025, digitalRelease: '2026-10-30', physicalRelease: '2026-11-05', inCinemas: '2026-10-01' },
        { id: 11, title: 'Outside range', digitalRelease: '2026-12-01' },
      ])
    }
    if (url.pathname.endsWith('/api/v3/calendar') && url.port === '8989') {
      assert.equal(url.searchParams.get('includeSeries'), 'true')
      return Response.json([{ id: 20, airDateUtc: '2026-11-21T08:30:00Z', seasonNumber: 2, episodeNumber: 3,
        title: 'New episode', series: { id: 200, title: 'Series title', year: 2023 } }])
    }
    if (url.pathname.endsWith('/api/v1/calendar')) {
      return Response.json([{ id: 30, releaseDate: '2026-11-25', title: 'Album title', artist: { id: 300, artistName: 'Artist name' } }])
    }
    if (url.pathname.endsWith('/api/v3/history')) {
      assert.equal(url.searchParams.get('pageSize'), '50')
      if (url.port === '7878') return Response.json({ records: [
        { eventType: 'movieFileImported', sourceTitle: 'Recently imported movie', date: '2026-11-24T12:00:00Z',
          movie: { id: 10, images: [{ coverType: 'poster', url: '/MediaCover/10/poster.jpg' }] } },
        { eventType: 'grabbed', sourceTitle: 'Upcoming only', movie: { id: 11, images: [{ coverType: 'poster', url: '/MediaCover/11/poster.jpg' }] } },
        { eventType: 'downloadFailed', sourceTitle: 'Failed download', movie: { id: 12, images: [{ coverType: 'poster', url: '/MediaCover/12/poster.jpg' }] } },
      ] })
      return Response.json({ records: [] })
    }
    if (url.pathname === '/MediaCover/10/poster.jpg') return image()
    if (url.pathname === '/Items') {
      assert.match(init.headers.Authorization, /Token="jellyfin-api-key"/)
      const type = url.searchParams.get('includeItemTypes')
      const names = { Movie: 'Movie title', Series: 'Series title', MusicAlbum: 'Album title', MusicArtist: 'Artist name' }
      return Response.json({ Items: [{ Id: jellyfinId, Name: names[type], ProductionYear: type === 'Movie' ? 2025 : 2023 }] })
    }
    if (url.pathname === `/Items/${jellyfinId}/Images/Primary`) {
      assert.match(init.headers.Authorization, /Token="jellyfin-api-key"/)
      return image()
    }
    throw new Error('Unexpected request: ' + url)
  })
  await configure(local)
  await local.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfin-api-key' })

  const result = await local.calendarEvents(month)
  assert.deepEqual(result.sources, { radarr: 'ready', sonarr: 'ready', lidarr: 'ready' })
  assert.equal(result.events.length, 3)
  const movie = result.events.find((event) => event.source === 'radarr')
  assert.equal(movie.start, '2026-11-05')
  assert.equal(movie.subtitle, 'Physical release')
  assert.match(movie.artwork, /^data:image\/jpeg;base64,/)
  const episode = result.events.find((event) => event.source === 'sonarr')
  assert.equal(episode.title, 'Series title')
  assert.equal(episode.subtitle, 'S02E03 · New episode')
  assert.equal(episode.start, '2026-11-21T08:30:00Z')
  assert.match(episode.artwork, /^data:image\/jpeg;base64,/)
  assert.equal(result.events.find((event) => event.source === 'lidarr').title, 'Album title')
  assert.deepEqual(result.recentMedia.map(({ title }) => title), ['Recently imported movie'])
  assert.match(result.recentMedia[0].artwork, /^data:image\/jpeg;base64,/)
  assert.ok(requests.some(({ url }) => url.pathname === '/Items' && url.searchParams.get('includeItemTypes') === 'MusicAlbum' && url.searchParams.get('searchTerm') === 'Album title'),
    'Lidarr release art should try an exact Jellyfin album match first')
  assert.ok(!requests.some(({ url }) => url.pathname === '/Items' && url.searchParams.get('includeItemTypes') === 'MusicArtist'),
    'the artist fallback should not run when exact album artwork exists')
  assert.ok(requests.some(({ url }) => url.pathname === '/Items' && url.searchParams.get('includeItemTypes') === 'Series'),
    'episode artwork should search Jellyfin using the parent series type')
  assert.ok(requests.every(({ url }) => !url.href.includes('jellyfin-api-key')))
})

test('attaches Jellyfin artwork to recent downloads for all Arr services before Arr-cover fallback', async () => {
  const ids = {
    movie: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    series: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    artist: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
  }
  const requests = []
  const { local } = setup(async (input, init = {}) => {
    const url = new URL(String(input))
    requests.push({ url, init })
    if (url.pathname.endsWith('/calendar')) return Response.json([])
    if (url.pathname.endsWith('/history')) {
      const records = {
        '7878': [{ eventType: 'movieFileImported', sourceTitle: 'Movie title', movie: { title: 'Movie title', year: 2024, images: [] } }],
        '8989': [{ eventType: 'downloaded', sourceTitle: 'Episode title', series: { title: 'Series title', year: 2022, images: [] } }],
        '8686': [{ eventType: 'albumImported', sourceTitle: 'Album title', album: { title: 'Album title', year: 2021 }, artist: { artistName: 'Artist name', images: [] } }],
      }
      return Response.json({ records: records[url.port] || [] })
    }
    if (url.port === '8096' && url.pathname === '/Items') {
      assert.match(init.headers.Authorization, /Token="jellyfin-api-key"/)
      const type = url.searchParams.get('includeItemTypes')
      const title = url.searchParams.get('searchTerm')
      if (type === 'MusicAlbum') return Response.json({ Items: [] })
      const matching = { Movie: ['Movie title', 2024, ids.movie], Series: ['Series title', 2022, ids.series], MusicArtist: ['Artist name', null, ids.artist] }[type]
      return Response.json(matching && title === matching[0]
        ? { Items: [{ Id: matching[2], Name: matching[0], ProductionYear: matching[1] }] }
        : { Items: [] })
    }
    if (url.port === '8096' && url.pathname.includes('/Images/Primary')) return image()
    throw new Error('Unexpected request: ' + url)
  })
  await configure(local)
  await local.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfin-api-key' })

  const result = await local.calendarEvents(month)
  assert.deepEqual(result.recentMedia.map(({ source, title }) => [source, title]), [
    ['radarr', 'Movie title'], ['sonarr', 'Episode title'], ['lidarr', 'Album title'],
  ])
  assert.ok(result.recentMedia.every(({ artwork }) => /^data:image\/jpeg;base64,/.test(artwork || '')))
  const searches = requests.filter(({ url }) => url.port === '8096' && url.pathname === '/Items')
  assert.ok(searches.some(({ url }) => url.searchParams.get('includeItemTypes') === 'Movie' && url.searchParams.get('searchTerm') === 'Movie title' && url.searchParams.get('fields') === 'ProductionYear'),
    'Radarr recent media is matched as a Jellyfin Movie by title and returned production year')
  assert.ok(searches.some(({ url }) => url.searchParams.get('includeItemTypes') === 'Series' && url.searchParams.get('searchTerm') === 'Series title'),
    'Sonarr recent media is matched by parent series instead of episode title')
  assert.ok(searches.some(({ url }) => url.searchParams.get('includeItemTypes') === 'MusicAlbum' && url.searchParams.get('searchTerm') === 'Album title'),
    'Lidarr first searches for the album')
  assert.ok(searches.some(({ url }) => url.searchParams.get('includeItemTypes') === 'MusicArtist' && url.searchParams.get('searchTerm') === 'Artist name'),
    'Lidarr falls back to the artist when the album is not in Jellyfin')
  assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/MediaCover/')).length, 0,
    'Jellyfin artwork wins before falling back to Arr MediaCover')
  assert.ok(requests.filter(({ url }) => url.pathname.endsWith('/Images/Primary')).every(({ init }) =>
    /Token="jellyfin-api-key"/.test(init.headers.Authorization)))
})

test('keeps other downloader events when one calendar is unavailable and coalesces Arr art fallback', async () => {
  const requests = []
  const { local } = setup(async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    if (url.port === '7878' && url.pathname.endsWith('/calendar')) throw new Error('offline')
    if (url.pathname.endsWith('/api/v3/calendar')) return Response.json([
      { id: 22, title: 'Series', airDate: '2026-11-10', seasonNumber: 1, episodeNumber: 1,
        series: { id: 2, title: 'Series', images: [] } },
      { id: 23, title: 'Next episode', airDate: '2026-11-11', seasonNumber: 1, episodeNumber: 2,
        series: { id: 2, title: 'Series', images: [] } },
    ])
    if (url.pathname.endsWith('/api/v1/calendar')) return Response.json([])
    if (url.pathname === '/Items') return Response.json({ Items: [] })
    if (url.pathname === '/MediaCover/2/poster.jpg') return image()
    throw new Error('Unexpected request: ' + url)
  })
  await configure(local)
  await local.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfin-api-key' })
  const result = await local.calendarEvents(month)
  assert.equal(result.sources.radarr, 'unavailable')
  assert.equal(result.sources.sonarr, 'ready')
  assert.equal(result.events.length, 2)
  assert.ok(result.events.every((event) => /^data:image\/jpeg;base64,/.test(event.artwork || '')))
  assert.equal(requests.filter((url) => url.pathname === '/MediaCover/2/poster.jpg').length, 1,
    'repeated episodes should share the same in-flight Arr cover request')
  assert.equal(requests.filter((url) => url.pathname === '/Items').length, 1,
    'repeated episodes should share the same in-flight Jellyfin series search')
})

test('coalesces repeated episode Jellyfin series search and image requests', async () => {
  const jellyfinId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  let searches = 0
  let images = 0
  const { local } = setup(async (input) => {
    const url = new URL(String(input))
    if (url.port === '8989' && url.pathname.endsWith('/api/v3/calendar')) return Response.json([
      { id: 31, airDateUtc: '2026-11-10T08:00:00Z', title: 'Episode One', seasonNumber: 1, episodeNumber: 1,
        series: { id: 200, title: 'Shared Series', year: 2024 } },
      { id: 32, airDateUtc: '2026-11-11T08:00:00Z', title: 'Episode Two', seasonNumber: 1, episodeNumber: 2,
        series: { id: 200, title: 'Shared Series', year: 2024 } },
      { id: 33, airDateUtc: '2026-11-12T08:00:00Z', title: 'Episode Three', seasonNumber: 1, episodeNumber: 3,
        series: { id: 200, title: 'Shared Series', year: 2024 } },
    ])
    if (url.port === '8096' && url.pathname === '/Items') {
      searches++
      await new Promise((resolve) => setTimeout(resolve, 10))
      return Response.json({ Items: [{ Id: jellyfinId, Name: 'Shared Series', Type: 'Series', ProductionYear: 2024 }] })
    }
    if (url.port === '8096' && url.pathname === `/Items/${jellyfinId}/Images/Primary`) {
      images++
      await new Promise((resolve) => setTimeout(resolve, 10))
      return image()
    }
    throw new Error('Unexpected request: ' + url)
  })
  await local.setConfig({ id: 'sonarr', port: 8989, secret: 'sonarr-api-key' })
  await local.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfin-api-key' })

  const result = await local.calendarEvents(month)
  assert.equal(result.events.length, 3)
  assert.ok(result.events.every((event) => /^data:image\/jpeg;base64,/.test(event.artwork || '')))
  assert.equal(searches, 1)
  assert.equal(images, 1)
})

test('Sonarr widens UTC fetch dates and filters timed episodes by the displayed local month', async () => {
  const previousTimezone = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  const requests = []
  const { local } = setup(async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    if (url.pathname.endsWith('/api/v3/calendar')) return Response.json([
      { id: 40, airDateUtc: '2026-12-01T00:30:00Z', title: 'Local November', series: { title: 'Series A' } },
      { id: 41, airDateUtc: '2026-11-01T00:30:00Z', title: 'Local October', series: { title: 'Series B' } },
      { id: 42, airDateUtc: '2026-11-01T10:30:00Z', title: 'Local November start', series: { title: 'Series C' } },
    ])
    throw new Error('Unexpected request: ' + url)
  })
  try {
    await local.setConfig({ id: 'sonarr', port: 8989, secret: 'sonarr-api-key' })
    const result = await local.calendarEvents(month)
    assert.deepEqual(result.events.map((event) => event.title), ['Series C', 'Series A'])
    assert.ok(requests.some((url) => url.searchParams.get('start') === '2026-10-31' && url.searchParams.get('end') === '2026-12-02'))
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ
    else process.env.TZ = previousTimezone
  }
})

test('bounds the number of cached calendar ranges', async () => {
  const requests = []
  const { local } = setup(async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    if (url.pathname.endsWith('/api/v3/calendar')) return Response.json([])
    if (url.pathname.endsWith('/api/v3/history')) return Response.json({ records: [] })
    throw new Error('Unexpected request: ' + url)
  })
  await local.setConfig({ id: 'radarr', port: 7878, secret: 'radarr-api-key' })
  const ranges = Array.from({ length: 13 }, (_, index) => {
    const start = new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10)
    const end = new Date(Date.UTC(2026, 0, index + 2)).toISOString().slice(0, 10)
    return { start, end }
  })
  for (const range of ranges) await local.calendarEvents(range)
  assert.equal(requests.filter((url) => url.pathname.endsWith('/api/v3/calendar')).length, 13)
  assert.equal(requests.filter((url) => url.pathname.endsWith('/api/v3/history')).length, 1,
    'recent history is reused across month navigation')
  await local.calendarEvents(ranges[0])
  assert.equal(requests.filter((url) => url.pathname.endsWith('/api/v3/calendar')).length, 14, 'the oldest calendar range was evicted from the bounded cache')
  assert.equal(requests.filter((url) => url.pathname.endsWith('/api/v3/history')).length, 1)
})

test('rejects invalid or excessively broad calendar ranges before making requests', async () => {
  let calls = 0
  const { local } = setup(async () => { calls++; throw new Error('should not fetch') })
  await assert.rejects(local.calendarEvents({ start: '2026-02-30', end: '2026-03-01' }), /valid calendar date range/)
  await assert.rejects(local.calendarEvents({ start: '2026-01-01', end: '2026-07-01' }), /up to 120 days/)
  assert.equal(calls, 0)
})

