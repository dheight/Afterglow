'use strict';

window.AfterglowAndroidFeeds = {};
// Android copy of public-widget-data.cjs.
(() => {
const defaultPoint = { latitude: 45.8399, longitude: -119.7006 }

function coordinates(args) {
  const { latitude, longitude } = args ?? defaultPoint
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new Error('Enter valid coordinates.')
  }
  return { latitude, longitude }
}

const finite = (value) => Number.isFinite(value) ? value : null
const clean = (value, limit = 220) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

function httpsLink(input) {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

function fetchPublicWidget(type, args, { jsonFetch, apiResult }) {
  if (type === 'radioStations') {
    const query = clean(args?.query, 80)
    const field = args?.field === 'tag' ? 'tag' : 'name'
    const params = new URLSearchParams({ limit: '35', hidebroken: 'true', order: 'clickcount', reverse: 'true' })
    if (query) params.set(field, query)
    return apiResult(type + ':' + (query ? field + ':' + query.toLocaleLowerCase() : 'popular'), 5 * 60 * 1000, async () => {
      const items = await jsonFetch('https://de1.api.radio-browser.info/json/stations/search?' + params,
        'Radio Browser', { headers: { Accept: 'application/json', 'User-Agent': 'Afterglow-Overlay/1.0' }, timeoutMs: 9000 })
      if (!Array.isArray(items)) throw new Error('Radio Browser returned an invalid station list.')
      const stations = items.slice(0, 35).flatMap((item) => {
        const stream = httpsOrHttpLink(item?.url_resolved || item?.url)
        const uuid = clean(item?.stationuuid, 80)
        const name = clean(item?.name, 180)
        if (!stream || !name || !uuid) return []
        return [{ id: uuid, name, stream, country: clean(item.country, 80), codec: clean(item.codec, 24).toUpperCase(),
          bitrate: Number.isFinite(item.bitrate) ? Math.max(0, Math.min(10000, Math.round(item.bitrate))) : 0,
          tags: clean(item.tags, 140) }]
      })
      return { stations, popular: !query }
    })
  }
  if (type === 'scannerStations') {
    const state = clean(args?.state, 80)
    const tag = clean(args?.tag, 32).toLocaleLowerCase()
    const allowedTags = new Set(['police', 'sheriff', 'public safety', 'fire', 'ems'])
    if (!state || !allowedTags.has(tag)) throw new Error('Choose a U.S. state and scanner feed type.')
    const params = new URLSearchParams({ countrycode: 'US', state, tag, limit: '50', hidebroken: 'true', order: 'clickcount', reverse: 'true' })
    return apiResult(`scannerStations:US:${state.toLocaleLowerCase()}:${tag}`, 5 * 60 * 1000, async () => {
      const items = await jsonFetch('https://de1.api.radio-browser.info/json/stations/search?' + params,
        'Radio Browser', { headers: { Accept: 'application/json', 'User-Agent': 'Afterglow-Overlay/1.0' }, timeoutMs: 9000 })
      if (!Array.isArray(items)) throw new Error('Radio Browser returned an invalid scanner feed list.')
      const stations = items.slice(0, 50).flatMap(item => {
        const stream = httpsOrHttpLink(item?.url_resolved || item?.url)
        const host = stream ? new URL(stream).hostname.toLowerCase() : ''
        const name = clean(item?.name, 180)
        const id = clean(item?.stationuuid, 80)
        if (!stream || !name || !id || /(^|\.)(broadcastify|radioreference)\.com$/i.test(host)) return []
        return [{ id, name, stream, state: clean(item?.state, 80), country: clean(item?.country, 80),
          codec: clean(item?.codec, 24).toUpperCase(), bitrate: Number.isFinite(item?.bitrate)
            ? Math.max(0, Math.min(10000, Math.round(item.bitrate))) : 0, tags: clean(item?.tags, 140) }]
      })
      return { stations }
    })
  }
  if (type === 'airquality') {
    const point = coordinates(args)
    const query = new URLSearchParams({
      ...point, timezone: 'auto', forecast_days: 2, current: 'us_aqi,pm2_5,pm10', hourly: 'us_aqi',
    })
    return apiResult(type + ':' + query, 300000, async () => {
      const data = await jsonFetch('https://air-quality-api.open-meteo.com/v1/air-quality?' + query, 'Open-Meteo Air Quality', { directFallback: true })
      if (!data?.current) throw new Error('Open-Meteo did not return current air quality.')
      const times = Array.isArray(data.hourly?.time) ? data.hourly.time : []
      const measures = Array.isArray(data.hourly?.us_aqi) ? data.hourly.us_aqi : []
      const currentHour = clean(data.current.time).slice(0, 13)
      const hourly = times.map((time, index) => ({ time: clean(time, 40), aqi: finite(measures[index]) }))
        .filter(({ time, aqi }) => time.slice(0, 13) >= currentHour && time && aqi !== null).slice(0, 12)
      return { aqi: finite(data.current.us_aqi), pm25: finite(data.current.pm2_5), pm10: finite(data.current.pm10), hourly }
    })
  }
  if (type === 'quakes') {
    return apiResult(type, 120000, async () => {
      const data = await jsonFetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson', 'USGS')
      if (!Array.isArray(data?.features)) throw new Error('USGS did not return an earthquake feed.')
      const events = data.features.map(({ id, properties, geometry }) => ({
        key: clean(id, 80),
        lon: finite(geometry?.coordinates?.[0]), lat: finite(geometry?.coordinates?.[1]),
        title: clean(properties?.place) || clean(properties?.title),
        magnitude: finite(properties?.mag), time: finite(properties?.time),
        depthKm: finite(geometry?.coordinates?.[2]),
        url: httpsLink(properties?.url),
      })).filter(({ title, magnitude, time }) => title && magnitude !== null && time !== null)
        .sort((a, b) => b.time - a.time).slice(0, 10)
      return { events }
    })
  }
  if (type === 'githubstatus') {
    return apiResult(type, 120000, async () => {
      const data = await jsonFetch('https://www.githubstatus.com/api/v2/summary.json', 'GitHub Status')
      if (!data?.status) throw new Error('GitHub Status did not return a status summary.')
      const components = (Array.isArray(data.components) ? data.components : []).slice(0, 24).map((item) => ({
        name: clean(item.name, 120), status: clean(item.status, 45),
      })).filter(({ name }) => name)
      const incidents = (Array.isArray(data.incidents) ? data.incidents : []).slice(0, 8).map((item) => ({
        name: clean(item.name, 120), status: clean(item.status, 45), url: httpsLink(item.shortlink),
      })).filter(({ name }) => name)
      return { description: clean(data.status.description), indicator: clean(data.status.indicator, 24), components, incidents }
    })
  }
  if (type === 'weatheralerts') {
    const { latitude, longitude } = coordinates(args)
    const point = latitude.toFixed(4) + ',' + longitude.toFixed(4)
    return apiResult(type + ':' + point, 120000, async () => {
      const query = new URLSearchParams({ point })
      const data = await jsonFetch('https://api.weather.gov/alerts/active?' + query, 'National Weather Service', {
        headers: { 'User-Agent': 'Afterglow-Overlay/1.0', Accept: 'application/geo+json' },
        directFallback: true,
      })
      if (!Array.isArray(data?.features)) throw new Error('NWS alert coverage is limited to US locations.')
      const alerts = data.features.slice(0, 12).map(({ properties }) => ({
        event: clean(properties?.event), headline: clean(properties?.headline, 350),
        severity: clean(properties?.severity, 25), expires: clean(properties?.expires, 40),
        area: clean(properties?.areaDesc, 350), url: httpsLink(properties?.web || properties?.['@id']),
      })).filter(({ event }) => event)
      return { alerts }
    })
  }
  if (type === 'releases') {
    const repository = clean(args?.repository, 141)
    const parts = repository.match(/^([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,100})$/i)
    if (!parts || parts[2] === '.' || parts[2] === '..') throw new Error('Enter a GitHub repository as owner/repo.')
    const path = encodeURIComponent(parts[1]) + '/' + encodeURIComponent(parts[2])
    return apiResult(type + ':' + path.toLowerCase(), 300000, async () => {
      const data = await jsonFetch('https://api.github.com/repos/' + path + '/releases/latest', 'GitHub Releases', {
        headers: { Accept: 'application/vnd.github+json' },
      })
      const tag = clean(data?.tag_name, 120)
      if (!tag) throw new Error('GitHub did not return a public release for that repository.')
      return {
        name: clean(data.name, 160) || tag,
        tag,
        published: clean(data.published_at, 40),
        url: httpsLink(data.html_url),
      }
    })
  }
}

function httpsOrHttpLink(input) {
  try {
    const url = new URL(input)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && url.hostname ? url.href : ''
  } catch { return '' }
}
Object.assign(window.AfterglowAndroidFeeds, {fetchPublicWidget});
})();

