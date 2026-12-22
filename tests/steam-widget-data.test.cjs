'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createSteamWidgetData, parseFeaturedCategories, parseMostPlayed, parseCurrentPlayers, parseDealsPrices, parseDealsBundles,
  parseSteamGlobalNewsRss, safeGlobalNewsImage, boundedIds } = require('../steam-widget-data.cjs')

const game = (id, name, discount = 0) => ({ id, name, discount_percent: discount, final_price: 1000, original_price: 2000,
  currency: 'USD', header_image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/' + id + '/header.jpg' })

test('Steam featured categories normalize releases, top sellers, specials and discount order', () => {
  const result = parseFeaturedCategories({
    new_releases: { items: [game(10, 'New title')] },
    top_sellers: { items: [game(11, 'Popular title')] },
    specials: { items: [game(12, 'Sale 20', 20), game(13, 'Sale 75', 75), game('bad', 'invalid')] },
  })
  assert.equal(result.releases[0].name, 'New title')
  assert.equal(result.popular[0].name, 'Popular title')
  assert.deepEqual(result.discounts.map((item) => item.discount), [75, 20])
  assert.equal(result.discounts[0].steamDbUrl, 'https://steamdb.info/app/13/')
  assert.equal(result.discounts[0].image.startsWith('https://shared.akamai.steamstatic.com/'), true)
})

test('Steam parser ignores unsafe image and bounds records', () => {
  const invalidImage = { ...game(1, 'Safe ID'), header_image: 'http://evil.test/poster.jpg' }
  const items = Array.from({ length: 60 }, (_, index) => game(index + 1, 'Title ' + index))
  items[0] = invalidImage
  const parsed = parseFeaturedCategories({ new_releases: { items } })
  assert.equal(parsed.releases.length, 50)
  assert.equal(parsed.releases[0].image, '')
  assert.deepEqual(boundedIds(['12', '12', '0', 'bad', '4294967296']), ['12'])
})

test('Steam Most Played parser reads bounded rows with current and peak counts', () => {
  const html = '<table><tr><td>Rank</td><td>Game</td><td>Current Players</td><td>Peak Today</td></tr>' +
    '<tr><td>1</td><td><a href="https://store.steampowered.com/app/440/">Team &amp; Fortress 2</a></td><td class="current-players">12,345</td><td>15,000</td></tr>' +
    '<tr><td>2</td><td><a href="/app/570/">Dota 2</a></td><td>5,432</td><td>6,789</td></tr>' +
    '<tr><td>3</td><td><a href="/app/730/">Counter-Strike</a></td><td>Free to Play</td><td class="current-players">44,321</td><td class="peak-today">55,000</td></tr></table>'
  const games = parseMostPlayed(html)
  assert.deepEqual(games.map((game) => [game.appId, game.name, game.playerCount, game.peakToday]), [
    [440, 'Team & Fortress 2', 12345, 15000], [570, 'Dota 2', 5432, 6789], [730, 'Counter-Strike', 44321, 55000],
  ])
  assert.equal(games[0].storeUrl, 'https://store.steampowered.com/app/440/')
  assert.throws(() => parseMostPlayed('x'.repeat(4 * 1024 * 1024 + 1)), /invalid page data/)
})

test('Steam current-player response validates AppID result and count', () => {
  const result = parseCurrentPlayers({ response: { result: 1, player_count: 876 } }, '440')
  assert.equal(result.appId, 440)
  assert.equal(result.playerCount, 876)
  assert.ok(Number.isFinite(result.fetchedAt))
  assert.throws(() => parseCurrentPlayers({ response: { result: 0, player_count: 876 } }, '440'), /did not provide/)
})

test('Steam featured RSS parser extracts source, image and summary while rejecting unsafe URLs', () => {
  const xml = `<rss><channel>
    <item><guid>global-1</guid><title><![CDATA[Steam announcement]]></title><link>https://store.steampowered.com/news/externalpost/pcgamer/123</link>
      <source url="https://www.pcgamer.com/news">PC Gamer</source><pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate>
      <media:content medium="image" url="https://shared.akamai.steamstatic.com/store_item_assets/steam/news/cover.jpg"/>
      <description><![CDATA[Steam's latest update adds new features and improvements.]]></description>
    </item>
    <item><title>Image from description</title><link>https://store.steampowered.com/news/app/440/view/456</link>
      <dc:creator>SteamDB</dc:creator><description><![CDATA[Details here <img src="https://cdn.mos.cms.futurecdn.net/example.jpg"/>]]></description></item>
    <item><title>Unsafe image and link</title><link>javascript:alert(1)</link><enclosure url="https://evil.test/track.jpg" type="image/jpeg"/></item>
    <item><title>External story URL</title><link>https://evil.test/news/story</link></item>
    <item><title>Duplicate</title><link>https://store.steampowered.com/news/externalpost/pcgamer/123</link></item>
  </channel></rss>`
  assert.deepEqual(parseSteamGlobalNewsRss(xml), [
    { id: 'global-1', title: 'Steam announcement', date: Date.parse('Wed, 25 Nov 2026 12:00:00 GMT') / 1000,
      url: 'https://store.steampowered.com/news/externalpost/pcgamer/123', source: 'PC Gamer',
      summary: "Steam's latest update adds new features and improvements.", image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/news/cover.jpg' },
    { id: 'https://store.steampowered.com/news/app/440/view/456', title: 'Image from description', date: 0,
      url: 'https://store.steampowered.com/news/app/440/view/456', source: 'SteamDB', summary: 'Details here',
      image: 'https://cdn.mos.cms.futurecdn.net/example.jpg' },
  ])
  assert.equal(safeGlobalNewsImage('javascript:alert(1)'), '')
  assert.equal(safeGlobalNewsImage('https://evil.test/track.jpg'), '')
  assert.throws(() => parseSteamGlobalNewsRss('x'.repeat(1024 * 1024 + 1)), /invalid page data/)
  const many = Array.from({ length: 45 }, (_, index) => `<item><title>News ${index}</title><link>https://store.steampowered.com/news/view/${index}</link></item>`).join('')
  const bounded = parseSteamGlobalNewsRss(`<rss>${many}</rss>`)
  assert.equal(bounded.length, 40)
  assert.equal(new Set(bounded.map((item) => item.url)).size, 40)
})

test('Steam News prefers the public Featured feed and caches rich global headlines', async () => {
  let now = 1000
  let requests = 0
  const data = createSteamWidgetData({ now: () => now, fetch: async (input) => {
    requests++
    const url = new URL(String(input))
    assert.equal(url.hostname, 'store.steampowered.com')
    assert.equal(url.pathname, '/feeds/news/collection/featured/')
    assert.equal(url.search, '')
    return new Response('<rss><item><title>Featured story</title><link>https://store.steampowered.com/news/externalpost/steamdb/456</link><source>SteamDB</source>' +
      '<description>Store update</description></item></rss>',
      { headers: { 'content-type': 'application/rss+xml' } })
  } })
  const first = await data.news()
  assert.equal(first[0].title, 'Featured story')
  assert.equal(first[0].source, 'SteamDB')
  assert.equal(first[0].summary, 'Store update')
  assert.equal(first[0].url, 'https://store.steampowered.com/news/externalpost/steamdb/456')
  await data.news()
  assert.equal(requests, 1, 'the global feed is fetched once while the result is cached')
  now += 5 * 60 * 1000
  await data.news()
  assert.equal(requests, 2, 'global news refreshes after the five-minute cache window')
})

test('Steam News falls back to Official News and reports a useful unavailable message', async () => {
  const requests = []
  const data = createSteamWidgetData({ fetch: async (input) => {
    const url = new URL(String(input))
    requests.push(url.href)
    if (url.pathname === '/feeds/news/collection/featured/') return new Response(null, { status: 404 })
    return new Response('<rss><item><title>Official fallback</title><link>https://store.steampowered.com/news/collection/steam/view/99</link></item></rss>',
      { headers: { 'content-type': 'application/rss+xml' } })
  } })
  const [story] = await data.news()
  assert.equal(story.title, 'Official fallback')
  assert.ok(requests.includes('https://store.steampowered.com/feeds/news/collection/steam/'))
  const second = createSteamWidgetData({ fetch: async (input) => new Response(null, { status: 404 }) })
  await assert.rejects(second.news(), /Steam news feed returned HTTP 404/)
})

test('Steam News does not keep empty feed results in the long cache', async () => {
  let requests = 0
  const data = createSteamWidgetData({ fetch: async () => {
    requests++
    return new Response('<rss><channel></channel></rss>', { headers: { 'content-type': 'application/rss+xml' } })
  } })
  assert.deepEqual(await data.news(), [])
  assert.deepEqual(await data.news(), [])
  assert.equal(requests, 4, 'both global feeds are retried after an empty result instead of caching it')
})

test('Steam News reports Official fallback failures after an empty Featured feed', async () => {
  const data = createSteamWidgetData({ fetch: async (input) => {
    const url = new URL(String(input))
    if (url.pathname === '/feeds/news/collection/featured/') {
      return new Response('<rss><channel></channel></rss>', { headers: { 'content-type': 'application/rss+xml' } })
    }
    return new Response(null, { status: 403 })
  } })
  await assert.rejects(data.news(), /Steam news feed returned HTTP 403/)
})

test('GG prices preserve required GG link and normalize retail/keyshop prices', () => {
  const [row] = parseDealsPrices({ success: true, data: { '440': {
    title: 'Team Fortress 2', url: 'https://gg.deals/game/team-fortress-2/?ref=afterglow',
    prices: { currentRetail: '1.25', currentKeyshops: null, historicalRetail: '0.00', historicalKeyshops: '0.10', currency: 'USD' },
  } } }, ['440'])
  assert.equal(row.currentRetail, 1.25)
  assert.equal(row.currentKeyshops, null)
  assert.equal(row.url.includes('ref=afterglow'), true)
})

test('GG bundles retain provider links and parse active bundle tier prices', () => {
  const [bundle] = parseDealsBundles({ success: true, data: { '440': {
    title: 'TF2', url: 'https://gg.deals/game/tf2/', bundles: [{ title: 'Example Bundle', url: 'https://gg.deals/bundle/example/',
      dateFrom: '2026-01-01 00:00:00', dateTo: '2027-02-01 00:00:00', tiers: [{ price: '4.99', currency: 'USD', gamesCount: 1 }] }],
  } } }, ['440'], Date.parse('2026-11-23T12:00:00Z'))
  assert.equal(bundle.url, 'https://gg.deals/bundle/example/')
  assert.equal(bundle.tiers[0].price, 4.99)
  assert.equal(bundle.endDateUnknown, false)
})

test('GG bundle parser excludes expired rows and marks missing or invalid end dates', () => {
  const rows = parseDealsBundles({ success: true, data: { '440': {
    title: 'TF2', url: 'https://gg.deals/game/tf2/', bundles: [
      { title: 'Expired', dateTo: '2026-11-22 23:59:59' },
      { title: 'Active at boundary', dateTo: '2026-11-23 12:00:00' },
      { title: 'No date' },
      { title: 'Bad date', dateTo: 'unknown' },
    ],
  } } }, ['440'], Date.parse('2026-11-23T12:00:00Z'))
  assert.deepEqual(rows.map((row) => row.title), ['Active at boundary', 'No date', 'Bad date'])
  assert.equal(rows[0].endDateUnknown, false)
  assert.equal(rows[1].endDateUnknown, true)
  assert.equal(rows[2].endDateUnknown, true)
})

test('Steam store cache is bounded by its refresh window', async () => {
  let now = 1000
  let requests = 0
  const data = createSteamWidgetData({ fetch: async () => { requests++; return Response.json({ specials: { items: [game(1, 'Cached')] } }) }, now: () => now })
  assert.equal((await data.store()).sales[0].name, 'Cached')
  now += 60000
  await data.store()
  assert.equal(requests, 1)
  now += 16 * 60 * 1000
  await data.store()
  assert.equal(requests, 2)
})

test('Steam Most Played and hovered player counts use fixed official endpoints with bounded caching', async () => {
  let now = 1000
  const requested = []
  let releaseCount
  const data = createSteamWidgetData({ now: () => now, safeStorage: { isAsyncEncryptionAvailable: async () => false }, fetch: async (url) => {
    requested.push(String(url))
    if (String(url).startsWith('https://store.steampowered.com/charts/mostplayed/')) {
      return new Response('<table><tr><td>1</td><td><a href="/app/440/">TF2</a></td><td>100</td><td>200</td></tr></table>', { headers: { 'content-type': 'text/html' } })
    }
    await new Promise((resolve) => { releaseCount = resolve })
    return Response.json({ response: { result: 1, player_count: 99 } })
  } })
  const chart = await data.mostPlayed()
  assert.equal(chart.games[0].playerCount, 100)
  await data.mostPlayed()
  assert.equal(requested.filter((url) => url.includes('/charts/mostplayed/')).length, 1)
  const first = data.playerCount('440')
  const second = data.playerCount('440')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(requested.filter((url) => url.includes('GetNumberOfCurrentPlayers')).length, 1)
  releaseCount()
  assert.equal((await first).playerCount, 99)
  assert.equal((await second).playerCount, 99)
  assert.equal((await data.playerCount('440')).playerCount, 99)
  assert.equal(requested.filter((url) => url.includes('GetNumberOfCurrentPlayers')).length, 1)
  assert.equal(new URL(requested.find((url) => url.includes('GetNumberOfCurrentPlayers'))).searchParams.get('appid'), '440')
  await assert.rejects(data.playerCount('invalid'), /valid Steam App ID/)
})

test('Steam player count fetches are capped at four concurrent requests', async () => {
  let active = 0
  let maxActive = 0
  let requests = 0
  const data = createSteamWidgetData({ fetch: async () => {
    active++
    requests++
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => setTimeout(resolve, 5))
    active--
    return Response.json({ response: { result: 1, player_count: 10 } })
  } })
  await Promise.all(Array.from({ length: 12 }, (_, index) => data.playerCount(String(7000 + index))))
  assert.equal(requests, 12)
  assert.equal(maxActive, 4)
})

test('Steam local history samples hourly, expires after 30 days, caps samples and tracks at most 50 apps', async () => {
  let now = 1000
  let count = 0
  const data = createSteamWidgetData({ now: () => now, fetch: async () => {
    count++
    return Response.json({ response: { result: 1, player_count: count } })
  } })
  let result = await data.playerCount('440')
  assert.equal(result.history.length, 1)
  now += 30 * 60 * 1000
  result = await data.playerCount('440')
  assert.equal(result.history.length, 1, 'sub-hour refresh updates the count without adding a graph sample')
  now += 30 * 60 * 1000
  result = await data.playerCount('440')
  assert.equal(result.history.length, 2)

  for (let sample = 0; sample < 721; sample++) {
    now += 60 * 60 * 1000
    result = await data.playerCount('440')
  }
  assert.equal(result.history.length, 720)
  assert.equal(result.history[0].sampledAt, now - 719 * 60 * 60 * 1000)

  for (let index = 0; index < 51; index++) await data.playerCount(String(8000 + index))
  assert.deepEqual(data.playerHistory('8000'), [], 'oldest app history is evicted at the 50-app bound')
  assert.equal(data.playerHistory('8050').length, 1)
})

test('Steam local hourly history survives adapter restart and prunes expired settings data', async () => {
  let now = Date.parse('2026-11-24T12:00:00Z')
  let persisted = { version: 1, games: {} }
  const makeData = (fetch) => createSteamWidgetData({ now: () => now, fetch,
    readPlayerHistory: () => persisted,
    writePlayerHistory: (next) => { persisted = structuredClone(next) },
  })
  const first = makeData(async () => Response.json({ response: { result: 1, player_count: 123 } }))
  const original = await first.playerCount('570')
  assert.equal(original.history.length, 1)
  assert.equal(persisted.games['570'][0][1], 123)

  const restarted = makeData(async () => { throw new Error('History inspection should not fetch') })
  assert.deepEqual(restarted.playerHistory('570'), original.history)
  now += 31 * 24 * 60 * 60 * 1000
  assert.deepEqual(restarted.playerHistory('570'), [])
  assert.deepEqual(persisted.games, {}, 'expired history is pruned from the persisted settings section')
})

test('Steam persisted history is pruned to the 50-game and 1 MiB bounds during restore', () => {
  const now = Date.parse('2026-11-24T12:00:00Z')
  const games = {}
  for (let app = 0; app < 50; app++) {
    const id = String(9000 + app)
    games[id] = Array.from({ length: 720 }, (_, index) => [now - (719 - index) * 60 * 60 * 1000, 123456 + app])
  }
  let persisted
  const data = createSteamWidgetData({ now: () => now, readPlayerHistory: () => ({ version: 1, games }),
    writePlayerHistory: (next) => { persisted = next }, fetch: async () => { throw new Error('Unexpected network request') } })
  assert.equal(data.playerHistory('9000').length, 720)
  assert.ok(Buffer.byteLength(JSON.stringify(persisted)) <= 1024 * 1024)
  assert.ok(Object.keys(persisted.games).length <= 50)
})

test('GG key is encrypted before persistence and never returned to renderer', async () => {
  let saved = {}
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptStringAsync: async (key) => Buffer.from('encrypted:' + key),
    decryptStringAsync: async (encrypted) => ({ result: encrypted.toString().replace(/^encrypted:/, ''), shouldReEncrypt: false }),
  }
  const data = createSteamWidgetData({ fetch: async () => Response.json({ success: true, data: {} }), safeStorage,
    readConfig: () => saved, writeConfig: (next) => { saved = next } })
  const config = await data.setDealsKey('free-test-key')
  assert.deepEqual(config, { configured: true, persistent: true })
  assert.equal(JSON.stringify(saved).includes('free-test-key'), false)
  assert.equal((await data.dealsConfig()).configured, true)
})

test('GG key is session-only if encryption is unavailable and API requests stay on the fixed endpoint', async () => {
  const requested = []
  let saved = {}
  const data = createSteamWidgetData({ fetch: async (url) => {
    requested.push(String(url))
    return Response.json({ success: true, data: { '440': { title: 'TF2', url: 'https://gg.deals/game/tf2/', prices: { currency: 'USD' } } } })
  }, safeStorage: { isAsyncEncryptionAvailable: async () => false }, readConfig: () => saved, writeConfig: (next) => { saved = next } })
  assert.deepEqual(await data.setDealsKey('session-key'), { configured: true, persistent: false })
  await data.dealsPrices({ appIds: ['440'], region: 'us' })
  assert.equal(new URL(requested[0]).origin, 'https://api.gg.deals')
  assert.equal(new URL(requested[0]).pathname, '/v1/prices/by-steam-app-id/')
  assert.equal(new URL(requested[0]).searchParams.get('key'), 'session-key')
  assert.deepEqual(saved, {})
})

test('GG requests reject missing key, invalid IDs, unsafe returned links and missing schema', async () => {
  let requests = 0
  const data = createSteamWidgetData({ fetch: async () => { requests++; return Response.json({ success: false }) } })
  await assert.rejects(data.dealsPrices({ appIds: ['440'] }), /API key/)
  await data.setDealsKey('key')
  await assert.rejects(data.dealsPrices({ appIds: ['bad'] }), /valid Steam App ID/)
  await assert.rejects(data.dealsPrices({ appIds: ['440'] }), /invalid price data/)
  assert.equal(requests, 1)
})

test('GG identical in-flight queries are deduplicated and identical cached queries do not consume more quota', async () => {
  let requests = 0
  let resolveFetch
  const data = createSteamWidgetData({ safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch: async (url) => {
      requests++
      await new Promise((resolve) => { resolveFetch = resolve })
      const ids = new URL(String(url)).searchParams.get('ids').split(',')
      return Response.json({ success: true, data: Object.fromEntries(ids.map((id) => [id, { title: 'Game ' + id, url: 'https://gg.deals/game/' + id + '/', prices: { currency: 'USD' } }])) })
    } })
  await data.setDealsKey('key')
  const first = data.dealsPrices({ appIds: ['440'] })
  const second = data.dealsPrices({ appIds: ['440'] })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(requests, 1)
  resolveFetch()
  await Promise.all([first, second])
  await data.dealsPrices({ appIds: ['440'] })
  assert.equal(requests, 1)
})

test('GG enforces rolling 100-record/minute and 1000-record/hour limits then recovers', async () => {
  let now = 1000
  let requests = 0
  const data = createSteamWidgetData({ now: () => now, safeStorage: { isAsyncEncryptionAvailable: async () => false }, fetch: async (url) => {
    requests++
    const ids = new URL(String(url)).searchParams.get('ids').split(',')
    return Response.json({ success: true, data: Object.fromEntries(ids.map((id) => [id, { title: 'Game ' + id, url: 'https://gg.deals/game/' + id + '/', prices: { currency: 'USD' } }])) })
  } })
  await data.setDealsKey('key')
  const group = (offset) => Array.from({ length: 20 }, (_, index) => String(1000 + offset * 20 + index))
  for (let index = 0; index < 5; index++) await data.dealsPrices({ appIds: group(index) })
  await assert.rejects(data.dealsPrices({ appIds: ['9000'] }), /rate limit reached/i)
  assert.equal(requests, 5)
  now += 60_001
  await data.dealsPrices({ appIds: ['9001'] })
  assert.equal(requests, 6)
  now += 3_600_000
  // Spread 20-ID batches over the hour so the per-minute cap never masks the hourly cap.
  for (let index = 0; index < 50; index++) {
    now += 60_001
    await data.dealsPrices({ appIds: group(10 + index) })
  }
  assert.equal(requests, 56)
  await assert.rejects(data.dealsPrices({ appIds: ['9002'] }), /rate limit reached/i)
  now += 3_600_000
  await data.dealsPrices({ appIds: ['9002'] })
  assert.equal(requests, 57)
})
