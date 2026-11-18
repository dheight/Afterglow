'use strict'

const presets = {
  ars: 'https://feeds.arstechnica.com/arstechnica/index',
  redditGaming: 'https://www.reddit.com/r/gaming/.rss',
  redditTechnology: 'https://www.reddit.com/r/technology/.rss',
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

function fetchMapFeed(type, args, { fetch, jsonFetch, apiResult, redditPageLoader }) {
  if (type === 'rss') {
    if (!Object.hasOwn(presets, args?.id)) throw new Error('Choose a feed preset.')
    return apiResult('rss:' + args.id, 300000, () => fetchRss(presets[args.id], fetch))
  }
  if (type === 'redditSlideshow') {
    const source = typeof args?.source === 'string' ? args.source.trim().match(/^\/?(?:r\/([a-z0-9_]{2,32}(?:\+[a-z0-9_]{2,32}){0,49})|(?:u|user)\/([a-z0-9_-]{2,32}))\/?$/i) : null
    if (!source) throw new Error('Enter r/news+games, r/games, or u/username.')
    const after = args.after
    if (after !== undefined && (typeof after !== 'string' || !/^t3_[a-z0-9]{1,20}$/i.test(after))) {
      throw new Error('Invalid Reddit page cursor.')
    }
    if (typeof redditPageLoader !== 'function') throw new Error('Reddit page loading is unavailable in this app session.')
    return redditPageLoader({ source: source[1] ? 'r/' + source[1] : 'user/' + source[2] + '/submitted', after })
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
module.exports = { fetchMapFeed }
