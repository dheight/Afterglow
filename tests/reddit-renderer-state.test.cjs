const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

class Element {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attributes = {}; this.listeners = {}; this.isConnected = true; this.hidden = false }
  append(...items) { this.children.push(...items) }
  setAttribute(name, value) { this.attributes[name] = String(value) }
  getAttribute(name) { return this.attributes[name] }
  removeAttribute(name) { delete this.attributes[name] }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name) }
  addEventListener(name, callback) { this.listeners[name] = callback }
  pause() { this.paused = true }
  play() { this.paused = false; return Promise.resolve() }
  load() {}
}

function fixture(fetchWidget, viewed = true) {
  const window = {}
  let tick
  let now = 0
  class TestDate extends Date { static now() { return now } }
  vm.runInNewContext(fs.readFileSync(require.resolve('../map-feed-widgets.js'), 'utf8'), {
    window, URL, Date: TestDate, setInterval: callback => { tick = callback; return 1 }, clearInterval() {},
  })
  const content = new Element('div')
  const makeNode = (tag, className = '', text = '') => {
    const element = new Element(tag)
    element.className = className
    element.textContent = text
    return element
  }
  const api = { fetchWidget }
  window.AfterglowMapFeeds.render(content, { type: 'redditslideshow', extra: { redditSource: 'r/EarthPorn' } }, {
    node: makeNode,
    button: label => makeNode('button', '', label),
    api,
    save() {},
    isWidgetViewed: () => typeof viewed === 'function' ? viewed() : viewed,
  })
  const root = content.children[0]
  const status = root.children.find(child => child.getAttribute('role') === 'status')
  const form = root.children[0]
  const source = form.children[0]
  const controls = root.children[6]
  return { status, form, source, controls, tick: () => tick(), elapse: milliseconds => { now += milliseconds; tick() } }
}

test('feedError is shown verbatim, does not retry rapidly, and differs from an empty rendered page', async () => {
  let calls = 0
  const ui = fixture(async () => {
    calls++
    return calls === 1 ? { feedError: 'Reddit page loading timed out.' } : { slides: [] }
  })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(ui.status.textContent, 'Reddit page loading timed out.')
  assert.equal(calls, 1)
  ui.tick()
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(calls, 1, 'failed page should not trigger a rapid retry')

  ui.source.value = 'r/empty'
  ui.form.listeners.submit({ preventDefault() {} })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls, 2)
  assert.equal(ui.status.textContent, 'The Reddit page rendered no supported image or video posts.')
})

test('viewed-only Reddit batching prefetches at item nine, appends ten at a time, and deduplicates without moving playback', async () => {
  const makePage = (from, count, after, includeDuplicate) => ({
    after,
    slides: [
      ...(includeDuplicate ? [{ title: 'Duplicate', image: 'https://i.redd.it/photo-0.jpg' }] : []),
      ...Array.from({ length: count }, (_, offset) => {
        const number = from + offset
        return { title: 'Photo ' + number, image: 'https://i.redd.it/photo-' + number + '.jpg' }
      }),
    ],
  })
  const pages = [makePage(0, 10, 't3_page2'), makePage(10, 10, 't3_page3'), makePage(20, 9, undefined, true)]
  let calls = 0
  let viewed = false
  const ui = fixture(async (type, args) => {
    assert.equal(type, 'redditSlideshow')
    const expectedCursor = [undefined, 't3_page2', 't3_page3'][calls]
    assert.equal(args.after, expectedCursor)
    return pages[calls++]
  }, () => viewed)
  const pause = () => new Promise(resolve => setImmediate(resolve))
  await pause()
  assert.equal(calls, 0, 'do not fetch while hidden')

  viewed = true
  ui.tick()
  await pause()
  assert.equal(calls, 1)
  assert.match(ui.controls.children[3].textContent, /^1 \/ 10$/)

  const next = ui.controls.children[2]
  for (let index = 0; index < 8; index++) next.listeners.click()
  assert.equal(calls, 2, 'fetch the next page as the ninth item is displayed')
  await pause()
  assert.match(ui.controls.children[3].textContent, /^9 \/ 20$/, 'appending keeps the current slide selected')

  next.listeners.click()
  assert.match(ui.controls.children[3].textContent, /^10 \/ 20$/)
  for (let index = 0; index < 9; index++) next.listeners.click()
  assert.equal(calls, 3, 'prefetch another page at its ninth item')
  await pause()
  assert.match(ui.controls.children[3].textContent, /^19 \/ 29$/, 'duplicate URL is filtered and current index remains unchanged')
})

test('automatic playback crosses item 25 through 29 and a source change resets the batch and cursor', async () => {
  const pages = [
    { after: 't3_page2', slides: Array.from({ length: 10 }, (_, i) => ({ title: 'First ' + i, image: 'https://i.redd.it/first-' + i + '.jpg' })) },
    { after: 't3_page3', slides: Array.from({ length: 10 }, (_, i) => ({ title: 'Second ' + i, image: 'https://i.redd.it/second-' + i + '.jpg' })) },
    { slides: Array.from({ length: 9 }, (_, i) => ({ title: 'Third ' + i, image: 'https://i.redd.it/third-' + i + '.jpg' })) },
    { slides: [{ title: 'New source', image: 'https://i.redd.it/new-source.jpg' }] },
  ]
  const requests = []
  const ui = fixture(async (type, args) => {
    requests.push({ type, ...args })
    return pages[requests.length - 1]
  })
  const pause = () => new Promise(resolve => setImmediate(resolve))
  await pause()
  assert.equal(requests.length, 1)

  // The first timer tick marks the widget as viewed; later 8-second ticks advance one slide.
  ui.elapse(1000)
  await pause()
  for (let slide = 2; slide <= 29; slide++) {
    ui.elapse(8000)
    await pause()
    assert.match(ui.controls.children[3].textContent, new RegExp('^' + slide + ' \/ (?:10|20|29)$'))
    if (slide === 9) assert.equal(requests.length, 2, 'index eight triggers exactly one next-page prefetch')
    if (slide === 19) assert.equal(requests.length, 3, 'the next cursor is prefetched once at index eighteen')
  }
  assert.match(ui.controls.children[3].textContent, /^29 \/ 29$/, 'playback reaches the last item beyond the former 25-slide cap')
  assert.equal(ui.status.textContent, '')

  ui.source.value = 'r/newsource'
  ui.form.listeners.submit({ preventDefault() {} })
  await pause()
  assert.equal(requests.length, 4)
  assert.deepEqual(requests[3], { type: 'redditSlideshow', source: 'r/newsource', after: undefined })
  assert.match(ui.controls.children[3].textContent, /^1 \/ 1$/, 'a changed source discards old slides and resets playback position')
  assert.equal(ui.status.textContent, '')
})
