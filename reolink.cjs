'use strict'

const { randomUUID } = require('node:crypto')

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const DEFAULT_INTERVAL = 2
const MIN_INTERVAL = 1
const MAX_CAMERAS = 24

function privateAddress(value) {
  if (typeof value !== 'string') return false
  const host = value.trim().toLowerCase().replace(/^\[|\]$/g, '')
  const parts = host.split('.')
  if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) &&
    Number(part) <= 255 && String(Number(part)) === part)) {
    const [a, b] = parts.map(Number)
    return a === 10 || a === 127 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31 || a === 169 && b === 254
  }
  return false
}

function sanitizeRecord(record = {}) {
  const id = typeof record.id === 'string' && /^[a-f0-9-]{16,64}$/i.test(record.id) ? record.id : randomUUID()
  const channel = Number.isInteger(record.channel) ? Math.max(0, Math.min(15, record.channel)) : 0
  const intervalSeconds = Number.isInteger(record.intervalSeconds) ? Math.max(MIN_INTERVAL, Math.min(30, record.intervalSeconds)) : DEFAULT_INTERVAL
  return {
    id,
    name: typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 64) : 'Reolink camera',
    host: privateAddress(record.host) ? record.host.trim().replace(/^\[|\]$/g, '').toLowerCase() : '',
    port: Number.isInteger(record.port) && record.port >= 1 && record.port <= 65535 ? record.port : 80,
    protocol: record.protocol === 'https' ? 'https' : 'http',
    username: typeof record.username === 'string' ? record.username.trim().slice(0, 120) : '',
    channel,
    intervalSeconds,
    model: typeof record.model === 'string' ? record.model.trim().slice(0, 80) : '',
    protectedSecret: typeof record.protectedSecret === 'string' ? record.protectedSecret : '',
  }
}

async function readImageBody(response) {
  const declared = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) throw new Error('The camera image was larger than 3 MiB.')
  if (!response.body?.getReader) {
    const bytes = Buffer.from(await response.arrayBuffer())
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error('The camera image was empty or larger than 3 MiB.')
    return bytes
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel()
        throw new Error('The camera image was larger than 3 MiB.')
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock?.()
  }
  if (!total) throw new Error('The camera returned an empty image.')
  return Buffer.concat(chunks, total)
}

