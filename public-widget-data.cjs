'use strict'

const types = ['airquality', 'quakes', 'githubstatus', 'weatheralerts', 'releases']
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
        depthKm: finite(geometry?.coordinates?.[2]) === null ? null : finite(geometry.coordinates[2]) / 1000,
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

module.exports = { publicWidgetTypes: types, fetchPublicWidget }
