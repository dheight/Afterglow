'use strict'

const GECKO = 'https://api.coingecko.com/api/v3'
const PAPRIKA = 'https://api.coinpaprika.com/v1'
const DAY = 86400000
const MARKET_WINDOW = 50
const CHART_RANGES = new Set([1, 7, 30])
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,100}$/
const trim = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

function normalizeMarkets(value, provider) {
  if (!Array.isArray(value)) return []
  const rows = []
  const ids = new Set()
  for (const item of value) {
    const id = trim(item?.id, 101)
    const rank = provider === 'CoinGecko' ? item?.market_cap_rank : item?.rank
    const price = provider === 'CoinGecko' ? item?.current_price : item?.quotes?.USD?.price
    const change = provider === 'CoinGecko' ? item?.price_change_percentage_24h : item?.quotes?.USD?.percent_change_24h
    const name = trim(item?.name, 80)
    const symbol = trim(item?.symbol, 14).toUpperCase()
    if (!SAFE_ID.test(id) || ids.has(id) || !name || !symbol || !Number.isInteger(rank) || rank < 1 || rank > MARKET_WINDOW ||
        !Number.isFinite(price) || price < 0) continue
    ids.add(id)
    rows.push({ id, name, symbol, rank, price, change: Number.isFinite(change) ? change : null })
  }
  return rows.sort((a, b) => a.rank - b.rank)
}

function normalizeChart(value, provider) {
  const data = provider === 'CoinGecko' ? value?.prices : value
  if (!Array.isArray(data)) return []
  const points = new Map()
  for (const item of data) {
    const time = provider === 'CoinGecko' ? item?.[0] : Date.parse(item?.timestamp)
    const price = provider === 'CoinGecko' ? item?.[1] : item?.price
    if (Number.isFinite(time) && time > 0 && time < 8640000000000000 && Number.isFinite(price) && price >= 0) points.set(time, price)
  }
  const ordered = [...points].sort((a, b) => a[0] - b[0])
  if (ordered.length <= 250) return ordered
  const step = (ordered.length - 1) / 249
  return Array.from({ length: 250 }, (_, index) => ordered[Math.round(index * step)])
}

function createCryptoData({ jsonFetch, now = Date.now, demoKey = process.env.COINGECKO_DEMO_API_KEY }) {
  const cache = new Map()
  let geckoRetryAt = 0
  const geckoOptions = demoKey ? { headers: { 'x-cg-demo-api-key': demoKey } } : {}

  function read(key, ttl, loader) {
    let entry = cache.get(key)
    if (entry && (entry.pending || entry.retryAt > now())) {
      return entry.pending || (entry.value ? Promise.resolve({ ...entry.value, stale: entry.stale }) : Promise.reject(entry.error))
    }
    if (!entry) {
      if (cache.size >= 64) {
        const oldestIdle = [...cache].find(([, saved]) => !saved.pending)
        if (!oldestIdle) return Promise.reject(new Error('Crypto data is busy. Try again shortly.'))
        cache.delete(oldestIdle[0])
      }
      entry = { retryAt: 0 }
      cache.set(key, entry)
    }
    entry.pending = Promise.resolve().then(loader).then((value) => {
      entry.value = { ...value, fetchedAt: now() }
      entry.retryAt = now() + ttl
      entry.stale = false
      return { ...entry.value, stale: false }
    }, (error) => {
      entry.error = error
      entry.retryAt = now() + 45000
      entry.stale = true
      if (entry.value) return { ...entry.value, stale: true }
      throw error
    }).finally(() => { entry.pending = undefined })
    return entry.pending
  }

  function markets() {
    return read('markets', 180000, async () => {
      if (now() >= geckoRetryAt) {
        try {
          const url = GECKO + '/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=' + MARKET_WINDOW + '&page=1'
          const rows = normalizeMarkets(await jsonFetch(url, 'CoinGecko', geckoOptions), 'CoinGecko')
          if (!rows.length) throw new Error('CoinGecko returned no ranked assets.')
          return { rows, provider: 'CoinGecko', universe: MARKET_WINDOW }
        } catch {
          geckoRetryAt = now() + 600000
        }
      }
      const rows = normalizeMarkets(await jsonFetch(PAPRIKA + '/tickers?quotes=USD', 'CoinPaprika'), 'CoinPaprika')
      if (!rows.length) throw new Error('No ranked crypto assets are available.')
      return { rows, provider: 'CoinPaprika', universe: MARKET_WINDOW }
    })
  }

  function chart({ id, days, provider } = {}) {
    if (typeof id !== 'string' || !SAFE_ID.test(id) || !CHART_RANGES.has(days) ||
        (provider !== 'CoinGecko' && provider !== 'CoinPaprika')) throw new Error('Choose an asset and a valid chart range.')
    const savedMarkets = cache.get('markets')?.value
    if (savedMarkets?.provider !== provider || !savedMarkets.rows.some((asset) => asset.id === id)) {
      throw new Error('Refresh the market list before opening this chart.')
    }
    return read('chart:' + provider + ':' + id + ':' + days, 300000, async () => {
      const root = provider === 'CoinGecko' ? GECKO + '/coins/' : PAPRIKA + '/tickers/'
      const path = provider === 'CoinGecko'
        ? '/market_chart?' + new URLSearchParams({ vs_currency: 'usd', days: String(days) })
        : '/historical?' + new URLSearchParams({
          quote: 'usd', start: new Date(now() - days * DAY).toISOString(),
          interval: days === 1 ? '1h' : '1d', limit: '250',
        })
      const options = provider === 'CoinGecko' ? geckoOptions : undefined
      const prices = normalizeChart(await jsonFetch(root + encodeURIComponent(id) + path, provider, options), provider)
      if (prices.length < 2) throw new Error('This provider returned too few prices for that range. Try another range.')
      return { prices, provider }
    })
  }

  return { markets, chart }
}

module.exports = { createCryptoData }