// Android copy of map-feed-data.cjs.
(() => {
const presets = {
  ars: 'https://feeds.arstechnica.com/arstechnica/index',
  twiv: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCZ7AeeVbyslLM_8-nVy2B8Q',
  bbc: 'https://feeds.bbci.co.uk/news/world/rss.xml',
  verge: 'https://www.theverge.com/rss/index.xml',
}



async function fetchRss(feed, fetch) {
  const response = await fetch(feed, {
    credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(7500),
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'AfterglowOverlay/1.3' },
  })
  if (!response.ok || !response.body) throw new Error('This feed is unavailable (HTTP ' + response.status + ').')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let xml = ''
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 1024 * 1024) {
      await reader.cancel()
      throw new Error('The feed exceeds 1 MB.')
    }
    xml += decoder.decode(value, { stream: true })
  }
  return { xml: xml + decoder.decode(), base: response.url || feed }
}

function fetchMapFeed(type, args, { fetch, jsonFetch, apiResult, redgifsSlideshow }) {
  if (type === 'rss') {
    if (args?.id === 'redditGaming' || args?.id === 'redditTechnology') {
      throw new Error('Reddit discontinued native RSS feeds. This saved Reddit RSS widget can no longer load its feed.')
    }
    if (!Object.hasOwn(presets, args?.id)) throw new Error('Choose a feed preset.')
    return apiResult('rss:' + args.id, 300000, () => fetchRss(presets[args.id], fetch))
  }
  if (type === 'redgifsSlideshow') {
    if (!redgifsSlideshow?.search) throw new Error('RedGIFs search is unavailable in this app session.')
    return redgifsSlideshow.search(args || {})
  }
  if (type === 'redgifsCategories') {
    if (!redgifsSlideshow?.categories) throw new Error('RedGIFs categories are unavailable in this app session.')
    return { categories: redgifsSlideshow.categories() }
  }
  const { latitude, longitude } = args || {}
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error('Choose a valid map center.')
  const scales = { local: 0.06, metro: 0.25, regional: 1, wide: 2 }
  const scale = Object.hasOwn(scales, args.zoom) ? scales[args.zoom] : scales.regional
  const latitudeSpan = 17 * scale
  const longitudeSpan = 27.5 * scale
  const latitudeLimit = 90 - latitudeSpan / 2
  const center = { lat: Math.max(-latitudeLimit, Math.min(latitudeLimit, latitude)), lon: longitude }
  const points = Array.from({length: 25}, (_, i) => ({
    lat: +(center.lat + ((i / 5 | 0) - 2) * latitudeSpan / 5).toFixed(4),
    lon: +(((center.lon + (i % 5 - 2) * longitudeSpan / 5 + 540) % 360) - 180).toFixed(4),
  }))
  const query = new URLSearchParams({
    latitude: points.map(p => p.lat).join(','), longitude: points.map(p => p.lon).join(','),
    current: 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m', temperature_unit: 'fahrenheit',
  })
  return apiResult('weathermap:' + query, 600000, async () => {
    const response = await jsonFetch('https://api.open-meteo.com/v1/forecast?' + query, 'Open-Meteo weather map', {directFallback: true})
    if (!Array.isArray(response) || response.length !== points.length) throw new Error('Open-Meteo did not return the regional grid.')
    return { center, latitudeSpan, longitudeSpan, cells: points.map((point, index) => ({...point, ...(response[index]?.current || {})})) }
  })
}
Object.assign(window.AfterglowAndroidFeeds, {fetchMapFeed});
})();

// Android copy of space-data.cjs.
(() => {
const catalog = { hubble: 20580, tiangong: 48274 }
const finite = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null
const clean = (value, limit = 150) => typeof value === 'string' ? value.trim().slice(0, limit) : ''
function safeLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}

function fetchSpace(type, args, { jsonFetch, apiResult }) {
  if (type === 'spaceIss') return apiResult(type, 20000, async () => {
    const data = await jsonFetch('https://api.wheretheiss.at/v1/satellites/25544?units=kilometers', 'Where the ISS at?')
    const lat = finite(data?.latitude)
    const lon = finite(data?.longitude)
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('ISS coordinates are unavailable.')
    return { lat, lon, altitude: finite(data.altitude), velocity: finite(data.velocity), time: finite(data.timestamp) === null ? null : data.timestamp * 1000 }
  })
  if (type === 'spaceLaunches') return apiResult(type, 600000, async () => {
    const data = await jsonFetch('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=7', 'Launch Library 2')
    if (!Array.isArray(data?.results)) throw new Error('Upcoming launch schedule unavailable.')
    return data.results.slice(0, 7).map((item) => ({
      name: clean(item.name), net: clean(item.net, 45), status: clean(item.status?.name),
      lat: item.pad?.latitude != null && item.pad.latitude !== '' ? finite(Number(item.pad.latitude)) : null,
      lon: item.pad?.longitude != null && item.pad.longitude !== '' ? finite(Number(item.pad.longitude)) : null,
      provider: clean(item.launch_service_provider?.name), pad: clean(item.pad?.location?.name),
      precision: clean(item.net_precision?.abbrev, 35),
      url: Array.isArray(item.vid_urls) ? item.vid_urls.map((entry) => safeLink(entry?.url)).find(Boolean) : '',
    })).filter((item) => item.name)
  })
  const id = args?.object
  if (!Object.hasOwn(catalog, id)) throw new Error('Choose Hubble or Tiangong.')
  return apiResult(type + ':' + id, 5400000, async () => {
    const data = await jsonFetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=' + catalog[id] + '&FORMAT=JSON', 'CelesTrak')
    const object = Array.isArray(data) && data.find((entry) => Number(entry.NORAD_CAT_ID) === catalog[id])
    if (!object) throw new Error('No orbit elements were returned for this object.')
    const mean = finite(object.MEAN_MOTION)
    return { name: clean(object.OBJECT_NAME), epoch: clean(object.EPOCH), id: catalog[id],
      inclination: finite(object.INCLINATION), period: mean && mean > 0 ? 1440 / mean : null }
  })
}
Object.assign(window.AfterglowAndroidFeeds, {fetchSpace});
})();

