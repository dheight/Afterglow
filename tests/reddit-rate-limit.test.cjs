const test = require('node:test')
const assert = require('node:assert/strict')
const { fetchMapFeed, redditHtmlUrl, extractRenderedRedditPage } = require('../map-feed-data.cjs')

function post(id, inner, attrs = '') {
  return `<shreddit-post id="t3_${id}" permalink="/r/news/comments/${id}/post/" ${attrs}>${inner}</shreddit-post>`
}

function htmlResponse(html, status = 200, contentType = 'text/html; charset=utf-8', extraHeaders = {}) {
  return new Response(html, { status, headers: { 'content-type': contentType, ...extraHeaders } })
}

test('Reddit requests anonymous HTML pages, preserving combined subreddit path and cursor literally', async () => {
  const calls = []
  const dependencies = { fetch: async (url, options) => {
    calls.push({ url: String(url), options })
    return htmlResponse(post('photo', '<h3 slot="title">A photo</h3><faceplate-img src="https://i.redd.it/full.jpg"></faceplate-img>', 'content-href="https://i.redd.it/full.jpg"'))
  } }
  Object.defineProperty(dependencies, 'redditPageLoader', { get() { throw new Error('hidden BrowserWindow loader must not be used') } })
  const page = await fetchMapFeed('redditSlideshow', { source: 'r/aa+bb', after: 't3_prev' }, dependencies)
  assert.equal(calls.length, 2, 'short media pages make one bounded cursor request to fill the batch')
  assert.equal(calls[0].url, 'https://www.reddit.com/r/aa+bb/?count=10&after=t3_prev')
  assert.equal(calls[0].options.credentials, 'omit')
  assert.equal(calls[0].options.redirect, 'manual')
  assert.equal(calls[0].options.headers.Accept, 'text/html,application/xhtml+xml')
  assert.equal(calls[0].options.headers['User-Agent'], 'AfterglowOverlay/1.4')
  assert.ok(calls[0].options.signal)
  assert.doesNotMatch(calls[0].url, /\.json(?:\?|$)/)
  assert.equal(new URL(calls[1].url).searchParams.get('after'), 't3_photo')
  assert.equal(page.slides[0].image, 'https://i.redd.it/full.jpg')
  assert.equal(page.after, 't3_photo')
})

test('SSR parser extracts original images, gallery media, packaged video, and RedGIFs while rejecting decoys', () => {
  const html = [
    post('photo', '<h3 slot="title">Lake view</h3><faceplate-img src="https://i.redd.it/original.jpg" srcset="https://preview.redd.it/low.jpg 320w, https://preview.redd.it/high.jpg 1200w"></faceplate-img>', 'content-href="https://i.redd.it/original.jpg"'),
    post('gallery', '<gallery-carousel><figure><img data-post-media-primary src="https://i.redd.it/g1.jpg"></figure><figure><faceplate-img src="https://i.redd.it/g2.jpg"></faceplate-img></figure></gallery-carousel><div class="avatar"><img src="https://i.redd.it/avatar.jpg"></div><shreddit-comment><faceplate-img src="https://i.redd.it/comment.jpg"></faceplate-img></shreddit-comment>'),
    post('video', '<shreddit-player poster="https://preview.redd.it/poster.jpg" src="https://v.redd.it/clip/DASH_720.mp4" packaged-media-json="{&quot;videoConfig&quot;:{&quot;fallbackUrl&quot;:&quot;https://v.redd.it/other/DASH_720.mp4&quot;}}"></shreddit-player>'),
    post('gif', '<a href="https://www.redgifs.com/watch/QuickClip">Play</a><a class="comment-link" href="https://i.redd.it/decoy.jpg">comment</a>'),
  ].join('')
  const page = extractRenderedRedditPage(html)
  assert.deepEqual(page.slides.map(slide => slide.embed || slide.video || slide.image), [
    'https://i.redd.it/original.jpg', 'https://i.redd.it/g1.jpg', 'https://i.redd.it/g2.jpg',
    'https://v.redd.it/clip/DASH_720.mp4', 'https://www.redgifs.com/ifr/quickclip',
  ])
  assert.equal(page.slides[0].title, 'Lake view')
  assert.equal(page.slides[0].link, 'https://www.reddit.com/r/news/comments/photo/post/')
  assert.equal(page.slides.find(slide => slide.video)?.image, 'https://preview.redd.it/poster.jpg')
})

