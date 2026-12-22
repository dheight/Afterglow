'use strict'

const { Resolver } = require('node:dns').promises
const { execFile } = require('node:child_process')
const { readFile } = require('node:fs/promises')
const { isIP } = require('node:net')
const { win32 } = require('node:path')
const { promisify } = require('node:util')

const run = promisify(execFile)
const MAX_NEIGHBORS = 128
const OPTIONS = { windowsHide: true, timeout: 3500, maxBuffer: 256 * 1024 }
const MAX_PING_TARGETS = 16
const PING_CONCURRENCY = 8
const PING_TIMEOUT_MS = 700

function privateAddress(address) {
  const family = typeof address === 'string' ? isIP(address) : 0
  if (family === 4) {
    const [a, b] = address.split('.').map(Number)
    return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31
  }
  return family === 6 && /^(?:fc|fd)[\da-f]{2}:/i.test(address)
}

function parsePingLatency(output) {
  const match = String(output || '').match(/(?:time|zeit|temps|tiempo|tempo|tijd|tid)\s*[=<]\s*(\d+(?:[.,]\d+)?)\s*ms/i)
  if (!match) return null
  if (match[0].includes('<')) return 0.5
  const value = Number(match[1].replace(',', '.'))
  return Number.isFinite(value) ? Math.max(0, Math.round(value * 10) / 10) : null
}

function pingArguments(address, platform = process.platform) {
  if (!privateAddress(address)) return null
  const family = isIP(address)
  if (platform === 'win32') return ['-n', '1', '-w', '450', ...(family === 6 ? ['-6'] : []), address]
  if (platform === 'darwin') return ['-n', ...(family === 6 ? ['-6'] : []), '-c', '1', '-W', '450', address]
  return ['-n', ...(family === 6 ? ['-6'] : []), '-c', '1', '-W', '1', address]
}

async function probeLatency(address, { platform = process.platform, exec = run } = {}) {
  const args = pingArguments(address, platform)
  if (!args) return null
  try {
    const { stdout, stderr } = await exec('ping', args, {
      windowsHide: true, shell: false, timeout: PING_TIMEOUT_MS, maxBuffer: 16 * 1024,
    })
    return parsePingLatency(stdout || stderr)
  } catch {
    return null
  }
}

async function probeLatencies(addresses, options = {}) {
  const unique = [...new Set((Array.isArray(addresses) ? addresses : []).filter(privateAddress))].slice(0, MAX_PING_TARGETS)
  const results = new Map()
  let cursor = 0
  async function worker() {
    while (cursor < unique.length) {
      const address = unique[cursor++]
      results.set(address, await probeLatency(address, options))
    }
  }
  await Promise.all(Array.from({ length: Math.min(PING_CONCURRENCY, unique.length) }, worker))
  return results
}

function normalize(rows) {
  const neighbors = new Map()
  for (const { address, mac, interface: adapter, state } of rows) {
    if (typeof address !== 'string' || typeof mac !== 'string' || typeof adapter !== 'string') continue
    const ip = address.toLowerCase()
    const family = isIP(ip)
    if (!family || (family === 4 && /^(?:0|127|22[4-9]|23\d|24\d|25\d)\./.test(ip)) ||
        (family === 6 && (/^ff|^::$|^::1$/.test(ip)))) continue
    const bytes = mac.toLowerCase().split(/[:-]/)
    if (bytes.length !== 6 || bytes.some((byte) => !/^[0-9a-f]{1,2}$/.test(byte))) continue
    if (bytes.every((byte) => Number.parseInt(byte, 16) === 0) || Number.parseInt(bytes[0], 16) & 1) continue
    const key = ip + '%' + adapter
    neighbors.set(key, {
      address: ip, mac: bytes.map((byte) => byte.padStart(2, '0')).join(':'),
      interface: adapter.slice(0, 100),
      state: typeof state === 'string' && state ? state.toLowerCase().slice(0, 20) : 'cached',
    })
    if (neighbors.size >= MAX_NEIGHBORS) break
  }
  return [...neighbors.values()].sort((a, b) => a.address.localeCompare(b.address, undefined, { numeric: true }))
}

