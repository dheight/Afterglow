'use strict'
const { screenPosition, normalizeRegion, samplingRegion, contains } = require('./room-sampling.js')

const LIMIT = 16
const TICK_MS = 200
const SCREEN_TICK_MS = 120
const STREAM_TICK_MS = 1000 / 30
const SCREEN_BLEND_MS = 45
const MIN_BULB_INTERVAL_MS = 100
const MAX_BULB_FADE_MS = 170
const SCREEN_WHITE_KELVIN = 9000
const SCREEN_COLOR_REFRESH_MS = 500
const OVERLAY_REVEAL_GRACE_MS = 240
const POWERED_REFRESH_MS = 2000
const THUMBNAIL = { width: 96, height: 54 }
const LIGHT_THEMES = {
  forest: { hue: 95, hueRange: 65, saturation: 83, low: 18, range: 52, speed: .26 },
  rose: { hue: 320, hueRange: 35, saturation: 78, low: 20, range: 55, speed: .3 },
  glacier: { hue: 180, hueRange: 40, saturation: 35, low: 28, range: 48, speed: .22 },
  candlelight: { hue: 24, hueRange: 20, saturation: 65, low: 22, range: 40, speed: .2 },
  sunset: { hue: 340, hueRange: 65, saturation: 88, low: 20, range: 60, speed: .24 },
  candy: { hue: 265, hueRange: 95, saturation: 62, low: 25, range: 55, speed: .35 },
  embers: { hue: 14, hueRange: 24, saturation: 92, low: 14, range: 55, speed: .65 },
  ocean: { hue: 192, hueRange: 52, saturation: 83, low: 22, range: 58, speed: .42 },
  ultraviolet: { hue: 274, hueRange: 39, saturation: 94, low: 16, range: 62, speed: .55 },
}
const COLOR_PALETTES = {
  forest: [[82, 76], [104, 84], [132, 78], [164, 72], [194, 58]],
  rose: [[316, 70], [338, 82], [356, 75], [12, 66], [38, 58]],
  glacier: [[178, 28], [195, 42], [212, 36], [230, 31], [180, 10]],
  candlelight: [[8, 52], [20, 72], [34, 64], [48, 48], [352, 45]],
  sunset: [[318, 68], [340, 88], [358, 84], [18, 92], [40, 76], [275, 70]],
  candy: [[268, 54], [292, 66], [320, 60], [344, 56], [18, 60], [185, 48]],
  complementary: [[190, 82], [205, 92], [222, 78], [32, 82], [18, 92], [5, 74]],
  opposing: [[338, 82], [358, 92], [20, 78], [160, 74], [180, 88], [200, 72], [65, 78], [245, 78]],
  pastels: [[320, 36], [342, 44], [20, 40], [48, 38], [190, 34], [215, 42], [155, 34], [275, 36]],
  peachmint: [[4, 55], [22, 68], [42, 56], [130, 40], [160, 55], [178, 44]],
  lavendercitrus: [[250, 50], [270, 65], [292, 54], [42, 56], [65, 76], [82, 62]],
  tealcoral: [[160, 70], [178, 84], [198, 74], [350, 72], [12, 84], [28, 70]],
  purpleorange: [[258, 78], [278, 92], [300, 82], [326, 74], [350, 78], [16, 94], [34, 88], [48, 78]],
  berrylime: [[270, 76], [292, 90], [318, 74], [344, 64], [42, 78], [68, 90], [88, 76]],
  arcticfire: [[172, 62], [194, 82], [218, 78], [240, 70], [278, 56], [8, 88], [28, 94], [48, 82]],
  tropical: [[155, 72], [174, 86], [194, 78], [320, 72], [344, 88], [8, 80], [48, 94], [76, 78]],
}
function themeColor(theme, light, elapsed) {
  const colors = COLOR_PALETTES[theme]
  if (!colors) return sceneColor(theme, light, elapsed)
  // Travel continuously through the palette. Interpolating by the shortest hue
  // arc keeps adjacent fixtures related while the room still moves through the
  // entire multi-color theme over time.
  const position = ((light.x * .55 + light.y * .3 + light.z * .15 + elapsed * .035) % 1 + 1) % 1
  const scaled = position * colors.length
  const index = Math.floor(scaled)
  const mix = scaled - index
  const [fromHue, fromSaturation] = colors[index]
  const [toHue, toSaturation] = colors[(index + 1) % colors.length]
  const hueDelta = ((toHue - fromHue + 540) % 360) - 180
  const hue = wrapHue(fromHue + hueDelta * mix)
  const saturation = fromSaturation + (toSaturation - fromSaturation) * mix
  return { hue, saturation }
}
const MODES = new Set(['screen', 'aurora', 'pulse', 'chase', 'dusk', 'audio', 'concert', 'spotlight', 'ripple',
  'visualizer', 'comet', 'cascade', 'tide', 'breathe', 'pinwheel', 'fireflies', ...Object.keys(LIGHT_THEMES)])
