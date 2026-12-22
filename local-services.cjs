'use strict'

const { createConnection, isIP, isIPv4 } = require('node:net')
const { hostname, networkInterfaces } = require('node:os')
const { randomUUID } = require('node:crypto')
const { domainToASCII } = require('node:url')
const { stat: statFile } = require('node:fs/promises')
const { win32: winPath } = require('node:path')
const { MAX_COMIC_ARCHIVE_BYTES, extractComicPage, inspectComicArchive } = require('./jellyfin-comics.cjs')
const { probeLatencies } = require('./network-neighbors.cjs')

const MAX_NZB_BYTES = 8 * 1024 * 1024
const MAX_IMMICH_BYTES = 32 * 1024 * 1024
const MAX_COVER_BYTES = 384 * 1024
const MAX_JELLYFIN_ARTWORK_BYTES = 1024 * 1024
const COVER_CACHE_MS = 30 * 60 * 1000
const COVER_CACHE_LIMIT = 96
const JELLYFIN_ARTWORK_CACHE_LIMIT = 24
const JELLYFIN_ARTWORK_CACHE_BYTES = 24 * 1024 * 1024
const MAX_ARR_CALENDAR_EVENTS = 120
const MAX_JELLYFIN_CALENDAR_ART = 12
const MAX_JELLYFIN_LIBRARY_ART = 12
const MAX_JELLYFIN_COMIC_BOOKS = 120
const MAX_JELLYFIN_COMIC_PAGE = 600
const ARR_CALENDAR_CACHE_MS = 5 * 60 * 1000
const ARR_CALENDAR_CACHE_LIMIT = 12
const coverTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const immichTypes = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm',
}

const services = {
  radarr: { name: 'Radarr', address: '10.0.0.231', port: 7878, versions: [3], item: 'movie' },
  sonarr: { name: 'Sonarr', address: '10.0.0.231', port: 8989, versions: [3, 5], item: 'series' },
  lidarr: { name: 'Lidarr', address: '10.0.0.231', port: 8686, versions: [1], item: 'artist' },
  immich: { name: 'Immich', address: '10.0.0.231', port: 2283 },
  jellyfin: { name: 'Jellyfin', address: '10.0.0.231', port: 8096 },
  pihole: { name: 'Pi-hole', address: '10.0.0.202', port: 80 },
  nzbget: { name: 'NZBGet', address: '10.0.0.231', port: 6789 },
}
const serviceIds = Object.keys(services)
const portValid = (port) => Number.isInteger(port) && port > 0 && port <= 65535
const number = (input) => {
  const parsed = typeof input === 'number' || (typeof input === 'string' && input.trim()) ? Number(input) : NaN
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}
const text = (value, limit = 220) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null
}

function normalizedCalendarRange(value, defaultDays = 45) {
  const today = new Date().toISOString().slice(0, 10)
  const requestedStart = calendarDate(value?.start)
  const requestedEnd = calendarDate(value?.end)
  const start = requestedStart || today
  let end = requestedEnd
  if (!end) {
    const date = new Date(start + 'T00:00:00.000Z')
    date.setUTCDate(date.getUTCDate() + defaultDays)
    end = date.toISOString().slice(0, 10)
  }
  const span = (Date.parse(end + 'T00:00:00.000Z') - Date.parse(start + 'T00:00:00.000Z')) / 86400000
  if (!requestedStart && value?.start || !requestedEnd && value?.end || span <= 0 || span > 120) {
    throw new Error('Choose a valid calendar date range of up to 120 days.')
  }
  return { start, end }
}

function shiftCalendarDate(value, days) {
  const date = new Date(value + 'T00:00:00.000Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function titleKey(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function privateIPv4(address) {
  if (typeof address !== 'string' || !isIPv4(address)) return false
  const [a, b] = address.split('.').map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function validDevice(item) {
  return item && privateIPv4(item.address) && portValid(item.port)
}

function probeDevice({ address, port }) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: address, port, family: 4 })
    const finish = (reachable) => {
      socket.destroy()
      resolve(reachable)
    }
    socket.setTimeout(900)
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.once('timeout', () => finish(false))
  })
}

