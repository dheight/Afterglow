'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createFinanceData, parseNasdaqQuote, parseTreasuryXml, safeSymbol, sanitizeFinanceSettings } = require('../finance-widget-data.cjs')

const now = Date.parse('2026-11-22T19:00:00Z')
const quotePayload = (symbol = 'AAPL', price = '$102.00', change = '+2.00%') => ({
  status: { rCode: 200 },
  data: { symbol, companyName: 'Example Corporation', primaryData: {
    lastSalePrice: price, netChange: '+$2.00', percentageChange: change,
    lastTradeTimestamp: '11/22/2026 11:00 AM ET',
  } },
})
const treasuryXml = `<feed><entry><content><m:properties>
  <d:NEW_DATE>datetime'2026-11-20T00:00:00'</d:NEW_DATE>
  <d:BC_1MONTH>3.50</d:BC_1MONTH><d:BC_2YEAR>3.60</d:BC_2YEAR><d:BC_10YEAR>4.10</d:BC_10YEAR>
  </m:properties></content></entry><entry><content><m:properties>
  <d:NEW_DATE>datetime'2026-11-19T00:00:00'</d:NEW_DATE>
  <d:BC_1MONTH>3.48</d:BC_1MONTH><d:BC_2YEAR>3.55</d:BC_2YEAR><d:BC_10YEAR>4.00</d:BC_10YEAR>
  </m:properties></content></entry></feed>`

test('Nasdaq public quote parser validates ticker, identity and delayed quote fields', () => {
  const quote = parseNasdaqQuote('AAPL', quotePayload(), () => now)
  assert.equal(quote.symbol, 'AAPL')
  assert.equal(quote.company, 'Example Corporation')
  assert.equal(quote.price, 102)
  assert.equal(quote.change, 2)
  assert.equal(quote.changeAmount, 2)
  assert.equal(quote.delayed, true)
  assert.equal(quote.fetchedAt, now)
  assert.equal(safeSymbol('BRK.B'), 'BRK.B')
  assert.equal(safeSymbol('bad ticker'), null)
  assert.throws(() => parseNasdaqQuote('AAPL', quotePayload('MSFT'), () => now), /no quote/i)
  assert.throws(() => parseNasdaqQuote('AAPL', { data: { symbol: 'AAPL', primaryData: {} } }), /incomplete/i)
})

test('settings migration discards account keys and old provider caches while preserving current public caches', () => {
  const sanitized = sanitizeFinanceSettings({
    protectedKeys: { stocks: 'old-stock-secret', quiver: 'old-quiver-secret' },
    stockQuota: { day: '2026-11-22', count: 20 },
    cache: {
      'stock:AAPL': { fetchedAt: now, row: {} },
      'quiver:congress:0': { fetchedAt: now, rows: [] },
      'treasury:2026': { fetchedAt: now, date: '2026-11-20' },
      'nasdaq:AAPL': { fetchedAt: now, symbol: 'AAPL' },
    },
  })
  assert.equal('protectedKeys' in sanitized, false)
  assert.equal('stockQuota' in sanitized, false)
  assert.deepEqual(Object.keys(sanitized.cache).sort(), ['nasdaq:AAPL', 'treasury:2026'])
  assert.doesNotMatch(JSON.stringify(sanitized), /old-stock-secret|old-quiver-secret/)
})