const usesDisplay = (mode) => mode === 'screen' || mode === 'concert'
const lampId = /^[a-f0-9]{12}$/
const MONSTER_ID = 'monster-neon'
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const wrapHue = (value) => (value % 360 + 360) % 360

function screenColorNoise(previous, next) {
  if ((previous.brightness <= 3) !== (next.brightness <= 3) ||
      (previous.saturation <= 12) !== (next.saturation <= 12)) return false
  const hueDistance = Math.abs(((next.hue - previous.hue + 540) % 360) - 180)
  const visibleHueDistance = hueDistance * Math.min(previous.saturation, next.saturation) / 100
  return visibleHueDistance <= 2 && Math.abs(next.saturation - previous.saturation) <= 2 &&
    Math.abs(next.brightness - previous.brightness) <= 2
}

function readFrame(image) {
  const { width, height } = image.getSize()
  const bitmap = image.toBitmap()
  if (!width || !height || bitmap.length < width * height * 4) throw new Error('No screen pixels are available.')
  return { width, height, bitmap }
}

function sampleZone(image, x, y, previous, scale = 1, sampleRegion) {
  const region = sampleRegion && samplingRegion({ screenX: x, screenY: y, sampleRegion }, undefined, scale)
  return sampleFrameZone(readFrame(image), x, y, previous, scale, region)
}

function screenTransition(previous, next, interval) {
  if (!previous) return Math.floor(interval)
  const hueDistance = Math.abs(((next.hue - previous.hue + 540) % 360) - 180) / 180
  const visibleHueDistance = hueDistance * Math.min(previous.saturation, next.saturation) / 100
  const change = Math.max(visibleHueDistance, Math.abs(next.saturation - previous.saturation) / 100,
    Math.abs(next.brightness - previous.brightness) / 100)
  return Math.floor(interval * (.7 + .3 * change))
}

function sampleFrameZone(frame, x, y, previous, scale, region) {
  if (region?.explicit) return samplePixels(frame, x, y, region.radiusX, region.radiusX * .4, previous, region)
  const edge = Math.min(x, y, 1 - x, 1 - y) <= .1
  const nearest = samplePixels(frame, x, y, (edge ? .17 : .15) * scale, (edge ? .07 : .06) * scale, previous)
  if (!edge || nearest.brightness > 14) return nearest
  const insetX = clamp(x, .16, .84)
  const insetY = clamp(y, .16, .84)
  const inside = samplePixels(frame, insetX, insetY, .17 * scale, .07 * scale, previous)
  return inside.brightness >= nearest.brightness + 10 ? inside : nearest
}

function sampleGroup(hue, saturation, value) {
  if (value < 18) return 16
  if (saturation <= 12) return 12 + Math.min(3, Math.floor(value / 64))
  return Math.round(hue / 30) % 12
}

