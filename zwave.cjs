'use strict'

const { isIPv4 } = require('node:net')

const binary = 37
const multilevel = 38
const maxSchema = 48
const localAddress = (host) => host === 'localhost' || host === '[::1]' || (isIPv4(host) &&
  /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host))

function normalizeUrl(input) {
  if (input === '') return ''
  if (typeof input !== 'string' || input.length > 300) throw new Error('Enter a local Z-Wave WebSocket URL.')
  let url
  try { url = new URL(input.trim()) } catch {}
  if (!url || !['ws:', 'wss:'].includes(url.protocol) || !localAddress(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Use ws:// or wss:// with a private IP address or localhost.')
  }
  return url.href
}

const shortText = (value) => typeof value === 'string' ? value.trim().slice(0, 100) : ''
const healthyNodeId = (id) => Number.isInteger(id) && id > 0 && id <= 4000
const endpointOf = (value) => value.endpoint ?? 0

function controlsFor(node) {
  const values = Array.isArray(node.values) ? node.values : []
  return values.filter((value) =>
    [binary, multilevel].includes(value?.commandClass) &&
    Number.isInteger(endpointOf(value)) && endpointOf(value) >= 0 && endpointOf(value) <= 127 &&
    value.property === 'targetValue' && value.propertyKey === undefined &&
    value.metadata?.writeable !== false
  ).slice(0, 12).map((target) => {
    const endpoint = endpointOf(target)
    const current = values.find((value) => value?.commandClass === target.commandClass && endpointOf(value) === endpoint &&
      value.property === 'currentValue')
    const raw = current?.value
    const level = target.commandClass === multilevel
    return {
      kind: level ? 'level' : 'power', endpoint,
      value: level ? Number.isInteger(raw) && raw >= 0 && raw <= 99 ? raw : null
        : typeof raw === 'boolean' ? raw : null,
    }
  })
}

function serializeNodes(nodes, ownNodeId) {
  if (!Array.isArray(nodes)) throw new Error('The Z-Wave server did not send a valid device list.')
  return nodes.filter((node) => healthyNodeId(node?.nodeId) && node.nodeId !== ownNodeId && !node.isControllerNode).slice(0, 256).map((node) => ({
    id: node.nodeId,
    name: shortText(node.name) || shortText(node.label) || 'Node ' + node.nodeId,
    location: shortText(node.location),
    ready: node.ready !== false,
    controls: controlsFor(node),
    readings: (Array.isArray(node.values) ? node.values : []).filter((value) =>
      [49, 50, 128].includes(value?.commandClass) && ['string', 'boolean', 'number'].includes(typeof value.value) &&
      (typeof value.value !== 'number' || Number.isFinite(value.value))
    ).slice(0, 9).map((value) => ({
      label: shortText(value.metadata?.label) || shortText(value.propertyName) || 'Sensor',
      value: typeof value.value === 'string' ? shortText(value.value) : value.value,
      unit: shortText(value.metadata?.unit),
    })),
  }))
}

function createZwave({ readConfig, writeConfig, Socket = globalThis.WebSocket }) {
  const config = () => ({ url: normalizeUrl(readConfig()?.url || '') })
  let cached
  let queued = Promise.resolve()
  function setConfig({ url } = {}) {
    const value = normalizeUrl(url)
    writeConfig({ url: value })
    cached = undefined
    return { url: value }
  }

  function request(url, action) {
    if (!url) throw new Error('Connect your Z-Wave JS server in Settings > Connections.')
    if (typeof Socket !== 'function') throw new Error('WebSocket support is unavailable.')
    return new Promise((resolve, reject) => {
      const ws = new Socket(url)
      let stage = 0
      let completed = false
      const timeout = setTimeout(() => finish(new Error('The Z-Wave server did not respond.')), 9000)
      function finish(error, payload) {
        if (completed) return
        completed = true
        clearTimeout(timeout)
        try { ws.close() } catch {}
        if (error) reject(error)
        else resolve(payload)
      }
      function send(messageId, command, extra) {
        ws.send(JSON.stringify({ messageId, command, ...extra }))
      }
      ws.addEventListener('error', () => finish(new Error('Could not connect to the Z-Wave JS server.')))
      ws.addEventListener('close', (event) => finish(new Error(event.code === 1013
        ? 'The Z-Wave controller is still starting.' : 'The Z-Wave server disconnected.')))
      ws.addEventListener('message', (event) => {
        if (completed || typeof event.data !== 'string') return
        try {
          if (event.data.length > 8_000_000) throw new Error('The Z-Wave response exceeded its size limit.')
          const data = JSON.parse(event.data)
          if (stage === 0 && data.type === 'version') {
            if (!Number.isInteger(data.minSchemaVersion) || !Number.isInteger(data.maxSchemaVersion) ||
                data.minSchemaVersion > maxSchema || data.maxSchemaVersion < 0) {
              throw new Error('The Z-Wave server schema is incompatible.')
            }
            stage = 1
            send('afterglow-init', 'initialize', { schemaVersion: Math.min(maxSchema, data.maxSchemaVersion) })
          } else if (data.type === 'result' && stage === 1 && data.messageId === 'afterglow-init') {
            if (!data.success) throw new Error('The Z-Wave server rejected initialization.')
            stage = 2
            send('afterglow-list', 'start_listening')
          } else if (data.type === 'result' && stage === 2 && data.messageId === 'afterglow-list') {
            if (!data.success) throw new Error('The Z-Wave server rejected device discovery.')
            const state = data.result?.state
            const nodes = serializeNodes(state?.nodes, state?.controller?.ownNodeId)
            if (!action) return finish(null, { nodes })
            const node = nodes.find((entry) => entry.id === action.id && entry.ready)
            if (!node?.controls.some(({ kind, endpoint }) => kind === action.kind && endpoint === action.endpoint)) {
              throw new Error('This Z-Wave control is no longer available.')
            }
            if (config().url !== url) throw new Error('The Z-Wave server address changed.')
            stage = 3
            send('afterglow-set', 'node.set_value', { nodeId: action.id, value: action.value,
              valueId: { commandClass: action.kind === 'level' ? multilevel : binary, endpoint: action.endpoint, property: 'targetValue' } })
          } else if (data.type === 'result' && stage === 3 && data.messageId === 'afterglow-set') {
            const status = data.result?.result?.status
            if (!data.success || (data.result?.success !== true && ![1, 254, 255].includes(status))) throw new Error('The Z-Wave server rejected this change.')
            finish(null, { queued: true })
          }
        } catch (error) { finish(error) }
      })
    })
  }

  function load() {
    const { url } = config()
    if (cached?.url === url && cached.expires > Date.now()) return cached.promise
    const promise = request(url).catch((error) => {
      if (cached?.promise === promise) cached = undefined
      throw error
    })
    cached = { url, expires: Date.now() + 4000, promise }
    return promise
  }
  function change({ id, endpoint, kind, value } = {}) {
    if (!healthyNodeId(id) || !Number.isInteger(endpoint) || endpoint < 0 || endpoint > 127 ||
        !['power', 'level'].includes(kind) ||
        (kind === 'power' ? typeof value !== 'boolean' : !Number.isInteger(value) || value < 0 || value > 99)) {
      throw new Error('Enter a valid Z-Wave switch or dimmer change.')
    }
    const { url } = config()
    const promise = queued.catch(() => {}).then(() => {
      if (config().url !== url) throw new Error('The Z-Wave server address changed.')
      return request(url, { id, endpoint, kind, value })
    }).finally(() => { cached = undefined })
    queued = promise
    return promise
  }
  return { config, setConfig, load, change }
}

module.exports = { createZwave, normalizeUrl, serializeNodes }
