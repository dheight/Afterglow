'use strict'

const { randomUUID } = require('node:crypto')
const { realpath, readdir, stat, open } = require('node:fs/promises')
const { basename, extname, isAbsolute, join, relative, sep } = require('node:path')
const textExtensions = new Set(['.txt','.md','.log','.csv','.tsv','.json','.xml','.html','.js','.css','.py','.yaml','.yml','.ini','.toml','.cjs','.mjs','.ps1','.sql'])
const textLimit = 512 * 1024

function createFileBrowser({ mediaType, external, readLastFolder = () => undefined, writeLastFolder = () => {} }) {
  const roots = new Map()
  async function choose(file) {
    const root = await realpath(file)
    if (!(await stat(root)).isDirectory()) throw new Error('Choose a folder.')
    const key = randomUUID()
    roots.set(key, root)
    if (roots.size > 64) roots.delete(roots.keys().next().value)
    writeLastFolder(root)
    return { key, name: basename(root) || root }
  }

  async function preferredFolder(fallback) {
    const remembered = readLastFolder()
    if (typeof remembered === 'string' && remembered) {
      try {
        const canonical = await realpath(remembered)
        if ((await stat(canonical)).isDirectory()) return canonical
      } catch {}
    }
    const canonicalFallback = await realpath(fallback)
    if (!(await stat(canonicalFallback)).isDirectory()) throw new Error('The Desktop folder is unavailable.')
    return canonicalFallback
  }

  async function initial(fallback) {
    return choose(await preferredFolder(fallback))
  }

  async function resolve(key, parts) {
    const root = roots.get(key)
    if (!root) throw new Error('Choose a folder to grant access.')
    if (!Array.isArray(parts) || parts.length > 96 ||
        parts.some(name => typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/:\0]/.test(name))) {
      throw new Error('Invalid folder or file name.')
    }
    const file = await realpath(join(root, ...parts))
    const child = relative(root, file)
    if (child === '..' || child.startsWith('..' + sep) || isAbsolute(child)) throw new Error('That item leads outside the chosen folder.')
    return file
  }

  async function list(key, parts) {
    const file = await resolve(key, parts)
    const rows = (await readdir(file, {withFileTypes:true})).filter(item => item.isDirectory() || item.isFile())
      .map(item => ({name:item.name, directory:item.isDirectory()}))
      .sort((a,b) => Number(b.directory)-Number(a.directory) || a.name.localeCompare(b.name, undefined, {numeric:true}))
    return rows
  }

  async function preview(key, parts, previousVersion) {
    const file = await resolve(key, parts)
    const details = await stat(file)
    if (!details.isFile()) throw new Error('Select a file.')
    const version = [details.ino, details.size, details.mtimeMs, details.ctimeMs].join(':')
    if (version === previousVersion) return {version, unchanged:true}
    const type = mediaType(file)
    if (type) {
      const url = 'overlay-media://files/' + key + '/' + parts.map(encodeURIComponent).join('/') + '?v=' + encodeURIComponent(version)
      return {version, kind:type.split('/')[0], url}
    }
    if (!textExtensions.has(extname(file).toLowerCase())) throw new Error('This format opens externally.')
    if (details.size > textLimit) throw new Error('Text previews support files up to 512 KiB. Open this file externally.')
    const handle = await open(file, 'r')
    try {
      const bytes = Buffer.alloc(textLimit + 1)
      const {bytesRead} = await handle.read(bytes, 0, bytes.length, 0)
      if (bytesRead > textLimit) throw new Error('The file grew beyond the preview limit.')
      return {version, kind:'text', text:new TextDecoder().decode(bytes.subarray(0, bytesRead))}
    } finally { await handle.close() }
  }

  async function openExternal(key,parts) {
    const file = await resolve(key,parts)
    if (!(await stat(file)).isFile()) throw new Error('Select a file.')
    const issue = await external(file)
    if (issue) throw new Error(issue)
  }

  async function media(url) {
    const [key,...encoded] = url.pathname.slice(1).split('/')
    return resolve(key, encoded.map(decodeURIComponent))
  }

  return {choose,initial,preferredFolder,list,preview,openExternal,media}
}

module.exports = { createFileBrowser }