function samplePixels({ width, height, bitmap }, x, y, radius, falloff, previous, region) {
  const groups = new Map()
  const left = clamp(Math.floor((region?.left ?? x - radius) * width), 0, width - 1)
  const right = clamp(Math.ceil((region?.right ?? x + radius) * width), left + 1, width)
  const top = clamp(Math.floor((region?.top ?? y - radius) * height), 0, height - 1)
  const bottom = clamp(Math.ceil((region?.bottom ?? y + radius) * height), top + 1, height)
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const offset = (row * width + col) * 4
      const distanceX = (col + .5) / width - x
      const distanceY = (row + .5) / height - y
      if (region && !contains(region, (col + .5) / width, (row + .5) / height)) continue
      const b = bitmap[offset], g = bitmap[offset + 1], r = bitmap[offset + 2]
      const max = Math.max(r, g, b)
      const chroma = max - Math.min(r, g, b)
      const saturation = max ? chroma / max * 100 : 0
      const rawHue = !chroma ? 0 : max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
      const hue = wrapHue(rawHue * 60)
      const key = sampleGroup(hue, saturation, max)
      const distanceWeight = region
        ? Math.exp(-2 * ((distanceX / region.radiusX) ** 2 + (distanceY / region.radiusY) ** 2))
        : Math.exp(-(distanceX ** 2 + distanceY ** 2) / (2 * falloff ** 2))
      const weight = key === 16 ? distanceWeight * .45 : distanceWeight
      const group = groups.get(key) ?? { score: 0, bestWeight: 0, color: undefined }
      group.score += weight
      if (weight > group.bestWeight) {
        group.bestWeight = weight
        group.color = { hue, saturation, brightness: key === 16 ? 3 : max / 255 * 100 }
      }
      groups.set(key, group)
    }
  }
  let dominant
  for (const group of groups.values()) {
    if (!dominant || group.score > dominant.score) dominant = group
  }
  if (dominant && previous) {
    const previousGroup = groups.get(sampleGroup(previous.hue, previous.saturation, Math.round(previous.brightness * 255 / 100)))
    if (previousGroup && previousGroup.score >= dominant.score * .86) return previousGroup.color
  }
  return dominant?.color ?? { hue: 0, saturation: 0, brightness: 3 }
}

function concertPalette({ bitmap }) {
  const groups = new Map()
  let visible = 0
  for (let offset = 0; offset < bitmap.length; offset += 4) {
    const b = bitmap[offset], g = bitmap[offset + 1], r = bitmap[offset + 2]
    const max = Math.max(r, g, b)
    if (max < 18) continue
    visible++
    const chroma = max - Math.min(r, g, b)
    const saturation = chroma / max * 100
    const hue = !chroma ? 0 : max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
    const angle = wrapHue(hue * 60)
    const key = saturation < 12 ? 12 : Math.round(angle / 30) % 12
    const group = groups.get(key) ?? { key, count: 0, color: undefined }
    group.count++
    const brightness = max / 255 * 100
    if (!group.color || brightness > group.color.brightness) group.color = { hue: angle, saturation, brightness }
    groups.set(key, group)
  }
  const minimumCount = Math.max(1, Math.floor(visible * .012))
  return [...groups.values()].filter(({ count }) => count >= minimumCount)
    .sort((a, b) => b.count - a.count).slice(0, 6).sort((a, b) => a.key - b.key).map(({ color }) => color)
}

