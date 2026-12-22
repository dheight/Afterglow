'use strict'

const http = require('node:http')
const https = require('node:https')
const dns = require('node:dns').promises
const net = require('node:net')
const types = ['disasterEvents', 'naturalEvents', 'airquality', 'quakes', 'githubstatus', 'weatheralerts', 'releases', 'radioStations', 'radioMetadata', 'scannerStations']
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
function alertPoint(geometry) {
  let ring = geometry?.type === 'Polygon' ? geometry.coordinates?.[0] :
    geometry?.type === 'MultiPolygon' ? geometry.coordinates?.[0]?.[0] : null
  if (!Array.isArray(ring)) return { lat: null, lon: null }
  ring = ring.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  if (!ring.length) return { lat: null, lon: null }
  const base = ring[0][0]
  const lon = ring.reduce((sum, p) => sum + base + ((p[0] - base + 540) % 360 - 180), 0) / ring.length
  return { lat: ring.reduce((sum, p) => sum + p[1], 0) / ring.length, lon: ((lon + 540) % 360) - 180 }
}

function isPublicAddress(address) {
  const version = net.isIP(address)
  if (version === 4) {
    const [a,b,c,d] = address.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) || (a === 255 && b === 255 && c === 255 && d === 255))
  }
  if (version !== 6) return false
  const normalized = address.toLowerCase().split('%')[0]
  if (normalized.startsWith('::ffff:')) return isPublicAddress(normalized.slice(7))
  const first = Number.parseInt(normalized.split(':')[0], 16)
  return first >= 0x2000 && first <= 0x3fff && !normalized.startsWith('2001:db8:') &&
    !normalized.startsWith('2001:0:') && !normalized.startsWith('2002:')
}

async function radioStreamMetadata(input, redirects = 0) {
  let url
  try {
    url = new URL(input)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname || redirects > 3 ||
        /(?:^|\.)(?:localhost|local|internal|test)$/i.test(url.hostname)) return { available: false }
  } catch { return { available: false } }
  try {
    const hostname = url.hostname.replace(/^\[|\]$/g, '')
    const addresses = net.isIP(hostname) ? [{ address: hostname, family: net.isIP(hostname) }]
      : await dns.lookup(hostname, { all: true, verbatim: true })
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) return { available: false }
    const address = addresses[0]
    return await new Promise((resolve) => {
      let settled = false
      let audioRemaining = 0
      let metadataRemaining = -1
      let metadataChunks = []
      let metadataBlocks = 0
      const finish = (result = { available: false }) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request?.destroy()
        resolve(result)
      }
      const timer = setTimeout(() => finish(), 10000)
      const transport = url.protocol === 'https:' ? https : http
      const request = transport.request(url, {
        method: 'GET',
        headers: { 'Icy-MetaData': '1', 'User-Agent': 'Afterglow-Overlay/1.0', Accept: '*/*', Connection: 'close' },
        lookup: (_hostname, options, callback) => options?.all
          ? callback(null, [address]) : callback(null, address.address, address.family),
      }, (response) => {
        if ([301,302,303,307,308].includes(response.statusCode) && response.headers.location) {
          response.resume()
          let target
          try { target = new URL(response.headers.location, url).href } catch { finish(); return }
          settled = true; clearTimeout(timer); request.destroy()
          radioStreamMetadata(target, redirects + 1).then(resolve, () => resolve({ available: false }))
          return
        }
        if (response.statusCode !== 200) { response.resume(); finish(); return }
        const interval = Number.parseInt(response.headers['icy-metaint'], 10)
        if (!Number.isSafeInteger(interval) || interval < 1 || interval > 2_000_000) { response.resume(); finish(); return }
        audioRemaining = interval
        response.on('data', (chunk) => {
          let offset = 0
          while (offset < chunk.length && !settled) {
            if (audioRemaining > 0) {
              const take = Math.min(audioRemaining, chunk.length - offset)
              audioRemaining -= take; offset += take
              continue
            }
            if (metadataRemaining < 0) {
              metadataRemaining = chunk[offset++] * 16
              metadataChunks = []
              if (metadataRemaining === 0) { audioRemaining = interval; metadataRemaining = -1 }
              continue
            }
            const take = Math.min(metadataRemaining, chunk.length - offset)
            if (take) metadataChunks.push(chunk.subarray(offset, offset + take))
            metadataRemaining -= take; offset += take
            if (metadataRemaining === 0) {
              metadataBlocks++
              const bytes = Buffer.concat(metadataChunks)
              const utf8 = bytes.toString('utf8')
              const raw = (utf8.includes('\uFFFD') ? bytes.toString('latin1') : utf8).replaceAll('\0', '').trim()
              const match = raw.match(/StreamTitle\s*=\s*(['"])(.*?)\1\s*;/is)
              const streamTitle = match?.[2]?.trim().replaceAll("''", "'")
                .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
                .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>') || ''
              if (streamTitle) {
                const split = streamTitle.match(/^(.{1,100}?)\s*[-–—]\s*(.{1,180})$/)
                finish({ available: true, streamTitle, artist: split?.[1]?.trim() || '', title: split?.[2]?.trim() || streamTitle })
                return
              }
              if (metadataBlocks >= 8) { finish(); return }
              audioRemaining = interval; metadataRemaining = -1
            }
          }
        })
        response.on('error', () => finish())
        response.on('end', () => finish())
      })
      request.setTimeout(9000, () => finish())
      request.on('error', () => finish())
      request.end()
    })
  } catch { return { available: false } }
}

