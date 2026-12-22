'use strict'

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

module.exports = { createAirTraffic }
