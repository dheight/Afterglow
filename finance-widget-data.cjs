'use strict'

const NASDAQ = 'https://api.nasdaq.com/api/quote'
const TREASURY = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml'
const MAX_BODY = 2 * 1024 * 1024
const STOCK_TTL = 60 * 60 * 1000
const TREASURY_TTL = 6 * 60 * 60 * 1000
const SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/
const TENORS = [
  ['1 Mo', 'BC_1MONTH'], ['1.5 Mo', 'BC_1_5MONTH'], ['2 Mo', 'BC_2MONTH'], ['3 Mo', 'BC_3MONTH'],
  ['4 Mo', 'BC_4MONTH'], ['6 Mo', 'BC_6MONTH'], ['1 Yr', 'BC_1YEAR'], ['2 Yr', 'BC_2YEAR'],
  ['3 Yr', 'BC_3YEAR'], ['5 Yr', 'BC_5YEAR'], ['7 Yr', 'BC_7YEAR'], ['10 Yr', 'BC_10YEAR'],
  ['20 Yr', 'BC_20YEAR'], ['30 Yr', 'BC_30YEAR'],
]

const safeSymbol = (value) => typeof value === 'string' && SYMBOL.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null

function sanitizeFinanceSettings(value) {
  const finance = value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {}
  delete finance.protectedKeys
  delete finance.stockQuota
  if (finance.cache && typeof finance.cache === 'object' && !Array.isArray(finance.cache)) {
    const cache = Object.fromEntries(Object.entries(finance.cache)
      .filter(([key, entry]) => (key.startsWith('treasury:') || key.startsWith('nasdaq:')) && entry && Number.isFinite(entry.fetchedAt)))
    if (Object.keys(cache).length) finance.cache = cache
    else delete finance.cache
  }
  return finance
}

function limitedBody(response, limit = MAX_BODY) {
  if (!response.body?.getReader) return response.text().then((text) => {
    if (Buffer.byteLength(text) > limit) throw new Error('Finance response was too large.')
    return text
  })
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  return (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > limit) {
          await reader.cancel().catch(() => {})
          throw new Error('Finance response was too large.')
        }
        chunks.push(Buffer.from(value))
      }
      return Buffer.concat(chunks).toString('utf8')
    } finally { reader.releaseLock?.() }
  })()
}

function parseNumeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match = value.replace(/,/g, '').match(/[+-]?(?:\d+\.?\d*|\.\d+)/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

function parseNasdaqQuote(symbol, payload, now = Date.now) {
  const data = payload?.data
  if (!data || typeof data !== 'object' || Array.isArray(data) || (data.symbol && String(data.symbol).toUpperCase() !== symbol)) {
    throw new Error('Nasdaq returned no quote for that ticker.')
  }
  const primary = data.primaryData || {}
  const price = parseNumeric(primary.lastSalePrice ?? data.lastSalePrice)
  if (price === null || price < 0) throw new Error('Nasdaq returned an incomplete stock quote.')
  const change = parseNumeric(primary.percentageChange ?? data.percentageChange)
  const timestamp = typeof primary.lastTradeTimestamp === 'string' ? primary.lastTradeTimestamp.slice(0, 64) : ''
  return {
    symbol,
    company: typeof data.companyName === 'string' ? data.companyName.slice(0, 120) : symbol,
    price,
    change,
    changeAmount: parseNumeric(primary.netChange ?? data.netChange),
    lastTrade: timestamp,
    fetchedAt: now(),
    source: 'Nasdaq public quote',
    delayed: true,
  }
}

function decodeXml(text) {
  return text.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim()
}

function parseTreasuryXml(xml) {
  if (typeof xml !== 'string' || xml.length > MAX_BODY || !/<(?:\w+:)?feed\b/i.test(xml)) {
    throw new Error('Treasury returned an invalid yield feed.')
  }
  const entries = xml.match(/<(?:\w+:)?entry\b[\s\S]*?<\/(?:\w+:)?entry>/gi) || []
  const rows = []
  for (const entry of entries) {
    const fields = Object.create(null)
    for (const [name] of [['NEW_DATE'], ...TENORS.map(([, field]) => [field])]) {
      const match = entry.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${name}>`, 'i'))
      if (match) fields[name] = decodeXml(match[1])
    }
    const rawDate = fields.NEW_DATE || ''
    const isoDate = rawDate.match(/\d{4}-\d{2}-\d{2}/)?.[0]
    const shortDate = rawDate.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    const date = isoDate || (shortDate ? `${shortDate[3]}-${shortDate[1].padStart(2, '0')}-${shortDate[2].padStart(2, '0')}` : null)
    if (!date) continue
    const rates = TENORS.map(([label, key]) => {
      const raw = fields[key]
      if (!raw) return { tenor: label, yield: null }
      const value = Number(raw.replace(/^['"]|['"]$/g, '').replace(/[dDmM]$/, ''))
      return { tenor: label, yield: Number.isFinite(value) ? value : null }
    })
    rows.push({ date, rates })
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length)
  let next = 0
  async function worker() {
    while (true) {
      const index = next++
      if (index >= items.length) return
      results[index] = await mapper(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

function createFinanceData({ fetch, readConfig = () => ({}), writeConfig = () => {}, now = Date.now }) {
  const memoryCache = new Map()

  async function request(url, { provider, responseType = 'json' } = {}) {
    const parsed = new URL(url)
    const allowedHost = provider === 'Nasdaq' ? parsed.hostname === 'api.nasdaq.com' : parsed.hostname === 'home.treasury.gov'
    if (parsed.protocol !== 'https:' || !allowedHost || parsed.username || parsed.password) throw new Error('Blocked unsupported finance data URL.')
    let response
    try {
      response = await fetch(parsed.href, {
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: responseType === 'text'
          ? { Accept: 'application/atom+xml, application/xml, text/xml' }
          : { Accept: 'application/json, text/plain, */*' },
      })
    } catch {
      throw new Error(provider + ' public data is unreachable. Check your connection and retry.')
    }
    if (response.status === 429) throw new Error(provider + ' rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' returned HTTP ' + response.status + '.')
    const body = await limitedBody(response)
    if (responseType === 'text') return body
    try { return JSON.parse(body) } catch { throw new Error(provider + ' returned invalid data.') }
  }

  function readCache(key) {
    const config = readConfig() || {}
    const saved = config.cache && typeof config.cache === 'object' ? config.cache[key] : null
    return saved && Number.isFinite(saved.fetchedAt) ? saved : memoryCache.get(key)
  }

  function storeCache(key, value) {
    memoryCache.set(key, value)
    const config = readConfig() || {}
    const all = config.cache && typeof config.cache === 'object' ? config.cache : {}
    const retained = Object.fromEntries(Object.entries(all).filter(([name]) => name.startsWith('treasury:') || name.startsWith('nasdaq:')))
    const entries = Object.entries({ ...retained, [key]: value }).slice(-24)
    writeConfig({ cache: Object.fromEntries(entries) })
  }

  async function stocks({ symbols } = {}) {
    const list = [...new Set((Array.isArray(symbols) ? symbols : []).map(safeSymbol).filter(Boolean))].slice(0, 20)
    if (!list.length) throw new Error('Add at least one valid stock ticker.')
    const results = await mapWithConcurrency(list, 4, async (symbol) => {
      const cacheKey = 'nasdaq:' + symbol
      const cached = readCache(cacheKey)
      if (cached && now() - cached.fetchedAt < STOCK_TTL) return { row: cached }
      const url = `${NASDAQ}/${encodeURIComponent(symbol)}/info?assetclass=stocks`
      try {
        const payload = await request(url, { provider: 'Nasdaq' })
        const row = parseNasdaqQuote(symbol, payload, now)
        storeCache(cacheKey, row)
        return { row }
      } catch (error) {
        if (cached) return { row: { ...cached, stale: true } }
        return { symbol, error: error?.message || 'Unavailable' }
      }
    })
    const rows = results.map((result) => result.row).filter(Boolean)
    if (!rows.length) throw new Error(results.find((result) => result.error)?.error || 'Nasdaq quotes are unavailable.')
    return { rows, unavailable: results.filter((result) => result.error).map((result) => result.symbol), fetchedAt: Math.max(...rows.map((row) => row.fetchedAt)), stale: rows.some((row) => row.stale), delayed: true }
  }

  async function treasury() {
    const cacheKey = 'treasury:' + new Date(now()).getUTCFullYear()
    const cached = readCache(cacheKey)
    if (cached && now() - cached.fetchedAt < TREASURY_TTL) return cached
    const year = new Date(now()).getUTCFullYear()
    const url = TREASURY + '?data=daily_treasury_yield_curve&field_tdr_date_value=' + year
    try {
      const xml = await request(url, { provider: 'U.S. Treasury', responseType: 'text' })
      const rows = parseTreasuryXml(xml)
      if (rows.length < 2) throw new Error('Treasury returned too few daily yield rows.')
      const latest = rows.at(-1)
      const previous = rows.at(-2)
      const rates = latest.rates.map((rate, index) => ({ ...rate,
        change: rate.yield === null || previous.rates[index]?.yield === null ? null : rate.yield - previous.rates[index].yield }))
      const result = { date: latest.date, rates, fetchedAt: now(), stale: false }
      storeCache(cacheKey, result)
      return result
    } catch (error) {
      if (cached) return { ...cached, stale: true }
      throw error
    }
  }

  return { stocks, treasury }
}

module.exports = { createFinanceData, parseNasdaqQuote, parseTreasuryXml, safeSymbol, sanitizeFinanceSettings }
