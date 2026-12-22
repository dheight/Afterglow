'use strict'

const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const test = require('node:test')
const { createGovee, parseDevice, rgbFromHsv, expandH6076Zones, buildH6076SegmentPacket } = require('../govee-lan.cjs')

test('H6076 DreamView frames expand 1–54 screen zones into one checksummed 84-LED packet', () => {
  const zones = Array.from({ length: 14 }, (_, index) => ({ r: index * 10, g: 255 - index, b: index }))
  const leds = expandH6076Zones(zones)
  assert.equal(leds.length, 84)
  assert.deepEqual(leds.slice(0, 6), Array(6).fill(zones[0]), '14 screen bands each map to six adjacent LED slots')
  assert.deepEqual(leds.slice(-6), Array(6).fill(zones[13]))
  const sevenZones = Array.from({ length: 7 }, (_, index) => ({ r: index * 20, g: 0, b: 255 - index }))
  assert.deepEqual(expandH6076Zones(sevenZones).slice(0, 12), Array(12).fill(sevenZones[0]),
    '7 screen bands each map to twelve adjacent LED slots')
  assert.deepEqual(expandH6076Zones(sevenZones).slice(-12), Array(12).fill(sevenZones[6]))
  const packet = buildH6076SegmentPacket(zones)
  assert.equal(packet.length, 259, 'one 84 RGB frame plus the six-byte header and checksum fits in one datagram')
  assert.deepEqual([...packet.subarray(0, 6)], [0xbb, 0x00, 0xfa, 0xb0, 0x00, 84])
  assert.deepEqual([...packet.subarray(6, 9)], [0, 255, 0])
  assert.equal(packet.at(-1), packet.subarray(0, -1).reduce((checksum, byte) => checksum ^ byte, 0))
  assert.equal(packet.reduce((checksum, byte) => checksum ^ byte, 0), 0)
  assert.equal(expandH6076Zones([{ r: 1, g: 2, b: 3 }]).every(color => color.r === 1), true)
  assert.equal(expandH6076Zones(Array.from({ length: 54 }, (_, index) => ({ r: index * 4, g: 0, b: 0 })))[83].r, 212)
  assert.throws(() => buildH6076SegmentPacket([]), /1 to 54/)
  assert.throws(() => buildH6076SegmentPacket([{ r: 0, g: 0, b: 256 }]), /integer RGB/)
})

test('Govee LAN discovery parses only supported private-network identities', () => {
  const found = parseDevice(JSON.stringify({ msg: { cmd: 'scan', data: {
    ip: '192.168.1.50', device: '1F:80:C5:32:32:36:72:4E', sku: 'H619A', deviceName: 'TV Strip',
  } } }), '192.168.1.51')
  assert.deepEqual(found, { id: 'govee:1f80c5323236724e', ip: '192.168.1.50', sku: 'H619A', label: 'TV Strip' })
  assert.equal(parseDevice('{bad json', '192.168.1.2'), null)
  assert.equal(parseDevice(JSON.stringify({ msg: { cmd: 'scan', data: { ip: '8.8.8.8', device: 'AA:BB:CC:DD:EE:FF', sku: 'H6008' } } }), '8.8.8.8'), null)
  assert.deepEqual(rgbFromHsv(0, 100), { r: 255, g: 0, b: 0 })
  assert.deepEqual(rgbFromHsv(210, 100), { r: 0, g: 128, b: 255 })
})

