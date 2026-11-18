'use strict'

const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const test = require('node:test')
const { createLifx, encodePacket } = require('../lifx.cjs')

test('validated preview colors use unacknowledged immediate packets without discovery reloads', async () => {
  const id = '000000000001'
  const screenPackets = []
  const sockets = []
  const socketFactory = () => {
    const socket = new EventEmitter()
    sockets.push(socket)
    socket.unref = () => {}
    socket.setBroadcast = () => {}
    socket.bind = (_port, callback) => callback()
    socket.close = () => socket.emit('close')
    socket.send = (packet, port, address, callback) => {
      const type = packet.readUInt16LE(32)
      const source = packet.readUInt32LE(4)
      if (type === 2) {
        const payload = Buffer.alloc(5)
        payload[0] = 1
        payload.writeUInt32LE(56701, 1)
        socket.emit('message', encodePacket({ source, sequence: 0, type: 3, target: id, payload }),
          { address: '192.168.1.2', port: 56700 })
      } else if (type === 101) {
        const payload = Buffer.alloc(52)
        payload.writeUInt16LE(65535, 4)
        payload.writeUInt16LE(3500, 6)
        payload.writeUInt16LE(65535, 10)
        Buffer.from('QA bulb').copy(payload, 12)
        socket.emit('message', encodePacket({ source, sequence: packet[23], type: 107, target: id, payload }),
          { address: '192.168.1.2', port: 56701 })
      } else if (type === 102) {
        screenPackets.push({ packet: Buffer.from(packet), port, address })
      }
      callback?.(null)
    }
    return socket
  }
  const lifx = createLifx({ socketFactory, readInterfaces: () => ({}) })
  const originalSetTimeout = global.setTimeout
  global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 1450 ? 0 : delay, ...args)
  try {
    const found = await lifx.lights({ refresh: true })
    assert.equal(found.lights.length, 1)
    assert.equal(found.lights[0].id, id)
    assert.equal((await lifx.previewColor({ id, color: { hue: 225, saturation: 76, kelvin: 4200 } })), true)
    assert.equal(sockets.length, 2, 'discovery uses one socket and preview reuses one screen socket')
    assert.equal(screenPackets.length, 1)
    const { packet } = screenPackets[0]
    assert.equal(packet.readUInt16LE(32), 102)
    assert.equal(packet[22], 0, 'preview color packet does not request an acknowledgement')
    assert.equal(packet.subarray(8, 14).toString('hex'), id)
    const payload = packet.subarray(36)
    assert.equal(payload.readUInt16LE(1), Math.round(225 * 65536 / 360))
    assert.equal(payload.readUInt16LE(3), Math.round(76 * 65535 / 100))
    assert.equal(payload.readUInt32LE(9), 0, 'preview color packet transitions immediately')
    await assert.rejects(lifx.previewColor({ id: 'bad', color: { hue: 10, saturation: 50 } }), /Select a discovered LIFX light/)
    await assert.rejects(lifx.previewColor({ id, color: { hue: 361, saturation: 50 } }), /valid LIFX preview color/)
  } finally {
    global.setTimeout = originalSetTimeout
  }
})