function parseWindows(source) {
  const rows = JSON.parse(source.replace(/^\uFEFF/, ''))
  if (!Array.isArray(rows)) return []
  return normalize(rows.map((entry) => ({
    address: entry.IPAddress,
    mac: entry.LinkLayerAddress,
    interface: entry.InterfaceAlias,
    state: entry.State,
  })))
}

function parseIp(source) {
  const rows = JSON.parse(source)
  if (!Array.isArray(rows)) return []
  return normalize(rows.map((entry) => ({ address: entry.dst, mac: entry.lladdr, interface: entry.dev,
    state: Array.isArray(entry.state) ? entry.state.join(' ') : entry.state })))
}

function parseProc(source) {
  return normalize(source.split(/\r?\n/).slice(1).map((row) => {
    const [address, , flags, mac, , adapter] = row.trim().split(/\s+/)
    return { address, mac, interface: adapter, state: Number(flags) & 2 ? 'cached' : 'incomplete' }
  }))
}

function parseArp(source) {
  return normalize(source.split(/\r?\n/).map((row) => {
    const match = row.match(/\(([^)]+)\)\s+at\s+(\S+)\s+on\s+(\S+)/)
    return { address: match?.[1], mac: match?.[2], interface: match?.[3], state: 'cached' }
  }))
}

async function readCache({ platform = process.platform, exec = run, read = readFile } = {}) {
  try {
    if (platform === 'win32') {
      const powershell = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      const command = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; " +
        "$data=@(Get-NetNeighbor | Select-Object -First 512 IPAddress,LinkLayerAddress,InterfaceAlias,@{Name='State';Expression={$_.State.ToString()}}); " +
        'ConvertTo-Json -InputObject $data -Compress'
      const { stdout } = await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', command], OPTIONS)
      return parseWindows(stdout)
    }
    if (platform === 'darwin') {
      const { stdout } = await exec('/usr/sbin/arp', ['-an'], OPTIONS)
      return parseArp(stdout)
    }
    if (platform === 'linux') {
      try {
        const { stdout } = await exec('ip', ['-json', 'neigh'], OPTIONS)
        return parseIp(stdout)
      } catch {
        return parseProc(await read('/proc/net/arp', 'utf8'))
      }
    }
  } catch {
    // Neighbor cache access can be absent on a machine or blocked by policy.
  }
  return []
}

const nameCache = new Map()
const privateIP = (address) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|f[cd][\da-f]{2}:)/i.test(address)

async function enrichNames(rows, resolver) {
  const queued = rows.filter(({ address }) => privateIP(address))
  const maxQueries = 20
  let queries = 0
  async function resolveBatch() {
    while (queued.length && queries < maxQueries) {
      const entry = queued.shift()
      const key = entry.address + '%' + entry.mac
      const cached = nameCache.get(key)
      if (cached?.expires > Date.now()) {
        if (cached.name) entry.name = cached.name
        continue
      }
      queries++
      let name = ''
      try {
        const names = await resolver.reverse(entry.address)
        name = names.find((value) => typeof value === 'string' && /^[\w.-]{1,253}$/.test(value))?.replace(/\.$/, '') || ''
      } catch {
        // Local DNS may have no PTR record for a discovered device.
      }
      if (name) entry.name = name
      if (nameCache.size >= 512) nameCache.delete(nameCache.keys().next().value)
      nameCache.set(key, { name, expires: Date.now() + (name ? 300000 : 60000) })
    }
  }
  await Promise.all(Array.from({ length: 8 }, resolveBatch))
  for (const entry of queued) {
    const cached = nameCache.get(entry.address + '%' + entry.mac)
    if (cached?.expires > Date.now() && cached.name) entry.name = cached.name
  }
  return rows
}

async function readNeighbors(options = {}) {
  const rows = await readCache(options)
  const resolver = options.resolver || new Resolver({ timeout: 350, tries: 1 })
  return enrichNames(rows, resolver)
}

module.exports = { readNeighbors, parseWindows, parseIp, parseProc, parseArp, privateAddress, parsePingLatency, pingArguments, probeLatency, probeLatencies,
  MAX_PING_TARGETS, PING_CONCURRENCY, PING_TIMEOUT_MS }