function httpsLink(input) {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

function fetchPublicWidget(type, args, { jsonFetch, apiResult }) {
  if (type === 'radioMetadata') {
    let stream
    try {
      const url = new URL(clean(args?.stream, 2048))
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return Promise.resolve({ available: false })
      stream = url.href
    } catch { return Promise.resolve({ available: false }) }
    return apiResult('radioMetadata:' + stream, 5000, () => radioStreamMetadata(stream))
  }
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
  if (type === 'disasterEvents') {
    return apiResult(type, 300000, async () => {
      const data = await jsonFetch('https://www.gdacs.org/gdacsapi/api/Events/geteventlist/EVENTS4APP',
        'Global Disaster Alert and Coordination System, GDACS', { timeoutMs: 30000, retry: false, directFallback: true })
      if (!Array.isArray(data?.features)) throw new Error('GDACS events are unavailable.')
      const events = data.features.flatMap(({ geometry, properties: p }) => {
        if (!p) return []
        const coords = geometry?.type === 'Point' ? geometry.coordinates : null
        if (!Array.isArray(coords) || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1]) ||
            Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90) return []
        return [{ key: clean(String(p.eventtype || '') + ':' + p.eventid + ':' + p.episodeid),
          title: clean(p.name || p.description), category: clean(p.eventtype, 12),
          severity: clean(p.alertlevel, 20), time: clean(p.todate, 40),
          lat: coords[1], lon: coords[0], url: httpsLink(p.url?.report) }]
      })
      return { events }
    })
  }
  if (type === 'naturalEvents') {
    return apiResult(type, 300000, async () => {
      const data = await jsonFetch('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=200', 'NASA EONET',
        { timeoutMs: 15000, retry: false, directFallback: true })
      if (!Array.isArray(data?.events)) throw new Error('Natural events are unavailable.')
      const events = data.events.flatMap(event => {
        const geometry = Array.isArray(event.geometry) ? event.geometry.at(-1) : null
        let point = geometry?.coordinates
        if (geometry?.type === 'Polygon') point = point?.[0]?.[0]
        if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) return []
        return [{ key: clean(event.id), title: clean(event.title), category: clean(event.categories?.[0]?.title),
          lon: point[0], lat: point[1], time: clean(geometry.date, 40), url: httpsLink(event.link) }]
      })
      return { events }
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
      const alerts = data.features.slice(0, 12).map(({ properties, geometry }) => ({
        ...alertPoint(geometry), event: clean(properties?.event), headline: clean(properties?.headline, 350),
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

module.exports = { publicWidgetTypes: types, fetchPublicWidget, radioStreamMetadata }
