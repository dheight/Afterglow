'use strict'

const { createSocket } = require('node:dgram')
const { isIPv4 } = require('node:net')
const { networkInterfaces } = require('node:os')

const MULTICAST = '239.255.255.250'
const SCAN_PORT = 4001
const REPLY_PORT = 4002
const CONTROL_PORT = 4003
const DISCOVERY_MS = 1400
const CACHE_MS = 20000
const CONTROL_SEND_TIMEOUT_MS = 1000
const ID_PATTERN = /^govee:([a-f0-9]{12}|[a-f0-9]{16})$/
// H6076 LAN segment RGB control exposes seven vertical segments.
const H6076_SEGMENT_COUNT = 7
const H6076_PIXEL_COUNT = 14
const H6076_DRAWING_CODE = 800
const H6076_GRAFFITI_LAYOUT = 0x09
// Keep the previous LAN segment path available while the captured DIY path
// is evaluated on physical lamps.
const H6076_LEGACY_SEGMENTS = process.env.AFTERGLOW_GOVEE_H6076_PROTOCOL !== 'graffiti'
// Screen capture runs at up to 60 fps. Keep the H6076 stream at that cadence
// and coalesce any queued frames so the controller never receives stale colors.
const H6076_SEGMENT_WRITE_INTERVAL_MS = 1000 / 60

function buildH6076SegmentFrame(indexes, color) {
  const positions = Array.isArray(indexes) ? indexes : [indexes]
  if (!positions.length || positions.some((index) => !Number.isInteger(index) || index < 0 || index >= H6076_SEGMENT_COUNT) ||
      !color || !['r', 'g', 'b'].every((key) => Number.isInteger(color[key]) && color[key] >= 0 && color[key] <= 255)) {
    throw new Error('H6076 segment frame requires a valid segment and RGB color.')
  }
  // ptReal color frames are 19 bytes before the XOR checksum. Keep the full
  // five-byte tail after the little-endian segment mask (bytes 12–13).
  const bytes = [0x33, 0x05, 0x15, 0x01, color.r, color.g, color.b, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0]
  for (const index of positions) bytes[12 + (index >> 3)] |= 1 << (index & 7)
  bytes.push(bytes.reduce((checksum, byte) => checksum ^ byte, 0))
  return Buffer.from(bytes)
}

function buildH6076ZoneInterpolationFrame(enabled = false) {
  // This controls blending between adjacent zones, not fades over time.
  const bytes = [0x33, 0xA3, enabled ? 1 : 0, ...Array(16).fill(0)]
  bytes.push(bytes.reduce((checksum, byte) => checksum ^ byte, 0))
  return Buffer.from(bytes)
}

function buildH6076GraffitiFrames(colors) {
  if (!Array.isArray(colors) || colors.length !== H6076_SEGMENT_COUNT || colors.some((color) =>
    !color || !['r', 'g', 'b'].every((key) => Number.isInteger(color[key]) && color[key] >= 0 && color[key] <= 255))) {
    throw new Error(`H6076 graffiti output requires ${H6076_SEGMENT_COUNT} valid screen colors.`)
  }
  // The Govee app addresses 14 six-LED pixels through A3 graffiti frames.
  // Room Studio samples seven bands, so each band drives two adjacent pixels.
  const pixels = colors.flatMap((color) => [color, color])
  const body = [0x03, H6076_GRAFFITI_LAYOUT, 0x00, 0x00, 0x00, 0x00, 0x00, H6076_PIXEL_COUNT]
  pixels.forEach((color, index) => body.push(0x01, color.r, color.g, color.b, index))
  const chunks = [body.slice(0, 15)]
  for (let offset = 15; offset < body.length; offset += 17) chunks.push(body.slice(offset, offset + 17))
  return chunks.map((chunk, index) => {
    const header = index === 0 ? [0xa3, 0x00, 0x01, chunks.length] :
      [0xa3, index === chunks.length - 1 ? 0xff : index]
    const bytes = [...header, ...chunk]
    while (bytes.length < 19) bytes.push(0)
    bytes.push(bytes.reduce((checksum, byte) => checksum ^ byte, 0))
    return Buffer.from(bytes)
  })
}

