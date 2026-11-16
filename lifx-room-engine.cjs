'use strict'

const LIMIT = 16
const TICK_MS = 160
const POWER_REFRESH_MS = 1500
const THUMBNAIL = { width: 96, height: 54 }
const MODES = new Set(['screen', 'aurora', 'pulse', 'chase', 'dusk', 'audio'])
const lampId = /^[a-f0-9]{12}$/
const MONSTER_ID = 'monster-neon'
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const wrapHue = (value) => (value % 360 + 360) % 360

function sampleZone(image, x, y) {
  const { width, height } = image.getSize()
  const bitmap = image.toBitmap()
  if (!width || !height || bitmap.length < width * height * 4) throw new Error('No screen pixels are available.')
  let red = 0, green = 0, blue = 0, count = 0
  const radius = .17
  const left = clamp(Math.floor((x - radius) * width), 0, width - 1)
  const right = clamp(Math.ceil((x + radius) * width), left + 1, width)
  const top = clamp(Math.floor((y - radius) * height), 0, height - 1)
  const bottom = clamp(Math.ceil((y + radius) * height), top + 1, height)
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const offset = (row * width + col) * 4
      blue += bitmap[offset]
      green += bitmap[offset + 1]
      red += bitmap[offset + 2]
      count++
    }
  }
  const [r, g, b] = [red, green, blue].map((channel) => channel / count / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const chroma = max - min
  let hue = 0
  if (chroma) {
    if (max === r) hue = (g - b) / chroma
    else if (max === g) hue = (b - r) / chroma + 2
    else hue = (r - g) / chroma + 4
  }
  return { hue: wrapHue(hue * 60), saturation: max ? chroma / max * 100 : 0, brightness: Math.max(3, max * 100) }
}

function sceneColor(mode, light, elapsed, bands = [0, 0, 0]) {
  const phase = elapsed + light.x * 1.2 + light.y * .8
  if (mode === 'pulse') {
    const wave = .5 + .5 * Math.sin((elapsed * 1.2 - 1.5 * Math.hypot(light.x - .5, light.y - .5)) * 2 * Math.PI)
    return { hue: wrapHue(278 + wave * 50 + light.z * 32), saturation: 82, brightness: 12 + wave * 88 }
  }
  if (mode === 'chase') {
    const wave = (.5 + .5 * Math.cos((elapsed * .65 - light.x + light.y * .35) * 2 * Math.PI)) ** 4
    return { hue: wrapHue(elapsed * 55 + light.x * 190 + light.z * 60), saturation: 90, brightness: 8 + wave * 92 }
  }
  if (mode === 'dusk') {
    return { hue: wrapHue(347 + light.z * 38 + light.x * 14 + Math.sin(phase * .18) * 13), saturation: 68,
      brightness: 30 + 40 * (.5 + .5 * Math.cos(phase * .3)) }
  }
  if (mode === 'audio') {
    const level = bands[Math.min(2, Math.floor(light.x * 3))]
    return { hue: wrapHue(291 + light.x * 115 + light.z * 45 + bands[2] * 38), saturation: 84,
      brightness: 8 + clamp(level, 0, 1) * 92 }
  }
  return { hue: wrapHue(152 + 115 * (.5 + .5 * Math.sin(phase * .66 + light.z * 1.75))), saturation: 85,
    brightness: 22 + 72 * (.5 + .5 * Math.sin(phase * .88)) }
}

