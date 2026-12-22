const test = require('node:test')
const assert = require('node:assert/strict')
const { fetchPublicWidget } = require('../public-widget-data.cjs')

function fetchEvents(type, data) {
  return fetchPublicWidget(type, {}, {
    apiResult: (_key, _ttl, load) => load(),
    jsonFetch: async () => data,
  })
}

test('GDACS maps valid points and rejects unsafe links and invalid coordinates', async () => {
  const result = await fetchEvents('disasterEvents', { features: [
    { geometry: { type: 'Point', coordinates: [12, 34] }, properties: {
      eventtype: 'EQ', eventid: 1, episodeid: 2, name: 'Earthquake', alertlevel: 'Orange',
      url: { report: 'https://example.org/report' },
    } },
    { geometry: { type: 'Point', coordinates: [200, 34] }, properties: {} },
    { geometry: { type: 'Point', coordinates: [10, 20] }, properties: {
      eventtype: 'FL', eventid: 3, url: { report: 'javascript:alert(1)' },
    } },
  ] })
  assert.equal(result.events.length, 2)
  assert.equal(result.events[0].lat, 34)
  assert.equal(result.events[0].lon, 12)
  assert.equal(result.events[0].severity, 'Orange')
  assert.equal(result.events[1].url, '')
})

test('NASA events use the latest geometry and skip missing coordinates', async () => {
  const result = await fetchEvents('naturalEvents', { events: [
    { id: 'E1', title: 'Fire', categories: [{ title: 'Wildfires' }], geometry: [
      { type: 'Point', coordinates: [1, 2] },
      { type: 'Point', coordinates: [3, 4], date: '2026-12-15' },
    ] },
    { id: 'E2', geometry: [] },
  ] })
  assert.equal(result.events.length, 1)
  assert.equal(result.events[0].lat, 4)
  assert.equal(result.events[0].lon, 3)
})