test('stock watchlist uses fixed public Nasdaq endpoint without invalid Origin/Referer headers and caches per symbol', async () => {
  const state = { finance: {} }
  let calls = 0
  const data = createFinanceData({ now: () => now, readConfig: () => state.finance,
    writeConfig: (finance) => { state.finance = finance },
    fetch: async (url, options) => {
      calls++
      const parsed = new URL(url)
      assert.equal(parsed.origin, 'https://api.nasdaq.com')
      assert.match(parsed.pathname, /^\/api\/quote\/[A-Z.]+\/info$/)
      assert.equal(parsed.searchParams.get('assetclass'), 'stocks')
      assert.equal(options.headers.Authorization, undefined)
      assert.equal(options.headers.Origin, undefined)
      assert.equal(options.headers.Referer, undefined)
      assert.equal(parsed.searchParams.has('apikey'), false)
      return Response.json(quotePayload(parsed.pathname.split('/')[3]))
    } })
  const first = await data.stocks({ symbols: ['AAPL', 'MSFT', 'AAPL', 'bad ticker'] })
  assert.deepEqual(first.rows.map((row) => row.symbol), ['AAPL', 'MSFT'])
  assert.equal(calls, 2)
  await data.stocks({ symbols: ['AAPL', 'MSFT'] })
  assert.equal(calls, 2)
  assert.ok(Object.keys(state.finance.cache).every((key) => key.startsWith('nasdaq:')))
})

test('stock watchlist caps symbols, preserves stale quotes and does not ask for credentials', async () => {
  const state = { finance: {} }
  let calls = 0
  let active = 0
  let maximumActive = 0
  let time = now
  const data = createFinanceData({ now: () => time, readConfig: () => state.finance,
    writeConfig: (finance) => { state.finance = finance },
    fetch: async (url) => {
      calls++; active++; maximumActive = Math.max(maximumActive, active)
      await new Promise((resolve) => setTimeout(resolve, 2))
      active--
      return Response.json(quotePayload(new URL(url).pathname.split('/')[3]))
    } })
  const symbols = Array.from({ length: 21 }, (_, index) => 'T' + String(index).padStart(2, '0'))
  const first = await data.stocks({ symbols })
  assert.equal(first.rows.length, 20)
  assert.equal(calls, 20)
  assert.ok(maximumActive <= 4)
  time += 61 * 60 * 1000
  const cached = await data.stocks({ symbols: ['AAPL'] })
  assert.equal(calls, 21)
  assert.equal(cached.rows[0].stale, undefined)
  time += 61 * 60 * 1000
  const withFailure = createFinanceData({ now: () => time, readConfig: () => state.finance,
    writeConfig: (finance) => { state.finance = finance }, fetch: async () => { throw new Error('offline') } })
  const stale = await withFailure.stocks({ symbols: ['AAPL'] })
  assert.equal(stale.rows[0].stale, true)
})

test('Treasury XML produces the latest yield curve and daily basis-point changes', async () => {
  const state = { finance: {} }
  let calls = 0
  const data = createFinanceData({ now: () => now, readConfig: () => state.finance,
    writeConfig: (finance) => { state.finance = finance },
    fetch: async (url, options) => {
      calls++
      assert.match(url, /daily_treasury_yield_curve&field_tdr_date_value=2026$/)
      assert.equal(options.redirect, 'error')
      return new Response(treasuryXml, { headers: { 'content-type': 'application/atom+xml' } })
    } })
  const result = await data.treasury()
  assert.equal(result.date, '2026-11-20')
  assert.equal(result.rates.find((rate) => rate.tenor === '10 Yr').yield, 4.1)
  assert.ok(Math.abs(result.rates.find((rate) => rate.tenor === '10 Yr').change - .1) < 1e-9)
  assert.equal(result.rates.find((rate) => rate.tenor === '1 Yr').yield, null)
  await data.treasury()
  assert.equal(calls, 1)
})

test('Treasury parser rejects malformed feeds and tolerates omitted maturity fields', () => {
  assert.throws(() => parseTreasuryXml('not xml'), /invalid yield feed/i)
  const data = parseTreasuryXml(`<feed><entry><d:NEW_DATE>2026-11-20</d:NEW_DATE><d:BC_1MONTH>4.0</d:BC_1MONTH></entry></feed>`)
  assert.equal(data[0].rates.find((rate) => rate.tenor === '1 Mo').yield, 4)
  assert.equal(data[0].rates.find((rate) => rate.tenor === '30 Yr').yield, null)
})