function buildH6076GraffitiActivationFrame() {
  const bytes = [0x33, 0x05, 0x0a, H6076_DRAWING_CODE & 0xff, H6076_DRAWING_CODE >> 8, ...Array(14).fill(0)]
  bytes.push(bytes.reduce((checksum, byte) => checksum ^ byte, 0))
  return Buffer.from(bytes)
}

function isPrivateIPv4(address) {
  if (!isIPv4(address)) return false
  const [a, b] = address.split('.').map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 169 && b === 254
}

function isLocalIPv4(address, interfaces = networkInterfaces()) {
  if (!isPrivateIPv4(address)) return false
  const target = ipv4Number(address)
  for (const entries of Object.values(interfaces || {})) {
    for (const entry of entries || []) {
      if (entry.internal || (entry.family !== 'IPv4' && entry.family !== 4) ||
          !isPrivateIPv4(entry.address) || !isIPv4(entry.netmask)) continue
      const prefix = Number(entry.cidr?.split('/')[1])
      if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) continue
      const mask = ipv4Number(entry.netmask)
      const expectedMask = prefix === 32 ? 0xffffffff : (0xffffffff << (32 - prefix)) >>> 0
      if (mask !== expectedMask) continue
      if ((target & mask) === (ipv4Number(entry.address) & mask)) return true
    }
  }
  return false
}

function ipv4Number(address) {
  return address.split('.').reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0)
}

function isSameLocalSubnet(first, second, interfaces = networkInterfaces()) {
  if (!isPrivateIPv4(first) || !isPrivateIPv4(second)) return false
  const a = ipv4Number(first), b = ipv4Number(second)
  return Object.values(interfaces || {}).some((entries) => (entries || []).some((entry) => {
    if (entry.internal || (entry.family !== 'IPv4' && entry.family !== 4) ||
        !isPrivateIPv4(entry.address) || !isIPv4(entry.netmask)) return false
    const prefix = Number(entry.cidr?.split('/')[1])
    if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) return false
    const mask = ipv4Number(entry.netmask)
    const expectedMask = prefix === 32 ? 0xffffffff : (0xffffffff << (32 - prefix)) >>> 0
    return mask === expectedMask && (a & mask) === (b & mask) && (a & mask) === (ipv4Number(entry.address) & mask)
  }))
}

function privateBroadcastAddresses(interfaces = networkInterfaces()) {
  const addresses = new Set()
  for (const entries of Object.values(interfaces || {})) {
    for (const entry of entries || []) {
      if (entry.internal || entry.family !== 'IPv4' && entry.family !== 4 ||
          !isPrivateIPv4(entry.address) || !isIPv4(entry.netmask)) continue
      const bits = Number(entry.cidr?.split('/')[1])
      if (!Number.isInteger(bits) || bits < 1 || bits > 30) continue
      const mask = ipv4Number(entry.netmask)
      if (mask !== ((0xffffffff << (32 - bits)) >>> 0)) continue
      const address = ipv4Number(entry.address)
      const broadcast = ((address & mask) | (~mask >>> 0)) >>> 0
      const target = [24, 16, 8, 0].map((shift) => (broadcast >>> shift) & 255).join('.')
      if (target !== entry.address && target !== '255.255.255.255') addresses.add(target)
    }
  }
  return [...addresses].slice(0, 8)
}

function rgbFromHsv(hue, saturation, value = 100) {
  const h = ((hue % 360) + 360) % 360 / 60
  const s = saturation / 100
  const v = value / 100
  const c = v * s
  const x = c * (1 - Math.abs(h % 2 - 1))
  const m = v - c
  const parts = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x]
    : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x]
  return Object.fromEntries(['r', 'g', 'b'].map((key, index) => [key, Math.round((parts[index] + m) * 255)]))
}