// Android copy of air-traffic-data.cjs.
(() => {
const PROVIDERS = [
  { name: 'adsb.lol', url: 'https://api.adsb.lol/v2/point/' },
  { name: 'Airplanes.live', url: 'https://api.airplanes.live/v2/point/' },
]
const RETRY_MS = 60_000

function mapAircraft(records) {
  const number = (value) => Number.isFinite(value) ? value : null
  const text = (value) => typeof value === 'string' ? value.trim().slice(0, 25) : ''
  return records.filter((item) => item && /^[~]?[a-f0-9]{6}$/i.test(item.hex) &&
      Number.isFinite(item.lat) && Math.abs(item.lat) <= 90 && Number.isFinite(item.lon) && Math.abs(item.lon) <= 180 &&
      (!Number.isFinite(item.seen_pos) || item.seen_pos <= 60))
      .sort((a, b) => (a.dst ?? Infinity) - (b.dst ?? Infinity)).slice(0, 200).map((item) => ({
        id: item.hex, flight: text(item.flight), registration: text(item.r), type: text(item.t), lat: item.lat, lon: item.lon,
        altitude: item.alt_baro === 'ground' ? 0 : number(item.alt_baro), speed: number(item.gs),
        track: number(item.track), distance: number(item.dst), positionAge: number(item.seen_pos),
      }))
}

function createAirTraffic({ jsonFetch, apiResult, now = Date.now }) {
  const unavailableUntil = new Map()

  return function fetchAirTraffic({ latitude, longitude, radius } = {}) {
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 85 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
        ![50, 100, 180, 250].includes(radius)) throw new Error('Choose a valid map center and range.')
    const point = latitude.toFixed(3) + '/' + longitude.toFixed(3) + '/' + radius
    return apiResult('airtraffic:' + point, 15000, async () => {
      for (const { name, url } of PROVIDERS) {
        if ((unavailableUntil.get(name) ?? 0) > now()) continue
        try {
          const result = await jsonFetch(url + point, name, { retry: false, timeoutMs: 4000 })
          if (!Array.isArray(result?.ac)) throw new Error('Invalid aircraft snapshot.')
          unavailableUntil.delete(name)
          return { aircraft: mapAircraft(result.ac), provider: name, receivedAt: now() }
        } catch {
          unavailableUntil.set(name, now() + RETRY_MS)
        }
      }
      return { error: 'Aircraft feeds are temporarily unavailable.', retryAt: Math.min(...unavailableUntil.values()) }
    })
  }
}
Object.assign(window.AfterglowAndroidFeeds, {createAirTraffic});
})();

// Android copy of finance-widget-data.cjs.
(() => {
const NASDAQ = 'https://api.nasdaq.com/api/quote'
const TREASURY = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml'
const MAX_BODY = 2 * 1024 * 1024
const STOCK_TTL = 60 * 60 * 1000
const TREASURY_TTL = 6 * 60 * 60 * 1000
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/
const TENORS = [
  ['1 Mo', 'BC_1MONTH'], ['1.5 Mo', 'BC_1_5MONTH'], ['2 Mo', 'BC_2MONTH'], ['3 Mo', 'BC_3MONTH'],
  ['4 Mo', 'BC_4MONTH'], ['6 Mo', 'BC_6MONTH'], ['1 Yr', 'BC_1YEAR'], ['2 Yr', 'BC_2YEAR'],
  ['3 Yr', 'BC_3YEAR'], ['5 Yr', 'BC_5YEAR'], ['7 Yr', 'BC_7YEAR'], ['10 Yr', 'BC_10YEAR'],
  ['20 Yr', 'BC_20YEAR'], ['30 Yr', 'BC_30YEAR'],
]

const safeSymbol = (value) => typeof value === 'string' && SYMBOL.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null

function sanitizeFinanceSettings(value) {
  const finance = value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {}
  delete finance.protectedKeys
  delete finance.stockQuota
  if (finance.cache && typeof finance.cache === 'object' && !Array.isArray(finance.cache)) {
    const cache = Object.fromEntries(Object.entries(finance.cache)
      .filter(([key, entry]) => (key.startsWith('treasury:') || key.startsWith('nasdaq:')) && entry && Number.isFinite(entry.fetchedAt)))
    if (Object.keys(cache).length) finance.cache = cache
    else delete finance.cache
  }
  return finance
}

function limitedBody(response, limit = MAX_BODY) {
  if (!response.body?.getReader) return response.text().then((text) => {
    if (new TextEncoder().encode(text).length > limit) throw new Error('Finance response was too large.')
    return text
  })
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  return (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > limit) {
          await reader.cancel().catch(() => {})
          throw new Error('Finance response was too large.')
        }
        chunks.push(value)
      }
      return new TextDecoder().decode(Uint8Array.from(chunks.flatMap(chunk => Array.from(chunk))))
    } finally { reader.releaseLock?.() }
  })()
}

function parseNumeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match = value.replace(/,/g, '').match(/[+-]?(?:\d+\.?\d*|\.\d+)/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

function parseNasdaqQuote(symbol, payload, now = Date.now) {
  const data = payload?.data
  if (!data || typeof data !== 'object' || Array.isArray(data) || (data.symbol && String(data.symbol).toUpperCase() !== symbol)) {
    throw new Error('Nasdaq returned no quote for that ticker.')
  }
  const primary = data.primaryData || {}
  const price = parseNumeric(primary.lastSalePrice ?? data.lastSalePrice)
  if (price === null || price < 0) throw new Error('Nasdaq returned an incomplete stock quote.')
  const change = parseNumeric(primary.percentageChange ?? data.percentageChange)
  const timestamp = typeof primary.lastTradeTimestamp === 'string' ? primary.lastTradeTimestamp.slice(0, 64) : ''
  return {
    symbol,
    company: typeof data.companyName === 'string' ? data.companyName.slice(0, 120) : symbol,
    price,
    change,
    changeAmount: parseNumeric(primary.netChange ?? data.netChange),
    lastTrade: timestamp,
    fetchedAt: now(),
    source: 'Nasdaq public quote',
    delayed: true,
  }
}

function decodeXml(text) {
  return text.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim()
}

function parseTreasuryXml(xml) {
  if (typeof xml !== 'string' || xml.length > MAX_BODY || !/<(?:\w+:)?feed\b/i.test(xml)) {
    throw new Error('Treasury returned an invalid yield feed.')
  }
  const entries = xml.match(/<(?:\w+:)?entry\b[\s\S]*?<\/(?:\w+:)?entry>/gi) || []
  const rows = []
  for (const entry of entries) {
    const fields = Object.create(null)
    for (const [name] of [['NEW_DATE'], ...TENORS.map(([, field]) => [field])]) {
      const match = entry.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${name}>`, 'i'))
      if (match) fields[name] = decodeXml(match[1])
    }
    const rawDate = fields.NEW_DATE || ''
    const isoDate = rawDate.match(/\d{4}-\d{2}-\d{2}/)?.[0]
    const shortDate = rawDate.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    const date = isoDate || (shortDate ? `${shortDate[3]}-${shortDate[1].padStart(2, '0')}-${shortDate[2].padStart(2, '0')}` : null)
    if (!date) continue
    const rates = TENORS.map(([label, key]) => {
      const raw = fields[key]
      if (!raw) return { tenor: label, yield: null }
      const value = Number(raw.replace(/^['"]|['"]$/g, '').replace(/[dDmM]$/, ''))
      return { tenor: label, yield: Number.isFinite(value) ? value : null }
    })
    rows.push({ date, rates })
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (true) {
      const index = next++
      if (index >= items.length) return
      results[index] = await mapper(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

function createFinanceData({ fetch, readConfig = () => ({}), writeConfig = () => {}, now = Date.now }) {
  const memoryCache = new Map()

  async function request(url, { provider, responseType = 'json' } = {}) {
    const parsed = new URL(url)
    const allowedHost = provider === 'Nasdaq' ? parsed.hostname === 'api.nasdaq.com' : parsed.hostname === 'home.treasury.gov'
    if (parsed.protocol !== 'https:' || !allowedHost || parsed.username || parsed.password) throw new Error('Blocked unsupported finance data URL.')
    let response
    try {
      response = await fetch(parsed.href, {
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: responseType === 'text'
          ? { Accept: 'application/atom+xml, application/xml, text/xml' }
          : { Accept: 'application/json, text/plain, */*' },
      })
    } catch {
      throw new Error(provider + ' public data is unreachable. Check your connection and retry.')
    }
    if (response.status === 429) throw new Error(provider + ' rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' returned HTTP ' + response.status + '.')
    const body = await limitedBody(response)
    if (responseType === 'text') return body
    try { return JSON.parse(body) } catch { throw new Error(provider + ' returned invalid data.') }
  }

  function readCache(key) {
    const config = readConfig() || {}
    const saved = config.cache && typeof config.cache === 'object' ? config.cache[key] : null
    return saved && Number.isFinite(saved.fetchedAt) ? saved : memoryCache.get(key)
  }

  function storeCache(key, value) {
    memoryCache.set(key, value)
    const config = readConfig() || {}
    const all = config.cache && typeof config.cache === 'object' ? config.cache : {}
    const retained = Object.fromEntries(Object.entries(all).filter(([name]) => name.startsWith('treasury:') || name.startsWith('nasdaq:')))
    const entries = Object.entries({ ...retained, [key]: value }).slice(-24)
    writeConfig({ cache: Object.fromEntries(entries) })
  }

  async function stocks({ symbols } = {}) {
    const list = [...new Set((Array.isArray(symbols) ? symbols : []).map(safeSymbol).filter(Boolean))].slice(0, 20)
    if (!list.length) throw new Error('Add at least one valid stock ticker.')
    const results = await mapWithConcurrency(list, 4, async (symbol) => {
      const cacheKey = 'nasdaq:' + symbol
      const cached = readCache(cacheKey)
      if (cached && now() - cached.fetchedAt < STOCK_TTL) return { row: cached }
      const url = `${NASDAQ}/${encodeURIComponent(symbol)}/info?assetclass=stocks`
      try {
        const payload = await request(url, { provider: 'Nasdaq' })
        const row = parseNasdaqQuote(symbol, payload, now)
        storeCache(cacheKey, row)
        return { row }
      } catch (error) {
        if (cached) return { row: { ...cached, stale: true } }
        return { symbol, error: error?.message || 'Unavailable' }
      }
    })
    const rows = results.map((result) => result.row).filter(Boolean)
    if (!rows.length) throw new Error(results.find((result) => result.error)?.error || 'Nasdaq quotes are unavailable.')
    return { rows, unavailable: results.filter((result) => result.error).map((result) => result.symbol), fetchedAt: Math.max(...rows.map((row) => row.fetchedAt)), stale: rows.some((row) => row.stale), delayed: true }
  }

  async function treasury() {
    const cacheKey = 'treasury:' + new Date(now()).getUTCFullYear()
    const cached = readCache(cacheKey)
    if (cached && now() - cached.fetchedAt < TREASURY_TTL) return cached
    const year = new Date(now()).getUTCFullYear()
    const url = TREASURY + '?data=daily_treasury_yield_curve&field_tdr_date_value=' + year
    try {
      const xml = await request(url, { provider: 'U.S. Treasury', responseType: 'text' })
      const rows = parseTreasuryXml(xml)
      if (rows.length < 2) throw new Error('Treasury returned too few daily yield rows.')
      const latest = rows.at(-1)
      const previous = rows.at(-2)
      const rates = latest.rates.map((rate, index) => ({ ...rate,
        change: rate.yield === null || previous.rates[index]?.yield === null ? null : rate.yield - previous.rates[index].yield }))
      const result = { date: latest.date, rates, fetchedAt: now(), stale: false }
      storeCache(cacheKey, result)
      return result
    } catch (error) {
      if (cached) return { ...cached, stale: true }
      throw error
    }
  }

  return { stocks, treasury }
}
Object.assign(window.AfterglowAndroidFeeds, {createFinanceData});
})();

// Android copy of steam-widget-data.cjs.
(() => {
const STEAM_CATEGORIES = 'https://store.steampowered.com/api/featuredcategories/'
const GG_API = 'https://api.gg.deals/v1/'
const MAX_BODY = 2 * 1024 * 1024
const MAX_IDS = 20
const CACHE_TTL = 60 * 60 * 1000
const STORE_CACHE_TTL = 15 * 60 * 1000
const PLAYER_COUNT_TTL = 2 * 60 * 1000
const PLAYER_HISTORY_INTERVAL = 60 * 60 * 1000
const PLAYER_HISTORY_WINDOW = 30 * 24 * 60 * 60 * 1000
const MAX_PLAYER_HISTORY_GAMES = 50
const MAX_PLAYER_HISTORY_SAMPLES = 720
const MAX_PLAYER_HISTORY_BYTES = 1024 * 1024
const MAX_PLAYER_CONCURRENT = 4
const MAX_PLAYER_QUEUE = 24
const CHARTS_URL = 'https://store.steampowered.com/charts/mostplayed/'
const APP_DETAILS_URL = 'https://store.steampowered.com/api/appdetails/'
const STEAM_FEATURED_NEWS_RSS = 'https://store.steampowered.com/feeds/news/collection/featured/'
const STEAM_OFFICIAL_NEWS_RSS = 'https://store.steampowered.com/feeds/news/collection/steam/'
const CURRENT_PLAYERS_URL = 'https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/'
const REGION_CODES = new Set(['au', 'be', 'br', 'ca', 'ch', 'de', 'dk', 'es', 'eu', 'fi', 'fr', 'gb', 'ie', 'it', 'nl', 'no', 'pl', 'se', 'us'])
const steamIdPattern = /^[1-9]\d{0,9}$/

function boundedIds(values) {
  if (!Array.isArray(values)) return []
  return [...new Set(values.map((value) => String(value).trim()).filter((value) => steamIdPattern.test(value) && Number(value) <= 0xffffffff))].slice(0, MAX_IDS)
}

function safeImage(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'shared.akamai.steamstatic.com' || url.hostname.endsWith('.steamstatic.com'))
      ? url.href : ''
  } catch { return '' }
}

function safeGameLink(id) { return 'https://store.steampowered.com/app/' + id + '/' }
function safeSteamDbLink(id) { return 'https://steamdb.info/app/' + id + '/' }

function decodeXml(value) {
  return String(value || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (match, code) => { const n = Number(code); return n <= 0x10ffff ? String.fromCodePoint(n) : match })
    .replace(/&#x([\da-f]+);/gi, (match, code) => { const n = parseInt(code, 16); return n <= 0x10ffff ? String.fromCodePoint(n) : match })
    .trim()
}

function xmlTag(block, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, 'i'))
  return match ? decodeXml(match[1]) : ''
}

function xmlAttribute(block, tag, attribute) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`<${escaped}\\b([^>]*)\\/?\\s*>`, 'i'))
  if (!match) return ''
  const attrs = match[1]
  const attributeMatch = attrs.match(new RegExp(`(?:^|\\s)${attribute}\\s*=\\s*(["'])(.*?)\\1`, 'i'))
  return attributeMatch ? decodeXml(attributeMatch[2]) : ''
}

function safeGlobalNewsImage(value) {
  const raw = String(value || '').trim()
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw)
    const host = url.hostname.toLowerCase()
    const trustedHost = host === 'steamstatic.com' || host.endsWith('.steamstatic.com') ||
      host === 'store.steampowered.com' || host === 'steamcommunity.com' || host.endsWith('.steamcommunity.com') ||
      host === 'steamdb.info' || host.endsWith('.steamdb.info') || host === 'futurecdn.net' || host.endsWith('.futurecdn.net') ||
      host === 'reedpopcdn.com' || host.endsWith('.reedpopcdn.com') || host === 'gnwcdn.com' || host.endsWith('.gnwcdn.com')
    if (url.protocol !== 'https:' || !trustedHost || url.port || url.username || url.password) return ''
    return url.href
  } catch { return '' }
}

function safeGlobalNewsUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'store.steampowered.com' || url.port || url.username || url.password) return ''
    if (!url.pathname.startsWith('/news/') && !url.pathname.startsWith('/app/')) return ''
    return url.href
  } catch { return '' }
}

