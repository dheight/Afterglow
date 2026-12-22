'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  privateAddress, parsePingLatency, pingArguments, probeLatency, probeLatencies,
  MAX_PING_TARGETS, PING_CONCURRENCY, PING_TIMEOUT_MS,
} = require('../network-neighbors.cjs')
const { createLocalServices } = require('../local-services.cjs')

test('latency probes accept only private IPv4 and IPv6 ULA targets', () => {
  assert.equal(privateAddress('192.168.1.10'), true)
  assert.equal(privateAddress('172.20.0.1'), true)
  assert.equal(privateAddress('fd12:3456::1'), true)
  assert.equal(privateAddress('8.8.8.8'), false)
  assert.equal(privateAddress('fe80::1'), false)
  assert.equal(pingArguments('8.8.8.8'), null)
  assert.deepEqual(pingArguments('10.0.0.4', 'win32'), ['-n', '1', '-w', '450', '10.0.0.4'])
  assert.deepEqual(pingArguments('fd12::1', 'darwin'), ['-n', '-6', '-c', '1', '-W', '450', 'fd12::1'])
})

test('ping output parses decimal, sub-millisecond and localized decimal-comma values', () => {
  assert.equal(parsePingLatency('Reply from 10.0.0.4: time=0.42ms TTL=64'), 0.4)
  assert.equal(parsePingLatency('time<1ms'), 0.5)
  assert.equal(parsePingLatency('Zeit=12,7 ms'), 12.7)
  assert.equal(parsePingLatency('Request timed out.'), null)
})

test('probe uses shell-free bounded process execution and returns null on timeout/error', async () => {
  let call
  const result = await probeLatency('10.0.0.4', {
    platform: 'win32',
    exec: async (...args) => { call = args; return { stdout: 'time=2ms' } },
  })
  assert.equal(result, 2)
  assert.equal(call[0], 'ping')
  assert.deepEqual(call[1], ['-n', '1', '-w', '450', '10.0.0.4'])
  assert.equal(call[2].shell, false)
  assert.equal(call[2].timeout, PING_TIMEOUT_MS)
  assert.equal(await probeLatency('10.0.0.4', { exec: async () => { throw new Error('timeout') } }), null)
  assert.equal(await probeLatency('public.example', { exec: async () => assert.fail('invalid targets are never probed') }), null)
})

test('batch probing caps its target count and limits concurrency', async () => {
  const addresses = Array.from({ length: MAX_PING_TARGETS + 5 }, (_, index) => `10.0.0.${index + 1}`)
  let active = 0
  let peak = 0
  const results = await probeLatencies(addresses, {
    exec: async (_command, args) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 2))
      active--
      return { stdout: `time=${Number(args.at(-1).split('.').at(-1))}ms` }
    },
  })
  assert.equal(results.size, MAX_PING_TARGETS)
  assert.ok(peak <= PING_CONCURRENCY)
  assert.equal(results.has(addresses.at(-1)), false)
  assert.equal(results.get('10.0.0.1'), 1)
})

test('network service includes measured RTT on observed and pinned nodes', async () => {
  const config = {}
  const services = createLocalServices({
    safeStorage: { isAsyncEncryptionAvailable: async () => false },
    fetch: async () => assert.fail('network map does not request remote data'),
    readConfig: () => config,
    writeConfig: (next) => Object.assign(config, next),
    probe: async () => true,
    neighbors: async () => [{ address: '10.0.0.8', mac: '02:00:00:00:00:08', interface: 'lan', state: 'reachable' }],
    probeLatency: async (addresses) => new Map(addresses.map((address) => [address, address.endsWith('.8') ? 3.2 : null])),
  })
  services.setDevices([{ name: 'Pinned printer', address: '10.0.0.8', port: 9100 }])
  const payload = await services.load('network')
  assert.equal(payload.neighbors[0].latencyMs, 3.2)
  assert.equal(payload.devices[0].latencyMs, 3.2)
  assert.equal(payload.devices[0].reachable, true)
})
