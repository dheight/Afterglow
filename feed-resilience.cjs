'use strict'

// Keep expected upstream outages out of Electron's rejected IPC handlers.
function createFeedResilience({ now = Date.now, baseDelay = 300000, maxDelay = 3600000 } = {}) {
  const feeds = new Map()
  const expected = error => /^(Could not reach .+|.+ returned HTTP (?:408|429|5\d\d)\.|.+ is busy\. Try again in a minute\.)$/.test(String(error?.message || ''))
  return async function loadFeed(key, loader) {
    let feed = feeds.get(key)
    if (!feed) { feed = { failures: 0, retryAt: 0 }; feeds.set(key, feed) }
    const unavailable = () => ({
      ...(feed.lastGood || {}), feedError: feed.error, retryAt: feed.retryAt,
      stale: !!feed.lastGood, fetchedAt: feed.fetchedAt,
    })
    if (feed.retryAt > now()) return unavailable()
    if (feed.pending) return feed.pending
    feed.pending = Promise.resolve().then(loader).then(data => {
      feed.lastGood = data
      feed.fetchedAt = now()
      feed.failures = 0
      feed.retryAt = 0
      feed.error = undefined
      return data
    }, error => {
      if (!expected(error)) throw error
      feed.failures++
      feed.retryAt = now() + Math.min(maxDelay, baseDelay * 2 ** Math.min(feed.failures - 1, 10))
      feed.error = error.message
      return unavailable()
    }).finally(() => { feed.pending = undefined })
    return feed.pending
  }
}

module.exports = { createFeedResilience }
