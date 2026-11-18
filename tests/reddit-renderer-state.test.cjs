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

function fixture(fetchWidget) {
  const window = {}
  let tick
  vm.runInNewContext(fs.readFileSync(require.resolve('../map-feed-widgets.js'), 'utf8'), {
    window, URL, Date, setInterval: callback => { tick = callback; return 1 }, clearInterval() {},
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
    isWidgetViewed: () => true,
  })
  const root = content.children[0]
  const status = root.children.find(child => child.getAttribute('role') === 'status')
  const form = root.children[0]
  const source = form.children[0]
  return { status, form, source, tick: () => tick() }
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
