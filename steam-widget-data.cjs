'use strict'

const STEAM_CATEGORIES = 'https://store.steampowered.com/api/featuredcategories/'
const GG_API = 'https://api.gg.deals/v1/'
const MAX_BODY = 2 * 1024 * 1024
const MAX_IDS = 20
const CACHE_TTL = 60 * 60 * 1000
const STORE_CACHE_TTL = 15 * 60 * 1000
const PLAYER_COUNT_TTL = 2 * 60 * 1000
const PLAYER_HISTORY_INTERVAL = 60 * 60 * 1000
const PLAYER_HISTORY_WINDOW = 30 * 24 * 60 * 60 * 1000
const MAX_PLAYER_HISTORY_GAMES = 50
const MAX_PLAYER_HISTORY_SAMPLES = 720
const MAX_PLAYER_HISTORY_BYTES = 1024 * 1024
const MAX_PLAYER_CONCURRENT = 4
const MAX_PLAYER_QUEUE = 24
const CHARTS_URL = 'https://store.steampowered.com/charts/mostplayed/'
const APP_DETAILS_URL = 'https://store.steampowered.com/api/appdetails/'
const STEAM_FEATURED_NEWS_RSS = 'https://store.steampowered.com/feeds/news/collection/featured/'
const STEAM_OFFICIAL_NEWS_RSS = 'https://store.steampowered.com/feeds/news/collection/steam/'
const CURRENT_PLAYERS_URL = 'https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/'
const REGION_CODES = new Set(['au', 'be', 'br', 'ca', 'ch', 'de', 'dk', 'es', 'eu', 'fi', 'fr', 'gb', 'ie', 'it', 'nl', 'no', 'pl', 'se', 'us'])
const steamIdPattern = /^[1-9]\d{0,9}$/

function boundedIds(values) {
  if (!Array.isArray(values)) return []
  return [...new Set(values.map((value) => String(value).trim()).filter((value) => steamIdPattern.test(value) && Number(value) <= 0xffffffff))].slice(0, MAX_IDS)
}

function safeImage(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'shared.akamai.steamstatic.com' || url.hostname.endsWith('.steamstatic.com'))
      ? url.href : ''
  } catch { return '' }
}

function safeGameLink(id) { return 'https://store.steampowered.com/app/' + id + '/' }
function safeSteamDbLink(id) { return 'https://steamdb.info/app/' + id + '/' }

function decodeXml(value) {
  return String(value || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (match, code) => { const n = Number(code); return n <= 0x10ffff ? String.fromCodePoint(n) : match })
    .replace(/&#x([\da-f]+);/gi, (match, code) => { const n = parseInt(code, 16); return n <= 0x10ffff ? String.fromCodePoint(n) : match })
    .trim()
}

function xmlTag(block, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, 'i'))
  return match ? decodeXml(match[1]) : ''
}

function xmlAttribute(block, tag, attribute) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`<${escaped}\\b([^>]*)\\/?\\s*>`, 'i'))
  if (!match) return ''
  const attrs = match[1]
  const attributeMatch = attrs.match(new RegExp(`(?:^|\\s)${attribute}\\s*=\\s*(["'])(.*?)\\1`, 'i'))
  return attributeMatch ? decodeXml(attributeMatch[2]) : ''
}

function safeGlobalNewsImage(value) {
  const raw = String(value || '').trim()
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw)
    const host = url.hostname.toLowerCase()
    const trustedHost = host === 'steamstatic.com' || host.endsWith('.steamstatic.com') ||
      host === 'store.steampowered.com' || host === 'steamcommunity.com' || host.endsWith('.steamcommunity.com') ||
      host === 'steamdb.info' || host.endsWith('.steamdb.info') || host === 'futurecdn.net' || host.endsWith('.futurecdn.net') ||
      host === 'reedpopcdn.com' || host.endsWith('.reedpopcdn.com') || host === 'gnwcdn.com' || host.endsWith('.gnwcdn.com')
    if (url.protocol !== 'https:' || !trustedHost || url.port || url.username || url.password) return ''
    return url.href
  } catch { return '' }
}

function safeGlobalNewsUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'store.steampowered.com' || url.port || url.username || url.password) return ''
    if (!url.pathname.startsWith('/news/') && !url.pathname.startsWith('/app/')) return ''
    return url.href
  } catch { return '' }
}

function parseSteamGlobalNewsRss(xml) {
  if (typeof xml !== 'string' || xml.length > 1024 * 1024) throw new Error('Steam public news feed returned invalid page data.')
  const items = []
  const seen = new Set()
  for (const [, block] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)) {
    const title = xmlTag(block, 'title').replace(/<[^>]*>/g, '').trim()
    const url = safeGlobalNewsUrl(xmlTag(block, 'link'))
    if (!title || !url || seen.has(url)) continue
    seen.add(url)
    const id = xmlTag(block, 'guid') || url
    const published = Date.parse(xmlTag(block, 'pubDate'))
    const description = xmlTag(block, 'content:encoded') || xmlTag(block, 'description')
    const mediaUrl = xmlAttribute(block, 'media:content', 'url') || xmlAttribute(block, 'media:thumbnail', 'url')
    const enclosure = xmlAttribute(block, 'enclosure', 'url')
    const htmlImage = description.match(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2] || ''
    const image = [mediaUrl, enclosure, htmlImage].map(safeGlobalNewsImage).find(Boolean) || ''
    const source = htmlText(xmlTag(block, 'source') || xmlTag(block, 'dc:creator') || xmlTag(block, 'author')).slice(0, 80)
    const summary = htmlText(description).slice(0, 360)
    items.push({ id: id.slice(0, 240), title: title.slice(0, 240), date: Number.isFinite(published) ? Math.floor(published / 1000) : 0,
      url, source, summary, image })
    if (items.length >= 40) break
  }
  return items
}

function parseFeaturedCategories(payload) {
  const read = (key) => {
    const values = Array.isArray(payload?.[key]?.items) ? payload[key].items : []
    return values.slice(0, 50).map((item) => {
      const id = String(item?.id ?? '')
      if (!steamIdPattern.test(id) || Number(id) > 0xffffffff || typeof item?.name !== 'string') return null
      const integerPrice = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null
      return {
        id, appId: Number(id), name: item.name.slice(0, 180),
        image: safeImage(item.header_image || item.large_capsule || item.small_capsule),
        discount: Number.isFinite(item.discount_percent) ? Math.max(0, Math.min(100, Math.round(item.discount_percent))) : 0,
        finalPrice: integerPrice(item.final_price), originalPrice: integerPrice(item.original_price),
        currency: typeof item.currency === 'string' && /^[A-Z]{3}$/.test(item.currency) ? item.currency : 'USD',
        storeUrl: safeGameLink(id), steamDbUrl: safeSteamDbLink(id),
      }
    }).filter(Boolean)
  }
  const sales = read('specials')
  return {
    releases: read('new_releases'),
    popular: read('top_sellers'),
    sales,
    discounts: [...sales].sort((a, b) => b.discount - a.discount || a.name.localeCompare(b.name)),
    source: 'Steam Store featured categories',
    fetchedAt: Date.now(),
  }
}

function decodeHtml(value) {
  return String(value || '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (match, code) => {
      const point = Number(code); return point <= 0x10ffff ? String.fromCodePoint(point) : match
    }).replace(/&#x([\da-f]+);/gi, (match, code) => {
      const point = parseInt(code, 16); return point <= 0x10ffff ? String.fromCodePoint(point) : match
    })
}

