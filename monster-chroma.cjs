'use strict'

const SDK_URL = 'http://localhost:54235/razer/chromasdk'
const ZONES = 5
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function toBgr({ hue = 0, saturation = 0, brightness = 0 } = {}) {
  const h = ((hue % 360) + 360) % 360 / 60
  const s = clamp(saturation, 0, 100) / 100
  const v = clamp(brightness, 0, 100) / 100
  const c = v * s
  const x = c * (1 - Math.abs(h % 2 - 1))
  const m = v - c
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x]
    : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x]
  return [b, g, r].reduce((value, channel) => value * 256 + Math.round((channel + m) * 255), 0)
}

function createMonsterChroma({ fetch = globalThis.fetch, now = Date.now, schedule = setTimeout, clear = clearTimeout } = {}) {
  let session
  let heartbeat
  let lastHeartbeat = 0
  let unavailableUntil = 0
  let unavailableError
  let state = { power: false, brightness: 100, hue: 0, saturation: 0 }
  let desiredState = { ...state }
  let revision = 0
  let pending
  let sending = false

  async function request(url, method, body) {
    let response
    try {
      response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(900),
      })
    } catch {
      throw new Error('Could not reach Razer Chroma. Start Monster Smart Desktop and Razer Synapse with Chroma enabled.')
    }
    if (!response.ok) throw new Error('Razer Chroma is not responding. Start Monster Smart Desktop and Razer Synapse with Chroma enabled.')
    return response.json().catch(() => ({}))
  }

  async function connect() {
    if (session) return session
    if (now() < unavailableUntil) throw unavailableError
    try {
      const result = await request(SDK_URL, 'POST', {
        title: 'Afterglow Overlay',
        description: 'Room lighting effects for the Monster Neon',
        author: { name: 'Afterglow Overlay', contact: 'local' },
        device_supported: ['chromalink'],
        category: 'application',
      })
      if (typeof result.uri !== 'string') throw new Error('Razer Chroma SDK did not provide a control session.')
      let uri
      try { uri = new URL(result.uri) } catch { throw new Error('Razer Chroma SDK returned an invalid control address.') }
      if (uri.protocol !== 'http:' || !['localhost', '127.0.0.1', '::1'].includes(uri.hostname)) {
        throw new Error('Razer Chroma SDK returned an unsafe control address.')
      }
      session = uri.href.replace(/\/$/, '')
      unavailableUntil = 0
      unavailableError = undefined
      lastHeartbeat = now()
      heartbeat = scheduleHeartbeat()
      return session
    } catch (error) {
      unavailableError = error
      unavailableUntil = now() + 5000
      throw error
    }
  }

  function scheduleHeartbeat() {
    const timer = schedule(async () => {
      if (!session) return
      try {
        await request(session + '/heartbeat', 'PUT')
        lastHeartbeat = now()
      } catch {
        session = undefined
        unavailableError = new Error('Could not reach Razer Chroma. Start Monster Smart Desktop and Razer Synapse with Chroma enabled.')
        unavailableUntil = now() + 5000
      } finally {
        if (session) heartbeat = scheduleHeartbeat()
      }
    }, 5000)
    timer?.unref?.()
    return timer
  }

  async function setColors(colors) {
    if (!Array.isArray(colors) || colors.length !== ZONES) throw new Error('Monster Neon needs five Chroma color zones.')
    const uri = await connect()
    try {
      const result = await request(uri + '/chromalink', 'PUT', {
        effect: 'CHROMA_CUSTOM',
        param: colors.map(toBgr),
      })
      if (result.result !== undefined && result.result !== 0) {
        throw new Error('Razer Chroma rejected the Monster Neon color update.')
      }
      unavailableUntil = 0
      unavailableError = undefined
      return { updated: ZONES, lastHeartbeat }
    } catch (error) {
      session = undefined
      clear(heartbeat)
      heartbeat = undefined
      unavailableError = error
      unavailableUntil = now() + 5000
      throw error
    }
  }

  function stateSnapshot() { return { id: 'monster-neon', label: 'Neon', ...state } }

  function setLight(update = {}) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('Choose a valid Neon control.')
    const next = { ...desiredState }
    if (update.power !== undefined) {
      if (typeof update.power !== 'boolean') throw new Error('Choose a valid Neon power state.')
      next.power = update.power
      if (next.power && next.brightness <= 0) next.brightness = 100
    }
    if (update.brightness !== undefined) {
      if (!Number.isFinite(update.brightness) || update.brightness < 0 || update.brightness > 100) {
        throw new Error('Choose a Neon brightness from 0 to 100.')
      }
      next.brightness = update.brightness
      next.power = next.brightness > 0
    }
    if (update.color !== undefined) {
      const { hue, saturation } = update.color || {}
      if (!Number.isFinite(hue) || hue < 0 || hue >= 360 || !Number.isFinite(saturation) || saturation < 0 || saturation > 100) {
        throw new Error('Choose a valid Neon color.')
      }
      next.hue = hue
      next.saturation = saturation
    }
    desiredState = next
    const currentRevision = ++revision
    const outputBrightness = next.power ? next.brightness : 0
    const color = { hue: next.hue, saturation: next.saturation, brightness: outputBrightness }
    return new Promise((resolve, reject) => {
      if (pending) {
        pending.waiters.push({ resolve, reject })
        pending.next = next
        pending.revision = currentRevision
      } else pending = { color, next, revision: currentRevision, waiters: [{ resolve, reject }] }
      // Each in-flight SDK write can have only one latest pending snapshot.
      // This bounds drag-preview traffic instead of queuing every pointer event.
      pending.color = color
      if (!sending) void flushPending()
    })
  }

  async function flushPending() {
    sending = true
    try {
      while (pending) {
        const batch = pending
        pending = undefined
        try {
          const result = await setColors(Array.from({ length: ZONES }, () => batch.color))
          state = batch.next
          for (const waiter of batch.waiters) waiter.resolve({ ...result, accepted: true })
        } catch (error) {
          if (revision === batch.revision && !pending) desiredState = { ...state }
          for (const waiter of batch.waiters) waiter.reject(error)
        }
      }
    } finally {
      sending = false
      if (pending) void flushPending()
    }
  }

  async function stop() {
    clear(heartbeat)
    heartbeat = undefined
    const uri = session
    session = undefined
    if (!uri) return
    try {
      await request(uri + '/chromalink', 'PUT', { effect: 'CHROMA_NONE' })
      await request(uri, 'DELETE')
    } catch {
      // The SDK may already have closed an idle session.
    }
  }

  return { setColors, setLight, state: stateSnapshot, stop }
}

module.exports = { createMonsterChroma, toBgr }
