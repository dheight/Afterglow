'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createLocalServices } = require('../local-services.cjs')

const id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
const compactId = 'dddddddddddddddddddddddddddddddd'
const otherId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'

function serviceFixture({ itemType = 'Movie', filePath = 'Z:\\Media\\movie.mkv', fileStat = { isFile: () => true },
  archiveResponse, libraryItems, imageFallback, imageContentType = 'image/png', imageResponse } = {}) {
  const state = { value: {} }
  const calls = []
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    calls.push({ url, init })
    if (url.pathname === '/Items/Counts') return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 })
    if (url.pathname === '/Sessions') return Response.json([])
    if (url.pathname === '/Items') return Response.json({ Items: libraryItems || [{
      Id: id, Name: 'Dandadan', Type: 'Movie', ProductionYear: 2024,
    }], TotalRecordCount: 1 })
    if (url.pathname === `/Items/${id}`) return Response.json({ Id: id, Type: itemType, Path: filePath })
    if (url.pathname === `/Items/${compactId}`) return Response.json({ Id: compactId, Type: itemType, Path: filePath })
    if (url.pathname === `/Items/${otherId}`) return Response.json({ Id: otherId, Type: 'Series', Path: filePath })
    if (url.pathname.endsWith('/Download')) return archiveResponse || new Response('not a zip')
    if (/\/Images\//.test(url.pathname)) {
      const customImageResponse = imageResponse?.(url, init)
      if (customImageResponse) return customImageResponse
      if (imageFallback && url.pathname.includes(`/${imageFallback.id}/Images/Primary`)) {
        if (url.searchParams.has('tag')) return new Response(null, { status: 404 })
        return new Response(Buffer.from([137, 80, 78, 71]), { headers: { 'content-type': imageContentType } })
      }
      return new Response(null, { status: 404 })
    }
    throw new Error(`Unexpected Jellyfin request ${url.pathname}`)
  }
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch,
    readConfig: () => state.value,
    writeConfig: (value) => { state.value = value },
    stat: async () => fileStat,
  })
  return { services, calls }
}

async function configured(fixture) {
  await fixture.services.setConfig({ id: 'jellyfin', address: '192.168.1.20', port: 8096, secret: 'jellyfinsecretkey' })
  return fixture
}

test('Jellyfin artwork failure is item specific and the recent strip remains capped at 12', async () => {
  const twelve = Array.from({ length: 12 }, (_, index) => ({
    Id: `${String(index + 1).padStart(8, '0')}-eeee-eeee-eeee-eeeeeeeeeeee`,
    Name: index === 0 ? 'Dandadan' : `Item ${index}`,
    Type: 'Movie',
  }))
  const fixture = await configured(serviceFixture({ libraryItems: twelve }))
  const result = await fixture.services.load('jellyfin')
  assert.equal(result.library.length, 12)
  assert.equal(result.library[0].title, 'Dandadan')
  assert.match(result.library[0].artworkStatus, /HTTP 404/)
  assert.match(result.library[0].artworkStatus, /Primary 360px/)
  assert.equal(Object.hasOwn(result.library[0], 'ImageTags'), false)
  assert.equal(Object.hasOwn(result.library[0], 'ParentPrimaryImageItemId'), false)
  assert.equal(Object.hasOwn(result.library[0], 'Path'), false)
  const latest = fixture.calls.find(({ url }) => url.pathname === '/Items')
  assert.equal(latest.url.searchParams.get('limit'), '12')
})

test('Jellyfin Series artwork retries the current Primary image when its supplied tag is stale', async () => {
  const psychoPass = {
    Id: otherId, Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: { Primary: 'stale-tag-from-old-metadata' }, BackdropImageTags: [],
  }
  const fixture = await configured(serviceFixture({ libraryItems: [psychoPass], imageFallback: { id: otherId } }))
  const result = await fixture.services.load('jellyfin')
  assert.equal(result.library[0].title, 'Psycho-Pass')
  assert.equal(result.library[0].year, 2012)
  assert.match(result.library[0].artwork, /^data:image\/png;base64,/)
  assert.equal(result.library[0].artworkStatus, 'Artwork loaded from Jellyfin.')
  assert.ok(fixture.calls.some(({ url }) => url.pathname.endsWith('/Images/Primary') && url.searchParams.has('tag')))
  assert.ok(fixture.calls.some(({ url }) => url.pathname.endsWith('/Images/Primary') && !url.searchParams.has('tag')))
})