function parseSteamGlobalNewsRss(xml) {
  if (typeof xml !== 'string' || xml.length > 1024 * 1024) throw new Error('Steam public news feed returned invalid page data.')
  const items = []
  const seen = new Set()
  for (const [, block] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) {
    const title = xmlTag(block, 'title').replace(/<[^>]*>/g, '').trim()
    const url = safeGlobalNewsUrl(xmlTag(block, 'link'))
    if (!title || !url || seen.has(url)) continue
    seen.add(url)
    const id = xmlTag(block, 'guid') || url
    const published = Date.parse(xmlTag(block, 'pubDate'))
    const description = xmlTag(block, 'content:encoded') || xmlTag(block, 'description')
    const mediaUrl = xmlAttribute(block, 'media:content', 'url') || xmlAttribute(block, 'media:thumbnail', 'url')
    const enclosure = xmlAttribute(block, 'enclosure', 'url')
    const htmlImage = description.match(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2] || ''
    const image = [mediaUrl, enclosure, htmlImage].map(safeGlobalNewsImage).find(Boolean) || ''
    const source = htmlText(xmlTag(block, 'source') || xmlTag(block, 'dc:creator') || xmlTag(block, 'author')).slice(0, 80)
    const summary = htmlText(description).slice(0, 360)
    items.push({ id: id.slice(0, 240), title: title.slice(0, 240), date: Number.isFinite(published) ? Math.floor(published / 1000) : 0,
      url, source, summary, image })
    if (items.length >= 40) break
  }
  return items
}

function parseFeaturedCategories(payload) {
  const read = (key) => {
    const values = Array.isArray(payload?.[key]?.items) ? payload[key].items : []
    return values.slice(0, 50).map((item) => {
      const id = String(item?.id ?? '')
      if (!steamIdPattern.test(id) || Number(id) > 0xffffffff || typeof item?.name !== 'string') return null
      const integerPrice = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null
      return {
        id, appId: Number(id), name: item.name.slice(0, 180),
        image: safeImage(item.header_image || item.large_capsule || item.small_capsule),
        discount: Number.isFinite(item.discount_percent) ? Math.max(0, Math.min(100, Math.round(item.discount_percent))) : 0,
        finalPrice: integerPrice(item.final_price), originalPrice: integerPrice(item.original_price),
        currency: typeof item.currency === 'string' && /^[A-Z]{3}$/.test(item.currency) ? item.currency : 'USD',
        storeUrl: safeGameLink(id), steamDbUrl: safeSteamDbLink(id),
      }
    }).filter(Boolean)
  }
  const sales = read('specials')
  return {
    releases: read('new_releases'),
    popular: read('top_sellers'),
    sales,
    discounts: [...sales].sort((a, b) => b.discount - a.discount || a.name.localeCompare(b.name)),
    source: 'Steam Store featured categories',
    fetchedAt: Date.now(),
  }
}

function decodeHtml(value) {
  return String(value || '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (match, code) => {
      const point = Number(code); return point <= 0x10ffff ? String.fromCodePoint(point) : match
    }).replace(/&#x([\da-f]+);/gi, (match, code) => {
      const point = parseInt(code, 16); return point <= 0x10ffff ? String.fromCodePoint(point) : match
    })
}

function htmlText(value) { return decodeHtml(String(value || '').replace(/<br\s*\/?\s*>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()) }

function parseCount(value) {
  const normalized = htmlText(value).replace(/[\s\u00a0]/g, '')
  if (!/^\d[\d,]*$/.test(normalized)) return null
  const count = Number(normalized.replace(/,/g, ''))
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

function parseMostPlayed(html) {
  if (typeof html !== 'string' || html.length > 4 * 1024 * 1024) throw new Error('Steam charts returned invalid page data.')
  const games = []
  const seen = new Set()
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const appMatch = row.match(/(?:href\s*=\s*["'][^"']*\/app\/(\d+)(?:\/|[?#]|["'])|data-appid\s*=\s*["'](\d+)["'])/i)
    const id = appMatch?.[1] || appMatch?.[2] || ''
    if (!id || !steamIdPattern.test(id) || Number(id) > 0xffffffff || seen.has(id)) continue
    const cells = [...row.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]\s*>/gi)].map((match) => ({ attrs: match[1], html: match[2] }))
    const gameCellIndex = cells.findIndex((cell) => new RegExp(`(?:href\\s*=\\s*["'][^"']*\\/app\\/${id}(?:\\/|[?#]|["'])|data-appid\\s*=\\s*["']${id}["'])`, 'i').test(cell.html))
    const titleMatch = row.match(new RegExp(`<a\\b[^>]*href\\s*=\\s*["'][^"']*\\/app\\/${id}(?:\\/|[?#]|["'])[^>]*>([\\s\\S]*?)<\\/a\\s*>`, 'i'))
    const name = htmlText(titleMatch?.[1])
    if (!name) continue
    const explicitCountIndex = cells.findIndex((cell) => /current|player/i.test(cell.attrs) && parseCount(cell.html) !== null)
    const explicitPeakIndex = cells.findIndex((cell) => /peak|today/i.test(cell.attrs) && parseCount(cell.html) !== null)
    let currentIndex = explicitCountIndex >= 0 ? explicitCountIndex : gameCellIndex + 1
    let playerCount = parseCount(cells[currentIndex]?.html)
    if (playerCount === null && explicitCountIndex < 0) {
      currentIndex++
      playerCount = parseCount(cells[currentIndex]?.html)
    }
    const peakToday = parseCount(cells[explicitPeakIndex >= 0 ? explicitPeakIndex : currentIndex + 1]?.html)
    if (playerCount === null) continue
    const imageMatch = row.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)
    games.push({ id, appId: Number(id), name: name.slice(0, 180), playerCount, peakToday,
      image: safeImage(imageMatch?.[1] || ''), storeUrl: safeGameLink(id), steamDbUrl: safeSteamDbLink(id) })
    seen.add(id)
    if (games.length >= 100) break
  }
  if (!games.length) throw new Error('Steam most-played chart format changed or has no readable games.')
  return games
}

function parseMostPlayedApi(payload, details = {}) {
  const ranks = payload?.response?.ranks
  if (!Array.isArray(ranks) || ranks.length > 500) throw new Error('Steam most-played API returned invalid chart data.')
  const seen = new Set()
  const games = []
  for (const rank of ranks) {
    const id = String(rank?.appid ?? '')
    const count = Number(rank?.concurrent_in_game)
    if (!steamIdPattern.test(id) || Number(id) > 0xffffffff || seen.has(id) ||
        !Number.isSafeInteger(count) || count < 0) continue
    const detail = details[id]?.success && details[id]?.data && typeof details[id].data === 'object'
      ? details[id].data : {}
    const name = typeof rank?.name === 'string' && rank.name.trim()
      ? rank.name.trim() : typeof detail.name === 'string' && detail.name.trim() ? detail.name.trim() : `Steam app ${id}`
    const peak = Number(rank.peak_in_game)
    games.push({ id, appId:Number(id), name:name.slice(0, 180), playerCount:count,
      peakToday:Number.isSafeInteger(peak) && peak >= 0 ? peak : null,
      image:safeImage(rank?.header_image || rank?.image || detail.header_image || ''), storeUrl:safeGameLink(id), steamDbUrl:safeSteamDbLink(id) })
    seen.add(id)
    if (games.length >= 100) break
  }
  if (!games.length) throw new Error('Steam most-played API returned no readable games.')
  return games
}

function parseCurrentPlayers(payload, appId) {
  const response = payload?.response
  if (Number(response?.result) !== 1 || !Number.isSafeInteger(response?.player_count) || response.player_count < 0) {
    throw new Error('Steam did not provide a current player count for this game.')
  }
  return { appId: Number(appId), playerCount: response.player_count, fetchedAt: Date.now() }
}

function parseDealsPrices(payload, ids) {
  const records = payload?.data
  if (!payload?.success || !records || typeof records !== 'object' || Array.isArray(records)) throw new Error('GG.deals returned invalid price data.')
  return ids.map((id) => {
    const item = records[id]
    if (!item || typeof item !== 'object') return { appId: Number(id), unavailable: true }
    const prices = item.prices && typeof item.prices === 'object' ? item.prices : {}
    const decimal = (value) => typeof value === 'string' && /^\d{1,8}(?:\.\d{1,2})?$/.test(value) ? Number(value) : null
    const url = safeGgUrl(item.url)
    return {
      appId: Number(id), title: typeof item.title === 'string' ? item.title.slice(0, 180) : 'Steam app ' + id,
      url, currency: typeof prices.currency === 'string' && /^[A-Z]{3}$/.test(prices.currency) ? prices.currency : 'USD',
      currentRetail: decimal(prices.currentRetail), currentKeyshops: decimal(prices.currentKeyshops),
      historicalRetail: decimal(prices.historicalRetail), historicalKeyshops: decimal(prices.historicalKeyshops),
    }
  })
}

