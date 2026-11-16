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

  async function request(url, method, body) {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(900),
    })
    if (!response.ok) throw new Error('Razer Chroma is not responding. Start Monster Smart Desktop and Razer Synapse.')
    return response.json().catch(() => ({}))
  }

  async function connect() {
    if (session) return session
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
    lastHeartbeat = now()
    heartbeat = scheduleHeartbeat()
    return session
  }

  function scheduleHeartbeat() {
    const timer = schedule(async () => {
      if (!session) return
      try {
        await request(session + '/heartbeat', 'PUT')
        lastHeartbeat = now()
      } catch {
        session = undefined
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
    const result = await request(uri + '/chromalink', 'PUT', {
      effect: 'CHROMA_CUSTOM',
      param: colors.map(toBgr),
    })
    if (result.result !== undefined && result.result !== 0) {
      throw new Error('Razer Chroma rejected the Monster Neon color update.')
    }
    return { updated: ZONES, lastHeartbeat }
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

  return { setColors, stop }
}

module.exports = { createMonsterChroma, toBgr }