test('Govee local control discovers on documented ports and routes power, brightness, color and room sync', async () => {
  const sockets = []
  const packets = []
  let replyToStatus = true
  const raw = { msg: { cmd: 'scan', data: {
    ip: '192.168.1.50', device: '1F:80:C5:32:32:36:72:4E', sku: 'H619A', deviceName: 'TV Strip',
  } } }
  const socketFactory = () => {
    const sock = new EventEmitter()
    sock.unref = () => {}
    sock.bind = (port, callback) => { sock.boundPort = port; callback() }
    sock.addMembership = () => {}
    sock.setMulticastTTL = () => {}
    sock.close = () => sock.emit('close')
    sock.send = (buffer, port, address, callback) => {
      const packet = Buffer.from(buffer)
      packets.push({ packet, port, address })
      if (port === 4001) sock.emit('message', Buffer.from(JSON.stringify(raw)), { address: '192.168.1.50', port: 4002 })
      if (port === 4003 && replyToStatus && JSON.parse(packet.toString()).msg.cmd === 'devStatus') {
        sock.emit('message', Buffer.from(JSON.stringify({ msg: { cmd: 'devStatus', data: {
          onOff: 1, brightness: 73, color: { r: 0, g: 128, b: 255 }, colorTemInKelvin: 4000,
        } } })), { address: '192.168.1.50', port: 4002 })
      }
      callback?.(null)
    }
    sockets.push(sock)
    return sock
  }
  const originalSetTimeout = global.setTimeout
  global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 1400 ? 0 : delay, ...args)
  try {
    const govee = createGovee({ socketFactory })
    const result = await govee.lights({ refresh: true })
    assert.equal(sockets[0].boundPort, 4002)
    assert.equal(packets[0].port, 4001)
    assert.equal(packets[0].address, '239.255.255.250')
    assert.deepEqual(JSON.parse(packets[0].packet.toString()), { msg: { cmd: 'scan', data: { account_topic: 'reserve' } } })
    assert.equal(result.lights[0].id, 'govee:1f80c5323236724e')
    assert.equal(result.lights[0].provider, 'Govee')
    assert.equal(result.lights[0].power, true)
    assert.equal(result.lights[0].brightness, 73)
    assert.equal(Math.round(result.lights[0].hue), 210, 'devStatus readback updates the color-wheel state')
    assert.equal(result.lights[0].saturation, 100)

    await govee.setLight({ id: result.lights[0].id, power: false })
    await govee.setLight({ id: result.lights[0].id, brightness: 42 })
    replyToStatus = false
    const afterRediscovery = await govee.lights({ refresh: true })
    assert.equal(afterRediscovery.lights[0].power, false, 'known off state survives a scan without status reply')
    assert.equal(afterRediscovery.lights[0].brightness, 42, 'last commanded brightness survives a scan without status reply')
    await govee.setLight({ id: result.lights[0].id, color: { hue: 30, saturation: 100, kelvin: 4000 } })
    await govee.setLight({ id: result.lights[0].id, color: { hue: 30, saturation: 100, kelvin: 4000 }, whiteTemperatureOnly: true })
    await govee.setLight({ id: result.lights[0].id, power: true })
    assert.equal(await govee.previewColor({ id: result.lights[0].id, color: { hue: 210, saturation: 100 } }), true)
    assert.equal(await govee.sendScreenColor({ id: result.lights[0].id, brightness: 35,
      color: { hue: 210, saturation: 100 } }), true)

    const commands = packets.filter(({ packet, port }) => port === 4003 && JSON.parse(packet.toString()).msg.cmd !== 'devStatus')
      .map(({ packet, port, address }) => ({ message: JSON.parse(packet.toString()), port, address }))
    assert.deepEqual(commands.map(({ message }) => message.msg.cmd), ['turn', 'brightness', 'colorwc', 'colorwc', 'turn', 'colorwc', 'colorwc'])
    assert.equal(commands.every(({ port, address }) => port === 4003 && address === '192.168.1.50'), true)
    assert.deepEqual(commands[2].message.msg.data, { color: { r: 107, g: 54, b: 0 }, colorTemInKelvin: 0 },
      'manual color retains the current device brightness')
    assert.equal(commands[3].message.msg.data.colorTemInKelvin, 4000)
    assert.equal(commands.at(-1).message.msg.data.color.b, 89, 'screen sync scales RGB to the sampled brightness')
    await assert.rejects(govee.setLight({ id: 'govee:ffffffffffffffff', power: true }), /Find Govee lights/)
  } finally { global.setTimeout = originalSetTimeout }
})