function htmlText(value) { return decodeHtml(String(value || '').replace(/<br\s*\/?\s*>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()) }

function parseCount(value) {
  const normalized = htmlText(value).replace(/[\s\u00a0]/g, '')
  if (!/^\d[\d,]*$/.test(normalized)) return null
  const count = Number(normalized.replace(/,/g, ''))
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

function parseMostPlayed(html) {
  if (typeof html !== 'string' || html.length > 4 * 1024 * 1024) throw new Error('Steam charts returned invalid page data.')
  const games = []
  const seen = new Set()
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const appMatch = row.match(/(?:href\s*=\s*["'][^"']*\/app\/(\d+)(?:\/|[?#]|["'])|data-appid\s*=\s*["'](\d+)["'])/i)
    const id = appMatch?.[1] || appMatch?.[2] || ''
    if (!id || !steamIdPattern.test(id) || Number(id) > 0xffffffff || seen.has(id)) continue
    const cells = [...row.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]\s*>/gi)].map((match) => ({ attrs: match[1], html: match[2] }))
    const gameCellIndex = cells.findIndex((cell) => new RegExp(`(?:href\\s*=\\s*["'][^"']*\\/app\\/${id}(?:\\/|[?#]|["'])|data-appid\\s*=\\s*["']${id}["'])`, 'i').test(cell.html))
    const titleMatch = row.match(new RegExp(`<a\\b[^>]*href\\s*=\\s*["'][^"']*\\/app\\/${id}(?:\\/|[?#]|["'])[^>]*>([\\s\\S]*?)<\\/a\\s*>`, 'i'))
    const name = htmlText(titleMatch?.[1])
    if (!name) continue
    const explicitCountIndex = cells.findIndex((cell) => /current|player/i.test(cell.attrs) && parseCount(cell.html) !== null)
    const explicitPeakIndex = cells.findIndex((cell) => /peak|today/i.test(cell.attrs) && parseCount(cell.html) !== null)
    let currentIndex = explicitCountIndex >= 0 ? explicitCountIndex : gameCellIndex + 1
    let playerCount = parseCount(cells[currentIndex]?.html)
    if (playerCount === null && explicitCountIndex < 0) {
      currentIndex++
      playerCount = parseCount(cells[currentIndex]?.html)
    }
    const peakToday = parseCount(cells[explicitPeakIndex >= 0 ? explicitPeakIndex : currentIndex + 1]?.html)
    if (playerCount === null) continue
    const imageMatch = row.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)
    games.push({ id, appId: Number(id), name: name.slice(0, 180), playerCount, peakToday,
      image: safeImage(imageMatch?.[1] || ''), storeUrl: safeGameLink(id), steamDbUrl: safeSteamDbLink(id) })
    seen.add(id)
    if (games.length >= 100) break
  }
  if (!games.length) throw new Error('Steam most-played chart format changed or has no readable games.')
  return games
}

function parseMostPlayedApi(payload, details = {}) {
  const ranks = payload?.response?.ranks
  if (!Array.isArray(ranks) || ranks.length > 500) throw new Error('Steam most-played API returned invalid chart data.')
  const seen = new Set()
  const games = []
  for (const rank of ranks) {
    const id = String(rank?.appid ?? '')
    const count = Number(rank?.concurrent_in_game)
    if (!steamIdPattern.test(id) || Number(id) > 0xffffffff || seen.has(id) ||
        !Number.isSafeInteger(count) || count < 0) continue
    const detail = details[id]?.success && details[id]?.data && typeof details[id].data === 'object'
      ? details[id].data : {}
    const name = typeof rank?.name === 'string' && rank.name.trim()
      ? rank.name.trim() : typeof detail.name === 'string' && detail.name.trim() ? detail.name.trim() : `Steam app ${id}`
    const peak = Number(rank.peak_in_game)
    games.push({ id, appId:Number(id), name:name.slice(0, 180), playerCount:count,
      peakToday:Number.isSafeInteger(peak) && peak >= 0 ? peak : null,
      image:safeImage(rank?.header_image || rank?.image || detail.header_image || ''), storeUrl:safeGameLink(id), steamDbUrl:safeSteamDbLink(id) })
    seen.add(id)
    if (games.length >= 100) break
  }
  if (!games.length) throw new Error('Steam most-played API returned no readable games.')
  return games
}

