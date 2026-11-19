const test = require('node:test')
const assert = require('node:assert/strict')
const { fetchMapFeed, redditListingSlides, redditListingUrl } = require('../map-feed-data.cjs')

function listingFixture(children, after) {
  if (arguments.length < 2) after = 't3_next'
  return { data: { after, children: children.map(data => ({ kind: 't3', data })) } }
}

test('Reddit uses one anonymous public listing request and never accesses a page loader', async () => {
  const calls = []
  const listing = listingFixture([
    { title: 'Photo', permalink: '/r/news/comments/photo/post/', url_overridden_by_dest: 'https://i.redd.it/photo.jpg' },
    { title: 'Clip', is_video: true, permalink: '/r/news/comments/clip/post/',
      secure_media: { reddit_video: { fallback_url: 'https://v.redd.it/clip/DASH_720.mp4' } } },
    { title: 'RedGIF', url: 'https://www.redgifs.com/watch/quickclip' },
    ...Array.from({ length: 7 }, (_, index) => ({ title: 'Extra ' + index, url: 'https://i.redd.it/extra-' + index + '.jpg' })),
  ])
  const dependencies = {
    fetch: async (url, options) => { calls.push({ url: String(url), options }); return Response.json(listing) },
    jsonFetch: () => { throw new Error('Reddit should use the bounded listing transport') },
    apiResult: () => { throw new Error('Reddit listing should not be cached or retried') },
  }
  Object.defineProperty(dependencies, 'redditPageLoader', { get() { throw new Error('hidden BrowserWindow path was accessed') } })

  const page = await fetchMapFeed('redditSlideshow', { source: 'r/news', after: 't3_previous' }, dependencies)

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://www.reddit.com/r/news.json?raw_json=1&limit=10&after=t3_previous')
  assert.equal(calls[0].options.credentials, 'omit')
  assert.equal(calls[0].options.redirect, 'manual')
  assert.equal(calls[0].options.headers.Accept, 'application/json')
  assert.match(calls[0].options.headers['User-Agent'], /AfterglowOverlay/)
  assert.equal(calls[0].options.signal.aborted, false)
  assert.equal(page.after, 't3_next')
  assert.deepEqual(page.slides.map(slide => slide.embed || slide.video || slide.image), [
    'https://i.redd.it/photo.jpg', 'https://v.redd.it/clip/DASH_720.mp4', 'https://www.redgifs.com/ifr/quickclip',
    ...Array.from({ length: 7 }, (_, index) => 'https://i.redd.it/extra-' + index + '.jpg'),
  ])
})

test('listing normalization handles previews, galleries, video fallback URLs, and cursors', () => {
  const page = redditListingSlides(listingFixture([
    { title: 'Preview', preview: { images: [{ source: { url: 'https://preview.redd.it/full.webp' }, resolutions: [
      { width: 320, url: 'https://preview.redd.it/small.webp' },
    ] }] } },
    { title: 'Gallery', gallery_data: { items: [{ media_id: 'one' }, { media_id: 'two' }] }, media_metadata: {
      one: { s: { u: 'https://i.redd.it/one.jpg' } }, two: { s: { u: 'https://i.redd.it/two.gif' } },
    } },
    { title: 'Video', is_video: true, media: { reddit_video: { fallback_url: 'https://v.redd.it/a/DASH_720.mp4' } } },
  ], 't3_cursor'))
  assert.equal(page.after, 't3_cursor')
  assert.deepEqual(page.slides.map(slide => slide.video || slide.image), [
    'https://preview.redd.it/full.webp', 'https://i.redd.it/one.jpg', 'https://i.redd.it/two.gif',
    'https://v.redd.it/a/DASH_720.mp4',
  ])
})

test('subreddit and user listings preserve validated source and after cursor', async () => {
  const requests = []
  const tenPosts = Array.from({ length: 10 }, (_, index) => ({ title: 'Post ' + index, url: 'https://i.redd.it/post-' + index + '.png' }))
  const fetch = async url => { requests.push(String(url)); return Response.json(listingFixture(tenPosts)) }
  await fetchMapFeed('redditSlideshow', { source: 'r/news+games', after: 't3_combined' }, { fetch })
  await fetchMapFeed('redditSlideshow', { source: 'u/example_user', after: 't3_next' }, { fetch })
  assert.deepEqual(requests, [
    'https://www.reddit.com/r/news+games.json?raw_json=1&limit=10&after=t3_combined',
    'https://www.reddit.com/user/example_user/submitted.json?raw_json=1&limit=10&after=t3_next',
  ])
  assert.equal(redditListingUrl('r/news', 't3_cursor'), 'https://www.reddit.com/r/news.json?raw_json=1&limit=10&after=t3_cursor')
})

test('each Reddit listing page contributes at most ten media slides', () => {
  const children = Array.from({ length: 14 }, (_, index) => ({
    title: 'Photo ' + index, url: 'https://i.redd.it/photo-' + index + '.jpg',
  }))
  assert.equal(redditListingSlides(listingFixture(children)).slides.length, 10)
})

test('sparse text listings follow only a bounded number of same-source cursors to fill a batch', async () => {
  const cursors = ['t3_one', 't3_two', undefined]
  let calls = 0
  const page = await fetchMapFeed('redditSlideshow', { source: 'r/aa+bb' }, {
    fetch: async url => {
      const parsed = new URL(url)
      const expected = calls === 0 ? undefined : 't3_' + (calls === 1 ? 'one' : 'two')
      assert.equal(parsed.searchParams.get('after') || undefined, expected)
      const cursor = cursors[calls]
      const slide = { title: 'Photo ' + calls, url: 'https://i.redd.it/sparse-' + calls + '.jpg' }
      calls++
      return Response.json(listingFixture([slide], cursor))
    },
  })
  assert.equal(calls, 3)
  assert.equal(page.listingRequests, 3)
  assert.equal(page.slides.length, 3)
  assert.equal(page.after, undefined)
})

test('invalid source or cursor is rejected before any network request', async () => {
  let calls = 0
  const request = (source, after) => fetchMapFeed('redditSlideshow', { source, after }, { fetch: async () => { calls++ } })
  assert.throws(() => request('https://example.com/', undefined), /Enter r\//)
  assert.throws(() => request('r/news', '../elsewhere'), /Invalid Reddit page cursor/)
  assert.equal(calls, 0)
})

test('403, 404 and 429 are clear bounded failures with no immediate retry', async () => {
  for (const [status, message] of [
    [403, /HTTP 403.*sign-in/], [404, /HTTP 404/], [429, /HTTP 429.*Wait/],
  ]) {
    let requests = 0
    await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
      fetch: async () => { requests++; return new Response('', { status }) },
    }), message)
    assert.equal(requests, 1)
  }
})

test('network timeout, off-site redirects, and oversized responses are bounded', async () => {
  let requests = 0
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async (_url, options) => { requests++; assert.ok(options.signal); const error = new Error('aborted'); error.name = 'TimeoutError'; throw error },
  }), /public listing request timed out/)
  assert.equal(requests, 1)

  requests = 0
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async () => { requests++; return new Response('', { status: 302, headers: { location: 'https://example.com/capture' } }) },
  }), /redirected outside reddit\.com/)
  assert.equal(requests, 1)

  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async () => new Response(' '.repeat(4 * 1024 * 1024 + 1), { headers: { 'content-type': 'application/json' } }),
  }), /exceeded the 4 MB size limit/)
})