function parseDealsBundles(payload, ids, now = Date.now()) {
  const records = payload?.data
  if (!payload?.success || !records || typeof records !== 'object' || Array.isArray(records)) throw new Error('GG.deals returned invalid bundle data.')
  return ids.flatMap((id) => {
    const item = records[id]
    if (!item || typeof item !== 'object' || !Array.isArray(item.bundles)) return []
    const gameUrl = safeGgUrl(item.url)
    return item.bundles.slice(0, 20).filter((bundle) => {
      if (typeof bundle?.dateTo !== 'string' || !bundle.dateTo.trim()) return true
      const endTime = Date.parse(bundle.dateTo)
      return !Number.isFinite(endTime) || endTime >= now
    }).map((bundle) => ({
      appId: Number(id), gameTitle: typeof item.title === 'string' ? item.title.slice(0, 180) : '',
      title: typeof bundle?.title === 'string' ? bundle.title.slice(0, 180) : 'Bundle',
      url: safeGgUrl(bundle?.url) || gameUrl,
      dateFrom: typeof bundle?.dateFrom === 'string' ? bundle.dateFrom.slice(0, 32) : '',
      dateTo: typeof bundle?.dateTo === 'string' ? bundle.dateTo.slice(0, 32) : '',
      endDateUnknown: typeof bundle?.dateTo !== 'string' || !bundle.dateTo.trim() || !Number.isFinite(Date.parse(bundle.dateTo)),
      tiers: Array.isArray(bundle?.tiers) ? bundle.tiers.slice(0, 8).map((tier) => ({
        price: typeof tier?.price === 'string' && /^\d{1,8}(?:\.\d{1,2})?$/.test(tier.price) ? Number(tier.price) : null,
        currency: typeof tier?.currency === 'string' && /^[A-Z]{3}$/.test(tier.currency) ? tier.currency : 'USD',
        gamesCount: Number.isSafeInteger(tier?.gamesCount) ? tier.gamesCount : null,
      })) : [],
    }))
  })
}

function safeGgUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'gg.deals' || url.hostname === 'www.gg.deals') ? url.href : ''
  } catch { return '' }
}

async function responseText(response, limit = MAX_BODY) {
  if (!response?.body?.getReader) {
    const text = await response.text()
    if (new TextEncoder().encode(text).length > limit) throw new Error('Game data response was too large.')
    return text
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) { await reader.cancel().catch(() => {}); throw new Error('Game data response was too large.') }
      chunks.push(value)
    }
  } finally { reader.releaseLock?.() }
  return new TextDecoder().decode(Uint8Array.from(chunks.flatMap(chunk => Array.from(chunk))))
}