function concertNoise(seed, cue, lane) {
  let value = (seed + Math.imul(cue + 2, 1597334677) + Math.imul(lane + 1, 3812015801)) | 0
  value = Math.imul(value ^ (value >>> 16), 2246822507)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

function concertPattern(light, seconds, cue, seed, pace) {
  const beat = seconds * pace
  const reverse = concertNoise(seed, cue, 0) < .5 ? -1 : 1
  const x = .5 + (light.x - .5) * reverse
  const position = x + (light.y - .5) * .36 + (light.z - .5) * .22
  const speed = .82 + concertNoise(seed, cue, 1) * .36
  const phase = beat * speed
  const sweep = .5 + .5 * Math.sin(phase * 1.1)
  const distance = Math.hypot(x - .5, light.y, (light.z - .5) * .6)
  const pattern = ((seed % 5) + cue + 5) % 5
  if (pattern === 0) return Math.exp(-Math.min((position - sweep) ** 2, (position - (1 - sweep)) ** 2) / .04)
  if (pattern === 1) return (.5 + .5 * Math.cos((phase * .7 - position * 1.3) * Math.PI * 2)) ** 3
  if (pattern === 2) return (.5 + .5 * Math.cos((phase * .45 - distance * 1.4) * Math.PI * 2)) ** 2
  if (pattern === 3) return .5 + .5 * Math.sin(phase * 1.35 - x * 3.2 - light.y * 2.4 - light.z * 1.2)
  const orbit = Math.hypot(x - sweep, light.y - .5 - .42 * Math.cos(phase * 1.1), (light.z - .5) * .6)
  return Math.exp(-(orbit ** 2) / .15)
}

function sceneColor(mode, light, elapsed, bands = [0, 0, 0], palette = [], concert = {}) {
  const phase = elapsed + light.x * 1.2 + light.y * .8
  if (mode === 'breathe') {
    const wave = .5 - .5 * Math.cos(elapsed * .4);
    return { hue: wrapHue(200 + light.x * 100 + elapsed * 3), saturation: 65, brightness: 15 + 70 * wave };
  }
  if (mode === 'tide') {
    const wave = .5 + .5 * Math.sin(elapsed * .5 - light.y * 4 - light.z * 2);
    return { hue: 175 + wave * 55 + light.x * 12, saturation: 78, brightness: 12 + 75 * wave };
  }
  if (mode === 'pinwheel') {
    const angle = Math.atan2(light.y - .5, light.x - .5);
    const wave = .5 + .5 * Math.cos(angle * 2 - elapsed * .8 + light.z);
    return { hue: wrapHue(angle * 180 / Math.PI + elapsed * 15), saturation: 85, brightness: 15 + 75 * wave };
  }
  if (mode === 'fireflies') {
    const position = light.x * 7 + light.y * 11 + light.z * 5;
    const glow = Math.max(0, Math.sin(elapsed * .8 + position) * Math.sin(elapsed * .31 + position * 1.7)) ** 2;
    return { hue: 65 + light.z * 40, saturation: 75, brightness: 8 + 85 * glow };
  }
  const theme = Object.hasOwn(LIGHT_THEMES, mode) ? LIGHT_THEMES[mode] : undefined
  if (theme) {
    const wave = .5 + .5 * Math.sin(phase * theme.speed * 2 + light.z * 1.7)
    return { hue: wrapHue(theme.hue + theme.hueRange * (.55 * wave + .45 * light.y)),
      saturation: theme.saturation, brightness: theme.low + theme.range * wave }
  }
  if (mode === 'comet') {
    const angle = elapsed * 1.5
    const headX = .5 + .42 * Math.cos(angle)
    const headY = .5 + .42 * Math.sin(angle)
    const distance = Math.hypot(light.x - headX, light.y - headY, (light.z - .45) * .55)
    const glow = Math.exp(-(distance ** 2) / .078)
    return { hue: wrapHue(192 + elapsed * 37 + distance * 105), saturation: 89, brightness: 10 + 90 * glow }
  }
  if (mode === 'cascade') {
    const wave = .5 + .5 * Math.cos((elapsed * .8 + light.z * .9 - light.y * .52 - light.x * .18) * Math.PI * 2)
    return { hue: wrapHue(142 + light.x * 106 + elapsed * 23), saturation: 86, brightness: 12 + 88 * wave ** 2 }
  }
  if (mode === 'concert') {
    if (!palette.length) return { hue: 0, saturation: 0, brightness: 0 }
    const { seed = 0, style = 'auto' } = concert
    const vivid = palette.some(({ saturation }) => saturation > 50)
    const warm = vivid && palette.some(({ hue, saturation }) => saturation > 50 && (hue < 75 || hue > 310))
    const pace = style === 'smooth' ? .7 : style === 'energetic' ? 1.15 : warm ? 1 : vivid ? .86 : .75
    const pulseDepth = style === 'smooth' ? .025 : style === 'energetic' ? .13 : vivid ? .075 : .035
    const cueLength = 7
    const cue = Math.floor(elapsed / cueLength)
    const cueAge = elapsed - cue * cueLength
    const blend = cue === 0 ? 1 : Math.min(1, cueAge / 1.1)
    const previousLevel = concertPattern(light, elapsed, Math.max(0, cue - 1), seed, pace)
    const currentLevel = concertPattern(light, elapsed, cue, seed, pace)
    const beam = previousLevel + (currentLevel - previousLevel) * blend
    const position = light.x + (light.y - .5) * .36 + (light.z - .5) * .22
    const wash = .5 + .5 * Math.sin((elapsed * .51 * pace - light.y * .65 - light.z * .25) * Math.PI * 2)
    const shimmer = Math.sin((elapsed * 1.35 - position * .45) * Math.PI * 2) ** 2
    const colorOffset = Math.floor(concertNoise(seed, cue, 2) * palette.length)
    const colorRun = Math.floor(elapsed * pace / 2.6 + light.y * .28 + light.z * .22)
    const color = palette[(colorOffset + colorRun + (position < .5 ? 0 : 1)) % palette.length]
    return { ...color, brightness: color.brightness * clamp(.14 + wash * .18 + beam * (.68 - pulseDepth) + shimmer * pulseDepth * beam, 0, 1) }
  }
  if (mode === 'spotlight') {
    const sweep = .5 + .5 * Math.sin(elapsed * 1.4)
    const distance = light.x - sweep + (light.y - .5) * .24 - (light.z - .5) * .12
    const beam = Math.exp(-(distance ** 2) / .026)
    return { hue: 34 + light.y * 18, saturation: 32 + light.z * 22, brightness: 10 + 90 * beam }
  }
  if (mode === 'ripple') {
    const distance = Math.hypot(light.x - .5, light.y, (light.z - .4) * .65)
    const wave = ((1 + Math.cos((elapsed * .95 - distance * 1.6) * Math.PI * 2)) / 2) ** 2
    return { hue: wrapHue(171 + distance * 78 + elapsed * 17), saturation: 87, brightness: 13 + wave * 87 }
  }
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
  if (mode === 'visualizer') {
    const [bass, mid, treble] = bands.map(value => clamp(value, 0, 1))
    const lane = Math.min(2, Math.floor(light.x * 3))
    const localEnergy = [bass, mid, treble][lane]
    const position = light.x + light.y * .36 + light.z * .22
    const sweep = .5 + .5 * Math.sin(elapsed * 1.7 - position * Math.PI * 2)
    const kick = bass * (.35 + .65 * (.5 + .5 * Math.sin(elapsed * 2.3 - position * Math.PI * 4)))
    const shimmer = treble * (.5 + .5 * Math.sin(elapsed * 7.5 - position * Math.PI * 6))
    return {
      hue: wrapHue(252 + mid * 50 + treble * 110 + elapsed * 9 + position * 42),
      saturation: clamp(64 + mid * 20 + treble * 16, 0, 100),
      brightness: clamp(7 + localEnergy * 42 + kick * 30 + mid * sweep * 14 + shimmer * 7, 0, 100),
    }
  }
  return { hue: wrapHue(152 + 115 * (.5 + .5 * Math.sin(phase * .66 + light.z * 1.75))), saturation: 85,
    brightness: 22 + 72 * (.5 + .5 * Math.sin(phase * .88)) }
}

function createLifxRoomEngine({ desktopCapturer, screenCapture, screen, lifx, now = Date.now, schedule = setTimeout, clear = clearTimeout }) {
  let active
  let timer
  let lastError = ''
  let captureAfter = 0
  const status = () => ({ roomId: active?.roomId || '', mode: active?.mode || '',
    error: lastError || (active?.failed.size ? 'Some LIFX lights did not respond.' : ''), updating: active?.updating || 0,
    frameIntervalMs: active?.frameIntervalMs, captureMs: active?.captureMs, captureMode: active?.captureMode, captureProducer: active?.captureProducer,
    bulbIntervalMs: active?.bulbIntervalMs,
    samples: active && usesDisplay(active.mode) ? Object.fromEntries(active.samples) : undefined })
  const displays = () => (screen?.getAllDisplays?.() || []).map((display, index) => ({
    id: String(display.id), name: display.label || 'Display ' + (index + 1),
    width: display.size?.width ?? display.bounds?.width ?? 0, height: display.size?.height ?? display.bounds?.height ?? 0,
  }))

  function stop(roomId) {
    if (!roomId || active?.roomId === roomId) {
      clear(timer)
      timer = undefined
      active = undefined
      screenCapture?.stop()
    }
    return status()
  }

  function queue(session, elapsed = 0) {
    if (active === session) {
      const interval = session.captureMethod !== 'thumbnail' && session.captureMode !== 'fallback' ? STREAM_TICK_MS : SCREEN_TICK_MS
      const delay = usesDisplay(session.mode) ? Math.max(16, interval - elapsed, captureAfter - now()) : TICK_MS
      timer = schedule(() => void tick(session), delay)
      timer?.unref?.()
    }
  }

  function wakeForFrame(displayId) {
    const session = active
    if (!session || !usesDisplay(session.mode) || session.captureMethod === 'thumbnail' ||
        session.displayId !== displayId || session.ticking || now() < captureAfter) return
    clear(timer)
    timer = schedule(() => void tick(session), 0)
    timer?.unref?.()
  }
  screenCapture?.setFrameListener?.(wakeForFrame)

  async function refreshPoweredFixtures(session) {
    const lights = session.lifxFixtures.length ? (await lifx.lights()).lights : []
    if (active !== session) return
    const powered = new Set(lights.filter((entry) => entry.power).map(({ id }) => id))
    session.eligible = session.lifxFixtures.filter(({ id }) => {
      if (powered.has(id)) return true
      session.colors.delete(id)
      session.failed.delete(id)
      session.samples.delete(id)
      return false
    })
    session.poweredExpires = now() + POWERED_REFRESH_MS
  }

  async function tick(session) {
    if (active !== session || session.ticking) return
    session.ticking = true
    const tickStarted = now()
    const screenSync = usesDisplay(session.mode)
    try {
      if (screenSync && tickStarted < captureAfter) return
      if (['audio', 'visualizer'].includes(session.mode) && now() - session.audioAt > 2200) {
        stop(session.roomId)
        return
      }
      if (!screenSync || session.poweredExpires === -Infinity) {
        await refreshPoweredFixtures(session)
      } else if (!session.poweredRefresh && now() >= session.poweredExpires) {
        session.poweredRefresh = refreshPoweredFixtures(session).catch(() => {
          session.poweredExpires = now() + POWERED_REFRESH_MS
        }).finally(() => { session.poweredRefresh = undefined })
      }
      if (active !== session) return
      const eligible = session.eligible
      session.updating = eligible.length
      let frame
      if (screenSync && now() < captureAfter) return
      if (screenSync && session.updating) {
        const captureStarted = now()
        frame = session.captureMethod !== 'thumbnail' && screenCapture ? screenCapture.takeFrame(session.displayId, session.captureMethod) : null
        if (frame === undefined) return
        if (frame === null) {
          const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: THUMBNAIL })
          const source = sources.find((entry) => entry.display_id === session.displayId)
          if (!source?.thumbnail || source.thumbnail.isEmpty()) throw new Error('The selected display is unavailable for screen sync.')
          frame = readFrame(source.thumbnail)
          session.captureMode = session.captureMethod === 'thumbnail' ? 'thumbnail' : 'fallback'
          session.captureProducer = undefined
          session.captureMs = now() - captureStarted
        } else {
          session.captureMode = 'stream'
          session.captureProducer = frame.producer
          session.captureMs = undefined
        }
        const captured = frame.capturedAt ?? now()
        if (session.lastCaptured !== undefined) session.frameIntervalMs = captured - session.lastCaptured
        session.lastCaptured = captured
      }
      if (active !== session) return
      const elapsed = (now() - session.started) / 1000 * session.tempo
      const direct = session.mode === 'screen'
      const palette = session.mode === 'concert' && frame ? concertPalette(frame) : []
      const commands = eligible.flatMap((fixture) => {
        if (session.pending.has(fixture.id)) return []
        const position = direct && screenPosition(fixture, session.screenPlacement)
        const region = direct && samplingRegion(fixture, session.screenPlacement, session.samplingScale)
        const next = direct ? sampleFrameZone(frame, position.x, position.y, session.samples.get(fixture.id), session.samplingScale, region)
          : sceneColor(session.mode, fixture, elapsed, session.bands, palette, session.concert)
        if (!usesDisplay(session.mode) && session.theme !== 'original') {
          const color = themeColor(session.theme, fixture, elapsed)
          next.hue = color.hue
          next.saturation = color.saturation
        }
        if (frame) session.samples.set(fixture.id, { ...next })
        if (direct && next.saturation <= 12) {
          next.hue = 0
          next.saturation = 0
          next.kelvin = SCREEN_WHITE_KELVIN
        }
        const previous = session.colors.get(fixture.id)
        if (screenSync && !direct && previous && now() - previous.sentAt < MIN_BULB_INTERVAL_MS) return []
        if (screenSync && previous && now() - previous.sentAt < SCREEN_COLOR_REFRESH_MS) {
          const unchanged = direct ? screenColorNoise(previous, next)
            : previous.hue === next.hue && previous.saturation === next.saturation && previous.brightness === next.brightness
          if (unchanged) return []
        }
        // Dark or nearly gray samples have no stable hue.
        if (!screenSync && next.saturation < 9 && previous) next.hue = previous.hue
        if (previous && !direct) {
          const offset = ((next.hue - previous.hue + 540) % 360) - 180
          const response = screenSync ? .65 : .57
          if (!screenSync) {
            next.hue = wrapHue(previous.hue + offset * response)
            next.saturation = previous.saturation + (next.saturation - previous.saturation) * .55
          }
          if (!screenSync || palette.length) next.brightness = previous.brightness + (next.brightness - previous.brightness) * response
          if (!screenSync && Math.abs(offset) < 3 && Math.abs(previous.saturation - next.saturation) < 2 &&
              Math.abs(previous.brightness - next.brightness) < 2) return []
        }
        session.pending.add(fixture.id)
        return [async () => {
          try {
            if (active !== session) return
            const dark = direct ? next.brightness <= 3 : screenSync && !palette.length
            const change = { id: fixture.id, brightness: dark ? 0 :
              clamp(next.brightness * session.strength, session.minimum, session.strength * 100),
              color: { hue: next.hue, saturation: next.saturation, kelvin: next.kelvin } }
            if (screenSync) {
              const capturedInterval = session.frameIntervalMs ?? SCREEN_TICK_MS
              const interval = clamp(capturedInterval, MIN_BULB_INTERVAL_MS, MAX_BULB_FADE_MS)
              const sentAt = now()
              if (await lifx.sendScreenColor(change, direct ? session.screenDefault ? 0 : SCREEN_BLEND_MS : screenTransition(previous, next, interval))) {
                if (previous && (previous.hue !== next.hue || previous.saturation !== next.saturation || previous.brightness !== next.brightness)) {
                  session.bulbIntervalMs = sentAt - previous.sentAt
                }
                session.colors.set(fixture.id, { ...next, sentAt })
              }
            } else {
              await lifx.setLight(change)
              session.colors.set(fixture.id, next)
            }
            session.failed.delete(fixture.id)
          } catch {
            session.failed.add(fixture.id)
          } finally {
            session.pending.delete(fixture.id)
          }
        }]
      })
      const sending = Promise.all(commands.map((send) => send()))
      if (!screenSync) await sending
      if (active === session) lastError = ''
    } catch (error) {
      if (active === session) {
        lastError = error?.message || 'Room lighting is unavailable.'
        if (screenSync) stop(session.roomId)
      }
    } finally {
      session.ticking = false
      queue(session, now() - tickStarted)
    }
  }

  function samplingScale(percent) {
    if (!Number.isFinite(percent) || percent < 50 || percent > 300) throw new Error('Sampling area must be between 50% and 300%.')
    return percent / 100
  }

  function setSamplingArea({ roomId, percent } = {}) {
    if (active?.mode !== 'screen' || active.roomId !== roomId) return false
    active.samplingScale = samplingScale(percent)
    return true
  }

  function start({ roomId, mode, theme = 'original', screenDefault = false, displayId, fixtures, screenPlacement, samplingArea = 100, captureMethod = 'thumbnail', concertStyle = 'auto', strength = .6, minimum = 5, tempo = 1 } = {}) {
    screenDefault = mode === 'screen' && screenDefault === true
    if (screenDefault) {
      samplingArea = 100
      captureMethod = 'frame'
    }
    if (theme !== 'original' && !['aurora', 'dusk', ...Object.keys(LIGHT_THEMES), ...Object.keys(COLOR_PALETTES)].includes(theme)) {
      throw new Error('Choose a room color theme.')
    }
    if (typeof roomId !== 'string' || !/^[\w-]{1,100}$/.test(roomId) || !MODES.has(mode)) {
      throw new Error('Choose a room lighting effect.')
    }
    if (!Array.isArray(fixtures) || !fixtures.length || fixtures.length > LIMIT || fixtures.some((light) =>
      !light || typeof light.id !== 'string' || (light.id !== MONSTER_ID && !lampId.test(light.id)) || ['x', 'y', 'z'].some((key) => !Number.isFinite(light[key]) || light[key] < 0 || light[key] > 1))) {
      throw new Error('Place one to sixteen discovered LIFX lights or the Monster Neon in the room.')
    }
    if (!fixtures.some(({ id }) => id !== MONSTER_ID)) {
      throw new Error('Place a LIFX light to start the room effect. Monster Neon control is disabled.')
    }
    if (usesDisplay(mode) && (!(desktopCapturer || screenCapture) || !displays().some(({ id }) => id === displayId))) {
      throw new Error('Choose an available display for screen sync.')
    }
    if (usesDisplay(mode) && screenPlacement !== undefined) {
      const { left, right, bottom, top } = screenPlacement ?? {}
      if (![left, right, bottom, top].every(Number.isFinite) || left >= right || bottom >= top) {
        throw new Error('Check the TV position and dimensions in Room Studio.')
      }
    }
    if (!Number.isFinite(strength) || strength < .05 || strength > 1 || !Number.isFinite(minimum) || minimum < 0 || minimum > strength * 100 || !Number.isFinite(tempo) || tempo < .02 || tempo > 2) {
      throw new Error('Choose a valid effect intensity and speed.')
    }
    if (fixtures.some(fixture => fixture.sampleRegion !== undefined && !normalizeRegion(fixture.sampleRegion))) {
      throw new Error('Choose a box or circle with valid sampling dimensions.')
    }
    const unique = new Map(fixtures.map(({ id, x, y, z, screenX, screenY, sampleRegion }) => [id, { id, x, y, z,
      sampleRegion: normalizeRegion(sampleRegion),
      screenX: Number.isFinite(screenX) ? clamp(screenX, 0, 1) : undefined,
      screenY: Number.isFinite(screenY) ? clamp(screenY, 0, 1) : undefined }]))
    const scale = mode === 'screen' ? samplingScale(samplingArea) : 1
    stop()
    lastError = ''
    active = { roomId, mode, displayId, screenPlacement, samplingScale: scale, captureMethod: ['frame', 'stream'].includes(captureMethod) ? captureMethod : 'thumbnail',
      concert: { seed: Math.floor(Math.random() * 2147483648), style: ['smooth', 'energetic'].includes(concertStyle) ? concertStyle : 'auto' },
      lifxFixtures: [...unique.values()].filter(({ id }) => id !== MONSTER_ID),
      strength, minimum, tempo, theme, screenDefault, started: now(), audioAt: now(), audioSampleAt: now(), bands: [0, 0, 0],
      updating: 0, colors: new Map(), samples: new Map(), pending: new Set(), failed: new Set(), eligible: [], poweredExpires: -Infinity }
    queue(active)
    return status()
  }

  function pushAudio({ roomId, bands } = {}) {
    if (active?.roomId !== roomId || !['audio', 'visualizer'].includes(active?.mode)) return false
    if (!Array.isArray(bands) || bands.length !== 3 || bands.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error('Invalid audio visualization levels.')
    }
    const timestamp = now()
    const elapsed = Math.max(0, timestamp - active.audioSampleAt)
    active.bands = active.bands.map((previous, index) => {
      const value = bands[index]
      const timeConstant = value > previous ? .055 : .24
      const response = 1 - Math.exp(-elapsed / (timeConstant * 1000))
      return previous + (value - previous) * response
    })
    active.audioSampleAt = timestamp
    active.audioAt = timestamp
    return true
  }

  function deferScreenCapture() {
    captureAfter = now() + OVERLAY_REVEAL_GRACE_MS
  }

  return { start, stop, status, displays, pushAudio, deferScreenCapture, setSamplingArea }
}

module.exports = { createLifxRoomEngine, sampleZone, sceneColor, concertPalette }