function parseCurrentPlayers(payload, appId) {
  const response = payload?.response
  if (Number(response?.result) !== 1 || !Number.isSafeInteger(response?.player_count) || response.player_count < 0) {
    throw new Error('Steam did not provide a current player count for this game.')
  }
  return { appId: Number(appId), playerCount: response.player_count, fetchedAt: Date.now() }
}

function parseDealsPrices(payload, ids) {
  const records = payload?.data
  if (!payload?.success || !records || typeof records !== 'object' || Array.isArray(records)) throw new Error('GG.deals returned invalid price data.')
  return ids.map((id) => {
    const item = records[id]
    if (!item || typeof item !== 'object') return { appId: Number(id), unavailable: true }
    const prices = item.prices && typeof item.prices === 'object' ? item.prices : {}
    const decimal = (value) => typeof value === 'string' && /^\d{1,8}(?:\.\d{1,2})?$/.test(value) ? Number(value) : null
    const url = safeGgUrl(item.url)
    return {
      appId: Number(id), title: typeof item.title === 'string' ? item.title.slice(0, 180) : 'Steam app ' + id,
      url, currency: typeof prices.currency === 'string' && /^[A-Z]{3}$/.test(prices.currency) ? prices.currency : 'USD',
      currentRetail: decimal(prices.currentRetail), currentKeyshops: decimal(prices.currentKeyshops),
      historicalRetail: decimal(prices.historicalRetail), historicalKeyshops: decimal(prices.historicalKeyshops),
    }
  })
}

function parseDealsBundles(payload, ids, now = Date.now()) {
  const records = payload?.data
  if (!payload?.success || !records || typeof records !== 'object' || Array.isArray(records)) throw new Error('GG.deals returned invalid bundle data.')
  return ids.flatMap((id) => {
    const item = records[id]
    if (!item || typeof item !== 'object' || !Array.isArray(item.bundles)) return []
    const gameUrl = safeGgUrl(item.url)
    return item.bundles.slice(0, 20).filter((bundle) => {
      if (typeof bundle?.dateTo !== 'string' || !bundle.dateTo.trim()) return true
      const endTime = Date.parse(bundle.dateTo)
      return !Number.isFinite(endTime) || endTime >= now
    }).map((bundle) => ({
      appId: Number(id), gameTitle: typeof item.title === 'string' ? item.title.slice(0, 180) : '',
      title: typeof bundle?.title === 'string' ? bundle.title.slice(0, 180) : 'Bundle',
      url: safeGgUrl(bundle?.url) || gameUrl,
      dateFrom: typeof bundle?.dateFrom === 'string' ? bundle.dateFrom.slice(0, 32) : '',
      dateTo: typeof bundle?.dateTo === 'string' ? bundle.dateTo.slice(0, 32) : '',
      endDateUnknown: typeof bundle?.dateTo !== 'string' || !bundle.dateTo.trim() || !Number.isFinite(Date.parse(bundle.dateTo)),
      tiers: Array.isArray(bundle?.tiers) ? bundle.tiers.slice(0, 8).map((tier) => ({
        price: typeof tier?.price === 'string' && /^\d{1,8}(?:\.\d{1,2})?$/.test(tier.price) ? Number(tier.price) : null,
        currency: typeof tier?.currency === 'string' && /^[A-Z]{3}$/.test(tier.currency) ? tier.currency : 'USD',
        gamesCount: Number.isSafeInteger(tier?.gamesCount) ? tier.gamesCount : null,
      })) : [],
    }))
  })
}

function safeGgUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'gg.deals' || url.hostname === 'www.gg.deals') ? url.href : ''
  } catch { return '' }
}

async function responseText(response, limit = MAX_BODY) {
  if (!response?.body?.getReader) {
    const text = await response.text()
    if (Buffer.byteLength(text) > limit) throw new Error('Game data response was too large.')
    return text
  }
  const reader = response.body.getReader()
  const chunks = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) { await reader.cancel().catch(() => {}); throw new Error('Game data response was too large.') }
      chunks.push(Buffer.from(value))
    }
  } finally { reader.releaseLock?.() }
  return Buffer.concat(chunks).toString('utf8')
}