test('one ordinary EarthPorn-style SSR post yields an image slide and post link', () => {
  const page = extractRenderedRedditPage(post('mountain', '<h3 slot="title">Misty mountain sunrise</h3><img data-post-media-primary src="https://i.redd.it/mountain.jpg">'))
  assert.equal(page.slides.length, 1)
  assert.equal(page.slides[0].image, 'https://i.redd.it/mountain.jpg')
  assert.equal(page.slides[0].title, 'Misty mountain sunrise')
  assert.match(page.slides[0].link, /\/r\/news\/comments\/mountain\/post\/$/)
  assert.equal(page.after, 't3_mountain')
})

test('cursor stops at the last consumed post instead of skipping later SSR cards', () => {
  const cards = []
  for (let index = 1; index <= 5; index++) {
    cards.push(post('media' + index, `<gallery-carousel><img src="https://i.redd.it/${index}a.jpg"><img src="https://i.redd.it/${index}b.jpg"></gallery-carousel>`))
  }
  for (let index = 6; index <= 12; index++) cards.push(post('later' + index, '<h3>Text-only item</h3>'))
  const page = extractRenderedRedditPage(cards.join(''))
  assert.equal(page.slides.length, 10)
  assert.equal(page.after, 't3_media5')
  assert.equal(page.consumedPosts, 5)
})

test('ten-slide cap and multi-page sparse fill follow same-source HTML cursors', async () => {
  const requests = []
  const responses = [
    htmlResponse(post('text1', '<h3>No media</h3>')),
    htmlResponse(post('text2', '<h3>Still text</h3>')),
    htmlResponse(Array.from({ length: 10 }, (_, index) => post('photo' + index,
      `<faceplate-img src="https://i.redd.it/batch${index}.jpg"></faceplate-img>`)).join('')),
  ]
  const page = await fetchMapFeed('redditSlideshow', { source: 'r/aa+bb' }, {
    fetch: async url => {
      requests.push(String(url))
      return responses[requests.length - 1]
    },
  })
  assert.equal(requests.length, 3)
  assert.deepEqual(requests.map(url => new URL(url).searchParams.get('after') || undefined), [undefined, 't3_text1', 't3_text2'])
  assert.equal(page.slides.length, 10)
  assert.equal(page.pageRequests, 3)
})

test('HTTP failures, non-HTML responses, unsafe redirects, and invalid sources are bounded', async () => {
  for (const [status, message] of [[403, /HTTP 403.*sign-in/], [404, /HTTP 404/], [429, /HTTP 429.*Wait/]]) {
    let calls = 0
    await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
      fetch: async () => { calls++; return htmlResponse('', status) },
    }), message)
    assert.equal(calls, 1)
  }
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async () => htmlResponse('{}', 200, 'application/json'),
  }), /did not return an HTML page/)
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async () => new Response('', { status: 302, headers: { location: 'https://example.com/' } }),
  }), /redirected outside reddit\.com/)
  assert.throws(() => fetchMapFeed('redditSlideshow', { source: 'https://example.com/' }, { fetch: async () => assert.fail('should not fetch') }), /Enter r\//)
  assert.equal(redditHtmlUrl('r/aa+bb', 't3_cursor'), 'https://www.reddit.com/r/aa+bb/?count=10&after=t3_cursor')
})

test('request timeout and 4 MB HTML cap produce bounded errors', async () => {
  let requests = 0
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async (_url, options) => { requests++; assert.ok(options.signal); const error = new Error('timeout'); error.name = 'TimeoutError'; throw error },
  }), /public page request timed out/)
  assert.equal(requests, 1)
  await assert.rejects(fetchMapFeed('redditSlideshow', { source: 'r/news' }, {
    fetch: async () => htmlResponse('x'.repeat(4 * 1024 * 1024 + 1)),
  }), /exceeded the 4 MB size limit/)
})
