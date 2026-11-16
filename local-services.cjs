'use strict'

const { createConnection, isIP, isIPv4 } = require('node:net')
const { hostname, networkInterfaces } = require('node:os')
const { randomUUID } = require('node:crypto')
const { domainToASCII } = require('node:url')

const MAX_NZB_BYTES = 8 * 1024 * 1024
const MAX_IMMICH_BYTES = 32 * 1024 * 1024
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

function createLocalServices({ safeStorage, fetch, readConfig, writeConfig, probe = probeDevice, neighbors = async () => [] }) {
  const sessionSecrets = new Map()
  const cached = new Map()
  const versions = new Map()
  const candidates = new Map()
  let piSession
  let piGeneration = 0
  const persistAvailable = () => {
    try {
      return safeStorage?.isEncryptionAvailable?.() &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend?.() !== 'basic_text')
    } catch {
      return false
    }
  }

  function stored(id) {
    const config = readConfig()?.[id]
    return config && typeof config === 'object' ? config : {}
  }

  function secretFor(id) {
    if (sessionSecrets.has(id)) return sessionSecrets.get(id)
    const { protectedSecret } = stored(id)
    if (typeof protectedSecret !== 'string' || !persistAvailable()) return undefined
    try {
      return safeStorage.decryptString(Buffer.from(protectedSecret, 'base64'))
    } catch {
      return undefined
    }
  }

  function configFor(id) {
    const service = services[id]
    const { port, username } = stored(id)
    const selectedPort = portValid(port) ? port : service.port
    const secret = secretFor(id)
    return {
      address: service.address,
      port: selectedPort,
      configured: Boolean(secret),
      persistent: Boolean(secret && !sessionSecrets.has(id)),
      ...(id === 'nzbget' ? { username: text(username, 120) } : {}),
    }
  }

  const config = () => Object.fromEntries(serviceIds.map((id) => [id, configFor(id)]))

  function setConfig({ id, port, secret, username } = {}) {
    if (!Object.hasOwn(services, id)) throw new Error('Unknown local service.')
    if (!portValid(port)) throw new Error('Enter a port from 1 to 65535.')
    const supplied = secret !== undefined
    if (supplied && (typeof secret !== 'string' || secret.length > 512 || /[\r\n\0]/.test(secret))) {
      throw new Error('Enter a valid credential.')
    }
    const next = { ...stored(id), port }
    if (id === 'nzbget' && username !== undefined) {
      if (typeof username !== 'string' || username.length > 120 || /[:\r\n\0]/.test(username)) {
        throw new Error('Enter a valid NZBGet username.')
      }
      next.username = username.trim()
    }
    if (supplied) delete next.protectedSecret
    if (secret && persistAvailable()) {
      try {
        next.protectedSecret = safeStorage.encryptString(secret).toString('base64')
      } catch {
        // Keep the credential in this process if the OS store is unavailable.
      }
    }
    writeConfig({ ...readConfig(), [id]: next })
    if (supplied) {
      sessionSecrets.delete(id)
      if (secret && !next.protectedSecret) sessionSecrets.set(id, secret)
    }
    cached.delete(id)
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
    let response
    try {
      response = await fetch('http://' + service.address + ':' + port + path, {
        ...options,
        headers: { accept: 'application/json', ...options?.headers },
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      })
    } catch {
      throw new Error(service.name + ' did not respond at ' + service.address + ':' + port + '.')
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

  async function loadArr(id, port, secret) {
    const headers = { 'X-Api-Key': secret }
    const service = services[id]
    const candidate = versions.get(id) || service.versions[0]
    let prefix = '/api/v' + candidate
    let result = await request(id, port, prefix + '/queue?page=1&pageSize=8', { headers }, [404])
    if (result.status === 404 && service.versions.length > 1 && candidate !== service.versions[1]) {
      prefix = '/api/v' + service.versions[1]
      result = await request(id, port, prefix + '/queue?page=1&pageSize=8', { headers })
      if (configFor(id).port === port && secretFor(id) === secret) versions.set(id, service.versions[1])
    }
    const queue = result.data?.records
    if (!Array.isArray(queue)) throw new Error(service.name + ' did not return a download queue. Check the port.')
    const [health, history] = await Promise.all([
      request(id, port, prefix + '/health', { headers }).then((reply) => reply.data, () => null),
      request(id, port, prefix + '/history?page=1&pageSize=12&sortKey=date&sortDirection=descending', { headers })
        .then((reply) => reply.data?.records, () => null),
    ])
    return {
      queued: number(result.data.totalRecords) ?? queue.length,
      queue: queue.slice(0, 8).map((entry) => {
        const size = number(entry.size)
        const left = number(entry.sizeleft)
        return {
          title: text(entry.title) || 'Untitled download',
          status: text(entry.status, 60) || text(entry.trackedDownloadStatus, 60) || 'Queued',
          percent: size && left !== null ? Math.round(Math.max(0, Math.min(100, (1 - left / size) * 100))) : null,
        }
      }),
      health: Array.isArray(health) ? health.slice(0, 8).map((entry) => ({
        message: text(entry.message, 350),
        severity: text(entry.type, 30),
      })).filter(({ message }) => message) : null,
      recent: Array.isArray(history) ? history.filter((entry) => /import|download|failed|grabbed/i.test(entry.eventType || ''))
        .slice(0, 5).map((entry) => ({
          title: text(entry.sourceTitle) || 'Untitled download',
          status: readableStatus(entry.eventType),
          date: text(entry.date, 64),
        })) : null,
    }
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
    return {
      queued: queue.length,
      queue: queue.slice(0, 8).map((entry) => {
        const size = number(entry.FileSizeMB)
        const left = number(entry.RemainingSizeMB)
        return {
          title: title(entry),
          status: readableStatus(entry.Status || 'Queued'),
          percent: size && left !== null ? Math.round(Math.max(0, Math.min(100, (1 - left / size) * 100))) : null,
        }
      }),
      recent: recent.slice(0, 5).map((entry) => {
        const seconds = number(entry.HistoryTime)
        return {
          title: title(entry),
          status: readableStatus(entry.Status),
          date: seconds && seconds < 8640000000000 ? new Date(seconds * 1000).toISOString() : '',
        }
      }),
      health: null,
    }
  }

  async function addNzbFile(filename, bytes) {
    if (typeof filename !== 'string' || !/^[^/\\\u0000-\u001f]{1,250}\.nzb$/i.test(filename) ||
        !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_NZB_BYTES) {
      throw new Error('Choose an NZB file up to 8 MiB.')
    }
    const { port, username } = configFor('nzbget')
    const secret = secretFor('nzbget')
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
    if (configFor(id).port === port && secretFor(id) === secret) versions.set(id, possible[1])
    return { prefix: fallback, data: result.data }
  }

  async function lookup({ id, term } = {}) {
    if (!Object.hasOwn(services, id) || !services[id].item) throw new Error('This service does not support title lookup.')
    const query = text(term, 121)
    if (query.length < 2 || query.length > 120) throw new Error('Enter a title from 2 to 120 characters.')
    const { port } = configFor(id)
    const secret = secretFor(id)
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
    if (configFor(id).port !== port || secretFor(id) !== secret) throw new Error('Service settings changed. Search again.')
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
    const secret = secretFor(id)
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
    const { port } = configFor('immich')
    const secret = secretFor('immich')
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
    const { port } = configFor('pihole')
    const result = await withPiSession(port, secretFor('pihole'), (sid) =>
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
    return { hostname: hostname(), interfaces, devices, neighbors: observed }
  }

  function has(id) {
    return id === 'network' || Object.hasOwn(services, id)
  }

  function load(id) {
    const prior = cached.get(id)
    if (prior?.expires > Date.now()) return prior.promise
    const loadCurrent = async () => {
      if (id === 'network') return loadNetwork()
      if (!has(id)) throw new Error('Unknown local service.')
      const { port, username } = configFor(id)
      const secret = secretFor(id)
      if (id === 'pihole') return loadPiHole(port, secret)
      if (id === 'nzbget') return loadNzbGet(port, secret, username)
      if (!secret) throw new Error('Add an API key for ' + services[id].name + '.')
      return id === 'immich' ? loadImmich(port, secret) : loadArr(id, port, secret)
    }
    const promise = loadCurrent().catch((error) => {
      if (cached.get(id)?.promise === promise) cached.delete(id)
      throw error
    })
    cached.set(id, { promise, expires: Date.now() + (id === 'network' ? 30000 : 8000) })
    return promise
  }

  function webUrl(id) {
    if (!Object.hasOwn(services, id)) throw new Error('Unknown local service.')
    const { address, port } = configFor(id)
    return 'http://' + address + ':' + port + (id === 'pihole' ? '/admin/' : '/')
  }

  return { config, setConfig, setDevices, has, load, webUrl, lookup, add, addNzbFile, addPiHoleDomain, addImmichFile }
}

module.exports = { createLocalServices, MAX_NZB_BYTES, MAX_IMMICH_BYTES, immichTypes }
