'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { deflateRawSync } = require('node:zlib')
const { extractComicPage, inspectComicArchive } = require('../jellyfin-comics.cjs')

function crc32(bytes) {
  let crc = 0xffffffff
  for (const value of bytes) {
    crc ^= value
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

function zip(files) {
  const local = []
  const directory = []
  let offset = 0
  for (const [name, input] of files) {
    const nameBytes = Buffer.from(name)
    const data = Buffer.from(input.bytes)
    const compressed = input.method === 8 ? deflateRawSync(data) : data
    const checksum = crc32(data)
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(0x800, 6)
    header.writeUInt16LE(input.method || 0, 8)
    header.writeUInt32LE(checksum, 14)
    header.writeUInt32LE(compressed.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(nameBytes.length, 26)
    local.push(header, nameBytes, compressed)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x800, 8)
    central.writeUInt16LE(input.method || 0, 10)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    directory.push(central, nameBytes)
    offset += header.length + nameBytes.length + compressed.length
  }
  const directoryBytes = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directoryBytes.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, directoryBytes, end])
}

test('CBZ pages are naturally sorted and extract stored and deflated image data', () => {
  const archive = zip([
    ['pages/10.jpg', { bytes: Buffer.from('page ten') }],
    ['pages/2.png', { bytes: Buffer.from('page two'), method: 8 }],
    ['ComicInfo.xml', { bytes: Buffer.from('<ComicInfo/>') }],
  ])
  assert.deepEqual(inspectComicArchive(archive), [
    { name: 'pages/2.png', type: 'image/png' },
    { name: 'pages/10.jpg', type: 'image/jpeg' },
  ])
  assert.deepEqual(extractComicPage(archive, 0).bytes, Buffer.from('page two'))
  assert.deepEqual(extractComicPage(archive, 1).bytes, Buffer.from('page ten'))
})

test('CBZ rejects invalid pages, corrupt data, and non-ZIP input', () => {
  const archive = zip([['1.jpg', { bytes: Buffer.from('page') }]])
  assert.throws(() => extractComicPage(archive, -1), /Choose a page/)
  assert.throws(() => extractComicPage(archive, 1), /Choose a page/)
  const corrupt = Buffer.from(archive)
  corrupt[35] ^= 0xff
  assert.throws(() => extractComicPage(corrupt, 0), /integrity check/)
  assert.throws(() => inspectComicArchive(Buffer.alloc(22)), /not a supported CBZ\/ZIP/)
})