function createLocalServices({ safeStorage, fetch, readConfig, writeConfig, probe = probeDevice, neighbors = async () => [], probeLatency = probeLatencies, stat = statFile } = {}) {
  const sessionSecrets = new Map()
  const decryptedSecrets = new Map()
  const cached = new Map()
  const artworkCache = new Map()
  const jellyfinArtworkCache = new Map()
  let jellyfinArtworkCacheBytes = 0
  const artworkPending = new Map()
  const jellyfinArtworkReasons = new Map()
  const comicArchiveCache = new Map()
  const comicArchivePending = new Map()
  const arrHistoryCache = new Map()
  const arrHistoryPending = new Map()
  const arrCalendarCache = new Map()
  const jellyfinSearchCache = new Map()
  const jellyfinSearchPending = new Map()
  const jellyfinMusicTrackCache = new Map()
  const jellyfinMusicTrackPending = new Map()
  const versions = new Map()
  const candidates = new Map()
  let piSession
  let piGeneration = 0
  function sharedPending(map, key, work) {
    const pending = map.get(key)
    if (pending) return pending
    const promise = Promise.resolve().then(work).finally(() => {
      if (map.get(key) === promise) map.delete(key)
    })
    map.set(key, promise)
    return promise
  }

  const persistAvailable = async () => {
    try {
      return Boolean(await safeStorage?.isAsyncEncryptionAvailable?.()) &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend?.() !== 'basic_text')
    } catch {
      return false
    }
  }

  function stored(id) {
    const config = readConfig()?.[id]
    return config && typeof config === 'object' ? config : {}
  }

  async function reEncryptStoredSecret(id, protectedSecret, secret) {
    try {
      const encrypted = await safeStorage.encryptStringAsync(secret)
      const current = stored(id)
      if (current.protectedSecret !== protectedSecret) return undefined
      const replacement = encrypted.toString('base64')
      writeConfig({ ...readConfig(), [id]: { ...current, protectedSecret: replacement } })
      return replacement
    } catch {
      return undefined
    }
  }

  async function secretFor(id) {
    if (sessionSecrets.has(id)) return sessionSecrets.get(id)
    if (decryptedSecrets.has(id)) return decryptedSecrets.get(id)
    const { protectedSecret } = stored(id)
    if (typeof protectedSecret !== 'string' || !await persistAvailable()) return undefined
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(protectedSecret, 'base64'))
      const secret = typeof decrypted === 'string' ? decrypted
        : decrypted && typeof decrypted.result === 'string' ? decrypted.result
          : undefined
      if (typeof secret !== 'string') return undefined
      const shouldReEncrypt = typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true
      const reEncryptedSecret = shouldReEncrypt ? await reEncryptStoredSecret(id, protectedSecret, secret) : undefined
      const currentProtectedSecret = stored(id).protectedSecret
      if (currentProtectedSecret !== protectedSecret && currentProtectedSecret !== reEncryptedSecret) return secretFor(id)
      decryptedSecrets.set(id, secret)
      return secret
    } catch {
      return undefined
    }
  }

  async function configFor(id) {
    const service = services[id]
    const { port, username, address } = stored(id)
    const selectedPort = portValid(port) ? port : service.port
    const secret = await secretFor(id)
    return {
      address: id === 'jellyfin' && privateIPv4(address) ? address : service.address,
      port: selectedPort,
      configured: Boolean(secret),
      persistent: Boolean(secret && !sessionSecrets.has(id)),
      ...(id === 'nzbget' ? { username: text(username, 120) } : {}),
    }
  }

  async function config() {
    const entries = await Promise.all(serviceIds.map(async (id) => [id, await configFor(id)]))
    return Object.fromEntries(entries)
  }

  async function setConfig({ id, port, secret, username, address } = {}) {
    if (typeof secret === 'string') secret = secret.trim()
    if (!Object.hasOwn(services, id)) throw new Error('Unknown local service.')
    if (!portValid(port)) throw new Error('Enter a port from 1 to 65535.')
    const supplied = secret !== undefined
    if (supplied && (typeof secret !== 'string' || secret.length > 512 || /[\r\n\0]/.test(secret))) {
      throw new Error('Enter a valid credential.')
    }
    const next = { ...stored(id), port }
    if (id === 'jellyfin' && address !== undefined) {
      if (!privateIPv4(address)) throw new Error('Enter a private IPv4 address for Jellyfin.')
      next.address = address
    }
    if (id === 'nzbget' && username !== undefined) {
      if (typeof username !== 'string' || username.length > 120 || /[:\r\n\0]/.test(username)) {
        throw new Error('Enter a valid NZBGet username.')
      }
      next.username = username.trim()
    }
    if (supplied) delete next.protectedSecret
    if (secret && await persistAvailable()) {
      try {
        next.protectedSecret = (await safeStorage.encryptStringAsync(secret)).toString('base64')
      } catch {
        // Keep the credential in this process if the OS store is unavailable.
      }
    }
    writeConfig({ ...readConfig(), [id]: next })
    if (supplied) {
      sessionSecrets.delete(id)
      decryptedSecrets.delete(id)
      if (secret && !next.protectedSecret) sessionSecrets.set(id, secret)
      else if (secret) decryptedSecrets.set(id, secret)
    }
    for (const key of cached.keys()) if (key === id || key.startsWith(id + ':')) cached.delete(key)
    loadFailures.delete(id)
    arrHistoryCache.delete(id)
    arrHistoryPending.delete(id)
    for (const key of arrCalendarCache.keys()) if (key.startsWith(id + ':')) arrCalendarCache.delete(key)
    if (id === 'jellyfin') {
      jellyfinSearchCache.clear()
      jellyfinMusicTrackCache.clear()
      jellyfinMusicTrackPending.clear()
      jellyfinArtworkCache.clear()
      jellyfinArtworkCacheBytes = 0
      jellyfinArtworkReasons.clear()
      comicArchiveCache.clear()
      comicArchivePending.clear()
      cached.delete('comics')
    }
    versions.delete(id)
    for (const [key, candidate] of candidates) if (candidate.id === id) candidates.delete(key)
    if (id === 'pihole') {
      piGeneration++
      piSession = undefined
    }
    return configFor(id)
  }

  function storedDevices() {
    const devices = readConfig()?.devices
    return Array.isArray(devices) ? devices.filter(validDevice).slice(0, 12) : []
  }

  function setDevices(devices) {
    if (!Array.isArray(devices) || devices.length > 12 || !devices.every(validDevice)) {
      throw new Error('Enter up to 12 devices, each with a private IPv4 address and a valid TCP port.')
    }
    const clean = devices.map(({ name, address, port }) => ({ name: text(name, 65) || address, address, port }))
    writeConfig({ ...readConfig(), devices: clean })
    cached.delete('network')
    return clean
  }

  async function request(id, port, path, options, allowed = [], timeout = 4500) {
    const service = services[id]
    const address = id === 'jellyfin' ? (await configFor(id)).address : service.address
    let response
    try {
      response = await fetch('http://' + address + ':' + port + path, {
        ...options,
        headers: { accept: 'application/json', ...options?.headers },
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      })
    } catch {
      throw new Error(service.name + ' did not respond at ' + address + ':' + port + '.')
    }
    if (allowed.includes(response.status)) return { status: response.status }
    if (response.status === 401 || response.status === 403) {
      throw new Error(service.name + ' rejected the credential or its permissions.')
    }
    if (!response.ok) throw new Error(service.name + ' returned HTTP ' + response.status + '.')
    try {
      return { status: response.status, data: await response.json() }
    } catch {
      throw new Error(service.name + ' did not return API data. Check the port.')
    }
  }

  function coverPath(media, id) {
    const mediaId = number(media?.id)
    if (!Number.isInteger(mediaId) || mediaId < 1) return undefined
    const images = Array.isArray(media.images) ? media.images : []
    const poster = images.find((image) => ['poster', 'cover'].includes(String(image?.coverType || '').toLowerCase()))
    const raw = typeof poster?.url === 'string' && poster.url ? poster.url : `/MediaCover/${mediaId}/poster.jpg`
    let parsed
    try {
      parsed = new URL(raw, 'http://afterglow-cover.local')
    } catch {
      return undefined
    }
    if (parsed.origin !== 'http://afterglow-cover.local' || parsed.username || parsed.password) return undefined
    const path = parsed.pathname
    if (!new RegExp(`^/mediacover/${mediaId}/(?:poster|cover)\\.(?:jpg|jpeg|png|webp)$`, 'i').test(path)) return undefined
    if (!Object.hasOwn(services, id) || !services[id].item) return undefined
    return path
  }

  async function coverData(id, port, secret, media) {
    const path = coverPath(media, id)
    if (!path || typeof secret !== 'string' || !secret) return null
    const cacheKey = `${id}:${port}:${path}`
    const prior = artworkCache.get(cacheKey)
    if (prior?.expires > Date.now()) return prior.data
    if (prior) artworkCache.delete(cacheKey)
    return sharedPending(artworkPending, cacheKey, async () => {
      const active = artworkCache.get(cacheKey)
      if (active?.expires > Date.now()) return active.data
      const service = services[id]
      try {
        const response = await fetch(`http://${service.address}:${port}${path}`, {
          headers: { accept: 'image/jpeg,image/png,image/webp', 'X-Api-Key': secret },
          redirect: 'error', signal: AbortSignal.timeout(4500),
        })
        if (!response.ok) {
          cacheCover(cacheKey, null, 60000)
          return null
        }
        const mime = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
        if (!coverTypes.has(mime)) {
          cacheCover(cacheKey, null, 60000)
          return null
        }
        const declaredSize = Number(response.headers.get('content-length'))
        if (Number.isFinite(declaredSize) && declaredSize > MAX_COVER_BYTES) {
          cacheCover(cacheKey, null, 60000)
          return null
        }
        const reader = response.body?.getReader?.()
        let bytes
        if (reader) {
          const chunks = []
          let size = 0
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > MAX_COVER_BYTES) {
              await reader.cancel().catch(() => {})
              cacheCover(cacheKey, null, 60000)
              return null
            }
            chunks.push(Buffer.from(value))
          }
          bytes = Buffer.concat(chunks, size)
        } else {
          bytes = Buffer.from(await response.arrayBuffer())
          if (bytes.length > MAX_COVER_BYTES) {
            cacheCover(cacheKey, null, 60000)
            return null
          }
        }
        if (!bytes.length) {
          cacheCover(cacheKey, null, 60000)
          return null
        }
        const data = `data:${mime};base64,${bytes.toString('base64')}`
        cacheCover(cacheKey, data, COVER_CACHE_MS)
        return data
      } catch {
        cacheCover(cacheKey, null, 60000)
        return null
      }
    })
  }

  function cacheCover(key, data, duration) {
    if (artworkCache.size >= COVER_CACHE_LIMIT) artworkCache.delete(artworkCache.keys().next().value)
    artworkCache.set(key, { data, expires: Date.now() + duration })
  }

  function deleteJellyfinArtworkCache(key) {
    const prior = jellyfinArtworkCache.get(key)
    if (prior) jellyfinArtworkCacheBytes = Math.max(0, jellyfinArtworkCacheBytes - prior.bytes)
    jellyfinArtworkCache.delete(key)
  }

  function cacheJellyfinArtwork(key, data, duration) {
    deleteJellyfinArtworkCache(key)
    const bytes = data ? data.length * 2 : 0
    while (jellyfinArtworkCache.size >= JELLYFIN_ARTWORK_CACHE_LIMIT ||
      jellyfinArtworkCacheBytes + bytes > JELLYFIN_ARTWORK_CACHE_BYTES) {
      const oldest = jellyfinArtworkCache.keys().next().value
      if (!oldest) break
      deleteJellyfinArtworkCache(oldest)
    }
    jellyfinArtworkCache.set(key, { data, bytes, expires: Date.now() + duration })
    jellyfinArtworkCacheBytes += bytes
  }

  async function attachArtwork(id, port, secret, items, mediaField) {
    return Promise.all(items.map(async (item) => {
      const media = item?.[mediaField]
      const artwork = await coverData(id, port, secret, media)
      const { [mediaField]: _media, ...safeItem } = item
      return artwork ? { ...safeItem, artwork } : safeItem
    }))
  }

  function recentArtworkSearches(id, entry) {
    if (id === 'radarr') {
      const movie = entry?.movie || {}
      const title = text(movie.title) || text(entry?.sourceTitle)
      return title ? [{ title, mediaType: 'movie', year: number(movie.year) }] : []
    }
    if (id === 'sonarr') {
      const series = entry?.series || {}
      const title = text(series.title) || text(entry?.seriesTitle)
      return title ? [{ title, mediaType: 'series', year: number(series.year) }] : []
    }
    if (id === 'lidarr') {
      const album = entry?.album || {}
      const artist = entry?.artist || {}
      const releaseTitle = text(album.title) || text(entry?.sourceTitle)
      const releaseDate = text(album.releaseDate, 32)
      const releaseYear = number(album.year) ?? (releaseDate.match(/^\d{4}/) ? Number(releaseDate.slice(0, 4)) : undefined)
      const searches = releaseTitle ? [{ title: releaseTitle, mediaType: 'album', year: releaseYear }] : []
      const artistName = text(artist.artistName)
      if (artistName) searches.push({ title: artistName, mediaType: 'artist' })
      return searches
    }
    return []
  }

  async function attachRecentArtwork(id, port, secret, items, mediaField) {
    const work = items.slice(0, 8)
    const output = items.map((item) => ({ ...item }))
    let next = 0
    const worker = async () => {
      while (next < work.length) {
        const index = next++
        const item = work[index]
        let artwork = await jellyfinArtworkFor({ artworkSearches: item._artworkSearches }).catch(() => null)
        if (!artwork) artwork = await coverData(id, port, secret, item[mediaField]).catch(() => null)
        if (artwork) output[index].artwork = artwork
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, work.length) }, worker))
    return output.map(({ [mediaField]: _media, _artworkSearches, ...item }) => item)
  }

  function arrCalendarRecord(id, record, range) {
    const service = services[id]
    let date
    let rangeDay
    let title
    let subtitle = ''
    let searchTitle
    let artworkSearches
    let year = number(record?.year)
    let media
    if (id === 'radarr') {
      const options = [
        ['Digital release', record?.digitalRelease],
        ['Physical release', record?.physicalRelease],
        ['Theatrical release', record?.inCinemas],
      ]
      const release = options.find(([, value]) => calendarDate(String(value || '').slice(0, 10)) >= range.start &&
        calendarDate(String(value || '').slice(0, 10)) < range.end)
      if (!release) return null
      date = String(release[1]).slice(0, 10)
      rangeDay = date
      subtitle = release[0]
      title = text(record?.title) || 'Untitled movie'
      searchTitle = title
      media = record
    } else if (id === 'sonarr') {
      const rawDate = text(record?.airDateUtc, 64) || text(record?.airDate, 64)
      const parsedDate = record?.airDateUtc ? new Date(rawDate) : null
      const day = parsedDate && Number.isFinite(parsedDate.getTime())
        ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`
        : rawDate.slice(0, 10)
      if (!calendarDate(day) || day < range.start || day >= range.end) return null
      date = rawDate
      rangeDay = day
      const series = record?.series || {}
      title = text(series.title) || text(record?.seriesTitle) || 'Untitled series'
      const season = Number.isInteger(record?.seasonNumber) ? String(record.seasonNumber).padStart(2, '0') : null
      const episode = Number.isInteger(record?.episodeNumber) ? String(record.episodeNumber).padStart(2, '0') : null
      const episodeCode = season !== null && episode !== null ? `S${season}E${episode}` : ''
      subtitle = [episodeCode, text(record?.title)].filter(Boolean).join(' · ') || 'New episode'
      searchTitle = title
      year = number(series.year) ?? year
      media = series
    } else if (id === 'lidarr') {
      const rawDate = text(record?.releaseDate, 64) || text(record?.releaseDateUtc, 64)
      const day = rawDate.slice(0, 10)
      if (!calendarDate(day) || day < range.start || day >= range.end) return null
      date = day
      rangeDay = day
      const artist = record?.artist || {}
      const releaseTitle = text(record?.title)
      const artistName = text(artist.artistName)
      title = text(record?.title) || text(artist.artistName) || 'Untitled release'
      subtitle = artistName && releaseTitle ? artistName : 'Music release'
      searchTitle = releaseTitle || artistName || title
      year = number(record?.year) ?? year
      media = artist.id ? artist : record
      artworkSearches = [
        ...(releaseTitle ? [{ title: releaseTitle, mediaType: 'album', year }] : []),
        ...(artistName ? [{ title: artistName, mediaType: 'artist', year: undefined }] : []),
      ]
    } else return null

    const day = rangeDay || String(date).slice(0, 10)
    if (!calendarDate(day) || day < range.start || day >= range.end) return null
    const idValue = Number.isInteger(record?.id) && record.id > 0 ? record.id : titleKey(title).replaceAll(' ', '-')
    const eventId = `${id}:${idValue}:${day}`
    const allDay = /^\d{4}-\d{2}-\d{2}$/.test(date)
    const event = {
      id: eventId,
      source: id,
      sourceLabel: service.name,
      title,
      subtitle,
      start: date,
      end: allDay ? date : date,
      allDay,
      mediaType: service.item,
      searchTitle,
      artworkSearches,
      year,
      _arrMedia: media,
    }
    return event
  }

  function jellyfinImageTypes(mediaType) {
    if (mediaType === 'movie') return 'Movie'
    if (mediaType === 'series') return 'Series'
    if (mediaType === 'album') return 'MusicAlbum'
    return 'MusicArtist'
  }

  function readBoundedImage(response, maxBytes = MAX_COVER_BYTES) {
    return (async () => {
      if (!response.ok) return { artwork: null, reason: `Jellyfin returned HTTP ${response.status} for artwork.` }
      const mime = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
      if (!coverTypes.has(mime)) return { artwork: null, reason: 'Jellyfin returned an unsupported image format.' }
      const declaredSize = Number(response.headers.get('content-length'))
      if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
        return { artwork: null, reason: `The Jellyfin image is larger than the ${Math.round(maxBytes / 1024)} KB artwork limit.` }
      }
      const reader = response.body?.getReader?.()
      let bytes
      if (reader) {
        const chunks = []
        let size = 0
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > maxBytes) {
            await reader.cancel().catch(() => {})
            return { artwork: null, reason: `The Jellyfin image is larger than the ${Math.round(maxBytes / 1024)} KB artwork limit.` }
          }
          chunks.push(Buffer.from(value))
        }
        bytes = Buffer.concat(chunks, size)
      } else {
        bytes = Buffer.from(await response.arrayBuffer())
      }
      if (!bytes.length) return { artwork: null, reason: 'Jellyfin returned an empty artwork image.' }
      if (bytes.length > maxBytes) return { artwork: null, reason: `The Jellyfin image is larger than the ${Math.round(maxBytes / 1024)} KB artwork limit.` }
      return { artwork: `data:${mime};base64,${bytes.toString('base64')}`, reason: null }
    })()
  }

  function rememberJellyfinArtworkReason(key, reason) {
    if (jellyfinArtworkReasons.size >= COVER_CACHE_LIMIT && !jellyfinArtworkReasons.has(key)) {
      jellyfinArtworkReasons.delete(jellyfinArtworkReasons.keys().next().value)
    }
    jellyfinArtworkReasons.set(key, reason)
  }

  async function jellyfinPrimaryArtwork(port, address, secret, itemValue) {
    const item = typeof itemValue === 'string' ? { Id: itemValue } : (itemValue || {})
    const itemId = item.Id || item.id
    if (typeof itemId !== 'string' || !/^[a-f0-9-]{32,36}$/i.test(itemId)) return null
    const cacheKey = `jellyfin:${address}:${port}:${item.PreferLogo === true ? 'logo' : 'primary'}:${itemId}`
    const cachedImage = jellyfinArtworkCache.get(cacheKey)
    if (cachedImage?.expires > Date.now()) {
      if (!cachedImage.data && !jellyfinArtworkReasons.has(cacheKey)) {
        rememberJellyfinArtworkReason(cacheKey, 'Artwork could not be loaded. Refresh to check Jellyfin again.')
      }
      return cachedImage.data
    }
    if (cachedImage) deleteJellyfinArtworkCache(cacheKey)
    return sharedPending(artworkPending, cacheKey, async () => {
      const active = jellyfinArtworkCache.get(cacheKey)
      if (active?.expires > Date.now()) return active.data
      const imageTags = item.ImageTags && typeof item.ImageTags === 'object' ? item.ImageTags : {}
      const backdropTags = Array.isArray(item.BackdropImageTags) ? item.BackdropImageTags : []
      const parentPrimaryId = typeof item.ParentPrimaryImageItemId === 'string'
        && /^[a-f0-9-]{32,36}$/i.test(item.ParentPrimaryImageItemId)
        ? item.ParentPrimaryImageItemId
        : null
      const imageCandidates = item.PreferLogo === true ? [
        { ownerId: itemId, type: 'Logo', label: 'Logo', tag: imageTags.Logo, widths: [900], retryWithoutTag: false },
      ] : [
        { ownerId: itemId, type: 'Primary', label: 'Primary', tag: imageTags.Primary,
          requests: [
            { fillWidth: 480, fillHeight: 720, quality: 96 },
            { fillWidth: 360, fillHeight: 540, quality: 82 },
            { fillWidth: 240, fillHeight: 360, quality: 70 },
            { maxWidth: 360, quality: 82 },
            { maxWidth: 220, quality: 70 },
          ],
          retryWithoutTag: true },
        { ownerId: itemId, type: 'Thumb', label: 'Thumb', tag: imageTags.Thumb, widths: [300, 200], retryWithoutTag: true },
        { ownerId: itemId, type: 'Backdrop/0', label: 'Backdrop', tag: backdropTags[0], widths: [360, 220], retryWithoutTag: true },
        ...(typeof item.SeriesPrimaryImageTag === 'string' && item.SeriesPrimaryImageTag
          ? [{ ownerId: item.SeriesId && /^[a-f0-9-]{32,36}$/i.test(item.SeriesId) ? item.SeriesId : itemId,
              type: 'Primary', label: 'Series Primary', tag: item.SeriesPrimaryImageTag, widths: [360, 220], retryWithoutTag: true }]
          : []),
        ...(parentPrimaryId && parentPrimaryId !== itemId
          ? [{ ownerId: parentPrimaryId, type: 'Primary', label: 'Parent Primary', tag: item.ParentPrimaryImageTag, widths: [360, 220], retryWithoutTag: true }]
          : []),
      ]
      let lastReason = 'Jellyfin did not return a usable image.'
      const attempts = []
      const recordAttempt = (label, width, reason) => {
        const detail = /HTTP (\d{3})/.exec(reason)?.[0]
          || (reason.includes('timed out') ? 'timeout'
            : reason.includes('unsupported image format') ? 'unsupported format'
              : /larger than the (.+?) artwork limit/.exec(reason)?.[1]
                ? `over ${/larger than the (.+?) artwork limit/.exec(reason)[1]}`
                : reason.includes('empty artwork') ? 'empty image'
                  : 'network error')
        attempts.push(`${label} ${width}: ${detail}`)
      }
      try {
        for (const candidate of imageCandidates) {
          const requests = candidate.requests || candidate.widths.map((maxWidth) => ({ maxWidth, quality: maxWidth > 220 ? 82 : 70 }))
          for (const request of requests) {
            const width = request.maxWidth || request.fillWidth
            const dimensions = request.fillWidth ? `${request.fillWidth}x${request.fillHeight}` : `${width}px`
            const tagAttempts = candidate.tag ? [true, ...(candidate.retryWithoutTag ? [false] : [])] : [false]
            for (const includeTag of tagAttempts) {
              const query = new URLSearchParams()
              if (request.fillHeight) query.set('fillHeight', String(request.fillHeight))
              if (request.fillWidth) query.set('fillWidth', String(request.fillWidth))
              if (request.maxWidth) query.set('maxWidth', String(request.maxWidth))
              query.set('quality', String(request.quality))
              if (includeTag && typeof candidate.tag === 'string' && candidate.tag) query.set('tag', candidate.tag)
              const label = `${candidate.label}${request.fillWidth ? ' fill' : ''}${includeTag ? ' tagged' : ''}`
              try {
                const response = await fetch(`http://${address}:${port}/Items/${encodeURIComponent(candidate.ownerId)}/Images/${candidate.type}?${query}`, {
                  headers: {
                    accept: 'image/jpeg,image/png,image/webp,image/avif',
                    Authorization: `MediaBrowser Client="Afterglow", Device="Afterglow Overlay", DeviceId="afterglow-overlay", Version="1.4.0", Token="${secret}"`,
                  },
                  redirect: 'error',
                  signal: AbortSignal.timeout(2500),
                })
                const result = await readBoundedImage(response, MAX_JELLYFIN_ARTWORK_BYTES)
                if (result.artwork) {
                  rememberJellyfinArtworkReason(cacheKey, null)
                  cacheJellyfinArtwork(cacheKey, result.artwork, COVER_CACHE_MS)
                  return result.artwork
                }
                if (response.status === 401 || response.status === 403) {
                  lastReason = 'Jellyfin denied the artwork request; check the API key permissions.'
                } else lastReason = result.reason
                recordAttempt(label, dimensions, result.reason)
              } catch (error) {
                lastReason = error?.name === 'TimeoutError' || error?.name === 'AbortError'
                  ? 'The Jellyfin artwork request timed out.'
                  : 'The Jellyfin artwork server could not be reached.'
                recordAttempt(label, dimensions, lastReason)
              }
            }
          }
        }
        const detail = attempts.length ? ` Attempts: ${attempts.join('; ')}.` : ''
        rememberJellyfinArtworkReason(cacheKey, `${lastReason}${detail}`.slice(0, 900))
        cacheJellyfinArtwork(cacheKey, null, 60000)
        return null
      } catch {
        rememberJellyfinArtworkReason(cacheKey, 'The Jellyfin artwork server could not be reached.')
        cacheJellyfinArtwork(cacheKey, null, 60000)
        return null
      }
    })
  }

  async function jellyfinArtworkWithStatus(port, address, secret, item) {
    const itemId = typeof item?.Id === 'string' ? item.Id : item?.id
    const artwork = await jellyfinPrimaryArtwork(port, address, secret, item)
    const key = `jellyfin:${address}:${port}:${itemId}`
    return {
      artwork,
      artworkStatus: artwork ? 'Artwork loaded from Jellyfin.'
        : jellyfinArtworkReasons.get(key) || 'Jellyfin did not return a usable artwork image.',
    }
  }

  async function jellyfinArtworkFor(event) {
    const candidates = Array.isArray(event.artworkSearches) && event.artworkSearches.length
      ? event.artworkSearches
      : [{ title: event.searchTitle, mediaType: event.mediaType, year: event.year }]
    for (const candidate of candidates.slice(0, 2)) {
      const artwork = await jellyfinArtworkCandidate(candidate.title, candidate.mediaType, candidate.year)
      if (artwork) return artwork
    }
    return null
  }

  async function jellyfinArtworkCandidate(titleValue, mediaType, year) {
    const title = text(titleValue, 180)
    if (!title) return null
    const secret = await secretFor('jellyfin')
    if (!secret) return null
    const { port, address } = await configFor('jellyfin')
    const itemTypes = jellyfinImageTypes(mediaType)
    const key = `${address}:${port}:${itemTypes}:${titleKey(title)}:${year || ''}`
    let cachedSearch = jellyfinSearchCache.get(key)
    if (cachedSearch?.expires <= Date.now()) {
      jellyfinSearchCache.delete(key)
      cachedSearch = null
    }
    const matchedItem = cachedSearch ? cachedSearch.item : await sharedPending(jellyfinSearchPending, key, async () => {
      const concurrentCache = jellyfinSearchCache.get(key)
      if (concurrentCache?.expires > Date.now()) return concurrentCache.item
      const query = new URLSearchParams({
        searchTerm: title,
        includeItemTypes: itemTypes,
        recursive: 'true',
        limit: '8',
        fields: 'ProductionYear,ImageTags,BackdropImageTags',
      })
      const options = { headers: { Authorization: `MediaBrowser Client="Afterglow", Device="Afterglow Overlay", DeviceId="afterglow-overlay", Version="1.4.0", Token="${secret}"` } }
      let found = null
      try {
        const { data } = await request('jellyfin', port, '/Items?' + query, options, [], 2500)
        const items = Array.isArray(data?.Items) ? data.Items.slice(0, 8) : []
        const wanted = titleKey(title)
        const match = items.find((item) => {
          if (titleKey(item?.Name) !== wanted) return false
          const itemYear = number(item?.ProductionYear)
          return !year || !itemYear || itemYear === year
        })
        found = typeof match?.Id === 'string' && /^[a-f0-9-]{32,36}$/i.test(match.Id)
          ? { Id: match.Id, Type: mediaType === 'series' ? 'Series' : mediaType === 'movie' ? 'Movie' : 'MusicAlbum',
            ImageTags: match.ImageTags, BackdropImageTags: match.BackdropImageTags } : null
      } catch {
        found = null
      }
      if (jellyfinSearchCache.size >= COVER_CACHE_LIMIT) jellyfinSearchCache.delete(jellyfinSearchCache.keys().next().value)
      jellyfinSearchCache.set(key, { item: found, expires: Date.now() + 10 * 60 * 1000 })
      return found
    })
    return matchedItem ? jellyfinPrimaryArtwork(port, address, secret, matchedItem) : null
  }

  function jellyfinMusicArtists(item) {
    const values = [item?.AlbumArtist, item?.AlbumArtistName]
    for (const entry of [...(Array.isArray(item?.AlbumArtists) ? item.AlbumArtists : []), ...(Array.isArray(item?.Artists) ? item.Artists : [])]) {
      values.push(typeof entry === 'string' ? entry : entry?.Name)
    }
    return [...new Set(values.map((value) => text(value, 180)).filter(Boolean))]
  }

  async function jellyfinMusicTrack({ title: titleValue, artist: artistValue, album: albumValue } = {}) {
    const title = text(titleValue, 180)
    const artist = text(artistValue, 180)
    const album = text(albumValue, 180)
    if (!title) return null
    const secret = await secretFor('jellyfin')
    if (!secret) return null
    const { port, address } = await configFor('jellyfin')
    const key = `${address}:${port}:${titleKey(title)}:${titleKey(artist)}:${titleKey(album)}`
    const cached = jellyfinMusicTrackCache.get(key)
    if (cached?.expires > Date.now()) return cached.result
    if (cached) jellyfinMusicTrackCache.delete(key)
    return sharedPending(jellyfinMusicTrackPending, key, async () => {
      const concurrent = jellyfinMusicTrackCache.get(key)
      if (concurrent?.expires > Date.now()) return concurrent.result
      let result = null
      try {
        const search = async (queryTitle, queryArtist) => {
          const query = new URLSearchParams({
            searchTerm: queryTitle,
            includeItemTypes: 'Audio',
            recursive: 'true',
            limit: '20',
            fields: 'AlbumId,Album,AlbumArtist,AlbumArtists,Artists,ImageTags',
          })
          const { data } = await request('jellyfin', port, '/Items?' + query, {
            headers: jellyfinAuth(secret),
          }, [], 3500)
          const items = Array.isArray(data?.Items) ? data.Items : []
          const totalCount = number(data?.TotalRecordCount)
          if (items.length > 20 || (totalCount !== null && totalCount > items.length) ||
              (totalCount === null && items.length >= 20)) return { overflow: true, exact: [] }
          const wantedTitle = titleKey(queryTitle)
          const wantedArtist = titleKey(queryArtist)
          const wantedAlbum = titleKey(album)
          const exact = items.filter((item) => {
            if (titleKey(item?.Name) !== wantedTitle) return false
            if (wantedAlbum && titleKey(item?.Album) !== wantedAlbum) return false
            const names = jellyfinMusicArtists(item).map(titleKey)
            return !wantedArtist || names.includes(wantedArtist)
          })
          return { overflow: false, exact }
        }
        let searched = await search(title, artist)
        // Try the visible "Artist - Track" form only after the full title has no exact hit.
        // If the full-title result set is incomplete, its absence cannot be established safely.
        if (!searched.overflow && !searched.exact.length && !artist) {
          const split = title.match(/^(.{1,180}?)\s+[–—-]\s+(.{1,180})$/u)
          if (split) searched = await search(split[2].trim(), split[1].trim())
        }
        const identities = new Map()
        if (!searched.overflow) for (const item of searched.exact) {
          if (!jellyfinItemId(item?.AlbumId)) continue
          const names = jellyfinMusicArtists(item)
          const identity = `${item.AlbumId}:${titleKey(item.Album)}:${titleKey(names[0] || '')}`
          if (!identities.has(identity)) identities.set(identity, item)
        }
        // Without an artist, identical song titles on different albums are ambiguous.
        if (!searched.overflow && identities.size === 1) {
          const match = identities.values().next().value
          const artwork = await jellyfinPrimaryArtwork(port, address, secret, { Id: match.AlbumId })
          result = {
            ...(text(match.Album, 180) ? { album: text(match.Album, 180) } : {}),
            ...(!artist && jellyfinMusicArtists(match)[0] ? { artist: jellyfinMusicArtists(match)[0] } : {}),
            ...(artwork ? { artwork } : {}),
          }
          if (!Object.keys(result).length) result = null
        }
      } catch {
        result = null
      }
      if (jellyfinMusicTrackCache.size >= COVER_CACHE_LIMIT) jellyfinMusicTrackCache.delete(jellyfinMusicTrackCache.keys().next().value)
      jellyfinMusicTrackCache.set(key, { result, expires: Date.now() + 10 * 60 * 1000 })
      return result
    })
  }

  async function jellyfinThemeArtwork({ artist: artistValue } = {}) {
    const artist = text(artistValue, 180)
    if (!artist) return { logo: null, album: null }
    const secret = await secretFor('jellyfin')
    if (!secret) return { logo: null, album: null }
    const { port, address } = await configFor('jellyfin')
    const headers = { Authorization: `MediaBrowser Client="Afterglow", Device="Afterglow Overlay", DeviceId="afterglow-overlay", Version="1.4.0", Token="${secret}"` }
    const search = async (includeItemTypes, fields) => {
      const query = new URLSearchParams({ searchTerm: artist, includeItemTypes, recursive: 'true', limit: '8', fields })
      const { data } = await request('jellyfin', port, '/Items?' + query, { headers }, [], 2800)
      return Array.isArray(data?.Items) ? data.Items : []
    }
    const key = titleKey(artist)
    const artists = await search('MusicArtist', 'ImageTags,BackdropImageTags').catch(() => [])
    const artistItem = artists.find(item => titleKey(item?.Name) === key && jellyfinItemId(item?.Id))
    let logo = null
    if (artistItem) logo = await jellyfinPrimaryArtwork(port, address, secret, { ...artistItem, PreferLogo: true }).catch(() => null)
    const albums = await search('MusicAlbum', 'AlbumArtist,AlbumArtists,Artists,ImageTags,BackdropImageTags').catch(() => [])
    const albumItem = albums.find(item => jellyfinItemId(item?.Id) &&
      [item.AlbumArtist, ...(Array.isArray(item.AlbumArtists) ? item.AlbumArtists.map(entry => entry?.Name || entry) : []),
        ...(Array.isArray(item.Artists) ? item.Artists.map(entry => entry?.Name || entry) : [])]
        .some(name => titleKey(name) === key))
    const album = albumItem ? await jellyfinPrimaryArtwork(port, address, secret, albumItem).catch(() => null) : null
    return { logo, album }
  }

  async function attachCalendarArtwork(id, port, secret, events) {
    const work = events.slice(0, MAX_JELLYFIN_CALENDAR_ART)
    const output = events.map((event) => ({ ...event }))
    let next = 0
    const worker = async () => {
      while (next < work.length) {
        const index = next++
        const event = work[index]
        let artwork = await jellyfinArtworkFor(event).catch(() => null)
        if (!artwork && event._arrMedia) artwork = await coverData(id, port, secret, event._arrMedia).catch(() => null)
        if (artwork) output[index].artwork = artwork
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, work.length) }, worker))
    return output.map(({ _arrMedia, searchTitle, artworkSearches, ...event }) => event)
  }

  async function jellyfinLibraryItems(port, address, secret, items) {
    const allowedTypes = new Map([['Movie', 'movie'], ['Series', 'series'], ['MusicAlbum', 'album']])
    const library = (Array.isArray(items) ? items : []).slice(0, MAX_JELLYFIN_LIBRARY_ART).map((item) => {
      const id = typeof item?.Id === 'string' && /^[a-f0-9-]{32,36}$/i.test(item.Id) ? item.Id : null
      const type = allowedTypes.get(item?.Type)
      const title = text(item?.Name, 180)
      if (!id || !type || !title) return null
      return {
        id,
        title,
        type,
        year: number(item.ProductionYear),
        date: text(item.DateCreated, 64),
        ImageTags: item.ImageTags && typeof item.ImageTags === 'object' ? item.ImageTags : {},
        BackdropImageTags: Array.isArray(item.BackdropImageTags) ? item.BackdropImageTags : [],
        ParentPrimaryImageItemId: item.ParentPrimaryImageItemId,
        ParentPrimaryImageTag: item.ParentPrimaryImageTag,
        SeriesPrimaryImageTag: item.SeriesPrimaryImageTag,
        SeriesId: item.SeriesId,
      }
    }).filter(Boolean)
    let next = 0
    const worker = async () => {
      while (next < library.length) {
        const index = next++
        const item = library[index]
        const art = await jellyfinArtworkWithStatus(port, address, secret, { Id: item.id, Type: item.type === 'series' ? 'Series' : item.type === 'movie' ? 'Movie' : 'MusicAlbum',
          ImageTags: item.ImageTags, BackdropImageTags: item.BackdropImageTags,
          ParentPrimaryImageItemId: item.ParentPrimaryImageItemId, ParentPrimaryImageTag: item.ParentPrimaryImageTag,
          SeriesPrimaryImageTag: item.SeriesPrimaryImageTag, SeriesId: item.SeriesId }).catch(() => ({
          artwork: null, artworkStatus: 'Jellyfin artwork request failed.'
        }))
        if (art.artwork) item.artwork = art.artwork
        item.artworkStatus = art.artworkStatus
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, library.length) }, worker))
    return library.map(({ ImageTags, BackdropImageTags, ParentPrimaryImageItemId, ParentPrimaryImageTag, SeriesPrimaryImageTag, SeriesId, ...item }) => item)
  }

  async function loadArrCalendar(id, port, secret, requestedRange) {
    const range = normalizedCalendarRange(requestedRange)
    const cacheKey = `${id}:${port}:${range.start}:${range.end}`
    const cachedRange = arrCalendarCache.get(cacheKey)
    if (cachedRange?.expires > Date.now()) return cachedRange.events
    if (cachedRange) arrCalendarCache.delete(cacheKey)
    const requestRange = id === 'sonarr'
      ? {
          start: shiftCalendarDate(range.start, -1),
          end: shiftCalendarDate(range.end, 1),
        }
      : range
    const query = new URLSearchParams({ start: requestRange.start, end: requestRange.end })
    // Sonarr's calendar omits the parent series object by default. The series
    // title/year/images are needed to match Jellyfin artwork and provide the
    // Arr MediaCover fallback for upcoming episode cards.
    if (id === 'sonarr') query.set('includeSeries', 'true')
    const { data } = await arrGet(id, port, secret, '/calendar?' + query)
    if (!Array.isArray(data)) throw new Error(services[id].name + ' did not return calendar data.')
    const unique = new Map()
    for (const record of data.slice(0, MAX_ARR_CALENDAR_EVENTS * 2)) {
      const event = arrCalendarRecord(id, record, range)
      if (event && !unique.has(event.id)) unique.set(event.id, event)
      if (unique.size >= MAX_ARR_CALENDAR_EVENTS) break
    }
    const events = [...unique.values()].sort((a, b) => String(a.start).localeCompare(String(b.start)))
    const withArt = await attachCalendarArtwork(id, port, secret, events)
    if (arrCalendarCache.size >= ARR_CALENDAR_CACHE_LIMIT) arrCalendarCache.delete(arrCalendarCache.keys().next().value)
    arrCalendarCache.set(cacheKey, { events: withArt, expires: Date.now() + ARR_CALENDAR_CACHE_MS })
    return withArt
  }

  async function calendarEvents(requestedRange) {
    const range = normalizedCalendarRange(requestedRange)
    const sources = await Promise.all(['radarr', 'sonarr', 'lidarr'].map(async (id) => {
      try {
        const { port } = await configFor(id)
        const secret = await secretFor(id)
        if (!secret) return { id, state: 'not-configured', events: [], recentMedia: [] }
        const [calendarResult, recentResult] = await Promise.allSettled([
          loadArrCalendar(id, port, secret, range),
          loadRecentArrDownloads(id, port, secret),
        ])
        return {
          id,
          state: calendarResult.status === 'fulfilled' ? 'ready' : 'unavailable',
          events: calendarResult.status === 'fulfilled' ? calendarResult.value : [],
          recentMedia: recentResult.status === 'fulfilled' ? recentResult.value : [],
        }
      } catch {
        return { id, state: 'unavailable', events: [], recentMedia: [] }
      }
    }))
    return {
      events: sources.flatMap((source) => source.events),
      recentMedia: sources.flatMap((source) => source.recentMedia),
      sources: Object.fromEntries(sources.map(({ id, state }) => [id, state])),
    }
  }

  const isCompletedDownload = (entry) => {
    const eventType = text(entry?.eventType, 80).toLowerCase()
    return eventType.includes('imported') || eventType === 'downloaded' || eventType === 'downloadcomplete'
  }

  async function loadRecentArrDownloads(id, port, secret) {
    const records = await arrHistoryRecords(id, port, secret)
    if (!Array.isArray(records)) return []
    const service = services[id]
    const mediaField = service.item
    const recent = records.filter(isCompletedDownload).slice(0, 8).map((entry) => ({
      source: id,
      sourceLabel: service.name,
      title: text(entry.sourceTitle) || 'Untitled download',
      [mediaField]: entry?.[mediaField],
      _artworkSearches: recentArtworkSearches(id, entry),
    }))
    return attachRecentArtwork(id, port, secret, recent, mediaField)
  }

  async function loadArr(id, port, secret, requestedRange) {
    const headers = { 'X-Api-Key': secret }
    const service = services[id]
    const candidate = versions.get(id) || service.versions[0]
    let prefix = '/api/v' + candidate
    const include = service.item === 'movie' ? 'includeMovie=true' : service.item === 'series' ? 'includeSeries=true' : 'includeArtist=true'
    let result = await request(id, port, prefix + '/queue?page=1&pageSize=8&' + include, { headers }, [404])
    if (result.status === 404 && service.versions.length > 1 && candidate !== service.versions[1]) {
      prefix = '/api/v' + service.versions[1]
      result = await request(id, port, prefix + '/queue?page=1&pageSize=8&' + include, { headers })
      if ((await configFor(id)).port === port && await secretFor(id) === secret) versions.set(id, service.versions[1])
    }
    const queue = result.data?.records
    if (!Array.isArray(queue)) throw new Error(service.name + ' did not return a download queue. Check the port.')
    const [health, history, calendar] = await Promise.all([
      request(id, port, prefix + '/health', { headers }).then((reply) => reply.data, () => null),
      arrHistoryRecords(id, port, secret),
      loadArrCalendar(id, port, secret, requestedRange || normalizedCalendarRange(undefined, 45)).catch(() => null),
    ])
    const mediaField = service.item
    const queueItems = await Promise.all(queue.slice(0, 8).map(async (entry) => {
      const size = number(entry.size)
      const left = number(entry.sizeleft)
      return {
        title: text(entry.title) || 'Untitled download',
        status: text(entry.status, 60) || text(entry.trackedDownloadStatus, 60) || 'Queued',
        percent: size && left !== null ? Math.round(Math.max(0, Math.min(100, (1 - left / size) * 100))) : null,
        [mediaField]: entry?.[mediaField],
      }
    }))
    const recentItems = Array.isArray(history) ? await Promise.all(history.filter(isCompletedDownload)
      .slice(0, 8).map(async (entry) => ({
        title: text(entry.sourceTitle) || 'Untitled download',
        [mediaField]: entry?.[mediaField],
        _artworkSearches: recentArtworkSearches(id, entry),
      }))) : null
    const [queueWithArtwork, recentWithArtwork] = await Promise.all([
      attachArtwork(id, port, secret, queueItems, mediaField),
      recentItems ? attachRecentArtwork(id, port, secret, recentItems, mediaField) : null,
    ])
    return {
      queued: number(result.data.totalRecords) ?? queue.length,
      queue: queueWithArtwork,
      health: Array.isArray(health) ? health.slice(0, 8).map((entry) => ({
        message: text(entry.message, 350),
        severity: text(entry.type, 30),
      })).filter(({ message }) => message) : null,
      recent: recentWithArtwork,
      calendar,
      calendarUnavailable: calendar === null,
    }
  }

  function nzbDroneId(entry) {
    const parameters = Array.isArray(entry?.Parameters) ? entry.Parameters : Array.isArray(entry?.parameters) ? entry.parameters : []
    const parameter = parameters.find((item) => String(item?.Name ?? item?.name ?? '').toLowerCase() === 'drone')
    const value = parameter?.Value ?? parameter?.value
    return typeof value === 'string' && /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(value)
      ? value
      : undefined
  }

  async function arrHistoryRecords(id, port, secret) {
    const prior = arrHistoryCache.get(id)
    if (prior?.expires > Date.now()) return prior.records
    if (prior) arrHistoryCache.delete(id)
    const pending = arrHistoryPending.get(id)
    if (pending) return pending
    if (!secret) return null
    const service = services[id]
    const include = service.item === 'movie' ? 'includeMovie=true' : service.item === 'series' ? 'includeSeries=true' : 'includeArtist=true'
    const work = (async () => {
      try {
        const { data } = await arrGet(id, port, secret,
          `/history?page=1&pageSize=50&sortKey=date&sortDirection=descending&${include}`)
        const records = Array.isArray(data?.records) ? data.records : null
        const currentConfig = await configFor(id)
        if (currentConfig.port !== port || await secretFor(id) !== secret) return null
        arrHistoryCache.set(id, { records, expires: Date.now() + (records ? 20000 : 10000) })
        return records
      } catch {
        arrHistoryCache.set(id, { records: null, expires: Date.now() + 10000 })
        return null
      }
    })()
    arrHistoryPending.set(id, work)
    try {
      return await work
    } finally {
      if (arrHistoryPending.get(id) === work) arrHistoryPending.delete(id)
    }
  }

  async function arrHistoryFor(id) {
    const { port } = await configFor(id)
    const secret = await secretFor(id)
    const records = await arrHistoryRecords(id, port, secret)
    return Array.isArray(records) ? records.filter((entry) => typeof entry?.downloadId === 'string') : []
  }

  async function attachNzbgetArtwork(queue, recent) {
    const all = [...queue, ...recent]
    const wanted = new Set(all.map((item) => item._droneId).filter(Boolean))
    if (!wanted.size) return { queue, recent }
    const matches = await Promise.all(['radarr', 'sonarr', 'lidarr'].map(async (id) => {
      const secret = await secretFor(id)
      if (!secret) return []
      const { port } = await configFor(id)
      const records = await arrHistoryFor(id)
      const service = services[id]
      return records.filter((entry) => wanted.has(entry.downloadId))
        .map((entry) => ({ id, port, secret, downloadId: entry.downloadId, media: entry[service.item] }))
    }))
    const byDownloadId = new Map(matches.flat().map((match) => [match.downloadId, match]))
    const attach = async (item) => {
      const downloadId = item._droneId
      const { _droneId: _correlationId, ...safeItem } = item
      const match = downloadId ? byDownloadId.get(downloadId) : undefined
      if (!match?.media) return safeItem
      const artwork = await coverData(match.id, match.port, match.secret, match.media)
      return artwork ? { ...safeItem, artwork } : safeItem
    }
    const [withQueueArtwork, withRecentArtwork] = await Promise.all([
      Promise.all(queue.map(attach)),
      Promise.all(recent.map(attach)),
    ])
    return { queue: withQueueArtwork, recent: withRecentArtwork }
  }

  const readableStatus = (value) => text(value, 60).replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('/', ' · ')

  async function rpcNzbGet(port, secret, username, method, params) {
    const headers = { 'Content-Type': 'application/json' }
    if (secret || username) headers.Authorization = 'Basic ' + Buffer.from(username + ':' + (secret || '')).toString('base64')
    const { data } = await request('nzbget', port, '/jsonrpc', {
      method: 'POST', headers, body: JSON.stringify({ method, params, id: 1 }),
    }, [], method === 'append' ? 15000 : 4500)
    if (data?.error) throw new Error('NZBGet could not complete ' + method + '.')
    return data?.result
  }

  async function loadNzbGet(port, secret, username) {
    const [queue, recent] = await Promise.all([
      rpcNzbGet(port, secret, username, 'listgroups', [0]),
      rpcNzbGet(port, secret, username, 'history', [false]),
    ])
    if (!Array.isArray(queue) || !Array.isArray(recent)) throw new Error('NZBGet did not return download data.')
    const title = (entry) => text(entry.NZBName || entry.Name || entry.NZBFilename) || 'Untitled download'
    const queueItems = queue.slice(0, 8).map((entry) => {
      const size = number(entry.FileSizeMB)
      const left = number(entry.RemainingSizeMB)
      return {
        title: title(entry),
        status: readableStatus(entry.Status || 'Queued'),
        percent: size && left !== null ? Math.round(Math.max(0, Math.min(100, (1 - left / size) * 100))) : null,
        _droneId: nzbDroneId(entry),
      }
    })
    const recentItems = recent.slice(0, 5).map((entry) => {
      const seconds = number(entry.HistoryTime)
      return {
        title: title(entry),
        status: readableStatus(entry.Status),
        date: seconds && seconds < 8640000000000 ? new Date(seconds * 1000).toISOString() : '',
        _droneId: nzbDroneId(entry),
      }
    })
    const artwork = await attachNzbgetArtwork(queueItems, recentItems)
    return {
      queued: queue.length,
      queue: artwork.queue,
      recent: artwork.recent,
      health: null,
    }
  }

  async function addNzbFile(filename, bytes) {
    if (typeof filename !== 'string' || !/^[^/\\\u0000-\u001f]{1,250}\.nzb$/i.test(filename) ||
        !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_NZB_BYTES) {
      throw new Error('Choose an NZB file up to 8 MiB.')
    }
    const { port, username } = await configFor('nzbget')
    const secret = await secretFor('nzbget')
    const nzbId = await rpcNzbGet(port, secret, username, 'append', [
      filename, bytes.toString('base64'), '', 0, false, false, '', 0, 'SCORE', true, [],
    ])
    if (!Number.isInteger(nzbId) || nzbId < 1) throw new Error('NZBGet did not add the file to its queue.')
    cached.delete('nzbget')
    return { added: true }
  }

  async function arrGet(id, port, secret, path, preferVersion = versions.get(id)) {
    const headers = { 'X-Api-Key': secret }
    const possible = services[id].versions
    const version = preferVersion || possible[0]
    const prefix = '/api/v' + version
    const reply = await request(id, port, prefix + path, { headers }, [404])
    if (reply.status !== 404) return { prefix, data: reply.data }
    if (possible.length === 1 || version === possible[1]) throw new Error(services[id].name + ' did not expose that API endpoint.')
    const fallback = '/api/v' + possible[1]
    const result = await request(id, port, fallback + path, { headers })
    if ((await configFor(id)).port === port && await secretFor(id) === secret) versions.set(id, possible[1])
    return { prefix: fallback, data: result.data }
  }

  async function lookup({ id, term } = {}) {
    if (!Object.hasOwn(services, id) || !services[id].item) throw new Error('This service does not support title lookup.')
    const query = text(term, 121)
    if (query.length < 2 || query.length > 120) throw new Error('Enter a title from 2 to 120 characters.')
    const { port } = await configFor(id)
    const secret = await secretFor(id)
    if (!secret) throw new Error('Add an API key for ' + services[id].name + '.')
    const item = services[id].item
    const { prefix, data } = await arrGet(id, port, secret, '/' + item + '/lookup?term=' + encodeURIComponent(query))
    if (!Array.isArray(data)) throw new Error(services[id].name + ' did not return search results.')
    const fetchList = (path) => request(id, port, prefix + path, { headers: { 'X-Api-Key': secret } })
      .then(({ data }) => Array.isArray(data) ? data : [])
    const [quality, roots, metadata] = await Promise.all([
      fetchList('/qualityprofile'), fetchList('/rootfolder'), item === 'artist' ? fetchList('/metadataprofile') : [],
    ])
    const profileList = (list) => list.filter(({ id }) => Number.isInteger(id)).map(({ id, name }) => ({ id, name: text(name, 100) }))
    const profiles = profileList(quality)
    const folders = roots.filter(({ path }) => typeof path === 'string' && path.length <= 4096)
      .map(({ path }) => ({ path }))
    const metadataProfiles = profileList(metadata)
    if ((await configFor(id)).port !== port || await secretFor(id) !== secret) throw new Error('Service settings changed. Search again.')
    const items = data.filter((entry) => entry && !entry.id && (
      (item === 'movie' && entry.tmdbId) || (item === 'series' && entry.tvdbId) || (item === 'artist' && entry.foreignArtistId)
    )).slice(0, 12).map((entry) => {
      const key = randomUUID()
      if (candidates.size >= 96) candidates.delete(candidates.keys().next().value)
      candidates.set(key, {
        id, prefix, port, item, entry, profiles, folders, metadataProfiles, expiry: Date.now() + 300000,
      })
      return { key, title: text(entry.title || entry.artistName) || 'Untitled result', year: number(entry.year) }
    })
    return { items, profiles, folders, metadataProfiles }
  }

  async function add({ id, key, profileId, rootFolderPath, metadataProfileId } = {}) {
    const result = candidates.get(key)
    if (!result || result.id !== id || result.expiry < Date.now()) throw new Error('Search again before adding a title.')
    const secret = await secretFor(id)
    if (!secret) throw new Error('Enter the service API key.')
    if (result.pending) throw new Error('This title is already being added.')
    if (!result.profiles.some(({ id }) => id === profileId) || !result.folders.some(({ path }) => path === rootFolderPath)) {
      throw new Error('Select a quality profile and root folder.')
    }
    const { port, prefix, item, entry } = result
    const resource = { ...entry, id: 0, rootFolderPath, path: '', qualityProfileId: profileId, monitored: true }
    if (item === 'artist') {
      const selected = metadataProfileId ?? result.metadataProfiles[0]?.id
      if (!result.metadataProfiles.some(({ id }) => id === selected)) throw new Error('Select a Lidarr metadata profile.')
      resource.metadataProfileId = selected
      resource.addOptions = { searchForMissingAlbums: false }
    } else if (item === 'series') {
      resource.seasonFolder = true
      resource.addOptions = { searchForMissingEpisodes: false }
    } else resource.addOptions = { searchForMovie: false }
    result.pending = true
    try {
      await request(id, port, prefix + '/' + item, {
        method: 'POST',
        headers: { 'X-Api-Key': secret, 'Content-Type': 'application/json' },
        body: JSON.stringify(resource),
      })
      candidates.delete(key)
      cached.delete(id)
      return { added: true }
    } finally {
      result.pending = false
    }
  }

  async function loadJellyfin(port, secret) {
    if (!/^[a-z0-9]+$/i.test(secret)) throw new Error('Enter a valid Jellyfin API key.')
    const options = { headers: { Authorization: `MediaBrowser Client="Afterglow", Device="Afterglow Overlay", DeviceId="afterglow-overlay", Version="1.4.0", Token="${secret}"` } }
    const latestQuery = new URLSearchParams({
      includeItemTypes: 'Movie,Series,MusicAlbum',
      recursive: 'true',
      sortBy: 'DateCreated',
      sortOrder: 'Descending',
      limit: String(MAX_JELLYFIN_LIBRARY_ART),
      fields: 'ProductionYear,DateCreated,ImageTags,BackdropImageTags,PrimaryImageAspectRatio,ParentPrimaryImageItemId,ParentPrimaryImageTag,SeriesPrimaryImageTag,SeriesId',
    })
    const [counts, sessions, latest] = await Promise.all([
      request('jellyfin', port, '/Items/Counts', options),
      request('jellyfin', port, '/Sessions', options),
      request('jellyfin', port, '/Items?' + latestQuery, options, [], 2500).catch(() => null),
    ])
    if (!Array.isArray(sessions.data)) throw new Error('Jellyfin did not return playback sessions.')
    const libraryItems = Array.isArray(latest?.data?.Items) ? latest.data.Items.slice(0, MAX_JELLYFIN_LIBRARY_ART) : []
    const { address } = await configFor('jellyfin')
    const library = await jellyfinLibraryItems(port, address, secret, libraryItems)
    return {
      movies: number(counts.data?.MovieCount),
      series: number(counts.data?.SeriesCount),
      episodes: number(counts.data?.EpisodeCount),
      library,
      libraryUnavailable: latest === null,
      streams: sessions.data.filter((session) => session?.NowPlayingItem?.Name).map((session) => ({
        title: [text(session.NowPlayingItem.SeriesName), text(session.NowPlayingItem.Name)].filter(Boolean).join(' · '),
        device: text(session.DeviceName || session.Client),
        paused: Boolean(session.PlayState?.IsPaused),
      })),
    }
  }

  function jellyfinItemId(value) {
    // Jellyfin can serialize the same GUID with or without UUID separators.
    return typeof value === 'string' && /^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(value)
  }

  function jellyfinAuth(secret) {
    return { Authorization: `MediaBrowser Client="Afterglow", Device="Afterglow Overlay", DeviceId="afterglow-overlay", Version="1.4.0", Token="${secret}"` }
  }

  async function loadJellyfinComics() {
    const secret = await secretFor('jellyfin')
    if (!secret) throw new Error('Connect the Jellyfin widget before browsing comics.')
    const { port, address } = await configFor('jellyfin')
    const query = new URLSearchParams({
      includeItemTypes: 'Book', recursive: 'true', sortBy: 'DateCreated', sortOrder: 'Descending',
      limit: String(MAX_JELLYFIN_COMIC_BOOKS),
      fields: 'ProductionYear,DateCreated,ImageTags,BackdropImageTags,SeriesName,IndexNumber,MediaSources',
    })
    const { data } = await request('jellyfin', port, '/Items?' + query, { headers: jellyfinAuth(secret) }, [], 6500)
    const sourceItems = Array.isArray(data?.Items) ? data.Items.slice(0, MAX_JELLYFIN_COMIC_BOOKS) : []
    const books = sourceItems.map((item) => {
      if (!jellyfinItemId(item?.Id)) return null
      const mediaSource = Array.isArray(item.MediaSources) ? item.MediaSources.find((source) => source && typeof source === 'object') : null
      return {
        id: item.Id,
        title: text(item.Name, 180),
        series: text(item.SeriesName, 120),
        issue: text(item.IndexNumber, 32),
        year: number(item.ProductionYear),
        format: text(mediaSource?.Container || item.Container, 12).toLowerCase(),
        ImageTags: item.ImageTags && typeof item.ImageTags === 'object' ? item.ImageTags : {},
        BackdropImageTags: Array.isArray(item.BackdropImageTags) ? item.BackdropImageTags : [],
      }
    }).filter((item) => item && item.title)
    let next = 0
    const worker = async () => {
      while (next < books.length) {
        const index = next++
        const item = books[index]
        const art = await jellyfinArtworkWithStatus(port, address, secret, {
          Id: item.id, ImageTags: item.ImageTags, BackdropImageTags: item.BackdropImageTags,
        }).catch(() => ({ artwork: null, artworkStatus: 'Jellyfin artwork request failed.' }))
        if (art.artwork) item.artwork = art.artwork
        item.artworkStatus = art.artworkStatus
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, books.length) }, worker))
    return {
      books: books.map(({ ImageTags, BackdropImageTags, ...book }) => book),
      totalCount: number(data?.TotalRecordCount) ?? books.length,
      limited: number(data?.TotalRecordCount) > MAX_JELLYFIN_COMIC_BOOKS,
    }
  }

  async function readBoundedComicArchive(response) {
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error('Jellyfin denied access to this comic.')
      if (response.status === 404) throw new Error('Jellyfin no longer has this comic file.')
      throw new Error(`Jellyfin returned HTTP ${response.status} while loading the comic.`)
    }
    const declaredSize = Number(response.headers.get('content-length'))
    if (Number.isFinite(declaredSize) && declaredSize > MAX_COMIC_ARCHIVE_BYTES) {
      throw new Error('This comic exceeds the 128 MiB in-widget reader limit.')
    }
    const reader = response.body?.getReader?.()
    let archive
    if (reader) {
      const chunks = []
      let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > MAX_COMIC_ARCHIVE_BYTES) {
          await reader.cancel().catch(() => {})
          throw new Error('This comic exceeds the 128 MiB in-widget reader limit.')
        }
        chunks.push(Buffer.from(value))
      }
      archive = Buffer.concat(chunks, size)
    } else {
      archive = Buffer.from(await response.arrayBuffer())
    }
    if (!archive.length || archive.length > MAX_COMIC_ARCHIVE_BYTES) throw new Error('Comic archive is empty or too large.')
    return archive
  }

  async function comicArchive(itemId) {
    if (!jellyfinItemId(itemId)) throw new Error('Choose a valid Jellyfin comic.')
    const { port, address } = await configFor('jellyfin')
    const secret = await secretFor('jellyfin')
    if (!secret) throw new Error('Connect the Jellyfin widget before opening comics.')
    const key = `${address}:${port}:${itemId}`
    const cachedArchive = comicArchiveCache.get(key)
    if (cachedArchive?.expires > Date.now()) return cachedArchive
    if (cachedArchive) comicArchiveCache.delete(key)
    return sharedPending(comicArchivePending, key, async () => {
      const current = comicArchiveCache.get(key)
      if (current?.expires > Date.now()) return current
      let response
      try {
        response = await fetch(`http://${address}:${port}/Items/${encodeURIComponent(itemId)}/Download`, {
          headers: { ...jellyfinAuth(secret), accept: 'application/zip,application/octet-stream,*/*' },
          redirect: 'error', signal: AbortSignal.timeout(45000),
        })
      } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('The comic download timed out.')
        throw new Error(`Jellyfin did not respond at ${address}:${port}.`)
      }
      const archive = await readBoundedComicArchive(response)
      const pages = inspectComicArchive(archive)
      const entry = { archive, pages, expires: Date.now() + 5 * 60 * 1000 }
      comicArchiveCache.clear()
      comicArchiveCache.set(key, entry)
      return entry
    })
  }

  async function jellyfinComicPage(itemId, pageIndex) {
    const entry = await comicArchive(itemId)
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= Math.min(entry.pages.length, MAX_JELLYFIN_COMIC_PAGE)) {
      throw new Error('Choose a page in this comic.')
    }
    const page = extractComicPage(entry.archive, pageIndex)
    return {
      itemId,
      page: pageIndex,
      pageCount: entry.pages.length,
      pageName: page.name.split('/').pop(),
      dataUrl: `data:${page.type};base64,${page.bytes.toString('base64')}`,
    }
  }

  const playableExtensions = new Set([
    '.mkv', '.mp4', '.m4v', '.mov', '.avi', '.wmv', '.webm', '.mpg', '.mpeg', '.ts', '.m2ts',
    '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav',
  ])

  async function jellyfinMediaPath(itemId) {
    if (!jellyfinItemId(itemId)) throw new Error('Choose a valid Jellyfin media item.')
    const secret = await secretFor('jellyfin')
    if (!secret) throw new Error('Connect the Jellyfin widget before playing media.')
    const { port } = await configFor('jellyfin')
    const { data } = await request('jellyfin', port, `/Items/${encodeURIComponent(itemId)}?Fields=Path`, {
      headers: jellyfinAuth(secret),
    }, [], 6500)
    if (!['Movie', 'Episode', 'Audio'].includes(data?.Type)) throw new Error('This Jellyfin item is a library entry, not a playable file.')
    const file = typeof data?.Path === 'string' ? data.Path : ''
    const localWindowsPath = /^[a-z]:\\/i.test(file) || /^\\\\[^\\]+\\[^\\]+/.test(file)
    if (!file || file.includes('\0') || !localWindowsPath || !winPath.isAbsolute(file) || !playableExtensions.has(winPath.extname(file).toLowerCase())) {
      throw new Error('Jellyfin returned a file path that Windows cannot open as media.')
    }
    let details
    let timeout
    try {
      details = await Promise.race([
        Promise.resolve().then(() => stat(file)),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('The file location check timed out.')), 5000) }),
      ])
    } catch {
      throw new Error('The Jellyfin file path is not accessible from this PC. If the media is on a server share, mount that share in Windows first.')
    } finally {
      clearTimeout(timeout)
    }
    if (!details?.isFile?.()) throw new Error('Jellyfin did not return an accessible media file.')
    return file
  }

  async function loadImmich(port, secret) {
    const { data } = await request('immich', port, '/api/server/statistics', { headers: { 'x-api-key': secret } })
    const stats = { photos: number(data?.photos), videos: number(data?.videos), usageBytes: number(data?.usage) }
    if (Object.values(stats).every((value) => value === null)) throw new Error('Immich did not return server statistics.')
    return stats
  }

  async function addImmichFile(filename, bytes, info) {
    const ext = typeof filename === 'string' ? filename.split('.').pop().toLowerCase() : ''
    if (!Object.hasOwn(immichTypes, ext) || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_IMMICH_BYTES) {
      throw new Error('Choose a supported photo or video up to 32 MiB.')
    }
    const { port } = await configFor('immich')
    const secret = await secretFor('immich')
    if (!secret) throw new Error('Add an Immich API key with asset.upload permission.')
    const body = new FormData()
    const modified = info.mtime
    const created = info.birthtimeMs > 0 ? info.birthtime : modified
    body.set('assetData', new Blob([bytes], { type: immichTypes[ext] }), filename)
    body.set('fileCreatedAt', created.toISOString())
    body.set('fileModifiedAt', modified.toISOString())
    body.set('deviceId', 'Afterglow')
    body.set('deviceAssetId', randomUUID())
    body.set('isFavorite', 'false')
    const { status, data } = await request('immich', port, '/api/assets', {
      method: 'POST',
      headers: { 'x-api-key': secret },
      body,
    }, [], 45000)
    if (status === 200 && (data?.duplicate === true || data?.status === 'duplicate')) {
      return { added: false, duplicate: true }
    }
    if (!data?.id || (status !== 201 && data?.duplicate !== false && data?.status !== 'created')) {
      throw new Error('Immich did not confirm the upload.')
    }
    cached.delete('immich')
    return { added: true }
  }

  async function withPiSession(port, secret, send) {
    const generation = piGeneration
    let result = await send(piSession)
    if (result.status === 401 || result.status === 403) {
      if (!secret) throw new Error('Enter your Pi-hole application password.')
      const { data } = await request('pihole', port, '/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: secret }),
      })
      const sid = data?.session?.sid
      if (!data?.session?.valid || typeof sid !== 'string' || !sid || /[\r\n\0]/.test(sid)) {
        throw new Error('Pi-hole could not start a session. Check the application password.')
      }
      if (piGeneration === generation) piSession = sid
      result = await send(sid)
      if (result.status === 401 || result.status === 403) throw new Error('Pi-hole rejected the new session.')
    }
    return result
  }

  async function addPiHoleDomain({ type, domain } = {}) {
    if (type !== 'allow' && type !== 'deny') throw new Error('Choose Allow or Block.')
    const input = typeof domain === 'string' ? domain.trim() : ''
    const ascii = input.length <= 253 && !/[\s*\/\\:@?#%]/.test(input)
      ? domainToASCII(input.replace(/\.$/, '')).toLowerCase() : ''
    const labels = ascii.split('.')
    if (ascii.length > 253 || labels.length < 2 || isIP(ascii) ||
        !labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
      throw new Error('Enter one domain such as example.com.')
    }
    const { port } = await configFor('pihole')
    const secret = await secretFor('pihole')
    const result = await withPiSession(port, secret, (sid) =>
      request('pihole', port, '/api/domains/' + type + '/exact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(sid ? { 'X-FTL-SID': sid } : {}) },
        body: JSON.stringify({ domain: ascii }),
      }, [400, 401, 403, 404]),
    )
    if (result.status === 404) throw new Error('Adding domains here requires Pi-hole v6.')
    if (result.status !== 201 || result.data?.processed?.errors?.length) {
      throw new Error('Pi-hole did not add the domain. It may already be on that list.')
    }
    cached.delete('pihole')
    return { added: true }
  }

  async function loadPiHole(port, secret) {
    const result = await withPiSession(port, secret, (sid) => request('pihole', port, '/api/stats/summary', {
      headers: sid ? { 'X-FTL-SID': sid } : {},
    }, [401, 403, 404]))
    if (result.status === 404) {
      const suffix = secret ? '&auth=' + encodeURIComponent(secret) : ''
      const { data } = await request('pihole', port, '/admin/api.php?summaryRaw' + suffix)
      const queries = number(data?.dns_queries_today)
      if (queries === null) throw new Error('Pi-hole v5 statistics are unavailable. Check the API token.')
      return {
        version: 5, queries, blocked: number(data.ads_blocked_today), percent: number(data.ads_percentage_today),
        clients: number(data.unique_clients), domains: number(data.domains_being_blocked),
      }
    }
    const { data } = result
    const queries = number(data?.queries?.total)
    if (queries === null) throw new Error('Pi-hole did not return DNS statistics.')
    return {
      version: 6, queries, blocked: number(data.queries.blocked), percent: number(data.queries.percent_blocked),
      clients: number(data.clients?.active), domains: number(data.gravity?.domains_being_blocked),
    }
  }

  async function loadNetwork() {
    let interfaces = []
    try {
      interfaces = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
        (addresses || []).filter((item) => !item.internal).map(({ address, family, mac, netmask }) => ({
          name, address, family, mac, netmask,
        })),
      )
    } catch {
      // Some environments restrict local interface enumeration.
    }
    const [devices, observed] = await Promise.all([
      Promise.all(storedDevices().map(async (device) => ({
        ...device, reachable: await Promise.resolve().then(() => probe(device)).catch(() => false),
      }))),
      Promise.resolve().then(neighbors).catch(() => []),
    ])
    const latencies = await Promise.resolve().then(() => probeLatency([
      ...observed.map(({ address }) => address), ...devices.map(({ address }) => address),
    ])).catch(() => new Map())
    return {
      hostname: hostname(), interfaces,
      devices: devices.map((device) => ({ ...device, latencyMs: latencies.get(device.address) ?? null })),
      neighbors: observed.map((device) => ({ ...device, latencyMs: latencies.get(device.address) ?? null })),
    }
  }

  function has(id) {
    return id === 'network' || id === 'comics' || Object.hasOwn(services, id)
  }

  const loadFailures = new Map()

  function load(id, { refresh = false, range } = {}) {
    const cacheKey = services[id]?.item && range?.start && range?.end ? `${id}:${range.start}:${range.end}` : id
    const prior = cached.get(cacheKey)
    if (prior?.pending || (!refresh && prior?.expires > Date.now())) return prior.promise
    const loadCurrent = async () => {
      if (id === 'network') return loadNetwork()
      if (!has(id)) throw new Error('Unknown local service.')
      if (id === 'comics') return loadJellyfinComics()
      const { port, username } = await configFor(id)
      const secret = await secretFor(id)
      if (id === 'pihole') return loadPiHole(port, secret)
      if (id === 'nzbget') return loadNzbGet(port, secret, username)
      if (!secret) throw new Error('Add an API key for ' + services[id].name + '.')
      if (id === 'jellyfin') return loadJellyfin(port, secret)
      return id === 'immich' ? loadImmich(port, secret) : loadArr(id, port, secret, range)
    }
    const entry = { pending: true }
    const promise = loadCurrent().then(result => {
      if (cached.get(cacheKey) === entry) {
        loadFailures.delete(id)
        entry.pending = false
        entry.expires = Date.now() + (id === 'network' ? 30000 : 8000)
      }
      return result
    }).catch((error) => {
      if (cached.get(cacheKey) === entry) {
        const failures = (loadFailures.get(id) || 0) + 1
        loadFailures.set(id, failures)
        entry.pending = false
        entry.expires = Date.now() + Math.min(120000, 30000 * 2 ** Math.min(failures - 1, 2))
      }
      throw error
    })
    entry.promise = promise
    cached.set(cacheKey, entry)
    return promise
  }

  async function webUrl(id) {
    if (!Object.hasOwn(services, id)) throw new Error('Unknown local service.')
    const { address, port } = await configFor(id)
    return 'http://' + address + ':' + port + (id === 'pihole' ? '/admin/' : '/')
  }

  return {
    config, setConfig, setDevices, has, load, calendarEvents, webUrl, lookup, add, addNzbFile,
    addPiHoleDomain, addImmichFile, jellyfinComicPage, jellyfinMediaPath, jellyfinMusicTrack, jellyfinThemeArtwork,
  }
}

module.exports = { createLocalServices, MAX_NZB_BYTES, MAX_IMMICH_BYTES, immichTypes }
