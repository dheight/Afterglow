'use strict'

const { randomInt } = require('node:crypto')
const { createSocket } = require('node:dgram')
const { isIPv4 } = require('node:net')
const { networkInterfaces } = require('node:os')

const HEADER_BYTES = 36
const SERVICE_PORT = 56700
const MAX_LIGHTS = 64
const DISCOVERY_WINDOW_MS = 1450
const CACHE_MS = 20000
const EMPTY = Buffer.alloc(0)
const allowedId = /^[a-f0-9]{12}$/

function toInteger(address) {
  return address.split('.').reduce((value, byte) => (value << 8) | Number(byte), 0) >>> 0
}

function toAddress(address) {
  return [24, 16, 8, 0].map((shift) => (address >>> shift) & 255).join('.')
}

function localAddress(address) {
  if (!isIPv4(address)) return false
  const [a, b] = address.split('.').map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

function broadcastAddresses(readInterfaces = networkInterfaces) {
  const result = new Set(['255.255.255.255'])
  try {
    for (const addresses of Object.values(readInterfaces())) {
      for (const { internal, address, netmask } of addresses || []) {
        if (internal || !localAddress(address) || !isIPv4(netmask)) continue
        const hostMask = (~toInteger(netmask)) >>> 0
        if (hostMask < 3 || hostMask > 0xfffffe) continue
        result.add(toAddress(toInteger(address) | hostMask))
      }
    }
  } catch {
    // Limited broadcast remains available when interface enumeration is denied.
  }
  return [...result]
}

function encodePacket({ source, sequence, type, target, acknowledgement = false, payload = EMPTY }) {
  const output = Buffer.alloc(HEADER_BYTES + payload.length)
  output.writeUInt16LE(output.length, 0)
  output.writeUInt16LE(target ? 0x1400 : 0x3400, 2)
  output.writeUInt32LE(source, 4)
  if (target) Buffer.from(target, 'hex').copy(output, 8)
  if (acknowledgement) output[22] = 2
  output[23] = sequence
  output.writeUInt16LE(type, 32)
  payload.copy(output, HEADER_BYTES)
  return output
}

function decodePacket(buffer, source) {
  if (buffer.length < HEADER_BYTES || buffer.readUInt16LE(0) !== buffer.length ||
      (buffer.readUInt16LE(2) & 0x0fff) !== 0x400 || buffer.readUInt32LE(4) !== source) return null
  const target = buffer.subarray(8, 14).toString('hex')
  if (target === '000000000000') return null
  return { target, sequence: buffer[23], type: buffer.readUInt16LE(32), payload: buffer.subarray(HEADER_BYTES) }
}

function readColor(id, payload) {
  if (payload.length < 52) return null
  const label = payload.subarray(12, 44).toString('utf8').split('\0')[0].trim()
  return {
    id,
    label: label || 'LIFX ' + id.slice(-4).toUpperCase(),
    hue: payload.readUInt16LE(0) * 360 / 65536,
    saturation: payload.readUInt16LE(2) * 100 / 65535,
    brightness: payload.readUInt16LE(4) * 100 / 65535,
    kelvin: payload.readUInt16LE(6),
    power: payload.readUInt16LE(10) !== 0,
  }
}

function startSession(socketFactory, timeout, perform) {
  return new Promise((resolve, reject) => {
    let socket
    try {
      socket = socketFactory('udp4')
    } catch {
      reject(new Error('Could not open a local LIFX UDP socket.'))
      return
    }
    let closed = false
    const stop = (error, result) => {
      if (closed) return
      closed = true
      clearTimeout(timer)
      try { socket.close() } catch {}
      if (error) reject(error)
      else resolve(result)
    }
    const timer = setTimeout(() => stop(new Error('The LIFX device did not reply.')), timeout)
    socket.on('error', () => stop(new Error('Could not use the local LIFX UDP socket.')))
    try {
      socket.bind(0, () => {
        if (closed) {
          try { socket.close() } catch {}
          return
        }
        try { perform(socket, stop) } catch { stop(new Error('Could not use the local LIFX UDP socket.')) }
      })
    } catch {
      stop(new Error('Could not open a local LIFX UDP socket.'))
    }
  })
}

function createLifx({ socketFactory = createSocket, readInterfaces = networkInterfaces } = {}) {
  let devices = new Map()
  let scan
  let lastDiscovery = 0
  const changing = new Map()

  function discover() {
    const source = randomInt(2, 0x100000000)
    const addresses = broadcastAddresses(readInterfaces)
    return startSession(socketFactory, 3000, (socket, stop) => {
      socket.setBroadcast(true)
      const endpoints = new Map()
      const found = new Map()
      let sequence = 1
      socket.on('message', (buffer, peer) => {
        if (!localAddress(peer.address)) return
        const received = decodePacket(buffer, source)
        if (!received) return
        const { target, type, payload } = received
        if (type === 3 && received.sequence === 0 && payload.length >= 5 && payload[0] === 1) {
          const port = payload.readUInt32LE(1)
          if (!port || port > 65535 || endpoints.has(target) || endpoints.size >= MAX_LIGHTS) return
          const endpoint = { address: peer.address, port, sequence: sequence++ }
          endpoints.set(target, endpoint)
          const getColor = encodePacket({ source, sequence: endpoint.sequence, type: 101, target })
          socket.send(getColor, port, peer.address, () => {})
          return
        }
        const endpoint = endpoints.get(target)
        if (type !== 107 || !endpoint || endpoint.sequence !== received.sequence ||
            endpoint.address !== peer.address || endpoint.port !== peer.port) return
        const light = readColor(target, payload)
        if (light) found.set(target, { ...endpoint, light })
      })
      const broadcast = encodePacket({ source, sequence: 0, type: 2 })
      let failures = 0
      const finish = setTimeout(() => stop(null, found), DISCOVERY_WINDOW_MS)
      socket.once('close', () => clearTimeout(finish))
      for (const address of addresses) {
        socket.send(broadcast, SERVICE_PORT, address, (error) => {
          if (error && ++failures === addresses.length) stop(new Error('LIFX broadcast could not reach the local network.'))
        })
      }
    })
  }

  const list = () => ({ lights: [...devices.values()].map(({ light }) => light).sort((a, b) => a.label.localeCompare(b.label)) })

  async function lights({ refresh = false } = {}) {
    if (scan) return scan
    if (!refresh && Date.now() - lastDiscovery < CACHE_MS) return list()
    if (changing.size) return list()
    scan = discover().then((found) => {
      devices = found
      lastDiscovery = Date.now()
      return list()
    }).finally(() => { scan = undefined })
    return scan
  }

  function colorPayload({ hue, saturation, brightness, kelvin }, transitionMs) {
    const payload = Buffer.alloc(13)
    payload.writeUInt16LE(Math.round(hue * 65536 / 360) % 65536, 1)
    payload.writeUInt16LE(Math.round(saturation * 65535 / 100), 3)
    payload.writeUInt16LE(Math.round(brightness * 65535 / 100), 5)
    payload.writeUInt16LE(kelvin, 7)
    payload.writeUInt32LE(transitionMs, 9)
    return payload
  }

  let screenSocket
  let screenSequence = 0
  const screenSource = randomInt(2, 0x100000000)

  async function sendScreenColor({ id, brightness, color }, transitionMs) {
    const device = devices.get(id)
    if (!device || !device.light.power) return false
    if (!screenSocket) {
      const socket = socketFactory('udp4')
      socket.unref()
      socket.on('error', () => {
        if (screenSocket === socket) screenSocket = undefined
        try { socket.close() } catch {}
      })
      screenSocket = socket
    }
    const updated = { ...device.light, hue: color.hue, saturation: color.saturation, brightness, kelvin: color.kelvin ?? device.light.kelvin }
    const packet = encodePacket({ source: screenSource, sequence: screenSequence++ % 256, type: 102,
      target: id, payload: colorPayload(updated, transitionMs) })
    await new Promise((resolve, reject) => screenSocket.send(packet, device.port, device.address,
      (error) => error ? reject(error) : resolve()))
    if (devices.get(id) === device && !changing.has(id)) device.light = updated
    return true
  }

  async function previewColor({ id, color } = {}) {
    if (typeof id !== 'string' || !allowedId.test(id)) throw new Error('Select a discovered LIFX light.')
    if (!color || !Number.isFinite(color.hue) || color.hue < 0 || color.hue > 360 ||
        !Number.isFinite(color.saturation) || color.saturation < 0 || color.saturation > 100 ||
        (color.kelvin !== undefined && (!Number.isInteger(color.kelvin) || color.kelvin < 2500 || color.kelvin > 9000))) {
      throw new Error('Enter a valid LIFX preview color.')
    }
    const pending = changing.get(id)
    if (pending) await pending.catch(() => {})
    const device = devices.get(id)
    if (!device || Date.now() - lastDiscovery > 120000) throw new Error('Refresh LIFX devices and select a light that responds.')
    if (!device.light.power) return false
    return sendScreenColor({ id, brightness: device.light.brightness,
      color: { hue: color.hue, saturation: color.saturation, kelvin: color.kelvin ?? device.light.kelvin } }, 0)
  }

  async function command(id, change) {
    if (scan) await scan
    const device = devices.get(id)
    if (!device || Date.now() - lastDiscovery > 120000) throw new Error('Refresh LIFX devices and select a light that responds.')
    const { power, brightness, color } = change
    const previous = device.light
    const updated = {
      ...previous, power: power ?? previous.power, brightness: brightness ?? previous.brightness,
      hue: color?.hue ?? previous.hue, saturation: color?.saturation ?? previous.saturation,
      kelvin: color?.kelvin ?? previous.kelvin,
    }
    const commands = []
    if (brightness !== undefined || color !== undefined) {
      const payload = colorPayload(updated, 250)
      commands.push({ type: 102, payload, state: {
        ...previous, hue: updated.hue, saturation: updated.saturation, brightness: updated.brightness, kelvin: updated.kelvin,
      } })
    }
    if (power !== undefined) {
      const payload = Buffer.alloc(6)
      payload.writeUInt16LE(power ? 65535 : 0)
      payload.writeUInt32LE(250, 2)
      commands.push({ type: 117, payload, state: updated })
    }
    const source = randomInt(2, 0x100000000)
    await startSession(socketFactory, 2400, (socket, stop) => {
      let index = 0
      const send = () => {
        const { type, payload } = commands[index]
        const packet = encodePacket({ source, sequence: index + 1, type, target: id, acknowledgement: true, payload })
        socket.send(packet, device.port, device.address, (error) => {
          if (error) stop(new Error('Could not send the LIFX command.'))
        })
      }
      socket.on('message', (buffer, peer) => {
        if (peer.address !== device.address || peer.port !== device.port) return
        const received = decodePacket(buffer, source)
        if (!received || received.target !== id || received.sequence !== index + 1 || received.type !== 45) return
        device.light = commands[index].state
        if (++index === commands.length) stop(null)
        else send()
      })
      send()
    })
    return { light: device.light }
  }

  const between = (value, min, max) => Number.isFinite(value) && value >= min && value <= max

  function setLight({ id, power, brightness, color } = {}) {
    if (typeof id !== 'string' || !allowedId.test(id)) throw new Error('Select a discovered LIFX light.')
    if (power !== undefined && typeof power !== 'boolean') throw new Error('Invalid power value.')
    if (brightness !== undefined && !between(brightness, 0, 100)) throw new Error('Brightness must be between 0 and 100.')
    if (color !== undefined && (!color || !between(color.hue, 0, 360) || !between(color.saturation, 0, 100) ||
        (color.kelvin !== undefined && (!Number.isInteger(color.kelvin) || !between(color.kelvin, 2500, 9000))))) {
      throw new Error('Enter a valid LIFX color.')
    }
    if (power === undefined && brightness === undefined && color === undefined) throw new Error('Choose a change to send.')
    const previous = changing.get(id)
    const next = Promise.resolve(previous).catch(() => {}).then(() => command(id, { power, brightness, color }))
      .finally(() => { if (changing.get(id) === next) changing.delete(id) })
    changing.set(id, next)
    return next
  }

  return { lights, setLight, previewColor, sendScreenColor }
}

module.exports = { createLifx, encodePacket, decodePacket, readColor, broadcastAddresses }
