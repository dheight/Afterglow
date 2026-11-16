'use strict'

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

module.exports = { fetchSpace }