test('H6076 smooth screen sends make progressive color steps and coalesce fresh frames without queued UDP backlog', async () => {
  const sockets = []
  const packets = []
  let concurrentColorSends = 0
  let maxConcurrentColorSends = 0
  const originalSetTimeout = global.setTimeout
  const raw = { msg: { cmd: 'scan', data: {
    ip: '192.168.1.50', device: '1F:80:C5:32:32:36:72:4E', sku: 'H6076', deviceName: 'H6076 floor lamp',
  } } }
  const socketFactory = () => {
    const sock = new EventEmitter()
    sock.unref = () => {}
    sock.bind = (_port, callback) => callback()
    sock.addMembership = () => {}
    sock.setMulticastTTL = () => {}
    sock.close = () => sock.emit('close')
    sock.send = (buffer, port, address, callback) => {
      const packet = Buffer.from(buffer)
      const message = JSON.parse(packet.toString())
      packets.push({ packet, port, address })
      if (port === 4001) sock.emit('message', Buffer.from(JSON.stringify(raw)), { address: '192.168.1.50', port: 4002 })
      if (port === 4003 && message.msg.cmd === 'devStatus') {
        sock.emit('message', Buffer.from(JSON.stringify({ msg: { cmd: 'devStatus', data: {
          onOff: 1, brightness: 100, color: { r: 255, g: 0, b: 0 }, colorTemInKelvin: 0,
        } } })), { address: '192.168.1.50', port: 4002 })
      }
      const isColor = port === 4003 && message.msg.cmd === 'colorwc'
      if (isColor) {
        concurrentColorSends++
        maxConcurrentColorSends = Math.max(maxConcurrentColorSends, concurrentColorSends)
      }
      originalSetTimeout(() => {
        if (isColor) concurrentColorSends--
        callback?.(null)
      }, isColor ? 2 : 0)
    }
    sockets.push(sock)
    return sock
  }
  global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 1400 ? 0 : delay, ...args)
  let govee
  let lamp
  try {
    govee = createGovee({ socketFactory })
    lamp = (await govee.lights({ refresh: true })).lights[0]
  } finally { global.setTimeout = originalSetTimeout }

  await govee.sendScreenColor({ id: lamp.id, brightness: 100, color: { hue: 240, saturation: 100 } }, 70, { smooth: true })
  await new Promise(resolve => originalSetTimeout(resolve, 24))
  await govee.sendScreenColor({ id: lamp.id, brightness: 60, color: { hue: 120, saturation: 100 } }, 70, { smooth: true })
  await new Promise(resolve => originalSetTimeout(resolve, 120))

  const colors = packets.filter(({ port, packet }) => port === 4003 && JSON.parse(packet.toString()).msg.cmd === 'colorwc')
    .map(({ packet }) => JSON.parse(packet.toString()).msg.data)
  assert.ok(colors.length >= 4, `expected multiple progressive color sends, got ${colors.length}`)
  assert.ok(colors[0].color.r >= 245 && colors[0].color.g <= 8 && colors[0].color.b <= 16,
    `the first step starts very close to the last known lamp color: ${JSON.stringify(colors[0].color)}`)
  assert.deepEqual(colors.at(-1).color, { r: 0, g: 153, b: 0 }, 'the latest retarget lands at its exact requested color')
  assert.equal(maxConcurrentColorSends, 1, 'progress steps never overlap on the LAN socket')
  assert.ok(colors.length <= 12, `new frames should retarget one transition, not queue many sends (${colors.length})`)
})

test('H6076 experimental segment stream enables once, coalesces to latest frame, and restores solid LAN control', async () => {
  const packets = []
  let holdFrame = false
  let heldFrameCallback
  let frameHeldResolve
  const frameHeld = new Promise(resolve => { frameHeldResolve = resolve })
  const raw = { msg: { cmd: 'scan', data: {
    ip: '192.168.1.50', device: '1F:80:C5:32:32:36:72:4E', sku: 'H6076', deviceName: 'H6076 floor lamp',
  } } }
  const originalSetTimeout = global.setTimeout
  const socketFactory = () => {
    const sock = new EventEmitter()
    sock.unref = () => {}
    sock.bind = (_port, callback) => callback()
    sock.addMembership = () => {}
    sock.setMulticastTTL = () => {}
    sock.close = () => sock.emit('close')
    sock.send = (buffer, port, address, callback) => {
      const packet = Buffer.from(buffer)
      const message = JSON.parse(packet.toString())
      packets.push({ message, port, address })
      if (port === 4001) sock.emit('message', Buffer.from(JSON.stringify(raw)), { address: '192.168.1.50', port: 4002 })
      if (port === 4003 && message.msg.cmd === 'devStatus') {
        sock.emit('message', Buffer.from(JSON.stringify({ msg: { cmd: 'devStatus', data: {
          onOff: 1, brightness: 100, color: { r: 255, g: 255, b: 255 }, colorTemInKelvin: 0,
        } } })), { address: '192.168.1.50', port: 4002 })
      }
      const pt = message.msg?.data?.pt
      if (holdFrame && port === 4003 && message.msg.cmd === 'razer' && !['uwABsQEK', 'uwABsQAL'].includes(pt)) {
        heldFrameCallback = callback
        frameHeldResolve()
        return
      }
      originalSetTimeout(() => callback?.(null), 0)
    }
    return sock
  }
  global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 1400 ? 0 : delay, ...args)
  let govee
  let lamp
  try {
    govee = createGovee({ socketFactory })
    lamp = (await govee.lights({ refresh: true })).lights[0]
  } finally { global.setTimeout = originalSetTimeout }

  const red = [{ hue: 0, saturation: 100, brightness: 100 }]
  const green = [{ hue: 120, saturation: 100, brightness: 100 }]
  const blue = [{ hue: 240, saturation: 100, brightness: 100 }]
  await govee.sendScreenSegments({ id: lamp.id, colors: red })
  holdFrame = true
  const first = govee.sendScreenSegments({ id: lamp.id, colors: green })
  await frameHeld
  const superseded = govee.sendScreenSegments({ id: lamp.id, colors: red })
  const latest = govee.sendScreenSegments({ id: lamp.id, colors: blue })
  holdFrame = false
  heldFrameCallback?.(null)
  await Promise.all([first, superseded, latest])
  let commands = packets.filter(({ port, message }) => port === 4003 && message.msg.cmd === 'razer')
  assert.equal(commands[0].message.msg.data.pt, 'uwABsQEK', 'turn on DreamView mode once')
  const frames = commands.filter(({ message }) => !['uwABsQEK', 'uwABsQAL'].includes(message.msg.data.pt))
  assert.equal(commands.filter(({ message }) => message.msg.data.pt === 'uwABsQEK').length, 1)
  assert.equal(frames.length, 3, 'the frame already in flight is followed by only the newest pending frame')
  const frame = Buffer.from(frames.at(-1).message.msg.data.pt, 'base64')
  assert.equal(frame.length, 259)
  assert.deepEqual([...frame.subarray(6, 9)], [0, 0, 255], 'the coalesced frame uses the latest blue target')
  await govee.stopScreenSegments({ id: lamp.id })
  await govee.setLight({ id: lamp.id, color: { hue: 0, saturation: 100 } })
  commands = packets.filter(({ port, message }) => port === 4003 && message.msg.cmd === 'razer')
  assert.equal(commands.at(-1).message.msg.data.pt, 'uwABsQAL', 'stop returns the lamp to documented solid-color LAN mode')
  assert.equal(packets.some(({ port, message }) => port === 4003 && message.msg.cmd === 'colorwc'), true)
  assert.throws(() => buildH6076SegmentPacket(Array.from({ length: 55 }, () => ({ r: 0, g: 0, b: 0 }))), /1 to 54/)
})