test('Jellyfin Series artwork falls back to its parent primary image and keeps the failure attempts private', async () => {
  const psychoPass = {
    Id: otherId, Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: {}, BackdropImageTags: [],
    ParentPrimaryImageItemId: id, ParentPrimaryImageTag: 'parent-cover-tag',
  }
  const fixture = await configured(serviceFixture({ libraryItems: [psychoPass], imageFallback: { id } }))
  const result = await fixture.services.load('jellyfin')
  assert.equal(result.library[0].title, 'Psycho-Pass')
  assert.match(result.library[0].artwork, /^data:image\/png;base64,/)
  assert.equal(result.library[0].artworkStatus, 'Artwork loaded from Jellyfin.')
  assert.ok(fixture.calls.some(({ url }) => url.pathname === `/Items/${id}/Images/Primary` && url.searchParams.get('tag') === 'parent-cover-tag'))
  assert.equal(Object.hasOwn(result.library[0], 'ParentPrimaryImageItemId'), false)
  assert.equal(Object.hasOwn(result.library[0], 'ParentPrimaryImageTag'), false)
  assert.doesNotMatch(JSON.stringify(result.library[0]), /jellyfinsecretkey/)
  for (const { init } of fixture.calls.filter(({ url }) => /\/Images\//.test(url.pathname))) {
    assert.ok(String(init.headers.Authorization).includes('jellyfinsecretkey'))
    assert.ok(!String(init.headers.Authorization).includes('parent-cover-tag'))
  }
})

test('Jellyfin missing Series artwork reports the ordered candidate failures without credentials', async () => {
  const psychoPass = {
    Id: otherId, Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: { Primary: 'stale-series-tag', Thumb: 'stale-thumb-tag' }, BackdropImageTags: ['stale-backdrop-tag'],
    SeriesId: id, SeriesPrimaryImageTag: 'series-cover-tag',
    ParentPrimaryImageItemId: compactId, ParentPrimaryImageTag: 'parent-cover-tag',
  }
  const fixture = await configured(serviceFixture({
    libraryItems: [psychoPass],
    imageResponse: (url) => new Response(null, { status: url.searchParams.has('tag') ? 403 : 404 }),
  }))
  const result = await fixture.services.load('jellyfin')
  const status = result.library[0].artworkStatus
  assert.equal(result.library[0].artwork, undefined)
  assert.match(status, /Attempts: Primary fill tagged 480x720: HTTP 403/)
  assert.match(status, /Primary 360px: HTTP 404/)
  assert.match(status, /Thumb tagged 300px: HTTP 403/)
  assert.match(status, /Backdrop tagged 360px: HTTP 403/)
  assert.match(status, /Series Primary tagged 360px: HTTP 403/)
  assert.match(status, /Parent Primary tagged 360px: HTTP 403/)
  assert.ok(status.indexOf('Primary tagged 360px') < status.indexOf('Thumb tagged 300px'))
  assert.ok(status.indexOf('Thumb tagged 300px') < status.indexOf('Series Primary tagged 360px'))
  assert.ok(status.indexOf('Series Primary tagged 360px') < status.indexOf('Parent Primary tagged 360px'))
  assert.ok(status.length <= 900)
  assert.doesNotMatch(status, /jellyfinsecretkey|parent-cover-tag|series-cover-tag|http:\/\//i)
})

test('Jellyfin Primary artwork accepts AVIF returned by supported modern servers', async () => {
  const psychoPass = {
    Id: otherId, Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: { Primary: 'current-tag' }, BackdropImageTags: [],
  }
  const fixture = await configured(serviceFixture({ libraryItems: [psychoPass], imageFallback: { id: otherId }, imageContentType: 'image/avif' }))
  const result = await fixture.services.load('jellyfin')
  assert.match(result.library[0].artwork, /^data:image\/avif;base64,/)
})

test('Jellyfin artwork starts with the exact fill-size Primary route and each item image tag', async () => {
  const itemCases = [
    { Id: '11111111-1111-1111-1111-111111111111', Name: 'Film', Type: 'Movie', ImageTags: { Primary: 'movie-tag' } },
    { Id: '22222222-2222-2222-2222-222222222222', Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012, ImageTags: { Primary: 'series-tag' } },
    { Id: '33333333-3333-3333-3333-333333333333', Name: 'Album', Type: 'MusicAlbum', ImageTags: { Primary: 'album-tag' } },
  ]
  const fixture = await configured(serviceFixture({
    libraryItems: itemCases,
    imageResponse: (url) => {
      const item = itemCases.find(({ Id }) => url.pathname === `/Items/${Id}/Images/Primary`)
      const expected = item && `http://192.168.1.20:8096/Items/${item.Id}/Images/Primary?fillHeight=720&fillWidth=480&quality=96&tag=${item.ImageTags.Primary}`
      return new Response(expected === url.href ? Uint8Array.from([7, 8, 9]) : null,
        { status: expected === url.href ? 200 : 404, headers: { 'content-type': 'image/jpeg' } })
    },
  }))
  const result = await fixture.services.load('jellyfin')
  for (const item of itemCases) {
    const exactUrl = `http://192.168.1.20:8096/Items/${item.Id}/Images/Primary?fillHeight=720&fillWidth=480&quality=96&tag=${item.ImageTags.Primary}`
    assert.ok(fixture.calls.some(({ url }) => url.href === exactUrl), `${item.Type} should request ${exactUrl}`)
    const rendered = result.library.find(({ title }) => title === item.Name)
    assert.match(rendered.artwork, /^data:image\/jpeg;base64,/)
    assert.equal(Object.hasOwn(rendered, 'ImageTags'), false)
  }
  assert.doesNotMatch(JSON.stringify(result.library), /movie-tag|series-tag|album-tag|10\.0\.0\.231/)
})

test('Jellyfin accepts a detailed poster above the old 384 KB cap', async () => {
  const psychoPass = {
    Id: 'e75bd4cf6041b11f29cb7a780cef2d51', Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: { Primary: '912c3bfc5760ad418b73d05ea1585a3e' },
  }
  const fixture = await configured(serviceFixture({
    libraryItems: [psychoPass],
    imageResponse: (url) => {
      if (url.pathname !== `/Items/${psychoPass.Id}/Images/Primary` || url.searchParams.get('tag') !== psychoPass.ImageTags.Primary) {
        return new Response(null, { status: 404 })
      }
      return new Response(Buffer.alloc(700_000, 1), {
        headers: { 'content-type': 'image/jpeg', 'content-length': '700000' },
      })
    },
  }))
  const result = await fixture.services.load('jellyfin')
  assert.match(result.library[0].artwork, /^data:image\/jpeg;base64,/)
  const primary = fixture.calls.find(({ url }) => url.pathname === `/Items/${psychoPass.Id}/Images/Primary`)
  assert.equal(primary.url.search, `?fillHeight=720&fillWidth=480&quality=96&tag=${psychoPass.ImageTags.Primary}`)
  assert.doesNotMatch(JSON.stringify(result.library[0]), /912c3bfc5760ad418b73d05ea1585a3e|jellyfinsecretkey/)
})

test('Jellyfin retries a poster above 1 MB at a smaller tagged fill size', async () => {
  const psychoPass = {
    Id: 'e75bd4cf6041b11f29cb7a780cef2d51', Name: 'Psycho-Pass', Type: 'Series', ProductionYear: 2012,
    ImageTags: { Primary: '912c3bfc5760ad418b73d05ea1585a3e' },
  }
  const fixture = await configured(serviceFixture({
    libraryItems: [psychoPass],
    imageResponse: (url) => {
      const tagged = url.searchParams.get('tag') === psychoPass.ImageTags.Primary
      if (url.pathname !== `/Items/${psychoPass.Id}/Images/Primary` || !tagged) return new Response(null, { status: 404 })
      if (url.searchParams.get('fillWidth') === '480') {
        return new Response(Buffer.alloc(1200 * 1024, 1), {
          headers: { 'content-type': 'image/jpeg', 'content-length': String(1200 * 1024) },
        })
      }
      if (url.searchParams.get('fillWidth') === '360') {
        return new Response(Buffer.alloc(700_000, 1), {
          headers: { 'content-type': 'image/jpeg', 'content-length': '700000' },
        })
      }
      return new Response(null, { status: 404 })
    },
  }))
  const result = await fixture.services.load('jellyfin')
  assert.match(result.library[0].artwork, /^data:image\/jpeg;base64,/)
  assert.ok(fixture.calls.some(({ url }) => url.pathname.endsWith('/Images/Primary')
    && url.searchParams.get('fillWidth') === '360'
    && url.searchParams.get('tag') === psychoPass.ImageTags.Primary))
})

test('Jellyfin artwork cache evicts oldest posters after its 24-item bound', async () => {
  const makeItems = (start) => Array.from({ length: 12 }, (_, offset) => {
    const value = start + offset
    return { Id: `${value.toString(16).padStart(8, '0')}-aaaa-aaaa-aaaa-aaaaaaaaaaaa`, Name: `Item ${value}`, Type: 'Movie' }
  })
  const mutableItems = makeItems(1)
  const fixture = await configured(serviceFixture({
    libraryItems: mutableItems,
    imageResponse: () => new Response(Uint8Array.from([1, 2, 3, 4]), { headers: { 'content-type': 'image/png' } }),
  }))
  const requestCount = (itemId) => fixture.calls.filter(({ url }) => url.pathname === `/Items/${itemId}/Images/Primary`).length
  const firstId = mutableItems[0].Id
  await fixture.services.load('jellyfin', { refresh: true })
  for (const start of [13, 25]) {
    mutableItems.splice(0, mutableItems.length, ...makeItems(start))
    await fixture.services.load('jellyfin', { refresh: true })
  }
  assert.equal(requestCount(firstId), 1)
  mutableItems.splice(0, mutableItems.length, makeItems(1)[0])
  await fixture.services.load('jellyfin', { refresh: true })
  assert.equal(requestCount(firstId), 2, 'the oldest artwork should be fetched again after eviction')
})

test('Jellyfin artwork cache evicts posters within its byte budget', async () => {
  const items = Array.from({ length: 12 }, (_, index) => ({
    Id: `${(index + 101).toString(16).padStart(8, '0')}-bbbb-bbbb-bbbb-bbbbbbbbbbbb`,
    Name: `Large poster ${index}`, Type: 'Movie',
  }))
  const fixture = await configured(serviceFixture({
    libraryItems: items,
    imageResponse: () => new Response(Buffer.alloc(900_000, 1), {
      headers: { 'content-type': 'image/jpeg', 'content-length': '900000' },
    }),
  }))
  const firstId = items[0].Id
  const requestCount = () => fixture.calls.filter(({ url }) => url.pathname === `/Items/${firstId}/Images/Primary`).length
  await fixture.services.load('jellyfin', { refresh: true })
  assert.equal(requestCount(), 1)
  const mutableItems = items
  mutableItems.splice(0, mutableItems.length, items[0])
  await fixture.services.load('jellyfin', { refresh: true })
  assert.equal(requestCount(), 2, 'large base64 poster strings should stay within the Jellyfin cache byte budget')
})

test('Comics reads bounded page bytes through ID-only calls without exposing the API key or path', async () => {
  const fixture = await configured(serviceFixture({ archiveResponse: new Response(Buffer.alloc(22), {
    headers: { 'content-type': 'application/zip' },
  }) }))
  const listing = await fixture.services.load('comics')
  assert.equal(listing.books[0].title, 'Dandadan')
  assert.equal(Object.hasOwn(listing.books[0], 'MediaSources'), false)
  assert.equal(Object.hasOwn(listing.books[0], 'Path'), false)
  await assert.rejects(fixture.services.jellyfinComicPage(id, 0), /not a supported CBZ\/ZIP/)
  const download = fixture.calls.find(({ url }) => url.pathname.endsWith('/Download'))
  assert.equal(download.url.search, '')
  assert.match(download.init.headers.Authorization, /Token="jellyfinsecretkey"/)
  assert.equal(download.url.href.includes('jellyfinsecretkey'), false)
  await assert.rejects(fixture.services.jellyfinComicPage('../etc/passwd', 0), /valid Jellyfin comic/)
})

test('Jellyfin media path is limited to accessible local video/audio file IDs', async () => {
  const fixture = await configured(serviceFixture())
  assert.equal(await fixture.services.jellyfinMediaPath(id), 'Z:\\Media\\movie.mkv')
  assert.equal(await fixture.services.jellyfinMediaPath(compactId), 'Z:\\Media\\movie.mkv',
    'Jellyfin compact 32-hex IDs are valid GUIDs and must be accepted from widget cards')
  assert.equal(fixture.calls.at(-1).url.search, '?Fields=Path')
  assert.match(fixture.calls.at(-1).init.headers.Authorization, /Token="jellyfinsecretkey"/)
  await assert.rejects(fixture.services.jellyfinMediaPath(otherId), /not a playable file/)
  await assert.rejects(fixture.services.jellyfinMediaPath('C:\\private\\secret.mkv'), /valid Jellyfin media item/)

  const remote = await configured(serviceFixture({ filePath: '/srv/media/movie.mkv' }))
  await assert.rejects(remote.services.jellyfinMediaPath(id), /Windows cannot open as media/)
  const missing = await configured(serviceFixture({ fileStat: { isFile: () => false } }))
  await assert.rejects(missing.services.jellyfinMediaPath(id), /accessible media file/)
})