function createSteamWidgetData({ fetch, safeStorage, readConfig = () => ({}), writeConfig = () => {},
  readPlayerHistory = () => ({}), writePlayerHistory = () => {}, now = Date.now }) {
  let sessionKey
  const memoryCache = new Map()
  const inFlight = new Map()
  const minuteUsage = []
  const hourUsage = []
  const playerCache = new Map()
  const playerInFlight = new Map()
  const playerHistories = new Map()
  const playerQueue = []
  let activePlayerRequests = 0
  let cachedStore
  let cachedChart
  let chartPromise
  const newsCache = new Map()
  const newsInFlight = new Map()
  let playerHistoryLoaded = false

  function persistPlayerHistories() {
    const games = {}
    for (const [id, points] of playerHistories) games[id] = points.slice(-MAX_PLAYER_HISTORY_SAMPLES).map((sample) => [sample.sampledAt, sample.playerCount])
    let serialized = JSON.stringify({ version: 1, games })
    while (new TextEncoder().encode(serialized).length > MAX_PLAYER_HISTORY_BYTES && playerHistories.size) {
      playerHistories.delete(playerHistories.keys().next().value)
      const bounded = {}
      for (const [id, points] of playerHistories) bounded[id] = points.slice(-MAX_PLAYER_HISTORY_SAMPLES).map((sample) => [sample.sampledAt, sample.playerCount])
      serialized = JSON.stringify({ version: 1, games: bounded })
    }
    try { writePlayerHistory(JSON.parse(serialized)) } catch {}
  }

  function restorePlayerHistories() {
    let stored
    try { stored = readPlayerHistory() } catch { return }
    if (!stored || stored.version !== 1 || !stored.games || typeof stored.games !== 'object' || Array.isArray(stored.games)) return
    const cutoff = now() - PLAYER_HISTORY_WINDOW
    for (const [rawId, rawPoints] of Object.entries(stored.games).slice(-MAX_PLAYER_HISTORY_GAMES)) {
      const ids = boundedIds([rawId])
      if (!ids.length || !Array.isArray(rawPoints)) continue
      const points = rawPoints.slice(-MAX_PLAYER_HISTORY_SAMPLES).flatMap((point) => {
        if (!Array.isArray(point) || point.length < 2) return []
        const [sampledAt, playerCount] = point
        if (!Number.isSafeInteger(sampledAt) || sampledAt < cutoff || sampledAt > now() + 5 * 60 * 1000 ||
          !Number.isSafeInteger(playerCount) || playerCount < 0) return []
        return [{ sampledAt, playerCount }]
      }).sort((a, b) => a.sampledAt - b.sampledAt)
      if (points.length) playerHistories.set(ids[0], points)
    }
    persistPlayerHistories()
  }

  function ensurePlayerHistoryLoaded() {
    if (playerHistoryLoaded) return
    playerHistoryLoaded = true
    restorePlayerHistories()
  }

  function schedulePlayerRequest(task) {
    return new Promise((resolve, reject) => {
      if (activePlayerRequests >= MAX_PLAYER_CONCURRENT && playerQueue.length >= MAX_PLAYER_QUEUE) {
        reject(new Error('Steam player count queue is full. Try again shortly.'))
        return
      }
      playerQueue.push({ task, resolve, reject })
      drainPlayerQueue()
    })
  }

  function drainPlayerQueue() {
    while (activePlayerRequests < MAX_PLAYER_CONCURRENT && playerQueue.length) {
      const request = playerQueue.shift()
      activePlayerRequests++
      Promise.resolve().then(request.task).then(request.resolve, request.reject).finally(() => {
        activePlayerRequests--
        drainPlayerQueue()
      })
    }
  }

  function playerHistory(value) {
    ensurePlayerHistoryLoaded()
    const ids = boundedIds([value])
    if (!ids.length) return []
    const id = ids[0]
    const cutoff = now() - PLAYER_HISTORY_WINDOW
    const prior = playerHistories.get(id) || []
    const samples = prior.filter((sample) => sample.sampledAt >= cutoff)
    if (!samples.length) playerHistories.delete(id)
    else playerHistories.set(id, samples)
    if (samples.length !== prior.length) persistPlayerHistories()
    return samples.map((sample) => ({ ...sample }))
  }

  function recordPlayerSample(id, playerCount, sampledAt) {
    ensurePlayerHistoryLoaded()
    const cutoff = sampledAt - PLAYER_HISTORY_WINDOW
    for (const [appId, points] of playerHistories) {
      const recent = points.filter((sample) => sample.sampledAt >= cutoff).slice(-MAX_PLAYER_HISTORY_SAMPLES)
      if (recent.length) playerHistories.set(appId, recent)
      else playerHistories.delete(appId)
    }
    const points = playerHistories.get(id) || []
    const last = points.at(-1)
    let added = false
    if (!last || sampledAt - last.sampledAt >= PLAYER_HISTORY_INTERVAL) {
      points.push({ sampledAt, playerCount })
      if (points.length > MAX_PLAYER_HISTORY_SAMPLES) points.splice(0, points.length - MAX_PLAYER_HISTORY_SAMPLES)
      added = true
    }
    playerHistories.delete(id)
    playerHistories.set(id, points)
    while (playerHistories.size > MAX_PLAYER_HISTORY_GAMES) playerHistories.delete(playerHistories.keys().next().value)
    if (added) persistPlayerHistories()
  }

  async function storageAvailable() {
    try { return Boolean(await safeStorage?.isAsyncEncryptionAvailable?.()) && safeStorage?.getSelectedStorageBackend?.() !== 'basic_text' }
    catch { return false }
  }

  async function keyFor() {
    if (sessionKey) return sessionKey
    const protectedKey = readConfig()?.protectedKey
    if (!protectedKey || !await storageAvailable()) return ''
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(protectedKey, 'base64'))
      const key = typeof decrypted === 'string' ? decrypted : typeof decrypted?.result === 'string' ? decrypted.result : ''
      if (key && typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true) {
        try {
          const current = readConfig() || {}
          if (current.protectedKey === protectedKey) {
            writeConfig({ protectedKey: (await safeStorage.encryptStringAsync(key)).toString('base64') })
          }
        } catch {}
      }
      return key
    } catch { return '' }
  }

  async function config() {
    const key = await keyFor()
    return { configured: Boolean(key), persistent: Boolean(key && !sessionKey) }
  }

  async function setKey(value) {
    if (typeof value !== 'string' || value.length > 512 || /[\s\r\n\0]/.test(value)) throw new Error('Enter a valid GG.deals API key.')
    const next = {}
    let nextSessionKey = ''
    if (value) {
      if (await storageAvailable()) {
        try { next.protectedKey = (await safeStorage.encryptStringAsync(value)).toString('base64') }
        catch { nextSessionKey = value }
      } else nextSessionKey = value
    }
    writeConfig(next)
    sessionKey = nextSessionKey
    memoryCache.clear()
    return config()
  }

  async function fetchJson(url, provider, { timeout = 8000 } = {}) {
    const parsed = new URL(url)
    const hostAllowed = provider === 'Steam' ? parsed.hostname === 'store.steampowered.com' || parsed.hostname === 'api.steampowered.com' : parsed.hostname === 'api.gg.deals'
    if (parsed.protocol !== 'https:' || !hostAllowed || parsed.username || parsed.password) throw new Error('Blocked unsupported game data URL.')
    let response
    try {
      response = await fetch(parsed.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' } })
    } catch { throw new Error(provider + ' is unreachable. Check your connection and retry.') }
    if (response.status === 429) throw new Error(provider + ' rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' returned HTTP ' + response.status + '.')
    try { return JSON.parse(await responseText(response)) } catch (error) {
      if (error instanceof SyntaxError) throw new Error(provider + ' returned invalid data.')
      throw error
    }
  }

  async function fetchText(url, provider, { timeout = 8000 } = {}) {
    const parsed = new URL(url)
    const hostAllowed = provider === 'Steam' && (parsed.hostname === 'store.steampowered.com' || parsed.hostname === 'steamcommunity.com')
    if (parsed.protocol !== 'https:' || !hostAllowed || parsed.username || parsed.password) throw new Error('Blocked unsupported Steam news URL.')
    let response
    try {
      response = await fetch(parsed.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, text/plain;q=0.8' } })
    } catch { throw new Error(provider + ' news feed is unreachable. Check your connection and retry.') }
    if (response.status === 429) throw new Error(provider + ' news feed rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' news feed returned HTTP ' + response.status + '.')
    return responseText(response, 1024 * 1024)
  }

  async function store() {
    if (cachedStore && now() - cachedStore.fetchedAt < STORE_CACHE_TTL) return cachedStore
    try {
      const payload = await fetchJson(STEAM_CATEGORIES + '?cc=us&l=en', 'Steam')
      const result = parseFeaturedCategories(payload)
      result.fetchedAt = now()
      cachedStore = result
      return result
    } catch (error) {
      if (cachedStore) return { ...cachedStore, stale: true }
      throw error
    }
  }

  async function mostPlayed({ force = false } = {}) {
    if (force) cachedChart = undefined
    if (cachedChart && now() - cachedChart.fetchedAt < STORE_CACHE_TTL) return cachedChart
    if (chartPromise) return chartPromise
    chartPromise = (async () => {
      try {
        const url = new URL(CHARTS_URL)
        if (url.protocol !== 'https:' || url.hostname !== 'store.steampowered.com') throw new Error('Blocked unsupported Steam charts URL.')
        const response = await fetch(url.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 Afterglow/1.0' } })
          .catch(() => { throw new Error('Steam charts are unreachable. Check your connection and retry.') })
        if (response.status === 429) throw new Error('Steam charts are busy. Try again in a minute.')
        if (!response.ok) throw new Error('Steam charts returned HTTP ' + response.status + '.')
        const html = await responseText(response, 4 * 1024 * 1024)
        const games = parseMostPlayed(html)
        const result = { games, fetchedAt: now() }
        cachedChart = result
        return result
      } catch (error) {
        if (cachedChart) return { ...cachedChart, stale: true }
        throw error
      }
    })().finally(() => { chartPromise = undefined })
    return chartPromise
  }

  async function news() {
    const cacheKey = 'global-featured'
    const cached = newsCache.get(cacheKey)
    if (cached && now() - cached.fetchedAt < 5 * 60 * 1000) return cached.items
    if (newsInFlight.has(cacheKey)) return newsInFlight.get(cacheKey)
    const promise = (async () => {
      try {
        let lastError
        for (const url of [STEAM_FEATURED_NEWS_RSS, STEAM_OFFICIAL_NEWS_RSS]) {
          try {
            const xml = await fetchText(url, 'Steam')
            const items = parseSteamGlobalNewsRss(xml)
            if (items.length) {
              newsCache.set(cacheKey, { items, fetchedAt: now() })
              while (newsCache.size > 64) newsCache.delete(newsCache.keys().next().value)
              return items
            }
          } catch (error) { lastError = error }
        }
        if (lastError) throw lastError
        return []
      } catch (error) {
        const previous = newsCache.get(cacheKey)
        if (previous?.items?.length) return previous.items.map((item) => ({ ...item, stale: true }))
        throw error
      } finally { newsInFlight.delete(cacheKey) }
    })()
    newsInFlight.set(cacheKey, promise)
    return promise
  }

  async function playerCount(value) {
    const ids = boundedIds([value])
    if (!ids.length) throw new Error('Enter a valid Steam App ID.')
    const id = ids[0]
    const cached = playerCache.get(id)
    if (cached && now() - cached.fetchedAt < PLAYER_COUNT_TTL) return { ...cached, history: playerHistory(id) }
    if (playerInFlight.has(id)) return playerInFlight.get(id)
    const query = new URLSearchParams({ appid: id })
    const promise = schedulePlayerRequest(async () => {
      const payload = await fetchJson(CURRENT_PLAYERS_URL + '?' + query, 'Steam')
      const result = parseCurrentPlayers(payload, id)
      result.fetchedAt = now()
      recordPlayerSample(id, result.playerCount, result.fetchedAt)
      result.history = playerHistory(id)
      playerCache.set(id, result)
      while (playerCache.size > 128) playerCache.delete(playerCache.keys().next().value)
      return result
    }).finally(() => playerInFlight.delete(id))
    playerInFlight.set(id, promise)
    return promise
  }

  async function gg(endpoint, ids, region) {
    const uniqueIds = boundedIds(ids)
    if (!uniqueIds.length) throw new Error('Add at least one valid Steam App ID.')
    const key = await keyFor()
    if (!key) throw new Error('Add a GG.deals API key to use deal tracking.')
    const normalizedRegion = REGION_CODES.has(String(region || 'us').toLowerCase()) ? String(region || 'us').toLowerCase() : 'us'
    const cacheKey = endpoint + ':' + normalizedRegion + ':' + uniqueIds.join(',')
    const cached = memoryCache.get(cacheKey)
    if (cached && now() - cached.fetchedAt < CACHE_TTL) return cached.data
    if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
    const params = new URLSearchParams({ ids: uniqueIds.join(','), key, region: normalizedRegion })
    const promise = Promise.resolve().then(async () => {
      try {
        const timestamp = now()
        while (minuteUsage.length && timestamp - minuteUsage[0].at >= 60_000) minuteUsage.shift()
        while (hourUsage.length && timestamp - hourUsage[0].at >= 3_600_000) hourUsage.shift()
        const minuteTotal = minuteUsage.reduce((sum, entry) => sum + entry.count, 0)
        const hourTotal = hourUsage.reduce((sum, entry) => sum + entry.count, 0)
        if (minuteTotal + uniqueIds.length > 100 || hourTotal + uniqueIds.length > 1000) {
          throw new Error('GG.deals API rate limit reached. Wait before requesting more games.')
        }
        minuteUsage.push({ at: timestamp, count: uniqueIds.length })
        hourUsage.push({ at: timestamp, count: uniqueIds.length })
        try {
          const payload = await fetchJson(GG_API + endpoint + '/?' + params, 'GG.deals')
          const data = endpoint === 'prices/by-steam-app-id' ? parseDealsPrices(payload, uniqueIds) : parseDealsBundles(payload, uniqueIds, now())
          memoryCache.set(cacheKey, { fetchedAt: now(), data })
          while (memoryCache.size > 64) memoryCache.delete(memoryCache.keys().next().value)
          return data
        } catch (error) {
          if (cached) return cached.data.map((item) => ({ ...item, stale: true }))
          throw error
        }
      } finally { inFlight.delete(cacheKey) }
    })
    inFlight.set(cacheKey, promise)
    return promise
  }

  return {
    store,
    mostPlayed,
    news,
    playerCount,
    playerHistory,
    dealsPrices: ({ appIds, region } = {}) => gg('prices/by-steam-app-id', appIds, region),
    dealsBundles: ({ appIds, region } = {}) => gg('bundles/by-steam-app-id', appIds, region),
    dealsConfig: config,
    setDealsKey: setKey,
  }
}
Object.assign(window.AfterglowAndroidFeeds, {createSteamWidgetData});
})();

// Android copy of crypto-widget-data.cjs.
(() => {
const GECKO = 'https://api.coingecko.com/api/v3'
const PAPRIKA = 'https://api.coinpaprika.com/v1'
const DAY = 86400000
const MARKET_WINDOW = 50
const CHART_RANGES = new Set([1, 7, 30])
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,100}$/
const trim = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

function normalizeMarkets(value, provider) {
  if (!Array.isArray(value)) return []
  const rows = []
  const ids = new Set()
  for (const item of value) {
    const id = trim(item?.id, 101)
    const rank = provider === 'CoinGecko' ? item?.market_cap_rank : item?.rank
    const price = provider === 'CoinGecko' ? item?.current_price : item?.quotes?.USD?.price
    const change = provider === 'CoinGecko' ? item?.price_change_percentage_24h : item?.quotes?.USD?.percent_change_24h
    const name = trim(item?.name, 80)
    const symbol = trim(item?.symbol, 14).toUpperCase()
    if (!SAFE_ID.test(id) || ids.has(id) || !name || !symbol || !Number.isInteger(rank) || rank < 1 || rank > MARKET_WINDOW ||
        !Number.isFinite(price) || price < 0) continue
    ids.add(id)
    rows.push({ id, name, symbol, rank, price, change: Number.isFinite(change) ? change : null })
  }
  return rows.sort((a, b) => a.rank - b.rank)
}

function normalizeChart(value, provider) {
  const data = provider === 'CoinGecko' ? value?.prices : value
  if (!Array.isArray(data)) return []
  const points = new Map()
  for (const item of data) {
    const time = provider === 'CoinGecko' ? item?.[0] : Date.parse(item?.timestamp)
    const price = provider === 'CoinGecko' ? item?.[1] : item?.price
    if (Number.isFinite(time) && time > 0 && time < 8640000000000000 && Number.isFinite(price) && price >= 0) points.set(time, price)
  }
  const ordered = [...points].sort((a, b) => a[0] - b[0])
  if (ordered.length <= 250) return ordered
  const step = (ordered.length - 1) / 249
  return Array.from({ length: 250 }, (_, index) => ordered[Math.round(index * step)])
}

function createCryptoData({ jsonFetch, now = Date.now, demoKey = process.env.COINGECKO_DEMO_API_KEY }) {
  const cache = new Map()
  let geckoRetryAt = 0
  const geckoOptions = demoKey ? { headers: { 'x-cg-demo-api-key': demoKey } } : {}

  function read(key, ttl, loader) {
    let entry = cache.get(key)
    if (entry && (entry.pending || entry.retryAt > now())) {
      return entry.pending || (entry.value ? Promise.resolve({ ...entry.value, stale: entry.stale }) : Promise.reject(entry.error))
    }
    if (!entry) {
      if (cache.size >= 64) {
        const oldestIdle = [...cache].find(([, saved]) => !saved.pending)
        if (!oldestIdle) return Promise.reject(new Error('Crypto data is busy. Try again shortly.'))
        cache.delete(oldestIdle[0])
      }
      entry = { retryAt: 0 }
      cache.set(key, entry)
    }
    entry.pending = Promise.resolve().then(loader).then((value) => {
      entry.value = { ...value, fetchedAt: now() }
      entry.retryAt = now() + ttl
      entry.stale = false
      return { ...entry.value, stale: false }
    }, (error) => {
      entry.error = error
      entry.retryAt = now() + 45000
      entry.stale = true
      if (entry.value) return { ...entry.value, stale: true }
      throw error
    }).finally(() => { entry.pending = undefined })
    return entry.pending
  }

  function markets() {
    return read('markets', 180000, async () => {
      if (now() >= geckoRetryAt) {
        try {
          const url = GECKO + '/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=' + MARKET_WINDOW + '&page=1'
          const rows = normalizeMarkets(await jsonFetch(url, 'CoinGecko', geckoOptions), 'CoinGecko')
          if (!rows.length) throw new Error('CoinGecko returned no ranked assets.')
          return { rows, provider: 'CoinGecko', universe: MARKET_WINDOW }
        } catch {
          geckoRetryAt = now() + 600000
        }
      }
      const rows = normalizeMarkets(await jsonFetch(PAPRIKA + '/tickers?quotes=USD', 'CoinPaprika'), 'CoinPaprika')
      if (!rows.length) throw new Error('No ranked crypto assets are available.')
      return { rows, provider: 'CoinPaprika', universe: MARKET_WINDOW }
    })
  }

  function chart({ id, days, provider } = {}) {
    if (typeof id !== 'string' || !SAFE_ID.test(id) || !CHART_RANGES.has(days) ||
        (provider !== 'CoinGecko' && provider !== 'CoinPaprika')) throw new Error('Choose an asset and a valid chart range.')
    const savedMarkets = cache.get('markets')?.value
    if (savedMarkets?.provider !== provider || !savedMarkets.rows.some((asset) => asset.id === id)) {
      throw new Error('Refresh the market list before opening this chart.')
    }
    return read('chart:' + provider + ':' + id + ':' + days, 300000, async () => {
      const root = provider === 'CoinGecko' ? GECKO + '/coins/' : PAPRIKA + '/tickers/'
      const path = provider === 'CoinGecko'
        ? '/market_chart?' + new URLSearchParams({ vs_currency: 'usd', days: String(days) })
        : '/historical?' + new URLSearchParams({
          quote: 'usd', start: new Date(now() - days * DAY).toISOString(),
          interval: days === 1 ? '1h' : '1d', limit: '250',
        })
      const options = provider === 'CoinGecko' ? geckoOptions : undefined
      const prices = normalizeChart(await jsonFetch(root + encodeURIComponent(id) + path, provider, options), provider)
      if (prices.length < 2) throw new Error('This provider returned too few prices for that range. Try another range.')
      return { prices, provider }
    })
  }

  return { markets, chart }
}
Object.assign(window.AfterglowAndroidFeeds, {createCryptoData});
})();
