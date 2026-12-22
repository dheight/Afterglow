const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { fetchMapFeed } = require('../map-feed-data.cjs')

test('retired Reddit RSS IDs fail clearly without making a network request', async () => {
  for (const id of ['redditGaming', 'redditTechnology']) {
    assert.throws(() => fetchMapFeed('rss', { id }, {
      fetch: async () => assert.fail('retired Reddit RSS must not request the network'),
      apiResult: (_key, _ttl, load) => load(),
    }), /Reddit discontinued native RSS feeds/)
  }
})

test('active RSS presets still load and return their feed XML', async () => {
  const requested = []
  const result = await fetchMapFeed('rss', { id: 'bbc' }, {
    fetch: async url => {
      requested.push(url)
      return new Response('<rss><channel /></rss>', { headers: { 'content-type': 'application/rss+xml' } })
    },
    apiResult: (_key, _ttl, load) => load(),
  })
  assert.equal(requested[0], 'https://feeds.bbci.co.uk/news/world/rss.xml')
  assert.match(result.xml, /<rss>/)
})

function loadWidgetModule() {
  const window = {}
  vm.runInNewContext(fs.readFileSync(require.resolve('../map-feed-widgets.js'), 'utf8'), { window, URL })
  return window.AfterglowMapFeeds
}

test('Reddit RSS presets are hidden from the catalog but legacy definitions remain loadable', () => {
  const { registry } = loadWidgetModule()
  for (const id of ['redditGaming', 'redditTechnology']) {
    assert.equal(registry[`rss-${id}`].legacy, true)
    assert.match(registry[`rss-${id}`].caption, /Reddit discontinued native RSS feeds/)
  }
  for (const id of ['ars', 'twiv', 'bbc', 'verge']) assert.ok(registry[`rss-${id}`])
})

test('saved Reddit RSS widgets show the retirement notice without trying to refresh', () => {
  const { render } = loadWidgetModule()
  const makeNode = () => ({
    children: [],
    append(...children) { this.children.push(...children) },
    setAttribute() {},
    remove() { this.removed = true },
  })
  const content = makeNode()
  let fetched = false
  render(content, { type: 'rss-redditGaming' }, {
    node: makeNode,
    button: () => makeNode(),
    api: { fetchWidget: async () => { fetched = true } },
    save() {},
    isWidgetViewed: () => true,
  })
  const [root] = content.children
  const [tools, status] = root.children
  assert.equal(tools.children[0].removed, true)
  assert.match(status.textContent, /Reddit discontinued native RSS feeds/)
  assert.equal(tools.children[1].disabled, true)
  assert.equal(fetched, false)
})
