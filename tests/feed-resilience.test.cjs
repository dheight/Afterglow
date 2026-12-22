const test = require('node:test')
const assert = require('node:assert/strict')
const { createFeedResilience } = require('../feed-resilience.cjs')

test('outages back off, retain last good data and recover', async () => {
  let time = 1000, calls = 0
  const load = createFeedResilience({ now: () => time, baseDelay: 100, maxDelay: 400 })
  const good = async () => { calls++; return { events: [1] } }
  const bad = async () => { calls++; throw new Error('Could not reach NASA EONET. Check your connection and try again.') }
  await load('nasa', good)
  let result = await load('nasa', bad)
  assert.deepEqual(result.events, [1])
  assert.equal(result.stale, true)
  assert.equal(result.retryAt, 1100)
  await load('nasa', bad)
  assert.equal(calls, 2)
  time = 1100
  result = await load('nasa', bad)
  assert.equal(result.retryAt, 1300)
  time = 1300
  assert.deepEqual(await load('nasa', good), { events: [1] })
})

test('concurrent requests share one load and programming errors still surface', async () => {
  const load = createFeedResilience()
  let calls = 0
  const loader = async () => { calls++; return { events: [] } }
  await Promise.all([load('gdacs', loader), load('gdacs', loader)])
  assert.equal(calls, 1)
  await assert.rejects(load('gdacs', async () => { throw new Error('Unexpected shape') }), /Unexpected shape/)
})
