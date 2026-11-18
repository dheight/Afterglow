const test = require('node:test')
const assert = require('node:assert/strict')
const { createRedditPageLoader, redditPageUrl } = require('../reddit-page-loader.cjs')

test('page URLs are constrained to Reddit subreddit/user routes and cursors', () => {
  assert.equal(redditPageUrl('r/news+games'), 'https://www.reddit.com/r/news+games')
  assert.equal(redditPageUrl('user/name/submitted', 't3_abc'), 'https://www.reddit.com/user/name/submitted?after=t3_abc')
  assert.throws(() => redditPageUrl('https://example.com/'), /Enter r/)
  assert.throws(() => redditPageUrl('r/news', '../elsewhere'), /cursor/)
})

test('loader visits one rendered page, extracts its DOM result and disposes the hidden window', async () => {
  const created = []
  const partition = { name: 'isolated-session' }
  class FakeWindow {
    constructor(options) {
      this.options = options
      this.destroyed = false
      this.webContents = { executeJavaScript: async script => {
        assert.match(script, /shreddit-post/)
        return { slides: [{ image: 'https://i.redd.it/post.jpg', title: 'Rendered post' }], after: 't3_next' }
      } }
      created.push(this)
    }
    setMenu() {}
    loadURL(url) { this.url = url; return Promise.resolve() }
    isDestroyed() { return this.destroyed }
    destroy() { this.destroyed = true }
  }
  const load = createRedditPageLoader({ BrowserWindow: FakeWindow, session: partition })
  const page = await load({ source: 'r/news', after: 't3_prev' })
  assert.equal(created.length, 1)
  assert.equal(created[0].options.show, false)
  assert.equal(created[0].options.webPreferences.session, partition)
  assert.equal(created[0].url, 'https://www.reddit.com/r/news?after=t3_prev')
  assert.equal(page.slides[0].title, 'Rendered post')
  assert.equal(page.after, 't3_next')
  assert.equal(created[0].destroyed, true)
})

test('loader reports actual page-render failure and always destroys its window', async () => {
  let destroyed = false
  class FakeWindow {
    constructor() { this.webContents = { executeJavaScript: async () => ({ slides: [], unavailable: true }) } }
    setMenu() {}
    loadURL() { return Promise.resolve() }
    isDestroyed() { return false }
    destroy() { destroyed = true }
  }
  const load = createRedditPageLoader({ BrowserWindow: FakeWindow, session: {} })
  await assert.rejects(load({ source: 'r/missing' }), /unavailable|requires Reddit access/)
  assert.equal(destroyed, true)
})