function parseDevice(raw, sourceAddress) {
  let message
  try { message = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)) } catch { return null }
  const data = message?.msg?.data
  if (message?.msg?.cmd !== 'scan' || typeof data?.device !== 'string' || typeof data?.sku !== 'string') return null
  const ip = isPrivateIPv4(data.ip) ? data.ip : sourceAddress
  if (!isPrivateIPv4(ip)) return null
  const device = data.device.replaceAll(':', '').toLowerCase()
  if (!/^(?:[a-f0-9]{12}|[a-f0-9]{16})$/.test(device)) return null
  const id = `govee:${device}`
  return { id, ip, sku: data.sku.slice(0, 24), label: String(data.deviceName || `${data.sku} · ${device.slice(-4).toUpperCase()}`).slice(0, 80) }
}

function colorFromRgb(color) {
  if (!color || !['r', 'g', 'b'].every((key) => Number.isFinite(color[key]))) return {}
  const r = Math.max(0, Math.min(255, color.r)) / 255
  const g = Math.max(0, Math.min(255, color.g)) / 255
  const b = Math.max(0, Math.min(255, color.b)) / 255
  const high = Math.max(r, g, b), low = Math.min(r, g, b), delta = high - low
  const hue = delta === 0 ? 0 : high === r ? 60 * (((g - b) / delta) % 6)
    : high === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4)
  return { hue: (hue + 360) % 360, saturation: high === 0 ? 0 : delta / high * 100 }
}

