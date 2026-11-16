'use strict'

const { isIPv4 } = require('node:net')

const controls = { wled: 'WLED', shelly: 'Shelly' }
const colorPattern = /^#[\da-f]{6}$/i

function privateAddress(value) {
  if (typeof value !== 'string' || !isIPv4(value)) return false
  const [first, second] = value.split('.').map(Number)
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)
}

function validPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

const readNumber = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null
const readText = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : fallback
const rgbToHex = (rgb) => Array.isArray(rgb) && rgb.length >= 3 && rgb.slice(0, 3).every((value) =>
  Number.isInteger(value) && value >= 0 && value <= 255)
  ? '#' + rgb.slice(0, 3).map((value) => value.toString(16).padStart(2, '0')).join('') : null

function createLanControls({ fetch, readConfig, writeConfig }) {
  const pending = new Map()
  const cached = new Map()
  const has = (id) => typeof id === 'string' && Object.hasOwn(controls, id)

  function settingsFor(id) {
    const item = readConfig()?.[id]
    return { address: privateAddress(item?.address) ? item.address : '', port: validPort(item?.port) ? item.port : 80 }
  }

  const config = () => Object.fromEntries(Object.keys(controls).map((id) => [id, settingsFor(id)]))

  function setConfig({ id, address, port = 80 } = {}) {
    if (!has(id)) throw new Error('Choose a supported LAN control.')
    const clean = typeof address === 'string' ? address.trim() : null
    if (clean !== '' && !privateAddress(clean)) throw new Error('Enter a private IPv4 address.')
    if (!validPort(port)) throw new Error('Enter a port from 1 to 65535.')
    const settings = { address: clean, port }
    writeConfig({ ...readConfig(), [id]: settings })
    cached.delete(id)
    return settings
  }

  function endpointFor(id) {
    if (!has(id)) throw new Error('Choose a supported LAN control.')
    const settings = settingsFor(id)
    if (!settings.address) throw new Error('Enter the ' + controls[id] + ' device address.')
    return 'http://' + settings.address + ':' + settings.port
  }

  async function request(id, endpoint, pathname, payload) {
    const headers = { Accept: 'application/json' }
    const options = { headers, redirect: 'error', signal: AbortSignal.timeout(4500) }
    if (payload !== undefined) {
      headers['Content-Type'] = 'application/json'
      options.method = 'POST'
      options.body = JSON.stringify(payload)
    }
    let response
    try {
      response = await fetch(endpoint + pathname, options)
    } catch {
      throw new Error('Could not reach ' + controls[id] + '.')
    }
    if (response.status === 401 || response.status === 403) throw new Error(controls[id] + ' refused local API access.')
    if (!response.ok) throw new Error(controls[id] + ' returned HTTP ' + response.status + '.')
    try {
      return await response.json()
    } catch {
      throw new Error(controls[id] + ' did not return API data.')
    }
  }

  async function readDevice(id, endpoint) {
    if (id === 'wled') {
      const data = await request(id, endpoint, '/json')
      const state = data?.state
      if (typeof state?.on !== 'boolean') throw new Error('WLED did not return its power state.')
      const bri = readNumber(state.bri)
      const segments = Array.isArray(state.seg) ? state.seg : []
      const segment = segments.find((entry) => entry?.id === 0)
      return {
        label: readText(data.info?.name, 'WLED'),
        power: state.on,
        brightness: bri === null ? null : Math.min(100, Math.max(0, Math.round(bri * 100 / 255))),
        color: rgbToHex(segment?.col?.[0]),
      }
    }
    const result = await request(id, endpoint, '/rpc/Switch.GetStatus?id=0')
    if (typeof result?.output !== 'boolean') throw new Error('Shelly did not return a Gen2 switch state.')
    return {
      label: 'Shelly Switch',
      power: result.output,
      watts: readNumber(result.apower),
      voltage: readNumber(result.voltage),
      amperes: readNumber(result.current),
      energyWh: readNumber(result.aenergy?.total),
    }
  }

  function load(id) {
    const endpoint = endpointFor(id)
    const previous = cached.get(id)
    if (previous?.endpoint === endpoint && previous.expires > Date.now()) return previous.promise
    const promise = readDevice(id, endpoint).catch((error) => {
      if (cached.get(id)?.promise === promise) cached.delete(id)
      throw error
    })
    cached.set(id, { endpoint, expires: Date.now() + 4000, promise })
    return promise
  }

  function change({ id, power, brightness, color } = {}) {
    const endpoint = endpointFor(id)
    if (power !== undefined && typeof power !== 'boolean') throw new Error('Enter a boolean power value.')
    if (id === 'shelly' && (power === undefined || brightness !== undefined || color !== undefined)) {
      throw new Error('Choose the Shelly switch power.')
    }
    if (brightness !== undefined && (!Number.isFinite(brightness) || brightness < 0 || brightness > 100)) {
      throw new Error('Brightness must be between 0 and 100.')
    }
    if (color !== undefined && (typeof color !== 'string' || !colorPattern.test(color))) throw new Error('Enter an RGB color.')
    if (power === undefined && brightness === undefined && color === undefined) throw new Error('Choose a change to send.')
    const preceding = pending.get(id)
    const apply = async () => {
      if (endpointFor(id) !== endpoint) throw new Error('The device address changed. Refresh the widget.')
      cached.delete(id)
      if (id === 'wled') {
        const state = {}
        if (power !== undefined) state.on = power
        if (brightness !== undefined) state.bri = Math.round(brightness * 255 / 100)
        if (color !== undefined) {
          const bytes = color.slice(1).match(/../g).map((byte) => Number.parseInt(byte, 16))
          state.seg = [{ id: 0, col: [bytes] }]
        }
        const response = await request(id, endpoint, '/json/state', state)
        if (response?.success !== true) throw new Error('WLED did not confirm the update.')
      } else {
        const response = await request(id, endpoint, '/rpc', { id: 1, method: 'Switch.Set', params: { id: 0, on: power } })
        if (response?.error || !response?.result) throw new Error('Shelly did not confirm the switch update.')
      }
      if (endpointFor(id) !== endpoint) throw new Error('The device address changed. Refresh the widget.')
      cached.delete(id)
      return load(id)
    }
    const result = Promise.resolve(preceding).catch(() => {}).then(apply).finally(() => {
      if (pending.get(id) === result) pending.delete(id)
    })
    pending.set(id, result)
    return result
  }

  return { has, config, setConfig, load, change }
}

module.exports = { createLanControls }