function createReolink({ safeStorage, fetch, readConfig = () => ({}), writeConfig = () => {}, timeout = (ms) => AbortSignal.timeout(ms) } = {}) {
  const decryptedSecrets = new Map()
  const lastSnapshotAt = new Map()
  const pendingSnapshots = new Map()

  async function encryptionAvailable() {
    try {
      return Boolean(await safeStorage?.isAsyncEncryptionAvailable?.()) &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend?.() !== 'basic_text')
    }
    catch { return false }
  }

  function records() {
    const value = readConfig()
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  }

  function recordFor(id) {
    const source = records()[id]
    if (!source || typeof source !== 'object') throw new Error('Choose a configured Reolink camera.')
    const record = sanitizeRecord({ ...source, id })
    if (!record.host) throw new Error('This camera address is invalid. Re-enter its private IPv4 address.')
    return record
  }

  async function secretFor(record) {
    if (decryptedSecrets.has(record.id)) return decryptedSecrets.get(record.id)
    if (!record.protectedSecret || !await encryptionAvailable()) throw new Error('Camera password is unavailable. Re-enter it in camera settings.')
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(record.protectedSecret, 'base64'))
      const secret = typeof decrypted === 'string' ? decrypted : decrypted?.result
      if (typeof secret !== 'string' || !secret) throw new Error('Camera password is unavailable.')
      decryptedSecrets.set(record.id, secret)
      return secret
    } catch {
      throw new Error('Camera password could not be decrypted. Re-enter it in camera settings.')
    }
  }

  function publicRecord(record) {
    return { id: record.id, name: record.name, model: record.model || 'Model not specified',
      channel: record.channel, intervalSeconds: record.intervalSeconds,
      configured: Boolean(record.protectedSecret),
      persistent: Boolean(record.protectedSecret) }
  }

  async function list() {
    return Object.entries(records()).map(([id, value]) => publicRecord(sanitizeRecord({ ...value, id })))
  }

  async function save(input = {}) {
    if (!input || typeof input !== 'object') throw new Error('Enter camera settings.')
    const host = typeof input.host === 'string' ? input.host.trim() : ''
    if (!privateAddress(host)) throw new Error('Use a canonical private IPv4 address in your LAN.')
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    if (!name || name.length > 64) throw new Error('Enter a camera name up to 64 characters.')
    const username = typeof input.username === 'string' ? input.username.trim() : ''
    const password = typeof input.password === 'string' ? input.password : ''
    if (!username || username.length > 120 || /[\r\n\0]/.test(username)) throw new Error('Enter a valid camera username.')
    if (password.length > 512 || /[\r\n\0]/.test(password)) throw new Error('Enter a valid camera password.')
    const existingId = typeof input.id === 'string' && records()[input.id] ? input.id : ''
    if (!existingId && Object.keys(records()).length >= MAX_CAMERAS) throw new Error('Remove a camera before adding another.')
    const id = existingId || randomUUID()
    const prior = existingId ? sanitizeRecord({ ...records()[id], id }) : {}
    const port = Number(input.port ?? 80)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Enter a port from 1 to 65535.')
    const channel = Number(input.channel ?? 0)
    if (!Number.isInteger(channel) || channel < 0 || channel > 15) throw new Error('Channel must be from 0 to 15.')
    const intervalSeconds = Number(input.intervalSeconds ?? DEFAULT_INTERVAL)
    if (!Number.isInteger(intervalSeconds) || intervalSeconds < MIN_INTERVAL || intervalSeconds > 30) throw new Error('Snapshot interval must be between 1 and 30 seconds.')
    if (!password && !prior.protectedSecret) throw new Error('Enter the camera password.')
    const next = sanitizeRecord({ ...prior, id, name, host, port, protocol: input.protocol, username,
      channel, intervalSeconds, model: typeof input.model === 'string' ? input.model : prior.model })
    if (password) {
      if (!await encryptionAvailable()) throw new Error('Secure credential storage is unavailable. Enable Windows secure storage to save a camera password.')
      try { next.protectedSecret = (await safeStorage.encryptStringAsync(password)).toString('base64') }
      catch { throw new Error('Windows secure storage could not encrypt the camera password.') }
      decryptedSecrets.delete(id)
    }
    const nextRecords = { ...records(), [id]: next }
    writeConfig(nextRecords)
    return publicRecord(next)
  }

  async function remove(id) {
    if (typeof id !== 'string' || !records()[id]) return { removed: false }
    const next = { ...records() }
    delete next[id]
    writeConfig(next)
    decryptedSecrets.delete(id); lastSnapshotAt.delete(id); pendingSnapshots.delete(id)
    return { removed: true }
  }

  async function setPassword({ id, password } = {}) {
    const current = records()[id]
    if (typeof id !== 'string' || !current) throw new Error('Choose a configured Reolink camera.')
    if (typeof password !== 'string' || !password || password.length > 512 || /[\r\n\0]/.test(password)) {
      throw new Error('Enter a valid camera password.')
    }
    if (!await encryptionAvailable()) throw new Error('Secure credential storage is unavailable.')
    let protectedSecret
    try { protectedSecret = (await safeStorage.encryptStringAsync(password)).toString('base64') }
    catch { throw new Error('Windows secure storage could not encrypt the camera password.') }
    const next = { ...records(), [id]: { ...current, protectedSecret } }
    writeConfig(next)
    decryptedSecrets.set(id, password)
    return publicRecord(sanitizeRecord({ ...next[id], id }))
  }

  async function snapshot(id) {
    if (pendingSnapshots.has(id)) return pendingSnapshots.get(id)
    const record = recordFor(id)
    const last = lastSnapshotAt.get(id) || 0
    if (Date.now() - last < 850) throw new Error('Please wait a moment before refreshing this camera again.')
    const work = (async () => {
      lastSnapshotAt.set(id, Date.now())
      const password = await secretFor(record)
      if (typeof fetch !== 'function') throw new Error('Local camera networking is unavailable.')
      const host = record.host.includes(':') ? `[${record.host}]` : record.host
      const url = new URL(`${record.protocol}://${host}:${record.port}/cgi-bin/api.cgi`)
      url.search = new URLSearchParams({ cmd: 'Snap', channel: String(record.channel), rs: randomUUID().replaceAll('-', '').slice(0, 24),
        user: record.username, password }).toString()
      let response
      try { response = await fetch(url, { method: 'GET', redirect: 'manual', signal: timeout(9000), headers: { Accept: 'image/jpeg' } }) }
      catch { throw new Error('Could not reach the camera. Check its local address, port, and HTTP/HTTPS setting.') }
      if (response.status === 401 || response.status === 403) throw new Error('The camera rejected its username or password, or snapshot access is disabled.')
      if (!response.ok || response.status >= 300) throw new Error(`Camera returned HTTP ${response.status}. Check CGI/API access and port settings.`)
      const contentType = response.headers?.get?.('content-type')?.split(';')[0].trim().toLowerCase() || ''
      if (!['image/jpeg', 'image/jpg', 'image/png'].includes(contentType)) throw new Error('This Reolink model did not return a JPEG snapshot. Check that CGI/API access is enabled.')
      const bytes = await readImageBody(response)
      const mime = contentType === 'image/png' ? 'image/png' : 'image/jpeg'
      return { id: record.id, image: `data:${mime};base64,${bytes.toString('base64')}`, capturedAt: new Date().toISOString() }
    })().finally(() => pendingSnapshots.delete(id))
    pendingSnapshots.set(id, work)
    return work
  }

  return { list, save, setPassword, remove, snapshot }
}

module.exports = { createReolink, privateAddress, sanitizeRecord, readImageBody, MAX_IMAGE_BYTES, DEFAULT_INTERVAL, MIN_INTERVAL }
