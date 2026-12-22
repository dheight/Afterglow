'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const window = {}
vm.runInNewContext(fs.readFileSync(require.resolve('../map-feed-widgets.js'), 'utf8'), { window, URL })
const { selectFeedEntries } = window.AfterglowMapFeeds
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
