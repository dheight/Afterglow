const { createHash, randomBytes } = require('node:crypto')
const { createServer } = require('node:http')
const { readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs')

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const EVENTS_ENDPOINT = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const READ_ONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly'
const AUTH_TIMEOUT_MS = 120000

function browserReply(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cache-Control': 'no-store',
    Connection: 'close',
  })
  response.end('<!doctype html><meta charset="utf-8"><title>Afterglow Overlay</title><h1>' + message + '</h1><p>You can close this tab and return to Afterglow Overlay.</p>')
}

async function authorize(credentials, openBrowser, signal) {
  const verifier = randomBytes(48).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(32).toString('base64url')
  let origin
  let finish
  let fail
  const completion = new Promise((resolve, reject) => { finish = resolve; fail = reject })
  const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, (request, response) => {
    if (!origin || request.method !== 'GET' || request.headers.host !== new URL(origin).host) {
      browserReply(response, 404, 'Page unavailable')
      return
    }
    let destination
    try { destination = new URL(request.url, origin) } catch {
      browserReply(response, 400, 'Invalid approval link')
      return
    }
    if (destination.origin !== origin || destination.pathname !== '/oauth/callback') {
      browserReply(response, 404, 'Page unavailable')
      return
    }
    if (destination.searchParams.get('state') !== state) {
      browserReply(response, 400, 'This approval link is invalid')
      return
    }
    const code = destination.searchParams.get('code')
    if (!code || destination.searchParams.has('error')) {
      browserReply(response, 400, 'Calendar connection canceled')
      fail(new Error('Google Calendar authorization was canceled.'))
      return
    }
    browserReply(response, 200, 'Google approval received')
    finish(code)
  })
  const abort = () => fail(new Error('Google Calendar authorization was canceled.'))
  let timer
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    }).catch(() => { throw new Error('Could not start the local Google Calendar sign-in callback.') })
    origin = 'http://127.0.0.1:' + server.address().port
    const redirectUri = origin + '/oauth/callback'
    const query = new URLSearchParams({
      client_id: credentials.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: READ_ONLY_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    })
    timer = setTimeout(() => fail(new Error('Google Calendar authorization timed out. Try again.')), AUTH_TIMEOUT_MS)
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    const launched = Promise.resolve().then(() => {
      signal.throwIfAborted()
      return openBrowser(AUTH_ENDPOINT + '?' + query)
    }).catch(() => { throw new Error('Could not open the browser for Google Calendar sign-in.') })
    const [code] = await Promise.all([completion, launched])
    return { code, verifier, redirectUri }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    server.close()
  }
}

function validatedCredentials(input) {
  const clientId = typeof input?.clientId === 'string' ? input.clientId.trim() : ''
  const clientSecret = typeof input?.clientSecret === 'string' ? input.clientSecret.trim() : ''
  if (!/^[a-z0-9-]{6,120}\.apps\.googleusercontent\.com$/i.test(clientId) ||
      !/^[a-z0-9_-]{8,160}$/i.test(clientSecret)) {
    throw new Error('Enter a Google Desktop OAuth client ID and client secret.')
  }
  return { clientId, clientSecret }
}

