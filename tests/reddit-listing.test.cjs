const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const window = {}
vm.runInNewContext(fs.readFileSync(require.resolve('../map-feed-widgets.js'), 'utf8'), { window, URL })
const { redditPageSlides, selectFeedEntries } = window.AfterglowMapFeeds

test('rendered Reddit page slides preserve supported images and post links', () => {
  const slides = redditPageSlides({ slides: [
    { title: 'A photo', link: 'https://www.reddit.com/r/news/comments/abc/a_photo/', image: 'https://i.redd.it/full.jpg' },
    { title: 'Rendered preview', image: 'https://preview.redd.it/image.webp' },
  ] })
  assert.equal(slides.length, 2)
  assert.equal(slides[0].image, 'https://i.redd.it/full.jpg')
  assert.equal(slides[0].link, 'https://www.reddit.com/r/news/comments/abc/a_photo/')
  assert.equal(slides[1].image, 'https://preview.redd.it/image.webp')
})

test('rendered DOM media supports video, RedGIFS embeds, and graceful rejection of unsafe slide URLs', () => {
  const slides = redditPageSlides({ slides: [
    { title: 'Video', video: 'https://v.redd.it/abc/DASH_720.mp4?source=fallback', image: 'https://preview.redd.it/video.jpg' },
    { title: 'RedGIF', embed: 'https://www.redgifs.com/ifr/someclip' },
    { title: 'Unsupported page', image: 'https://example.com/post' },
    { title: 'Unsafe', image: 'javascript:alert(1)' },
  ] })
  assert.equal(slides.length, 2)
  assert.match(slides[0].video, /DASH_720\.mp4/)
  assert.equal(slides[0].image, 'https://preview.redd.it/video.jpg')
  assert.equal(slides[1].embed, 'https://www.redgifs.com/ifr/someclip')
})

test('This Week in Videogames keeps only the latest matching story', () => {
  const makeItem = (title, date) => ({ querySelector: selector => {
    if (selector === 'title') return { textContent: title }
    if (selector === 'pubDate,published,updated') return date ? { textContent: date } : undefined
    return undefined
  } })
  const oldest = makeItem('This Week in Video Games 101', '2026-11-01T10:00:00Z')
  const latest = makeItem('This Week in Videogames 102', '2026-11-15T10:00:00Z')
  const unrelated = makeItem('Other Gaming News', '2026-11-17T10:00:00Z')
  const doc = { querySelectorAll: () => [oldest, unrelated, latest] }
  const selected = selectFeedEntries(doc, 'twiv')
  assert.equal(selected.length, 1)
  assert.equal(selected[0].item, latest)
})