function createLifxRoomEngine({ desktopCapturer, screen, lifx, chroma, now = Date.now, schedule = setTimeout, clear = clearTimeout }) {
  let active
  let timer
  let lastError = ''
  const status = () => ({ roomId: active?.roomId || '', mode: active?.mode || '', error: lastError, updating: active?.updating || 0 })
  const displays = () => (screen?.getAllDisplays?.() || []).map((display, index) => ({
    id: String(display.id), name: display.label || 'Display ' + (index + 1),
    width: display.size?.width ?? display.bounds?.width ?? 0, height: display.size?.height ?? display.bounds?.height ?? 0,
  }))

  function stop(roomId) {
    if (!roomId || active?.roomId === roomId) {
      const previous = active
      clear(timer)
      timer = undefined
      active = undefined
      if (previous?.monster) void chroma?.stop?.()
    }
    return status()
  }

  function queue(session) {
    if (active === session) {
      timer = schedule(() => void tick(session), TICK_MS)
      timer?.unref?.()
    }
  }

  async function tick(session) {
    if (active !== session) return
    try {
      if (session.mode === 'audio' && now() - session.audioAt > 2200) {
        stop(session.roomId)
        return
      }
      const lifxFixtures = session.fixtures.filter(({ id }) => id !== MONSTER_ID)
      if (lifxFixtures.length && now() - session.lightsAt >= POWER_REFRESH_MS) {
        const result = await lifx.lights()
        if (active !== session) return
        session.lights = result.lights || []
        session.lightsAt = now()
      }
      const powered = new Set((session.lights || []).filter((entry) => entry.power).map(({ id }) => id))
      const eligible = lifxFixtures.filter(({ id }) => powered.has(id))
      session.updating = eligible.length + (session.monster ? 1 : 0)
      let image
      if (session.mode === 'screen' && session.updating) {
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: THUMBNAIL })
        const source = sources.find((entry) => entry.display_id === session.displayId)
        if (!source || source.thumbnail?.isEmpty()) throw new Error('The selected display is unavailable for screen sync.')
        image = source.thumbnail
      }
      if (active !== session) return
      const elapsed = (now() - session.started) / 1000 * session.tempo
      const commands = []
      for (const fixture of eligible) {
        const next = image ? sampleZone(image, fixture.x, 1 - fixture.z)
          : sceneColor(session.mode, fixture, elapsed, session.bands)
        const previous = session.colors.get(fixture.id)
        // Dark or nearly gray samples have no stable hue.
        if (next.saturation < 9 && previous) next.hue = previous.hue
        let offset = 0
        if (previous) {
          offset = ((next.hue - previous.hue + 540) % 360) - 180
          next.hue = wrapHue(previous.hue + offset * .8)
          next.saturation = previous.saturation + (next.saturation - previous.saturation) * .8
          next.brightness = previous.brightness + (next.brightness - previous.brightness) * .8
          if (Math.abs(offset) < 3 && Math.abs(previous.saturation - next.saturation) < 2 &&
              Math.abs(previous.brightness - next.brightness) < 2) continue
        }
        commands.push(() => lifx.setLight({
          id: fixture.id,
          brightness: clamp(next.brightness * session.strength, session.minimum, session.strength * 100),
          color: { hue: next.hue, saturation: next.saturation },
        }).then(() => session.colors.set(fixture.id, next)))
      }
      if (session.monster) {
        const neonColors = Array.from({ length: 5 }, (_, index) => {
          const fixture = { x: (index + .5) / 5, y: .5, z: .5 }
          const next = image ? sampleZone(image, fixture.x, .5)
            : sceneColor(session.mode, fixture, elapsed, session.bands)
          const key = MONSTER_ID + ':' + index
          const previous = session.colors.get(key)
          if (next.saturation < 9 && previous) next.hue = previous.hue
          if (previous) {
            const offset = ((next.hue - previous.hue + 540) % 360) - 180
            next.hue = wrapHue(previous.hue + offset * .57)
            next.saturation = previous.saturation + (next.saturation - previous.saturation) * .55
            next.brightness = previous.brightness + (next.brightness - previous.brightness) * .57
          }
          session.colors.set(key, next)
          return { ...next, brightness: clamp(next.brightness * session.strength, session.minimum, session.strength * 100) }
        })
        commands.push(() => chroma.setColors(neonColors))
      }
      const spread = Math.min(120, TICK_MS * .75)
      const results = await Promise.allSettled(commands.map(async (command, index) => {
        const delay = commands.length > 1 ? Math.round(spread * index / (commands.length - 1)) : 0
        if (delay) await new Promise((resolve) => schedule(resolve, delay))
        if (active !== session) return
        return command()
      }))
      if (active === session) lastError = results.some((item) => item.status === 'rejected') ? 'Some room lights did not respond. Check the Monster Smart and Chroma apps.' : ''
    } catch (error) {
      if (active === session) {
        lastError = error?.message || 'Room lighting is unavailable.'
        if (session.mode === 'screen') stop(session.roomId)
      }
    } finally { queue(session) }
  }

  function start({ roomId, mode, displayId, fixtures, strength = .6, minimum = 5, tempo = 1 } = {}) {
    if (typeof roomId !== 'string' || !/^[\w-]{1,100}$/.test(roomId) || !MODES.has(mode)) {
      throw new Error('Choose a room lighting effect.')
    }
    if (!Array.isArray(fixtures) || !fixtures.length || fixtures.length > LIMIT || fixtures.some((light) =>
      !light || typeof light.id !== 'string' || (light.id !== MONSTER_ID && !lampId.test(light.id)) || ['x', 'y', 'z'].some((key) => !Number.isFinite(light[key]) || light[key] < 0 || light[key] > 1))) {
      throw new Error('Place one to sixteen discovered LIFX lights or the Monster Neon in the room.')
    }
    if (fixtures.some(({ id }) => id === MONSTER_ID) && typeof chroma?.setColors !== 'function') {
      throw new Error('Monster Neon requires the local Chroma integration.')
    }
    if (mode === 'screen' && (!desktopCapturer || !displays().some(({ id }) => id === displayId))) {
      throw new Error('Choose an available display for screen sync.')
    }
    if (!Number.isFinite(strength) || strength < .05 || strength > 1 || !Number.isFinite(minimum) || minimum < 0 || minimum > strength * 100 || !Number.isFinite(tempo) || tempo < .25 || tempo > 2) {
      throw new Error('Choose a valid effect intensity and speed.')
    }
    const unique = new Map(fixtures.map(({ id, x, y, z }) => [id, { id, x, y, z }]))
    stop()
    lastError = ''
    active = { roomId, mode, displayId, fixtures: [...unique.values()], monster: unique.has(MONSTER_ID), strength, minimum, tempo,
      started: now(), audioAt: now(), lightsAt: -Infinity, lights: [], bands: [0, 0, 0], updating: 0, colors: new Map() }
    queue(active)
    return status()
  }

  function pushAudio({ roomId, bands } = {}) {
    if (active?.roomId !== roomId || active?.mode !== 'audio') return false
    if (!Array.isArray(bands) || bands.length !== 3 || bands.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error('Invalid audio visualization levels.')
    }
    active.bands = [...bands]
    active.audioAt = now()
    return true
  }

  return { start, stop, status, displays, pushAudio }
}

module.exports = { createLifxRoomEngine, sampleZone, sceneColor }
