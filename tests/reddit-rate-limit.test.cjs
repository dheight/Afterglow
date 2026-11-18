const test = require('node:test')
const assert = require('node:assert/strict')
const { fetchMapFeed } = require('../map-feed-data.cjs')

function fixture(redditPageLoader) {
  return (type, args) => fetchMapFeed(type, args, {
    apiResult: (_key, _ttl, load) => load(), fetch: async () => { throw new Error('unexpected network fetch') }, redditPageLoader,
  })
}

test('Reddit slideshow delegates the rendered page to the injected loader, not JSON listing endpoints', async () => {
  const calls = []
  const result = { slides: [{ image: 'https://i.redd.it/example.jpg', title: 'Rendered post' }], after: 't3_next' }
  const request = fixture(async options => { calls.push(options); return result })
  assert.equal(await request('redditSlideshow', { source: 'r/news+games' }), result)
  assert.deepEqual(calls, [{ source: 'r/news+games', after: undefined }])
  assert.equal(await request('redditSlideshow', { source: 'u/example_user', after: 't3_next' }), result)
  assert.deepEqual(calls[1], { source: 'user/example_user/submitted', after: 't3_next' })
})

test('valid subreddit pages do not surface obsolete listing JSON 404 errors', async () => {
  let calls = 0
  const request = fixture(async () => { calls++; return { slides: [{ video: 'https://v.redd.it/a/DASH_720.mp4' }] } })
  const page = await request('redditSlideshow', { source: 'r/news' })
  assert.equal(calls, 1)
  assert.equal(page.slides[0].video, 'https://v.redd.it/a/DASH_720.mp4')
})

test('invalid subreddit and cursor values are rejected before page loading', async () => {
  let calls = 0
  const request = fixture(async () => { calls++ })
  assert.throws(() => request('redditSlideshow', { source: 'https://example.com/feed' }), /Enter r/)
  assert.throws(() => request('redditSlideshow', { source: 'r/games', after: '../other' }), /cursor/)
  assert.equal(calls, 0)
})

test('missing loader reports integration unavailable, never falls back to anonymous JSON', async () => {
  const request = (type, args) => fetchMapFeed(type, args, { fetch: async () => { throw new Error('unexpected network fetch') } })
  assert.throws(() => request('redditSlideshow', { source: 'r/news' }), /page loading is unavailable/)
})