function createCalendar({ safeStorage, storagePath, fetch, openBrowser }) {
  let session
  let persisted = false
  let connectOperation
  let refreshOperation
  const eventCache = new Map()

  async function canPersist() {
    try {
      return Boolean(await safeStorage.isAsyncEncryptionAvailable()) &&
        safeStorage.getSelectedStorageBackend?.() !== 'basic_text'
    } catch {
      return false
    }
  }

  async function load() {
    try {
      if (!await canPersist()) return
      const decrypted = await safeStorage.decryptStringAsync(readFileSync(storagePath))
      const plaintext = typeof decrypted === 'string' ? decrypted
        : decrypted && typeof decrypted.result === 'string' ? decrypted.result
          : undefined
      if (typeof plaintext !== 'string') return
      const stored = JSON.parse(plaintext)
      const credentials = validatedCredentials(stored)
      if (typeof stored.refreshToken !== 'string' || !stored.refreshToken) return
      session = { ...credentials, refreshToken: stored.refreshToken }
      persisted = true
      if (typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true) await storeSession()
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Afterglow could not load encrypted Google Calendar settings.')
    }
  }

  function status() { return { connected: Boolean(session), persistent: persisted } }

  async function storeSession() {
    if (!await canPersist()) return
    const { clientId, clientSecret, refreshToken } = session
    const temporary = storagePath + '.tmp'
    try {
      const encrypted = await safeStorage.encryptStringAsync(JSON.stringify({ clientId, clientSecret, refreshToken }))
      writeFileSync(temporary, encrypted, { mode: 0o600 })
      renameSync(temporary, storagePath)
      persisted = true
    } catch {
      try { rmSync(temporary, { force: true }) } catch {}
      console.warn('Afterglow could not save encrypted Google Calendar settings.')
    }
  }

  function disconnect() {
    connectOperation?.abort()
    rmSync(storagePath, { force: true })
    session = undefined
    eventCache.clear()
    refreshOperation = undefined
    persisted = false
    return status()
  }

  async function googleFetch(url, init, signal) {
    try {
      return await fetch(url, {
        ...init,
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(12000)]),
      })
    } catch {
      if (signal?.aborted) throw new Error('Google Calendar authorization was canceled.')
      throw new Error('Could not reach Google Calendar. Check your connection and try again.')
    }
  }

  async function requestTokens(credentials, params, signal) {
    const response = await googleFetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: credentials.clientId, client_secret: credentials.clientSecret, ...params }),
    }, signal)
    const tokens = await response.json().catch(() => ({}))
    if (!response.ok || typeof tokens?.access_token !== 'string') {
      const message = tokens?.error === 'invalid_client'
        ? 'Google rejected the OAuth client ID or secret.'
        : 'Google could not authorize this calendar connection.'
      const error = new Error(message)
      if (tokens?.error === 'invalid_grant') error.expiredGrant = true
      throw error
    }
    return tokens
  }

  function setAccess(captured, tokens) {
    captured.accessToken = tokens.access_token
    captured.expires = Date.now() + Math.max(0, Number(tokens.expires_in) || 3600) * 1000
  }

  async function connect(input) {
    if (connectOperation) throw new Error('Google Calendar sign-in is already in progress.')
    if (session) return status()
    const credentials = validatedCredentials(input)
    const operation = new AbortController()
    connectOperation = operation
    try {
      const { code, verifier, redirectUri } = await authorize(credentials, openBrowser, operation.signal)
      const tokens = await requestTokens(credentials, {
        grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri,
      }, operation.signal)
      operation.signal.throwIfAborted()
      if (!tokens.refresh_token) throw new Error('Google did not grant offline calendar access. Try connecting again.')
      session = { ...credentials, refreshToken: tokens.refresh_token }
      setAccess(session, tokens)
      await storeSession()
      return status()
    } finally {
      if (connectOperation === operation) connectOperation = undefined
    }
  }

  function accessToken(captured) {
    if (captured.accessToken && captured.expires > Date.now() + 30000) return captured.accessToken
    if (refreshOperation) return refreshOperation
    const operation = requestTokens(captured, { grant_type: 'refresh_token', refresh_token: captured.refreshToken })
      .then(async (tokens) => {
        if (session !== captured) throw new Error('Google Calendar was disconnected.')
        setAccess(captured, tokens)
        if (tokens.refresh_token) {
          captured.refreshToken = tokens.refresh_token
          await storeSession()
        }
        return captured.accessToken
      })
      .catch((error) => {
        if (error.expiredGrant && session === captured) {
          disconnect()
          throw new Error('Google Calendar access expired. Reconnect it in Settings.')
        }
        throw error
      })
      .finally(() => {
        if (refreshOperation === operation) refreshOperation = undefined
      })
    refreshOperation = operation
    return operation
  }

  async function loadEvents(captured, query) {
    const performRequest = async () => {
      const token = await accessToken(captured)
      if (session !== captured) throw new Error('Google Calendar was disconnected.')
      return googleFetch(EVENTS_ENDPOINT + '?' + query, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      })
    }
    let response = await performRequest()
    if (response.status === 401 && session === captured) {
      captured.expires = 0
      response = await performRequest()
    }
    if (!response.ok) throw new Error('Google Calendar could not return events. Check that Calendar API is enabled for your OAuth client.')
    const data = await response.json().catch(() => null)
    if (!data) throw new Error('Google Calendar returned unreadable event data.')
    if (session !== captured) return []
    return (data.items || []).filter((event) => event?.id && event.start && event.end).map((event) => ({
      id: event.id,
      title: event.summary || 'Untitled event',
      start: event.start.dateTime || event.start.date,
      end: event.end.dateTime || event.end.date,
      allDay: Boolean(event.start.date),
    }))
  }

  function events(range) {
    if (!session) return []
    const validDate = (value) => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
      const parsed = new Date(value + 'T00:00:00.000Z')
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    }
    let start
    let end
    if (range === undefined) {
      const now = new Date()
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      end = new Date(start)
      end.setDate(end.getDate() + 14)
    } else {
      if (!validDate(range?.start) || !validDate(range?.end)) throw new Error('Choose a valid calendar month range.')
      start = new Date(...range.start.split('-').map((value, index) => Number(value) - (index === 1 ? 1 : 0)))
      end = new Date(...range.end.split('-').map((value, index) => Number(value) - (index === 1 ? 1 : 0)))
      const span = (Date.parse(range.end + 'T00:00:00Z') - Date.parse(range.start + 'T00:00:00Z')) / 86400000
      if (span <= 0 || span > 120) throw new Error('Choose a calendar range up to 120 days.')
    }
    const cacheKey = `${start.toISOString().slice(0, 10)}:${end.toISOString().slice(0, 10)}`
    const cached = eventCache.get(cacheKey)
    if (cached?.expires > Date.now()) return cached.promise
    if (cached) eventCache.delete(cacheKey)
    const now = Date.now()
    const query = new URLSearchParams({
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      maxResults: '250',
      singleEvents: 'true',
      orderBy: 'startTime',
      fields: 'items(id,summary,start,end)',
    })
    const promise = loadEvents(session, query).catch((error) => {
      if (eventCache.get(cacheKey)?.promise === promise) eventCache.delete(cacheKey)
      throw error
    })
    if (eventCache.size >= 12) eventCache.delete(eventCache.keys().next().value)
    eventCache.set(cacheKey, { expires: now + 60000, promise })
    return promise
  }

  return { load, status, connect, disconnect, events }
}

module.exports = { createCalendar }