function createGovee({ socketFactory = createSocket, now = Date.now, schedule = setTimeout, clear = clearTimeout } = {}) {
  let devices = new Map()
  let scan
  let discoveredAt = 0
  let screenSocket
  const changing = new Map()
  const deviceSendQueues = new Map()
  const segmentFrames = new Map()
  const segmentLastColors = new Map()
  const segmentLastSentAt = new Map()
  const segmentShutdowns = new Map()
  const segmentRequestIds = new Map()
  const segmentLastRequestIds = new Map()
  const graffitiModeReady = new Set()
  const streamPowered = new Set()
  const segmentRepairs = new Map()

  function clearSegmentState(id) {
    streamPowered.delete(id)
    segmentRepairs.delete(id)
    segmentLastColors.delete(id)
    segmentLastSentAt.delete(id)
    segmentLastRequestIds.delete(id)
    graffitiModeReady.delete(id)
  }

  function list() {
    return { lights: [...devices.values()].map(({ light }) => ({ ...light })).sort((a, b) => a.label.localeCompare(b.label)) }
  }

  function discover({ targetAddresses = [] } = {}) {
    return new Promise((resolve, reject) => {
      let socket
      let closed = false
      const found = new Map()
      const finish = (error) => {
        if (closed) return
        closed = true
        clear(timer)
        try { socket?.close() } catch {}
        if (error) reject(error)
        else resolve(found)
      }
      const timer = schedule(() => finish(), DISCOVERY_MS)
      try { socket = socketFactory('udp4', { reuseAddr: true }) } catch {
        finish(new Error('Could not create a Govee LAN discovery socket.'))
        return
      }
      socket.on('error', () => finish(new Error('Could not use the Govee LAN discovery socket.')))
      socket.on('message', (packet, peer) => {
        if (!isLocalIPv4(peer?.address)) return
        const device = parseDevice(packet, peer?.address)
        if (device && isSameLocalSubnet(device.ip, peer.address)) {
          if (found.has(device.id)) return
          found.set(device.id, device)
          if (changing.has(device.id)) return
          const statusRequest = Buffer.from(JSON.stringify({ msg: { cmd: 'devStatus', data: {} } }))
          socket.send(statusRequest, CONTROL_PORT, device.ip, () => {})
          return
        }
        let message
        try { message = JSON.parse(packet.toString('utf8')) } catch { return }
        if (message?.msg?.cmd !== 'devStatus' || !message.msg.data) return
        const current = [...found.values()].find((entry) => entry.ip === peer.address)
        const data = message.msg.data
        if (!current || changing.has(current.id)) return
        Object.assign(current, { state: { ...(data.onOff === 0 || data.onOff === 1 ? { power: data.onOff === 1 } : {}),
          ...(Number.isFinite(data.brightness) ? { brightness: Math.max(1, Math.min(100, Math.round(data.brightness))) } : {}),
          ...(Number.isFinite(data.colorTemInKelvin) && data.colorTemInKelvin >= 2000 && data.colorTemInKelvin <= 9000
            ? { kelvin: Math.round(data.colorTemInKelvin) } : {}), ...colorFromRgb(data.color) } })
      })
      try {
        socket.bind(REPLY_PORT, () => {
          try { socket.addMembership(MULTICAST) } catch {}
          try { socket.setMulticastTTL(1) } catch { /* Node's UDP default TTL is 1. */ }
          try { socket.setBroadcast(true) } catch {}
          const request = Buffer.from(JSON.stringify({ msg: { cmd: 'scan', data: { account_topic: 'reserve' } } }))
          socket.send(request, SCAN_PORT, MULTICAST, (error) => {
            if (error) finish(new Error('Could not send a Govee LAN discovery request.'))
          })
          for (const address of [...new Set(targetAddresses.filter(isLocalIPv4))].slice(0, 4)) {
            socket.send(request, SCAN_PORT, address, () => {})
          }
          // Multicast can be dropped by adapter selection or Wi-Fi isolation.
          // Try one directed broadcast per private local subnet; never sweep hosts.
          for (const address of privateBroadcastAddresses()) {
            socket.send(request, SCAN_PORT, address, () => {})
          }
        })
      } catch { finish(new Error('Could not bind the Govee LAN response port (UDP 4002).')) }
    })
  }

  async function lights({ refresh = false, targetAddresses = [], targetMac = '' } = {}) {
    if (scan) return scan
    if (!refresh && now() - discoveredAt < CACHE_MS) return list()
    scan = discover({ targetAddresses }).then((found) => {
      // A multicast scan can be partial even while a known lamp is still
      // reachable by unicast. Keep last-known addresses across missed replies
      // so a transient discovery loss does not tear down an active screen
      // stream; a later reply refreshes its address and state.
      const refreshedDevices = new Map(devices)
      for (const [id, device] of found) {
        const record = refreshedDevices.get(id) || { light: {} }
        Object.assign(record, device)
        if (device.state) record.state = device.state
        record.light = { id, provider: 'Govee', power: true, brightness: 100, hue: 0, saturation: 0, kelvin: 4000,
          ...record.light, ...record.state, id, provider: 'Govee', label: device.label, sku: device.sku }
        refreshedDevices.set(id, record)
      }
      devices = refreshedDevices
      discoveredAt = now()
      const result = list()
      const mac = String(targetMac).replaceAll(':', '').replaceAll('-', '').toLowerCase()
      if (mac) {
        result.targetStatus = found.has(`govee:${mac}`)
          ? `Govee ${mac.toUpperCase()} replied to the targeted scan.`
          : `Govee ${mac.toUpperCase()} did not reply to local LAN discovery. Check that it shares a subnet with this PC and that the network allows device-to-device UDP traffic.`
      }
      return result
    }).finally(() => { scan = undefined })
    return scan
  }

  function resolve(id) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new Error('Select a discovered Govee light.')
    const device = devices.get(id)
    if (!device) throw new Error('Find Govee lights and select a device that responds over LAN control.')
    if (!isLocalIPv4(device.ip)) throw new Error('Govee control is limited to devices on a directly connected private LAN subnet.')
    return device
  }

  function socket() {
    if (!screenSocket) {
      const created = socketFactory('udp4')
      screenSocket = created
      created.unref?.()
      created.on('error', () => {
        // A late error from an old socket must not invalidate its replacement.
        if (screenSocket === created) screenSocket = undefined
        try { created.close() } catch {}
      })
    }
    return screenSocket
  }

  function send(device, cmd, data) {
    if (!isLocalIPv4(device?.ip)) return Promise.reject(new Error('Govee UDP control is limited to the local private LAN.'))
    const key = device.ip
    const previous = deviceSendQueues.get(key) || Promise.resolve()
    const pending = previous.catch(() => {}).then(() => sendPacket(device, cmd, data))
    deviceSendQueues.set(key, pending)
    void pending.finally(() => {
      if (deviceSendQueues.get(key) === pending) deviceSendQueues.delete(key)
    }).catch(() => {})
    return pending
  }

  function sendPacket(device, cmd, data) {
    const packet = Buffer.from(JSON.stringify({ msg: { cmd, data } }))
    return new Promise((resolve, reject) => {
      let activeSocket
      let settled = false
      let timeout
      const finish = (error) => {
        if (settled) return
        settled = true
        if (timeout !== undefined) clear(timeout)
        if (error) reject(new Error('Could not send a Govee LAN command. Check that LAN Control is enabled.'))
        else resolve(true)
      }
      try {
        activeSocket = socket()
        timeout = schedule(() => {
          // Keep the shared socket after an uncertain callback timeout. A
          // replacement socket could let a newer color overtake this datagram.
          finish(new Error('Govee LAN send timed out.'))
        }, CONTROL_SEND_TIMEOUT_MS)
        activeSocket.send(packet, CONTROL_PORT, device.ip, finish)
      } catch (error) {
        finish(error)
      }
    })
  }

  function colorData(color, brightness = 100, whiteTemperatureOnly = false) {
    if (!color || !Number.isFinite(color.hue) || color.hue < 0 || color.hue > 360 ||
        !Number.isFinite(color.saturation) || color.saturation < 0 || color.saturation > 100 ||
        (color.kelvin !== undefined && (!Number.isInteger(color.kelvin) || color.kelvin < 2000 || color.kelvin > 9000))) {
      throw new Error('Enter a valid Govee color.')
    }
    const kelvin = whiteTemperatureOnly ? color.kelvin : color.saturation <= 1 ? color.kelvin : 0
    return { color: rgbFromHsv(color.hue, color.saturation, brightness), colorTemInKelvin: kelvin || 0 }
  }

  async function stopSegmentStream(device) {
    const id = device.light.id
    const pending = segmentFrames.get(id)
    if (pending) {
      pending.pending = undefined
      await pending.promise.catch(() => {})
    }
    // Stop issuing frames without sending a power or stream-off command.
  }

  async function setLight({ id, power, brightness, color, whiteTemperatureOnly = false } = {}) {
    const device = resolve(id)
    if (power !== undefined && typeof power !== 'boolean') throw new Error('Invalid Govee power value.')
    if (brightness !== undefined && (!Number.isFinite(brightness) || brightness < 1 || brightness > 100)) {
      throw new Error('Govee brightness must be between 1 and 100.')
    }
    if (color !== undefined) colorData(color, brightness ?? device.light.brightness, whiteTemperatureOnly)
    if (power === undefined && brightness === undefined && color === undefined) throw new Error('Choose a Govee light change to send.')
    const previous = changing.get(id)
    const next = Promise.resolve(previous).catch(() => {}).then(async () => {
      await stopSegmentStream(device)
      clearSegmentState(id)
      if (power !== undefined) {
        await send(device, 'turn', { value: power === false ? 0 : 1 })
      }
      if (brightness !== undefined) await send(device, 'brightness', { value: Math.max(1, Math.round(brightness)) })
      if (color !== undefined) await send(device, 'colorwc', colorData(color, brightness ?? device.light.brightness, whiteTemperatureOnly))
      device.light = { ...device.light, power: power ?? device.light.power, brightness: brightness ?? device.light.brightness,
        ...(color ? { hue: color.hue, saturation: color.saturation, kelvin: color.kelvin ?? device.light.kelvin } : {}) }
      return { light: { ...device.light } }
    }).finally(() => { if (changing.get(id) === next) changing.delete(id) })
    changing.set(id, next)
    return next
  }

  async function previewColor({ id, color } = {}) {
    const device = resolve(id)
    if (!device.light.power) return false
    const pending = changing.get(id)
    if (pending) await pending.catch(() => {})
    await stopSegmentStream(device)
    clearSegmentState(id)
    const data = colorData(color, device.light.brightness, false)
    await send(device, 'colorwc', data)
    device.light = { ...device.light, hue: color.hue, saturation: color.saturation }
    return true
  }

  async function sendScreenColor(update) {
    const { id, brightness, color } = update || {}
    const device = resolve(id)
    if (!device.light.power) return false
    if (changing.has(id)) return false
    const level = Math.max(0, Math.min(100, brightness))
    const data = colorData(color, level, false)
    await stopSegmentStream(device)
    clearSegmentState(id)
    if (level === 0) {
      // Screen black is an immediate zero-RGB color update. Never power-cycle
      // the lamp here; that can leave segmented control and discovery stale.
      await send(device, 'colorwc', data)
      device.light.brightness = 0
      return true
    }
    await send(device, 'colorwc', data)
    device.light = { ...device.light, hue: color.hue, saturation: color.saturation, brightness: level,
      kelvin: color.kelvin ?? device.light.kelvin }
    return true
  }

  async function repairSegmentColors(device, id, state, zones) {
    if (!H6076_LEGACY_SEGMENTS) return
    const repair = segmentRepairs.get(id) || { at: -Infinity, next: 0 }
    const newlyDark = zones.flatMap((color, index) => {
      const previous = state.lastColors[index]
      return color.r === 0 && color.g === 0 && color.b === 0 &&
        (!previous || previous.r !== 0 || previous.g !== 0 || previous.b !== 0) ? [index] : []
    })
    const indexes = newlyDark.length ? newlyDark : now() - repair.at >= 50 ? [repair.next] : []
    for (const index of indexes) {
      const color = zones[index]
      const pending = state.pending?.zones[index]
      if (state.cancelled || pending && (pending.r !== color.r || pending.g !== color.g || pending.b !== color.b)) continue
      await send(device, 'ptReal', { command: [buildH6076SegmentFrame(index, color).toString('base64')] })
      repair.at = now()
      repair.next = (index + 1) % H6076_SEGMENT_COUNT
      segmentRepairs.set(id, repair)
    }
  }
  async function sendScreenSegments({ id, colors, force = false } = {}) {
    const device = resolve(id)
    if (device.sku !== 'H6076') throw new Error('Segment output is only available for the Govee H6076.')
    if (changing.has(id)) return false
    if (!Array.isArray(colors) || colors.length !== H6076_SEGMENT_COUNT) {
      throw new Error(`H6076 screen sync requires exactly ${H6076_SEGMENT_COUNT} segment colors.`)
    }
    const shuttingDown = segmentShutdowns.get(id)
    if (shuttingDown) {
      await shuttingDown.catch(() => {})
      return sendScreenSegments({ id, colors, force })
    }
    const zones = colors.map((color) => {
      if (!color || !Number.isFinite(color.hue) || color.hue < 0 || color.hue > 360 ||
          !Number.isFinite(color.saturation) || color.saturation < 0 || color.saturation > 100 ||
          !Number.isFinite(color.brightness) || color.brightness < 0 || color.brightness > 100) {
        throw new Error('H6076 segmented output received an invalid screen color.')
      }
      return rgbFromHsv(color.hue, color.saturation, color.brightness)
    })
    const requestId = (segmentRequestIds.get(id) || 0) + 1
    segmentRequestIds.set(id, requestId)
    let state = segmentFrames.get(id)
    if (state) {
      state.pending = { zones, force, requestId }
      await state.promise
      return !state.cancelled && segmentLastRequestIds.get(id) === requestId && segmentRequestIds.get(id) === requestId
    }
    state = { pending: { zones, force, requestId }, lastColors: segmentLastColors.get(id) || [],
      lastSentAt: segmentLastSentAt.get(id), cancelled: false, promise: undefined }
    state.promise = (async () => {
      try {
        // Each included lamp needs its own startup. Discovery power can be stale.
        // Never send power-off during screen sync.
        if (!streamPowered.has(id)) {
          await send(device, 'turn', { value: 1 })
          if (H6076_LEGACY_SEGMENTS) {
            await send(device, 'ptReal', { command: [buildH6076ZoneInterpolationFrame(false).toString('base64')] })
          }
          streamPowered.add(id)
        }
        while (state.pending !== undefined) {
          let latest = state.pending
          state.pending = undefined
          const changedSegments = ({ zones: colors, force: resendAll }) => colors.map((color, index) => ({ color, index }))
            .filter(({ color, index }) => {
              if (resendAll) return true
              const previous = state.lastColors[index]
              return !previous || previous.r !== color.r || previous.g !== color.g || previous.b !== color.b
            })
          let changed = changedSegments(latest)
          if (!changed.length) {
            await repairSegmentColors(device, id, state, latest.zones)
            state.lastColors = latest.zones
            segmentLastColors.set(id, latest.zones)
            segmentLastRequestIds.set(id, latest.requestId)
            continue
          }
          const newlyBlack = latest.zones.some(({ r, g, b }, index) => {
            const previous = state.lastColors[index]
            return r === 0 && g === 0 && b === 0 && previous && (previous.r !== 0 || previous.g !== 0 || previous.b !== 0)
          })
          if (state.lastSentAt !== undefined && !newlyBlack) {
            const remaining = H6076_SEGMENT_WRITE_INTERVAL_MS - (now() - state.lastSentAt)
            if (remaining > 0) await new Promise((resolve) => schedule(resolve, remaining))
            if (state.cancelled) break
            // A newer capture may have arrived while pacing the device. Drop
            // the stale target and send only the newest segment colors.
            if (state.pending !== undefined) {
              latest = state.pending
              state.pending = undefined
              changed = changedSegments(latest)
              if (!changed.length) {
                state.lastColors = latest.zones
                segmentLastColors.set(id, latest.zones)
                segmentLastRequestIds.set(id, latest.requestId)
                continue
              }
            }
          }
          if (H6076_LEGACY_SEGMENTS) {
            // Send a complete scene update together, just like screen frames.
            // Per-zone sleeps spread one target over hundreds of milliseconds.
            const grouped = new Map()
            changed.forEach(({ color, index }) => {
              const key = `${color.r},${color.g},${color.b}`
              if (!grouped.has(key)) grouped.set(key, { color, indexes: [] })
              grouped.get(key).indexes.push(index)
            })
            const command = [...grouped.values()].map(({ color, indexes }) =>
              buildH6076SegmentFrame(indexes, color).toString('base64'))
            await send(device, 'ptReal', { command })
            // Refresh individual masks in rotation to recover any missed segment.
            await repairSegmentColors(device, id, state, latest.zones)
            state.lastColors = latest.zones
            state.lastSentAt = now()
            segmentLastColors.set(id, state.lastColors)
            segmentLastSentAt.set(id, state.lastSentAt)
            segmentLastRequestIds.set(id, latest.requestId)
            if (state.cancelled) break
            const center = state.lastColors[Math.floor(H6076_SEGMENT_COUNT / 2)]
            device.light = { ...device.light, ...colorFromRgb(center), power: true }
            continue
          }
          // H6076's Govee app writes all 14 six-LED pixels with A3 graffiti
          // frames, then selects DIY mode. Seven screen bands map to pixel
          // pairs. Send the complete palette in one local ptReal request so
          // black and changed colors cannot leave stale pixels behind.
          if (state.pending !== undefined) {
            latest = state.pending
            state.pending = undefined
            changed = changedSegments(latest)
            if (!changed.length) {
              state.lastColors = latest.zones
              segmentLastColors.set(id, latest.zones)
              segmentLastRequestIds.set(id, latest.requestId)
              continue
            }
          }
          const command = buildH6076GraffitiFrames(latest.zones).map((frame) => frame.toString('base64'))
          if (!graffitiModeReady.has(id)) command.push(buildH6076GraffitiActivationFrame().toString('base64'))
          await send(device, 'ptReal', { command })
          graffitiModeReady.add(id)
          state.lastColors = latest.zones
          state.lastSentAt = now()
          segmentLastRequestIds.set(id, latest.requestId)
          segmentLastColors.set(id, latest.zones)
          segmentLastSentAt.set(id, state.lastSentAt)
          const center = state.lastColors[Math.floor(H6076_SEGMENT_COUNT / 2)]
          device.light = { ...device.light, ...colorFromRgb(center), power: true }
        }
      } finally {
        if (segmentFrames.get(id) === state) segmentFrames.delete(id)
      }
    })()
    segmentFrames.set(id, state)
    await state.promise
    return !state.cancelled && segmentLastRequestIds.get(id) === requestId && segmentRequestIds.get(id) === requestId
  }

  async function setManualSegments({ id, colors } = {}) {
    const device = resolve(id)
    if (device.sku !== 'H6076') throw new Error('Manual segment colors are only available for the Govee H6076.')
    if (changing.has(id)) await changing.get(id).catch(() => {})
    if (!Array.isArray(colors) || colors.length !== H6076_SEGMENT_COUNT) {
      throw new Error(`Manual H6076 colors require exactly ${H6076_SEGMENT_COUNT} segment colors.`)
    }
    const zones = colors.map((color) => {
      if (!color || !Number.isFinite(color.hue) || color.hue < 0 || color.hue > 360 ||
          !Number.isFinite(color.saturation) || color.saturation < 0 || color.saturation > 100 ||
          !Number.isFinite(color.brightness) || color.brightness < 0 || color.brightness > 100) {
        throw new Error('Manual H6076 segment colors contain an invalid value.')
      }
      return rgbFromHsv(color.hue, color.saturation, color.brightness)
    })
    const previous = changing.get(id)
    if (previous) await previous.catch(() => {})
    const operation = (async () => {
      if (segmentFrames.has(id)) await stopScreenSegments({ id })
      if (H6076_LEGACY_SEGMENTS) {
        const previousZones = segmentLastColors.get(id) || []
        const changed = zones.map((color, index) => ({ color, index })).filter(({ color, index }) => {
          const last = previousZones[index]
          return !last || last.r !== color.r || last.g !== color.g || last.b !== color.b
        })
        const grouped = new Map()
        for (const { color, index } of changed) {
          const key = `${color.r},${color.g},${color.b}`
          if (!grouped.has(key)) grouped.set(key, { color, indexes: [] })
          grouped.get(key).indexes.push(index)
        }
        if (grouped.size) {
          const command = [...grouped.values()].map(({ color, indexes }) =>
            buildH6076SegmentFrame(indexes, color).toString('base64'))
          await send(device, 'ptReal', { command })
        }
      } else {
        const command = buildH6076GraffitiFrames(zones).map((frame) => frame.toString('base64'))
        if (!graffitiModeReady.has(id)) command.push(buildH6076GraffitiActivationFrame().toString('base64'))
        await send(device, 'ptReal', { command })
        graffitiModeReady.add(id)
      }
      segmentLastColors.set(id, zones)
      segmentLastSentAt.set(id, now())
      device.light = { ...device.light, ...colorFromRgb(zones[Math.floor(zones.length / 2)]), power: true }
      return true
    })().finally(() => { if (changing.get(id) === operation) changing.delete(id) })
    changing.set(id, operation)
    return operation
  }

  async function stopScreenSegments({ id } = {}) {
    resolve(id)
    const current = segmentShutdowns.get(id)
    if (current) return current
    const stopping = Promise.resolve().then(async () => {
      const pending = segmentFrames.get(id)
      if (pending) {
        pending.cancelled = true
        pending.pending = undefined
        await pending.promise.catch(() => {})
      }
      clearSegmentState(id)
      return true
    }).finally(() => { if (segmentShutdowns.get(id) === stopping) segmentShutdowns.delete(id) })
    segmentShutdowns.set(id, stopping)
    await stopping
    return true
  }

  return { lights, setLight, previewColor, sendScreenColor, sendScreenSegments, setManualSegments, stopScreenSegments }
}

module.exports = { createGovee, parseDevice, rgbFromHsv, colorFromRgb, buildH6076SegmentFrame, buildH6076ZoneInterpolationFrame,
  buildH6076GraffitiFrames, buildH6076GraffitiActivationFrame,
  MULTICAST, SCAN_PORT, REPLY_PORT, CONTROL_PORT, privateBroadcastAddresses }