function createSteamWidgetData({ fetch, safeStorage, readConfig = () => ({}), writeConfig = () => {},
  readPlayerHistory = () => ({}), writePlayerHistory = () => {}, now = Date.now }) {
  let sessionKey
  const memoryCache = new Map()
  const inFlight = new Map()
  const minuteUsage = []
  const hourUsage = []
  const playerCache = new Map()
  const playerInFlight = new Map()
  const playerHistories = new Map()
  const playerQueue = []
  let activePlayerRequests = 0
  let cachedStore
  let cachedChart
  let chartPromise
  const newsCache = new Map()
  const newsInFlight = new Map()
  let playerHistoryLoaded = false

  function persistPlayerHistories() {
    const games = {}
    for (const [id, points] of playerHistories) games[id] = points.slice(-MAX_PLAYER_HISTORY_SAMPLES).map((sample) => [sample.sampledAt, sample.playerCount])
    let serialized = JSON.stringify({ version: 1, games })
    while (Buffer.byteLength(serialized) > MAX_PLAYER_HISTORY_BYTES && playerHistories.size) {
      playerHistories.delete(playerHistories.keys().next().value)
      const bounded = {}
      for (const [id, points] of playerHistories) bounded[id] = points.slice(-MAX_PLAYER_HISTORY_SAMPLES).map((sample) => [sample.sampledAt, sample.playerCount])
      serialized = JSON.stringify({ version: 1, games: bounded })
    }
    try { writePlayerHistory(JSON.parse(serialized)) } catch {}
  }

  function restorePlayerHistories() {
    let stored
    try { stored = readPlayerHistory() } catch { return }
    if (!stored || stored.version !== 1 || !stored.games || typeof stored.games !== 'object' || Array.isArray(stored.games)) return
    const cutoff = now() - PLAYER_HISTORY_WINDOW
    for (const [rawId, rawPoints] of Object.entries(stored.games).slice(-MAX_PLAYER_HISTORY_GAMES)) {
      const ids = boundedIds([rawId])
      if (!ids.length || !Array.isArray(rawPoints)) continue
      const points = rawPoints.slice(-MAX_PLAYER_HISTORY_SAMPLES).flatMap((point) => {
        if (!Array.isArray(point) || point.length < 2) return []
        const [sampledAt, playerCount] = point
        if (!Number.isSafeInteger(sampledAt) || sampledAt < cutoff || sampledAt > now() + 5 * 60 * 1000 ||
          !Number.isSafeInteger(playerCount) || playerCount < 0) return []
        return [{ sampledAt, playerCount }]
      }).sort((a, b) => a.sampledAt - b.sampledAt)
      if (points.length) playerHistories.set(ids[0], points)
    }
    persistPlayerHistories()
  }

  function ensurePlayerHistoryLoaded() {
    if (playerHistoryLoaded) return
    playerHistoryLoaded = true
    restorePlayerHistories()
  }

  function schedulePlayerRequest(task) {
    return new Promise((resolve, reject) => {
      if (activePlayerRequests >= MAX_PLAYER_CONCURRENT && playerQueue.length >= MAX_PLAYER_QUEUE) {
        reject(new Error('Steam player count queue is full. Try again shortly.'))
        return
      }
      playerQueue.push({ task, resolve, reject })
      drainPlayerQueue()
    })
  }

  function drainPlayerQueue() {
    while (activePlayerRequests < MAX_PLAYER_CONCURRENT && playerQueue.length) {
      const request = playerQueue.shift()
      activePlayerRequests++
      Promise.resolve().then(request.task).then(request.resolve, request.reject).finally(() => {
        activePlayerRequests--
        drainPlayerQueue()
      })
    }
  }

  function playerHistory(value) {
    ensurePlayerHistoryLoaded()
    const ids = boundedIds([value])
    if (!ids.length) return []
    const id = ids[0]
    const cutoff = now() - PLAYER_HISTORY_WINDOW
    const prior = playerHistories.get(id) || []
    const samples = prior.filter((sample) => sample.sampledAt >= cutoff)
    if (!samples.length) playerHistories.delete(id)
    else playerHistories.set(id, samples)
    if (samples.length !== prior.length) persistPlayerHistories()
    return samples.map((sample) => ({ ...sample }))
  }

  function recordPlayerSample(id, playerCount, sampledAt) {
    ensurePlayerHistoryLoaded()
    const cutoff = sampledAt - PLAYER_HISTORY_WINDOW
    for (const [appId, points] of playerHistories) {
      const recent = points.filter((sample) => sample.sampledAt >= cutoff).slice(-MAX_PLAYER_HISTORY_SAMPLES)
      if (recent.length) playerHistories.set(appId, recent)
      else playerHistories.delete(appId)
    }
    const points = playerHistories.get(id) || []
    const last = points.at(-1)
    let added = false
    if (!last || sampledAt - last.sampledAt >= PLAYER_HISTORY_INTERVAL) {
      points.push({ sampledAt, playerCount })
      if (points.length > MAX_PLAYER_HISTORY_SAMPLES) points.splice(0, points.length - MAX_PLAYER_HISTORY_SAMPLES)
      added = true
    }
    playerHistories.delete(id)
    playerHistories.set(id, points)
    while (playerHistories.size > MAX_PLAYER_HISTORY_GAMES) playerHistories.delete(playerHistories.keys().next().value)
    if (added) persistPlayerHistories()
  }

  async function storageAvailable() {
    try { return Boolean(await safeStorage?.isAsyncEncryptionAvailable?.()) && safeStorage?.getSelectedStorageBackend?.() !== 'basic_text' }
    catch { return false }
  }

  async function keyFor() {
    if (sessionKey) return sessionKey
    const protectedKey = readConfig()?.protectedKey
    if (!protectedKey || !await storageAvailable()) return ''
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(protectedKey, 'base64'))
      const key = typeof decrypted === 'string' ? decrypted : typeof decrypted?.result === 'string' ? decrypted.result : ''
      if (key && typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true) {
        try {
          const current = readConfig() || {}
          if (current.protectedKey === protectedKey) {
            writeConfig({ protectedKey: (await safeStorage.encryptStringAsync(key)).toString('base64') })
          }
        } catch {}
      }
      return key
    } catch { return '' }
  }

  async function config() {
    const key = await keyFor()
    return { configured: Boolean(key), persistent: Boolean(key && !sessionKey) }
  }

  async function setKey(value) {
    if (typeof value !== 'string' || value.length > 512 || /[\s\r\n\0]/.test(value)) throw new Error('Enter a valid GG.deals API key.')
    const next = {}
    let nextSessionKey = ''
    if (value) {
      if (await storageAvailable()) {
        try { next.protectedKey = (await safeStorage.encryptStringAsync(value)).toString('base64') }
        catch { nextSessionKey = value }
      } else nextSessionKey = value
    }
    writeConfig(next)
    sessionKey = nextSessionKey
    memoryCache.clear()
    return config()
  }

  async function fetchJson(url, provider, { timeout = 8000 } = {}) {
    const parsed = new URL(url)
    const hostAllowed = provider === 'Steam' ? parsed.hostname === 'store.steampowered.com' || parsed.hostname === 'api.steampowered.com' : parsed.hostname === 'api.gg.deals'
    if (parsed.protocol !== 'https:' || !hostAllowed || parsed.username || parsed.password) throw new Error('Blocked unsupported game data URL.')
    let response
    try {
      response = await fetch(parsed.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' } })
    } catch { throw new Error(provider + ' is unreachable. Check your connection and retry.') }
    if (response.status === 429) throw new Error(provider + ' rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' returned HTTP ' + response.status + '.')
    try { return JSON.parse(await responseText(response)) } catch (error) {
      if (error instanceof SyntaxError) throw new Error(provider + ' returned invalid data.')
      throw error
    }
  }

  async function fetchText(url, provider, { timeout = 8000 } = {}) {
    const parsed = new URL(url)
    const hostAllowed = provider === 'Steam' && (parsed.hostname === 'store.steampowered.com' || parsed.hostname === 'steamcommunity.com')
    if (parsed.protocol !== 'https:' || !hostAllowed || parsed.username || parsed.password) throw new Error('Blocked unsupported Steam news URL.')
    let response
    try {
      response = await fetch(parsed.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, text/plain;q=0.8' } })
    } catch { throw new Error(provider + ' news feed is unreachable. Check your connection and retry.') }
    if (response.status === 429) throw new Error(provider + ' news feed rate limit reached. Try again later.')
    if (!response.ok) throw new Error(provider + ' news feed returned HTTP ' + response.status + '.')
    return responseText(response, 1024 * 1024)
  }

  async function store() {
    if (cachedStore && now() - cachedStore.fetchedAt < STORE_CACHE_TTL) return cachedStore
    try {
      const payload = await fetchJson(STEAM_CATEGORIES + '?cc=us&l=en', 'Steam')
      const result = parseFeaturedCategories(payload)
      result.fetchedAt = now()
      cachedStore = result
      return result
    } catch (error) {
      if (cachedStore) return { ...cachedStore, stale: true }
      throw error
    }
  }

  async function mostPlayed({ force = false } = {}) {
    if (force) cachedChart = undefined
    if (cachedChart && now() - cachedChart.fetchedAt < STORE_CACHE_TTL) return cachedChart
    if (chartPromise) return chartPromise
    chartPromise = (async () => {
      try {
        const url = new URL(CHARTS_URL)
        if (url.protocol !== 'https:' || url.hostname !== 'store.steampowered.com') throw new Error('Blocked unsupported Steam charts URL.')
        const response = await fetch(url.href, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 Afterglow/1.0' } })
          .catch(() => { throw new Error('Steam charts are unreachable. Check your connection and retry.') })
        if (response.status === 429) throw new Error('Steam charts are busy. Try again in a minute.')
        if (!response.ok) throw new Error('Steam charts returned HTTP ' + response.status + '.')
        const html = await responseText(response, 4 * 1024 * 1024)
        const games = parseMostPlayed(html)
        const result = { games, fetchedAt: now() }
        cachedChart = result
        return result
      } catch (error) {
        if (cachedChart) return { ...cachedChart, stale: true }
        throw error
      }
    })().finally(() => { chartPromise = undefined })
    return chartPromise
  }

  async function news() {
    const cacheKey = 'global-featured'
    const cached = newsCache.get(cacheKey)
    if (cached && now() - cached.fetchedAt < 5 * 60 * 1000) return cached.items
    if (newsInFlight.has(cacheKey)) return newsInFlight.get(cacheKey)
    const promise = (async () => {
      try {
        let lastError
        for (const url of [STEAM_FEATURED_NEWS_RSS, STEAM_OFFICIAL_NEWS_RSS]) {
          try {
            const xml = await fetchText(url, 'Steam')
            const items = parseSteamGlobalNewsRss(xml)
            if (items.length) {
              newsCache.set(cacheKey, { items, fetchedAt: now() })
              while (newsCache.size > 64) newsCache.delete(newsCache.keys().next().value)
              return items
            }
          } catch (error) { lastError = error }
        }
        if (lastError) throw lastError
        return []
      } catch (error) {
        const previous = newsCache.get(cacheKey)
        if (previous?.items?.length) return previous.items.map((item) => ({ ...item, stale: true }))
        throw error
      } finally { newsInFlight.delete(cacheKey) }
    })()
    newsInFlight.set(cacheKey, promise)
    return promise
  }

  async function playerCount(value) {
    const ids = boundedIds([value])
    if (!ids.length) throw new Error('Enter a valid Steam App ID.')
    const id = ids[0]
    const cached = playerCache.get(id)
    if (cached && now() - cached.fetchedAt < PLAYER_COUNT_TTL) return { ...cached, history: playerHistory(id) }
    if (playerInFlight.has(id)) return playerInFlight.get(id)
    const query = new URLSearchParams({ appid: id })
    const promise = schedulePlayerRequest(async () => {
      const payload = await fetchJson(CURRENT_PLAYERS_URL + '?' + query, 'Steam')
      const result = parseCurrentPlayers(payload, id)
      result.fetchedAt = now()
      recordPlayerSample(id, result.playerCount, result.fetchedAt)
      result.history = playerHistory(id)
      playerCache.set(id, result)
      while (playerCache.size > 128) playerCache.delete(playerCache.keys().next().value)
      return result
    }).finally(() => playerInFlight.delete(id))
    playerInFlight.set(id, promise)
    return promise
  }

  async function gg(endpoint, ids, region) {
    const uniqueIds = boundedIds(ids)
    if (!uniqueIds.length) throw new Error('Add at least one valid Steam App ID.')
    const key = await keyFor()
    if (!key) throw new Error('Add a GG.deals API key to use deal tracking.')
    const normalizedRegion = REGION_CODES.has(String(region || 'us').toLowerCase()) ? String(region || 'us').toLowerCase() : 'us'
    const cacheKey = endpoint + ':' + normalizedRegion + ':' + uniqueIds.join(',')
    const cached = memoryCache.get(cacheKey)
    if (cached && now() - cached.fetchedAt < CACHE_TTL) return cached.data
    if (inFlight.has(cacheKey)) return inFlight.get(cacheKey)
    const params = new URLSearchParams({ ids: uniqueIds.join(','), key, region: normalizedRegion })
    const promise = Promise.resolve().then(async () => {
      try {
        const timestamp = now()
        while (minuteUsage.length && timestamp - minuteUsage[0].at >= 60_000) minuteUsage.shift()
        while (hourUsage.length && timestamp - hourUsage[0].at >= 3_600_000) hourUsage.shift()
        const minuteTotal = minuteUsage.reduce((sum, entry) => sum + entry.count, 0)
        const hourTotal = hourUsage.reduce((sum, entry) => sum + entry.count, 0)
        if (minuteTotal + uniqueIds.length > 100 || hourTotal + uniqueIds.length > 1000) {
          throw new Error('GG.deals API rate limit reached. Wait before requesting more games.')
        }
        minuteUsage.push({ at: timestamp, count: uniqueIds.length })
        hourUsage.push({ at: timestamp, count: uniqueIds.length })
        try {
          const payload = await fetchJson(GG_API + endpoint + '/?' + params, 'GG.deals')
          const data = endpoint === 'prices/by-steam-app-id' ? parseDealsPrices(payload, uniqueIds) : parseDealsBundles(payload, uniqueIds, now())
          memoryCache.set(cacheKey, { fetchedAt: now(), data })
          while (memoryCache.size > 64) memoryCache.delete(memoryCache.keys().next().value)
          return data
        } catch (error) {
          if (cached) return cached.data.map((item) => ({ ...item, stale: true }))
          throw error
        }
      } finally { inFlight.delete(cacheKey) }
    })
    inFlight.set(cacheKey, promise)
    return promise
  }

  return {
    store,
    mostPlayed,
    news,
    playerCount,
    playerHistory,
    dealsPrices: ({ appIds, region } = {}) => gg('prices/by-steam-app-id', appIds, region),
    dealsBundles: ({ appIds, region } = {}) => gg('bundles/by-steam-app-id', appIds, region),
    dealsConfig: config,
    setDealsKey: setKey,
  }
}

module.exports = { createSteamWidgetData, parseFeaturedCategories, parseMostPlayed, parseCurrentPlayers, parseDealsPrices, parseDealsBundles,
  parseSteamGlobalNewsRss, safeGlobalNewsUrl, safeGlobalNewsImage, boundedIds, safeGgUrl }