test('H6076 stop and immediate restart serialize mode-off before the new stream enable', async () => {
  const packets = []
  let holdFrame = false
  let heldFrameCallback
  let frameHeldResolve
  const frameHeld = new Promise(resolve => { frameHeldResolve = resolve })
  const raw = { msg: { cmd: 'scan', data: {
    ip: '192.168.1.50', device: '1F:80:C5:32:32:36:72:4E', sku: 'H6076', deviceName: 'H6076 floor lamp',
  } } }
  const originalSetTimeout = global.setTimeout
  const socketFactory = () => {
    const sock = new EventEmitter()
    sock.unref = () => {}
    sock.bind = (_port, callback) => callback()
    sock.addMembership = () => {}
    sock.setMulticastTTL = () => {}
    sock.close = () => sock.emit('close')
    sock.send = (buffer, port, address, callback) => {
      const packet = Buffer.from(buffer)
      const message = JSON.parse(packet.toString())
      packets.push({ message, port, address })
      if (port === 4001) sock.emit('message', Buffer.from(JSON.stringify(raw)), { address: '192.168.1.50', port: 4002 })
      if (port === 4003 && message.msg.cmd === 'devStatus') {
        sock.emit('message', Buffer.from(JSON.stringify({ msg: { cmd: 'devStatus', data: {
          onOff: 1, brightness: 100, color: { r: 255, g: 255, b: 255 }, colorTemInKelvin: 0,
        } } })), { address: '192.168.1.50', port: 4002 })
      }
      const pt = message.msg?.data?.pt
      if (holdFrame && port === 4003 && message.msg.cmd === 'razer' && !['uwABsQEK', 'uwABsQAL'].includes(pt)) {
        heldFrameCallback = callback
        frameHeldResolve()
        return
      }
      originalSetTimeout(() => callback?.(null), 0)
    }
    return sock
  }
  global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 1400 ? 0 : delay, ...args)
  let govee
  let lamp
  try {
    govee = createGovee({ socketFactory })
    lamp = (await govee.lights({ refresh: true })).lights[0]
  } finally { global.setTimeout = originalSetTimeout }

  await govee.sendScreenSegments({ id: lamp.id, colors: [{ hue: 0, saturation: 100, brightness: 100 }] })
  holdFrame = true
  const activeFrame = govee.sendScreenSegments({ id: lamp.id, colors: [{ hue: 120, saturation: 100, brightness: 100 }] })
  await frameHeld
  const stopped = govee.stopScreenSegments({ id: lamp.id })
  const restarted = govee.sendScreenSegments({ id: lamp.id, colors: [{ hue: 240, saturation: 100, brightness: 100 }] })
  holdFrame = false
  heldFrameCallback?.(null)
  await Promise.all([activeFrame, stopped, restarted])
  const sequence = packets.filter(({ port, message }) => port === 4003 && message.msg.cmd === 'razer')
    .map(({ message }) => message.msg.data.pt)
  const off = sequence.lastIndexOf('uwABsQAL')
  const reenable = sequence.lastIndexOf('uwABsQEK')
  const lastFrame = sequence.at(-1)
  assert.ok(off > 0 && reenable > off, `mode-off must precede new mode-enable: ${sequence.join(',')}`)
  assert.deepEqual([...Buffer.from(lastFrame, 'base64').subarray(6, 9)], [0, 0, 255], 'latest restarted frame is blue')
  assert.ok(reenable < sequence.length - 1, 'new frame is sent only after the fresh mode-enable')
})
