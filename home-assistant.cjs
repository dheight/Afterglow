'use strict'

const { isIP } = require('node:net')

function isLocalHost(host) {
  if (host === 'localhost' || host.endsWith('.local') || host === '[::1]') return true
  if (isIP(host) !== 4) return false
  const [a, b] = host.split('.').map(Number)
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function serverUrl(value) {
  const url = new URL(value)
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname)))) {
    throw new Error('Use HTTPS or a local HTTP address.')
  }
  return url.href.replace(/\/+$/, '')
}

function createHomeAssistant({ safeStorage, fetch, readConfig, writeConfig }) {
  let memoryToken
  let pendingLights
  async function secureStore() {
    try {
      return Boolean(await safeStorage?.isAsyncEncryptionAvailable?.()) &&
        safeStorage?.getSelectedStorageBackend?.() !== 'basic_text'
    } catch {
      return false
    }
  }

  async function tokenFor() {
    if (memoryToken) return memoryToken
    const stored = readConfig()?.protectedToken
    if (!stored || !await secureStore()) return undefined
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(stored, 'base64'))
      const token = typeof decrypted === 'string' ? decrypted
        : decrypted && typeof decrypted.result === 'string' ? decrypted.result
          : undefined
      if (typeof token !== 'string') return undefined
      if (typeof decrypted === 'object' && decrypted?.shouldReEncrypt === true) {
        try {
          const encrypted = await safeStorage.encryptStringAsync(token)
          const current = readConfig() || {}
          if (current.protectedToken === stored) {
            writeConfig({ ...current, protectedToken: encrypted.toString('base64') })
          }
        } catch {}
      }
      return token
    } catch {
      return undefined
    }
  }

  async function config() {
    const token = await tokenFor()
    return { url: readConfig()?.url || '', configured: Boolean(token), persistent: Boolean(token && !memoryToken) }
  }

  async function setConfig({ url, token } = {}) {
    let base
    try {
      base = serverUrl(url)
    } catch {
      throw new Error('Enter an HTTPS URL or a local HTTP address such as http://homeassistant.local:8123.')
    }
    const current = readConfig() || {}
    if (token !== undefined && (typeof token !== 'string' || token.length > 4096 || /\s/.test(token))) {
      throw new Error('Enter a valid long-lived access token.')
    }
    const next = { url: base }
    let sessionToken = memoryToken
    // An existing token cannot follow a change to a different server.
    if (base !== current.url || token !== undefined) sessionToken = undefined
    else next.protectedToken = current.protectedToken
    if (token) {
      if (await secureStore()) {
        try {
          next.protectedToken = (await safeStorage.encryptStringAsync(token)).toString('base64')
        } catch {
          sessionToken = token
        }
      } else sessionToken = token
    }
    writeConfig(next)
    memoryToken = sessionToken
    pendingLights = undefined
    return config()
  }

  async function request(path, body) {
    const token = await tokenFor()
    const url = readConfig()?.url
    if (!token || !url) throw new Error('Connect Home Assistant in Settings.')
    let response
    try {
      response = await fetch(serverUrl(url) + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
        ...(body && { body: JSON.stringify(body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      })
    } catch {
      throw new Error('Home Assistant is unreachable.')
    }
    if (response.status === 401 || response.status === 403) throw new Error('Home Assistant rejected the token.')
    if (!response.ok) throw new Error('Home Assistant returned HTTP ' + response.status + '.')
    return response.json()
  }

  const entityPattern = /^[a-z0-9_]+\.[a-z0-9_]+$/
  const lightId = /^light\.[a-z0-9_]+$/
  const toggles = new Set(['switch', 'fan', 'input_boolean'])
  const actions = new Set([...toggles, 'scene'])
  const shortText = (value) => typeof value === 'string' ? value.slice(0, 120) : ''
  function lights() {
    if (pendingLights) return pendingLights
    const result = request('states').then((states) => {
      if (!Array.isArray(states)) throw new Error('Home Assistant did not return an entity list.')
      const entities = states.filter((item) => entityPattern.test(item?.entity_id)).map((item) => {
        const attrs = item.attributes || {}
        const domain = item.entity_id.split('.')[0]
        const modes = Array.isArray(attrs.supported_color_modes) ? attrs.supported_color_modes : []
        const rgb = attrs.rgb_color
        const color = Array.isArray(rgb) && rgb.length === 3 && rgb.every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255)
          ? '#' + rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('') : null
        return {
          id: item.entity_id,
          domain,
          name: shortText(attrs.friendly_name) || item.entity_id,
          state: shortText(item.state),
          unit: shortText(attrs.unit_of_measurement),
          deviceClass: shortText(attrs.device_class),
          detail: shortText(attrs.media_title || (domain === 'climate' && Number.isFinite(attrs.current_temperature)
            ? [attrs.hvac_action, 'Now ' + attrs.current_temperature + '°', Number.isFinite(attrs.temperature) ? 'Target ' + attrs.temperature + '°' : ''].filter(Boolean).join(' · ')
            : attrs.hvac_action || attrs.preset_mode)),
          brightness: Number.isFinite(attrs.brightness) ? Math.round(attrs.brightness * 100 / 255) : null,
          color,
          supportsBrightness: modes.some((mode) => !['onoff', 'unknown'].includes(mode)),
          effect: domain === 'light' ? shortText(attrs.effect) : '',
          effects: domain === 'light' && Array.isArray(attrs.effect_list) ? attrs.effect_list.map(shortText).filter(Boolean).slice(0, 60) : [],
          supportsColor: modes.some((mode) => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(mode)),
          control: domain === 'light' || toggles.has(domain) ? 'toggle' : domain === 'scene' ? 'scene' : null,
        }
      })
      return { entities, lights: entities.filter(({ domain }) => domain === 'light') }
    })
    pendingLights = result
    const clear = () => { if (pendingLights === result) pendingLights = undefined }
    result.then(clear, clear)
    return result
  }

  async function setLight({ entityId, on, brightness, color, effect } = {}) {
    if (typeof entityId !== 'string' || !lightId.test(entityId) || typeof on !== 'boolean' ||
        (brightness !== undefined && (!Number.isInteger(brightness) || brightness < 1 || brightness > 100)) ||
        (color !== undefined && (typeof color !== 'string' || !/^#[a-f\d]{6}$/i.test(color))) ||
        (effect !== undefined && (typeof effect !== 'string' || !effect.trim() || effect.length > 120))) {
      throw new Error('Invalid light control.')
    }
    const body = { entity_id: entityId }
    if (on && brightness !== undefined) body.brightness_pct = brightness
    if (on && effect) body.effect = effect
    if (on && color) body.rgb_color = color.slice(1).match(/../g).map((part) => parseInt(part, 16))
    await request('services/light/' + (on ? 'turn_on' : 'turn_off'), body)
    pendingLights = undefined
    return { ok: true }
  }

  async function setEntity({ entityId, on } = {}) {
    const domain = typeof entityId === 'string' ? entityId.split('.')[0] : ''
    if (typeof entityId !== 'string' || !entityPattern.test(entityId) || !actions.has(domain) || typeof on !== 'boolean' ||
        (domain === 'scene' && !on)) throw new Error('Invalid Home Assistant action.')
    await request('services/' + domain + '/' + (on ? 'turn_on' : 'turn_off'), { entity_id: entityId })
    pendingLights = undefined
    return { ok: true }
  }

  return { config, setConfig, lights, setLight, setEntity }
}

module.exports = { createHomeAssistant }
