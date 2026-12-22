'use strict'

const { inflateRawSync } = require('node:zlib')
const { extname } = require('node:path')

const MAX_COMIC_ARCHIVE_BYTES = 128 * 1024 * 1024
const MAX_COMIC_PAGE_BYTES = 32 * 1024 * 1024
const MAX_COMIC_PAGES = 600
const MAX_COMIC_ENTRIES = 5000
const comicImageTypes = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'],
  ['.webp', 'image/webp'], ['.gif', 'image/gif'],
])

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let value = 0; value < 256; value++) {
    let current = value
    for (let bit = 0; bit < 8; bit++) current = current & 1 ? (current >>> 1) ^ 0xedb88320 : current >>> 1
    table[value] = current >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (const value of bytes) crc = crcTable[(crc ^ value) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function comicEntries(archive) {
  if (!Buffer.isBuffer(archive) || archive.length === 0 || archive.length > MAX_COMIC_ARCHIVE_BYTES) {
    throw new Error('Comic archive is empty or exceeds the 128 MiB reader limit.')
  }
  if (archive.length < 22) throw new Error('This file is not a supported CBZ/ZIP archive.')
  const searchStart = Math.max(0, archive.length - 22 - 0xffff)
  let endOffset = -1
  for (let offset = archive.length - 22; offset >= searchStart; offset--) {
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      endOffset = offset
      break
    }
  }
  if (endOffset < 0) throw new Error('This file is not a supported CBZ/ZIP archive.')
  const disk = archive.readUInt16LE(endOffset + 4)
  const directoryDisk = archive.readUInt16LE(endOffset + 6)
  const diskEntries = archive.readUInt16LE(endOffset + 8)
  const totalEntries = archive.readUInt16LE(endOffset + 10)
  const directorySize = archive.readUInt32LE(endOffset + 12)
  const directoryOffset = archive.readUInt32LE(endOffset + 16)
  const commentLength = archive.readUInt16LE(endOffset + 20)
  if (disk || directoryDisk || diskEntries !== totalEntries || totalEntries === 0xffff ||
      directorySize === 0xffffffff || directoryOffset === 0xffffffff || totalEntries > MAX_COMIC_ENTRIES ||
      endOffset + 22 + commentLength > archive.length || directoryOffset + directorySize > endOffset) {
    throw new Error('Multi-disk, ZIP64, or oversized comic archives are not supported.')
  }

  const entries = []
  let cursor = directoryOffset
  const directoryEnd = directoryOffset + directorySize
  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > directoryEnd || archive.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Comic archive has an invalid file directory.')
    }
    const flags = archive.readUInt16LE(cursor + 8)
    const method = archive.readUInt16LE(cursor + 10)
    const crc = archive.readUInt32LE(cursor + 16)
    const compressedSize = archive.readUInt32LE(cursor + 20)
    const uncompressedSize = archive.readUInt32LE(cursor + 24)
    const nameLength = archive.readUInt16LE(cursor + 28)
    const extraLength = archive.readUInt16LE(cursor + 30)
    const entryCommentLength = archive.readUInt16LE(cursor + 32)
    const localOffset = archive.readUInt32LE(cursor + 42)
    const recordEnd = cursor + 46 + nameLength + extraLength + entryCommentLength
    if (recordEnd > directoryEnd || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
        localOffset === 0xffffffff) throw new Error('Comic archive contains an unsupported ZIP64 entry.')
    const nameBytes = archive.subarray(cursor + 46, cursor + 46 + nameLength)
    const name = nameBytes.toString(flags & 0x800 ? 'utf8' : 'latin1').replace(/\\/g, '/')
    const normalized = name.replace(/^\.\//, '')
    const unsafeName = normalized.startsWith('/') || /^[a-z]:/i.test(normalized) || normalized.split('/').includes('..')
    const type = comicImageTypes.get(extname(normalized).toLowerCase())
    if (!unsafeName && type && !normalized.endsWith('/') && !(flags & 1) && [0, 8].includes(method) &&
        compressedSize <= MAX_COMIC_PAGE_BYTES && uncompressedSize > 0 && uncompressedSize <= MAX_COMIC_PAGE_BYTES) {
      entries.push({ name: normalized, type, method, crc, compressedSize, uncompressedSize, localOffset })
    }
    cursor = recordEnd
  }
  if (cursor !== directoryEnd) throw new Error('Comic archive directory length did not match its entries.')
  entries.sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }))
  if (!entries.length) throw new Error('No supported image pages were found in this CBZ/ZIP file.')
  if (entries.length > MAX_COMIC_PAGES) throw new Error('This comic has more than 600 image pages.')
  return entries
}

function inspectComicArchive(archive) {
  return comicEntries(archive).map(({ name, type }) => ({ name, type }))
}

function extractComicPage(archive, pageIndex) {
  const entries = comicEntries(archive)
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= entries.length) {
    throw new Error('Choose a page in this comic.')
  }
  const entry = entries[pageIndex]
  const offset = entry.localOffset
  if (offset + 30 > archive.length || archive.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error('Comic page has an invalid ZIP header.')
  }
  const nameLength = archive.readUInt16LE(offset + 26)
  const extraLength = archive.readUInt16LE(offset + 28)
  const dataOffset = offset + 30 + nameLength + extraLength
  const dataEnd = dataOffset + entry.compressedSize
  if (dataEnd > archive.length) throw new Error('Comic page is truncated.')
  const compressed = archive.subarray(dataOffset, dataEnd)
  let bytes
  try {
    bytes = entry.method === 0 ? Buffer.from(compressed)
      : inflateRawSync(compressed, { maxOutputLength: MAX_COMIC_PAGE_BYTES })
  } catch {
    throw new Error('Could not decompress this comic page.')
  }
  if (bytes.length !== entry.uncompressedSize || crc32(bytes) !== entry.crc) {
    throw new Error('Comic page failed its integrity check.')
  }
  return { name: entry.name, type: entry.type, bytes }
}

module.exports = {
  MAX_COMIC_ARCHIVE_BYTES,
  MAX_COMIC_PAGE_BYTES,
  MAX_COMIC_PAGES,
  extractComicPage,
  inspectComicArchive,
}
